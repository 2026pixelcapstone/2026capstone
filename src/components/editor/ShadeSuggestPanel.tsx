import { useEffect, useMemo, useRef, useState } from 'react'
import type Konva from 'konva'
import { aiApi, type ShadeSuggestResult } from '../../api/aiApi'
import { toast } from '../../store/toastStore'
import { getErrorMessage, getErrorStatus } from '../../lib/errorUtils'
import {
  SHADE_GEN_ANGLES, SHADE_GEN_MAX_SIDE, SHADE_MAX_SIDE, SHADE_MIN_OPAQUE, buildShadeOverlay, cropOpaque,
  isValidShadeResult, rgbaToCanvas, shadeGenToResult, toLayerPixelData, type ShadeCrop,
} from '../../lib/shadeSuggest'

const GEN_POLL_MS = 2000
const GEN_POLL_FAILS = 5 // 상태 묻기가 연달아 이만큼 실패하면 멈춤(작업은 남겨 두고 다시 누르면 이어서 물음)
/** (12-02) [AI 명암 후보 3개] — 같은 그림으로 시드만 다른 후보를 차례로(사용자당 진행 1개). 시드마다 결과 차이가 커서 고르게 함 */
const GEN_COUNT = 3

/**
 * 광원 방향 — (12-02 사용자) AI 명암(S1)이 학습한 위쪽 세 방향으로 고정(빠른 명암 v2도 같은 세 방향).
 * 화살표 = 빛이 나아가는 방향(그림 쪽) — 왼쪽 위 버튼은 ↘. 각도는 0=오른쪽, 90=위(모델 규칙), SHADE_GEN_ANGLES와 같음
 */
const DIRECTIONS: { angle: number; arrow: string; label: string }[] = [
  { angle: 135, arrow: '↘', label: '왼쪽 위' },
  { angle: 90, arrow: '↓', label: '위' },
  { angle: 45, arrow: '↙', label: '오른쪽 위' },
]
/** (12-02 사용자) 명암 방식 — AI 명암(S1, 생성 모델)이 기본, 빠른 명암(v2)은 골라서 */
const ENGINES: { id: 's1' | 'v2'; label: string }[] = [
  { id: 's1', label: 'AI 명암' },
  { id: 'v2', label: '빠른 명암' },
]
const PREVIEW_BOX = 280   // 미리보기 최대 한 변(px)
/** 서버 강도(모델이 정한 명암 양에 곱하는 값) → 화면 이름 */
const STRENGTH_LABEL: Record<string, string> = { '0.3': '적게', '0.5': '보통', '0.7': '많게', '1': '최대' }

/** 요청 시점 기준 결과 — 이후 그림을 고쳐도 이 그림 기준으로 추가 */
interface ShadeSnapshot {
  crop: ShadeCrop
  data: ShadeSuggestResult
  frameId: string
  canvasW: number
  canvasH: number
  angle: number
  /** v2 = 명암 제안(즉시, 강도 4단계) · s1 = AI 명암 후보(생성 모델, 강도 하나) */
  source: 'v2' | 's1'
}

/** AI 명암 후보를 만드는 그림(요청 시점) — 후보 여러 개는 모두 이 그림 기준 */
interface GenBase {
  crop: ShadeCrop
  frameId: string
  canvasW: number
  canvasH: number
  angle: number
}

/** 만들어 둔 AI 명암 후보 작업 — 상태 묻기가 끊겨도 같은 작업을 다시 물을 수 있게(진행 중 1개 제한 때문에 새로 만들면 429) */
interface PendingGen extends GenBase {
  jobId: string
}

/** 요청 그림 다섯 칸만(작업 번호·결과 같은 다른 칸이 섞이지 않게) */
const toBase = (x: GenBase): GenBase => ({ crop: x.crop, frameId: x.frameId, canvasW: x.canvasW, canvasH: x.canvasH, angle: x.angle })

interface Props {
  stageRef: React.RefObject<Konva.Stage | null>
  frameId: string | null
  canvasW: number
  canvasH: number
  /** 요청한 프레임에 '명암 제안' 레이어 추가. 프레임이 없으면 false */
  onAddLayer: (frameId: string, pixelData: string) => boolean
}

