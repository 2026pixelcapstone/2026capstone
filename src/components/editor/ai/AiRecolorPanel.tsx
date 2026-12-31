import { useEffect, useMemo, useRef, useState } from 'react'
import { aiApi, type RecolorPart, type RecolorVariant } from '../../../api/aiApi'
import { renderFrames } from '../../../lib/editorExport'
import { getErrorMessage } from '../../../lib/errorUtils'
import { applyVariant, collectColors, cropToDrawn, imageForAi, initialLocks, pickVariants, RECOLOR_MAX_COLORS, type UsedColor } from '../../../lib/recolor'
import { toast } from '../../../store/toastStore'
import type { CanvasState } from '../../../type/editor'
import { recolorByMap } from '../../../utils/pixelOps'
import { AiCard, AiLabel, AiNotes, AiPrimary, AiProgress, AiResultHead, AiSecondary } from './AiUi'

interface Props {
  /** 이 화면이 보이는 동안만 캔버스에 미리보기를 얹음 */
  active: boolean
  state: CanvasState
  activeFrameId: string | null
  /** 캔버스 위 미리보기(null이면 지움) */
  setPreview: (c: HTMLCanvasElement | null) => void
  /** 모든 프레임·레이어(잠긴 것 제외)의 색을 바꿈 — 되돌리기 한 번. 못 바꾸면 false */
  onApply: (fn: (c: HTMLCanvasElement) => HTMLCanvasElement) => Promise<boolean>
  busy: boolean
  /** 고른 버전의 색 — '팔레트로 다시 칠하기' 후보로도 씀 */
  setColors: (colors: string[]) => void
  selectPaletteColor: (c: string) => void
  addColorsToPalette: (colors: string[]) => void
  /** 빈 그림일 때 글로 찾기로 */
  onUseText: () => void
}

interface Result {
  colors: UsedColor[]
  parts: RecolorPart[]
  variants: RecolorVariant[]
  /** 받은 순서 번호 — 색을 잠그거나 풀어도 카드 자리가 안 바뀌게 받을 때 한 번만 고름 */
  shown: number[]
  /** 카드에 쓸 그림(받을 때의 프레임에서 그린 부분만) */
  source: HTMLCanvasElement
}

/** 카드 그림 — 그린 부분이 꽉 차게 키움 */
function Thumb({ canvas }: { canvas: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.width = canvas.width
    el.height = canvas.height
    el.getContext('2d')!.drawImage(canvas, 0, 0)
  }, [canvas])
  return <canvas ref={ref} className="max-w-full max-h-full w-full h-full object-contain" style={{ imageRendering: 'pixelated' }} />
}

/**
 * (12-31) 색 입혀 보기 — 색 네모 대신 '내 그림에 입힌 모습'을 보여 주고 고르게 함.
 * AI는 부위와 새 기본색만, 계산은 lib/recolor.ts. 잠금을 바꾸면 AI를 다시 부르지 않고 바로 다시 계산.
 */