/** 에디터 AI 패널 — 명암 제안(자체 모델). 원본 레이어는 건드리지 않고 바뀌는 칸만 새 레이어로 */
export default function ShadeSuggestPanel({ stageRef, frameId, canvasW, canvasH, onAddLayer }: Props) {
  const [angle, setAngle] = useState(135)
  const [engine, setEngine] = useState<'s1' | 'v2'>('s1')
  const [loading, setLoading] = useState(false)
  const [snap, setSnap] = useState<ShadeSnapshot | null>(null)
  const [strength, setStrength] = useState(0.5)
  const [showOriginal, setShowOriginal] = useState(false)
  const reqIdRef = useRef(0)            // 세대 가드(늦게 온 응답이 최신 결과를 덮지 않게)
  const previewRef = useRef<HTMLCanvasElement>(null)
  // AI 명암 후보(생성 모델, 1분 안팎)
  const [gen, setGen] = useState<{ status: 'sending' | 'queued' | 'running'; ahead: number; since: number; idx: number; total: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const genRef = useRef(0)                // 패널이 사라지면 늘려서 기다리던 결과를 버림
  const pendingRef = useRef<PendingGen | null>(null)
  const [cands, setCands] = useState<ShadeSnapshot[]>([])   // AI 명암 후보 목록(같은 그림 기준)

  useEffect(() => () => { genRef.current++ }, [])

  // 만드는 중 경과 시간 표시
  useEffect(() => {
    if (!gen) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [gen])

  const overlay = useMemo(() => (snap ? buildShadeOverlay(snap.crop, snap.data, strength) : null), [snap, strength])

  // 미리보기 — 원본 위에 명암 칸을 얹어 확대(픽셀 그대로)
  useEffect(() => {
    const cv = previewRef.current
    if (!cv || !snap || !overlay) return
    const { crop } = snap
    const scale = Math.max(1, Math.floor(PREVIEW_BOX / Math.max(crop.width, crop.height)))
    cv.width = crop.width * scale
    cv.height = crop.height * scale
    const ctx = cv.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.drawImage(rgbaToCanvas(crop.rgba, crop.width, crop.height), 0, 0, cv.width, cv.height)
    if (!showOriginal) ctx.drawImage(overlay.canvas, 0, 0, cv.width, cv.height)
  }, [snap, overlay, showOriginal])

  const handleSuggest = async () => {
    const stage = stageRef.current
    if (!stage || !frameId || loading) return
    const crop = cropOpaque(stage.toCanvas({ pixelRatio: 1 }))   // 현재 프레임에서 보이는 레이어 합성
    if (!crop) {
      toast.error('그림이 비어 있습니다.')
      return
    }
    if (crop.width > SHADE_MAX_SIDE || crop.height > SHADE_MAX_SIDE) {
      toast.error(`그림 부분이 ${SHADE_MAX_SIDE}×${SHADE_MAX_SIDE}를 넘어 명암 제안을 할 수 없습니다(${crop.width}×${crop.height}).`)
      return
    }
    if (crop.opaque < SHADE_MIN_OPAQUE) {
      toast.error(`불투명 칸이 ${SHADE_MIN_OPAQUE}칸 이상인 그림만 명암 제안을 할 수 있습니다.`)
      return
    }
    const reqId = ++reqIdRef.current
    const req = { frameId, canvasW, canvasH, angle }
    setLoading(true)
    try {
      const res = await aiApi.suggestShade({ imageBase64: crop.dataUrl, angle: req.angle })
      if (reqIdRef.current !== reqId) return
      const data = res.data?.data
      if (!isValidShadeResult(data, crop.width, crop.height)) {
        throw new Error('명암 제안 응답 형식이 올바르지 않습니다.')
      }
      setSnap({ crop, data, ...req, source: 'v2' })
      setStrength(data.defaultStrength)
      setShowOriginal(false)
    } catch (e) {
      if (reqIdRef.current !== reqId) return
      toast.error(getErrorMessage(e, '명암 제안에 실패했습니다.'))
    } finally {
      if (reqIdRef.current === reqId) setLoading(false)
    }
  }

  /**
   * AI 명암 후보 — 작업 번호를 받아 2초마다 상태를 물음. 이전 작업이 남아 있으면(묻기가 끊겼던 것) 새로 만들지 않고 그것을 이어서 물음.
   * 결과는 요청 시점 그림(pending.crop) 기준 — 그 사이 그림을 고쳐도 그 그림에 맞춰 레이어를 만듦(v2와 같음).
   */
  /** 지금 그림을 잘라 AI 명암 후보용 요청 그림을 만듦(조건이 안 맞으면 안내 후 null) */
  const captureBase = (): GenBase | null => {
    const stage = stageRef.current
    if (!stage || !frameId) return null
    if (!SHADE_GEN_ANGLES.includes(angle)) {
      toast.error('AI 명암 후보는 빛이 왼쪽 위·위·오른쪽 위일 때만 만들 수 있습니다.')
      return null
    }
    const crop = cropOpaque(stage.toCanvas({ pixelRatio: 1 }))
    if (!crop) {
      toast.error('그림이 비어 있습니다.')
      return null
    }
    if (crop.width > SHADE_GEN_MAX_SIDE || crop.height > SHADE_GEN_MAX_SIDE) {
      toast.error(`AI 명암 후보는 그림 부분이 긴 변 ${SHADE_GEN_MAX_SIDE}칸 이하여야 합니다(${crop.width}×${crop.height}).`)
      return null
    }
    if (crop.opaque < SHADE_MIN_OPAQUE) {
      toast.error(`불투명 칸이 ${SHADE_MIN_OPAQUE}칸 이상인 그림만 만들 수 있습니다.`)
      return null
    }
    return { crop, frameId, canvasW, canvasH, angle }
  }

  /**
   * 후보 하나 — 작업을 만들고(끊겼던 작업이 있으면 그것을 이어서) 2초마다 상태를 물음. 성공하면 결과, 실패하면 null(안내는 여기서).
   * 결과는 요청 시점 그림(base.crop) 기준 — 그 사이 그림을 고쳐도 그 그림에 맞춰 레이어를 만듦(v2와 같음).
   */
  const genOne = async (base: GenBase, alive: () => boolean): Promise<ShadeSnapshot | null> => {
    let pend = pendingRef.current
    if (!pend) {
      const created = await aiApi.createShadeGenJob({ imageBase64: base.crop.dataUrl, angle: base.angle })
      pend = { ...toBase(base), jobId: created.data.data.jobId }
      pendingRef.current = pend
      if (!alive()) return null
    }
    const p = pend
    let fails = 0
    for (;;) {
      await new Promise((r) => setTimeout(r, GEN_POLL_MS))
      if (!alive()) return null
      let j
      try {
        j = (await aiApi.getShadeGenJob(p.jobId)).data.data
        fails = 0
      } catch (e) {
        if (getErrorStatus(e) === 404) {    // 작업이 사라짐(서버 재시작·보관 시간 지남) — 다음에 새로 만듦
          pendingRef.current = null
          throw e
        }
        if (++fails >= GEN_POLL_FAILS) throw e
        continue
      }
      if (!alive()) return null
      if (j.status === 'queued' || j.status === 'running') {
        const st = j.status
        setGen((x) => (x ? { ...x, status: st, ahead: j.ahead ?? 0 } : x))
        continue
      }
      pendingRef.current = null             // 끝남(성공·실패) — 다음은 새 작업
      const data = j.status === 'done' ? shadeGenToResult(j) : null
      if (!data || !isValidShadeResult(data, p.crop.width, p.crop.height)) {
        toast.error('AI 명암 후보를 만들지 못했습니다. 다시 시도해 주세요.')
        return null
      }
      return { crop: p.crop, data, frameId: p.frameId, canvasW: p.canvasW, canvasH: p.canvasH, angle: p.angle, source: 's1' }
    }
  }

  /**
   * AI 명암 후보 count개를 차례로. more = 지금 후보 목록과 같은 그림으로 하나 더(목록에 붙임), 아니면 지금 그림으로 새 목록.
   * 끊겼던 작업이 남아 있으면 그 그림 기준으로 이어서 물음. 하나라도 실패하면 거기서 멈추고 만든 후보는 남김.
   */
  const runGen = async (count: number, more: boolean) => {
    if (gen || !frameId) return
    const pend = pendingRef.current
    const base: GenBase | null = pend ? toBase(pend) : more && cands.length ? toBase(cands[0]) : captureBase()
    if (!base) return
    const g = ++genRef.current
    const alive = () => g === genRef.current
    const fresh = !more && !pend
    if (fresh) setCands([])
    try {
      for (let i = 0; i < count; i++) {
        setGen({ status: 'sending', ahead: 0, since: Date.now(), idx: i + 1, total: count })
        setNow(Date.now())
        const s = await genOne(base, alive)
        if (!alive() || !s) return
        reqIdRef.current++                  // 기다리던 명암 제안(v2) 응답이 이 결과를 덮지 않게
        setLoading(false)
        setCands((xs) => [...xs, s])
        setSnap(s)
        setStrength(s.data.defaultStrength)
        setShowOriginal(false)
      }
    } catch (e) {
      if (alive()) toast.error(getErrorMessage(e, 'AI 명암 후보를 만들지 못했습니다.'))
    } finally {
      if (alive()) setGen(null)
    }
  }

  const handleAdd = () => {
    if (!snap || !overlay) return
    if (overlay.changed === 0) {
      toast.error('바뀌는 칸이 없어 추가할 레이어가 없습니다.')
      return
    }
    if (snap.canvasW !== canvasW || snap.canvasH !== canvasH) {
      toast.error('요청 뒤 캔버스 크기가 바뀌었습니다. 명암 제안을 다시 받아 주세요.')
      return
    }
    const pixelData = toLayerPixelData(overlay.canvas, snap.crop, snap.canvasW, snap.canvasH)
    if (!pixelData || !onAddLayer(snap.frameId, pixelData)) {
      toast.error('명암을 요청한 프레임이 없거나 리소스 한도를 초과하였습니다.')
      return
    }
    toast.success(snap.frameId === frameId
      ? '‘명암 제안’ 레이어를 추가했습니다.'
      : '요청한 프레임에 ‘명암 제안’ 레이어를 추가했습니다.')
  }

  const angleLabel = (a: number) => DIRECTIONS.find((d) => d.angle === a)?.label ?? `${a}°`
  const sizeChanged = snap && (snap.canvasW !== canvasW || snap.canvasH !== canvasH)
  const genSec = gen ? Math.max(0, Math.round((now - gen.since) / 1000)) : 0

  return (
    <div className="p-3 rounded-lg bg-surface-container-low border border-outline">
      <div className="text-[11px] mb-1 text-on-surface-variant">방식</div>
      <div className="flex gap-1 mb-2" role="group" aria-label="명암 방식">
        {ENGINES.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-pressed={engine === e.id}
            onClick={() => setEngine(e.id)}
            disabled={!!gen || loading}
            className="flex-1 py-1 text-[11px] font-bold rounded border disabled:opacity-50"
            style={engine === e.id
              ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: 'var(--color-background)' }
              : { borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}
          >
            {e.label}
          </button>
        ))}
      </div>
      <div className="text-[11px] mb-1 text-on-surface-variant">광원 방향 · 빛이 오는 곳</div>
      <div className="flex gap-1 mb-2" role="group" aria-label="광원 방향">
        {DIRECTIONS.map((d) => (
          <button
            key={d.angle}
            type="button"
            title={d.label}
            aria-label={`광원 ${d.label}`}
            aria-pressed={angle === d.angle}
            onClick={() => setAngle(d.angle)}
            className="flex-1 py-1 rounded border text-sm transition-all hover:bg-surface-container"
            style={angle === d.angle
              ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: 'var(--color-background)' }
              : { borderColor: 'var(--color-outline)', color: 'var(--color-on-surface)' }}
          >
            {d.arrow}<span className="block text-[10px] leading-tight">{d.label}</span>
          </button>
        ))}
      </div>
      {engine === 'v2' ? (
        <>
          <button
            type="button"
            onClick={handleSuggest}
            disabled={loading || !frameId}
            className="w-full py-1.5 text-xs font-bold rounded-lg text-white disabled:opacity-50"
            style={{ background: 'var(--color-primary)' }}
          >
            {loading ? '계산 중…' : '명암 제안 받기'}
          </button>
          <p className="mt-1 text-[10px] text-on-surface-variant">
            빠른 명암 · 즉시 · {SHADE_MAX_SIDE}×{SHADE_MAX_SIDE} 이하 · 같은 사람은 5초에 한 번
          </p>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => void runGen(1, false)}
            disabled={!!gen || !frameId}
            className="w-full py-1.5 text-xs font-bold rounded-lg text-white disabled:opacity-50"
            style={{ background: 'var(--color-primary)' }}
          >
            {gen ? `만드는 중… (${gen.idx}/${gen.total})` : '명암 제안 받기(1분 안팎)'}
          </button>
          {!gen && (
            <button
              type="button"
              onClick={() => void runGen(GEN_COUNT, false)}
              disabled={!frameId}
              className="w-full mt-1 py-1 text-[11px] font-bold rounded-lg border hover:bg-surface-container disabled:opacity-50"
              style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
            >
              후보 {GEN_COUNT}개 만들기(2~3분)
            </button>
          )}
          {!gen && cands.length > 0 && (
            <button
              type="button"
              onClick={() => void runGen(1, true)}
              disabled={!frameId}
              className="w-full mt-1 py-1 text-[11px] rounded-lg border hover:bg-surface-container disabled:opacity-50"
              style={{ borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}
            >
              같은 그림으로 후보 하나 더
            </button>
          )}
          <p className="mt-1 text-[10px] text-on-surface-variant" aria-live="polite">
            {gen
              ? `${gen.status === 'sending' ? '보내는 중…'
                : gen.status === 'queued' ? `차례를 기다리는 중(앞에 ${gen.ahead}개)…` : '그리는 중…'} ${genSec}초`
              : `AI 명암 · 긴 변 ${SHADE_GEN_MAX_SIDE}칸 이하 · 누를 때마다 다른 결과`}
          </p>
        </>
      )}

      {snap && overlay && (
        <div className="mt-3">
          {cands.length > 0 && (
            <div className="flex gap-1 mb-2" role="group" aria-label="AI 명암 후보 고르기">
              {cands.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={snap === c}
                  onClick={() => { reqIdRef.current++; setLoading(false); setSnap(c); setStrength(c.data.defaultStrength); setShowOriginal(false) }}
                  className="flex-1 py-1 text-[11px] font-bold rounded border"
                  style={snap === c
                    ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: 'var(--color-background)' }
                    : { borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}
                >
                  후보 {i + 1}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-1 mb-2">
            {([false, true] as const).map((orig) => (
              <button
                key={String(orig)}
                type="button"
                aria-pressed={showOriginal === orig}
                onClick={() => setShowOriginal(orig)}
                className="flex-1 py-1 text-[11px] font-bold rounded border"
                style={showOriginal === orig
                  ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }
                  : { borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}
              >
                {orig ? '원본' : '제안'}
              </button>
            ))}
          </div>
          <div className="flex justify-center p-2 rounded border mb-2"
            style={{ borderColor: 'var(--color-outline)', background: 'var(--color-surface)' }}>
            <canvas ref={previewRef} style={{ imageRendering: 'pixelated', maxWidth: '100%' }}
              aria-label={showOriginal ? '원본 미리보기' : '명암 제안 미리보기'} role="img" />
          </div>
          {snap.data.strengths.length > 1 && <div className="text-[11px] mb-1 text-on-surface-variant">명암 양</div>}
          {snap.data.strengths.length > 1 && <div className="flex gap-1 mb-2">
            {snap.data.strengths.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={strength === s}
                onClick={() => setStrength(s)}
                className="flex-1 py-1 text-[11px] font-bold rounded border"
                style={strength === s
                  ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }
                  : { borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}
              >
                {STRENGTH_LABEL[String(s)] ?? `${Math.round(s * 100)}%`}
              </button>
            ))}
          </div>}
          <button
            type="button"
            onClick={handleAdd}
            disabled={overlay.changed === 0 || !!sizeChanged}
            className="w-full py-1.5 text-xs font-bold rounded-lg border hover:bg-surface-container disabled:opacity-50"
            style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
          >
            + 새 레이어로 추가
          </button>
          <p className="mt-1 text-[10px] text-on-surface-variant">
            {snap.source === 's1' ? 'AI 명암 후보' : '명암 제안'} · 요청 시점 그림 기준 · 광원 {angleLabel(snap.angle)} · 바뀌는 칸 {overlay.changed}칸
            {sizeChanged ? ' · 캔버스 크기가 바뀌어 다시 받아야 합니다' : ''}
          </p>
        </div>
      )}
    </div>
  )
}