export default function AiRecolorPanel({ active, state, activeFrameId, setPreview, onApply, busy, setColors, selectPaletteColor, addColorsToPalette, onUseText }: Props) {
  const [mood, setMood] = useState('')
  const [loading, setLoading] = useState(false)
  const [sec, setSec] = useState(0)
  const [res, setRes] = useState<Result | null>(null)
  const [locked, setLocked] = useState<Set<number>>(new Set())
  const [pick, setPick] = useState<number | null>(null)       // variants 번호
  const [stale, setStale] = useState(false)                   // 받은 뒤 그림의 색이 바뀜
  const blank = useMemo(() => state.frames.every((f) => f.layers.every((l) => !l.pixelData)), [state.frames])

  useEffect(() => {
    if (!loading) return
    const t0 = Date.now()
    setSec(0)
    const id = setInterval(() => setSec(Math.round((Date.now() - t0) / 1000)), 500)
    return () => clearInterval(id)
  }, [loading])

  // 받은 뒤에 새 색이 생기면(그리기·적용) 대응표가 안 맞음 → 적용을 막고 안내. 되돌리면 다시 쓸 수 있음
  useEffect(() => {
    if (!res || !active) return
    let alive = true
    const known = new Set(res.colors.map((c) => c.hex))
    collectColors(state).then((now) => { if (alive) setStale(now.length === 0 || now.some((c) => !known.has(c.hex))) }).catch(() => {})
    return () => { alive = false }
  }, [state, res, active])

  const maps = useMemo(() => new Map((res?.shown ?? []).map((i) => {
    const to = applyVariant(res!.colors, res!.parts, res!.variants[i], i, locked)
    return [i, new Map(res!.colors.map((c, k) => [c.hex, to[k]]))]
  })), [res, locked])
  const thumbs = useMemo(() => new Map([...maps].map(([i, m]) => [i, recolorByMap(res!.source, m)])), [maps, res])

  const map = pick === null ? undefined : maps.get(pick)
  const newColors = useMemo(() => {
    if (!res || !map) return []
    return [...new Set(res.colors.filter((c) => map.get(c.hex) !== c.hex).map((c) => map.get(c.hex)!))]
  }, [res, map])
  useEffect(() => { if (newColors.length) setColors(newColors) }, [newColors])   // eslint-disable-line react-hooks/exhaustive-deps -- setColors는 매번 새 함수

  // 캔버스 위 미리보기 — 지금 프레임을 고른 버전으로
  useEffect(() => {
    if (!active || !map || stale || busy) { setPreview(null); return }
    let alive = true
    const f = state.frames.find((x) => x.id === activeFrameId)
    if (!f) return
    renderFrames({ ...state, frames: [f] }).then(([c]) => { if (alive) setPreview(recolorByMap(c, map)) }).catch(() => {})
    return () => { alive = false; setPreview(null) }
  }, [active, map, stale, busy, state, activeFrameId, setPreview])

  const run = async () => {
    setLoading(true)
    try {
      const colors = await collectColors(state)
      if (colors.length === 0) { toast.info('먼저 그림을 그려 주세요(잠긴 레이어는 빼고 봐요).'); return }
      if (colors.length > RECOLOR_MAX_COLORS) {
        toast.error(`색이 ${colors.length}개라 부위를 나누기 어려워요. 이미지 → 팔레트로 맞추기로 ${RECOLOR_MAX_COLORS}개 아래로 줄여 주세요.`)
        return
      }
      const frames = await renderFrames(state)
      const at = Math.max(0, state.frames.findIndex((f) => f.id === activeFrameId))
      const source = [frames[at], ...frames].map(cropToDrawn).find((c) => c !== null)
      if (!source) { toast.info('보이는 레이어에 그린 것이 없어요.'); return }
      const total = colors.reduce((s, c) => s + c.count, 0)
      const { data } = await aiApi.recolor({
        imageBase64: imageForAi(source),
        colors: colors.map((c) => ({ hex: c.hex, percent: Math.round((c.count / total) * 100) })),
        mood: mood.trim() || undefined,
      })
      const d = data?.data
      if (!d?.parts?.length || !d?.variants?.length) throw new Error('색 제안을 읽지 못했어요.')
      const locks = initialLocks(colors, d.parts)
      const shown = pickVariants(colors, d.parts, d.variants, locks)
      setLocked(locks)
      setPick(null)
      setStale(false)
      setRes({ colors, parts: d.parts, variants: d.variants, shown, source })
    } catch (e) {
      toast.error(getErrorMessage(e, '색 입혀 보기에 실패했어요. 잠시 후 다시 눌러 주세요.'))
    } finally {
      setLoading(false)
    }
  }

  const toggle = (ix: number[]) => setLocked((prev) => {
    const next = new Set(prev)
    const lock = ix.some((i) => !next.has(i))
    ix.forEach((i) => (lock ? next.add(i) : next.delete(i)))
    return next
  })

  const apply = async () => {
    if (!map) return
    if (await onApply((c) => recolorByMap(c, map))) {
      toast.success(state.frames.length > 1 ? `프레임 ${state.frames.length}장에 모두 적용했어요. Ctrl+Z로 되돌릴 수 있어요.` : '적용했어요. Ctrl+Z로 되돌릴 수 있어요.')
      setPick(null)
    }
  }

  const loose = res ? res.colors.map((_, i) => i).filter((i) => !res.parts.some((p) => p.colors.includes(i))) : []
  const rows = res ? [...res.parts, ...(loose.length ? [{ label: '그 밖', kind: 'other', colors: loose }] : [])] : []

  if (blank && !res) {
    return (
      <AiCard>
        <p className="text-xs leading-relaxed text-on-surface-variant">아직 그린 것이 없어요. 그림을 그린 뒤에 누르면 그 그림에 색을 입혀 보여 줘요. 시작할 색이 필요하면 글로 찾아 보세요.</p>
        <AiSecondary onClick={onUseText}>글로 색 찾기</AiSecondary>
      </AiCard>
    )
  }

  return (
    <div className="space-y-4">
      <AiCard>
        <AiLabel htmlFor="ai-recolor-mood">원하는 느낌(안 적어도 돼요)</AiLabel>
        <input id="ai-recolor-mood" type="text" value={mood} onChange={(e) => setMood(e.target.value)} maxLength={200}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !loading) void run() }}
          placeholder="예: 숲속 밤, 바다" className="w-full text-xs p-2 rounded-lg border border-outline bg-surface text-on-surface" />
      </AiCard>
      <AiPrimary onClick={() => void run()} disabled={loading || busy}>{loading ? '색을 고르는 중…' : res ? '다른 색으로 다시 받기' : '색 입혀 보기'}</AiPrimary>
      {loading && <AiProgress text="그림의 부위를 보고 있어요" sec={sec} pct={(sec / 8) * 100} />}

      {res && (
        <div className="space-y-3">
          <AiResultHead>누르면 캔버스에서 미리 보여요</AiResultHead>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="색 버전">
            {res.shown.map((i) => (
              <button key={i} type="button" role="radio" aria-checked={pick === i} onClick={() => setPick(pick === i ? null : i)} disabled={stale}
                className={`rounded-xl border p-2 text-center transition-colors disabled:opacity-50 ${pick === i ? 'border-primary bg-primary/20' : 'border-outline hover:bg-surface-container'}`}>
                <span className="block h-36 rounded-lg p-1.5" style={{ background: '#6b7280' }}>{thumbs.get(i) && <Thumb canvas={thumbs.get(i)!} />}</span>
                <span className="block mt-1.5 text-xs text-on-surface truncate">{res.variants[i].name}</span>
              </button>
            ))}
          </div>
          {stale && <p className="text-xs text-on-surface-variant" role="status">그림의 색이 바뀌었어요. 되돌리거나(Ctrl+Z) 다시 받아 주세요.</p>}

          <div className="flex gap-2">
            <AiPrimary onClick={() => void apply()} disabled={!map || stale || busy || newColors.length === 0}>
              {busy ? '적용 중…' : state.frames.length > 1 ? `프레임 ${state.frames.length}장에 적용` : '적용'}
            </AiPrimary>
            {pick !== null && <AiSecondary className="!h-11 !w-24 flex-shrink-0" onClick={() => setPick(null)}>원래대로</AiSecondary>}
          </div>

          <AiCard>
            <AiLabel>바꾸지 않을 색 — 누르면 잠그거나 풀어요</AiLabel>
            <ul className="space-y-1.5">
              {rows.map((p, k) => {
                const all = p.colors.every((i) => locked.has(i))
                return (
                  <li key={k} className="flex items-start gap-2">
                    <button type="button" onClick={() => toggle(p.colors)} aria-pressed={all} title={all ? `${p.label} 전체 풀기` : `${p.label} 전체 잠그기`}
                      className={`w-24 h-7 px-1.5 flex-shrink-0 rounded-md border text-[11px] flex items-center gap-1 ${all ? 'border-primary text-on-surface' : 'border-outline text-on-surface-variant hover:bg-surface-container'}`}>
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">{all ? 'lock' : 'lock_open'}</span>
                      <span className="truncate">{p.label}</span>
                    </button>
                    <span className="flex flex-wrap gap-1">
                      {p.colors.map((i) => {
                        const on = locked.has(i)
                        const hex = res.colors[i].hex
                        return (
                          <button key={i} type="button" onClick={() => toggle([i])} aria-pressed={on} aria-label={`${p.label} ${hex} ${on ? '풀기' : '잠그기'}`} title={`${hex} · ${on ? '잠김' : '바뀜'}`}
                            className="w-7 h-7 rounded-md border border-outline flex items-center justify-center" style={{ background: hex }}>
                            {on && <span className="material-symbols-outlined text-[13px] leading-none rounded bg-black/70 text-white p-0.5" aria-hidden="true">lock</span>}
                          </button>
                        )
                      })}
                    </span>
                  </li>
                )
              })}
            </ul>
          </AiCard>

          {newColors.length > 0 && (
            <div className="space-y-2">
              <AiResultHead>이 버전의 색 · 누르면 전경색</AiResultHead>
              <div className="flex flex-wrap gap-1.5">
                {newColors.map((c) => (
                  <button key={c} type="button" title={c} aria-label={`색 ${c}`} onClick={() => selectPaletteColor(c)}
                    className="w-8 h-8 rounded-md border border-outline" style={{ background: c }} />
                ))}
              </div>
              <AiSecondary onClick={() => addColorsToPalette(newColors)}>{newColors.length}색 팔레트에 추가</AiSecondary>
            </div>
          )}
        </div>
      )}
      <AiNotes>
        <p>모양과 명암은 그대로 두고 색만 바꿔요. 모든 프레임에 똑같이 적용되고, 잠긴 레이어는 바뀌지 않아요.</p>
        <p>피부와 옷에 같은 색을 썼다면 둘이 함께 바뀌거나 함께 남아요.</p>
        <p>그림이 AI(Google Gemini)로 전송돼요.</p>
      </AiNotes>
    </div>
  )
}
