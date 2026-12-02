import { useEffect, useRef, useState } from 'react'
import type { CanvasState } from '../../type/editor'
import { aiApi } from '../../api/aiApi'
import { renderFrames } from '../../lib/editorExport'
import { toast } from '../../store/toastStore'
import { getErrorMessage, getErrorStatus } from '../../lib/errorUtils'
import { AiBigView, AiCandPicker, AiCard, AiIntro, AiLabel, AiNotes, AiPrimary, AiProgress, AiResultHead, AiSecondary, AiZoomButton } from './ai/AiUi'

interface Props {
  state: CanvasState
  activeFrameId: string | null
  /** afterId 뒤에 레이어 하나짜리 프레임들을 순서대로 넣고 넣은 장수를 돌려줌(되돌리기 한 번) */
  onInsert: (afterId: string, items: { pixelData: string; name: string }[]) => number
}

interface Candidate {
  image: string // PNG base64
  model: string
  elapsedMs: number
}

const MAX_SIDE = 124 // 학습 데이터 상한(백엔드·ml과 같음)
const MAX_CANDIDATES = 4
const POLL_MS = 2000
const POLL_FAILS = 5 // 상태 묻기가 연달아 이만큼 실패하면 멈춤(작업은 남겨 두고 다음에 누르면 이어서 물음)
// (12-01 밤) 후보 = v9 저장점 3개(서버가 후보 번호 % 3으로 고름). 한 장이면 쓸 만함 77%, 셋 중 하나라도 100%(ml reports/19e)
const MODEL_LABEL: Record<string, string> = {
  v9_14000: '움직임 지도 A', v9_10000: '움직임 지도 B', v9_6000: '움직임 지도 C', v8_14000: '뼈대 조건', v7_12000: '기본',
  // (12-02) 작업기 PP_INB_GEMINI=1이면 큰 상용 이미지 모델(ml serve/gemini_inb.py) — p1 = 통째 이동용 지시문, p2 = 제자리 동작용
  gemini_p1: 'AI 초안(큰 모델)', gemini_p2: 'AI 초안(큰 모델)',
}
const AUTO_COUNT = 3 // [후보 3개 한 번에] — 하나 끝나면 다음을 자동으로(사용자당 진행 1개라 차례로)

/**
 * 에디터 AI 패널 — 가운데 프레임 만들기(자체 생성 모델).
 * 앞·뒤 키프레임을 고르고 [가운데 프레임 만들기] → 작업 번호를 받아 2초마다 상태를 물음(1~2분) →
 * 후보가 쌓임(누를 때마다 하나, 최대 4개, 모델은 v9·v8·v7 차례) → 하나 골라 [프레임으로 넣기](앞 프레임 바로 뒤).
 * 넣은 뒤 작가가 고쳐 쓰는 '제안'. 앞·뒤를 바꾸면 후보는 비움(다른 두 장의 결과라서).
 */
export default function InbetweenPanel({ state, activeFrameId, onInsert }: Props) {
  const idx = Math.max(0, state.frames.findIndex((f) => f.id === activeFrameId))
  const [aIdx, setAIdx] = useState(idx)
  const [cIdx, setCIdx] = useState(Math.min(state.frames.length - 1, idx + 1))
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ status: 'sending' | 'queued' | 'running'; ahead: number; since: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [cands, setCands] = useState<Candidate[]>([])
  const [pick, setPick] = useState(0)
  const [pairIds, setPairIds] = useState<[string, string] | null>(null)
  const genRef = useRef(0) // 앞·뒤를 바꾸거나 패널이 사라지면 늘려서 진행 중 결과를 버림
  const viewRef = useRef<HTMLCanvasElement>(null)
  const sideRef = useRef<{ a: HTMLCanvasElement; c: HTMLCanvasElement } | null>(null)
  // 만들어 둔 작업(상태 묻기가 끊겨도 같은 작업을 다시 물을 수 있게 — 진행 중 1개 제한(429) 때문에 새로 만들면 막힘)
  const pendingRef = useRef<{ jobId: string; aId: string; cId: string; a: HTMLCanvasElement; c: HTMLCanvasElement } | null>(null)

  // 지금 프레임이 바뀌면 앞 = 지금, 뒤 = 다음으로 맞춤(만드는 중이면 그대로)
  useEffect(() => {
    if (busy) return
    setAIdx(idx)
    setCIdx(Math.min(state.frames.length - 1, idx + 1))
  }, [idx, state.frames.length]) // busy는 일부러 뺌(끝날 때 다시 맞추면 고른 앞·뒤가 바뀜)

  // 고른 앞·뒤가 후보를 만든 두 장과 다르면 후보를 비움
  const fa = state.frames[aIdx]
  const fc = state.frames[cIdx]
  useEffect(() => {
    if (!busy && pairIds && (pairIds[0] !== fa?.id || pairIds[1] !== fc?.id)) {
      setCands([])
      autoRef.current = 0
      setPairIds(null)
    }
  }, [fa?.id, fc?.id, pairIds, busy])

  useEffect(() => () => { genRef.current++ }, []) // 사라지면 기다리던 결과 버림
  const autoRef = useRef(0) // [후보 3개 한 번에]에서 남은 자동 생성 수(실패·취소하면 0)
  const [autoTotal, setAutoTotal] = useState(0)

  // 진행 중 경과 시간 표시
  useEffect(() => {
    if (!progress) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [progress])

  const tooBig = state.width > MAX_SIDE || state.height > MAX_SIDE

  const run = async () => {
    if (!fa || !fc || aIdx === cIdx) {
      toast.error('서로 다른 앞·뒤 프레임을 골라 주세요.')
      return
    }
    const gen = ++genRef.current
    const alive = () => gen === genRef.current
    const samePair = pairIds?.[0] === fa.id && pairIds?.[1] === fc.id
    const prev = samePair ? cands : []
    setBusy(true)
    setProgress({ status: 'sending', ahead: 0, since: Date.now() })
    setNow(Date.now())
    try {
      let pend = pendingRef.current
      if (!pend || pend.aId !== fa.id || pend.cId !== fc.id) {
        const [a, c] = await renderFrames({ ...state, frames: [fa, fc] })
        if (!alive()) return // 그리는 동안 패널이 닫힘 — 작업을 만들지 않음(만들면 진행 중 1개 제한에 걸림)
        const b64 = (cv: HTMLCanvasElement) => cv.toDataURL('image/png').split(',')[1]
        const created = await aiApi.createInbetweenJob({ imageA: b64(a), imageC: b64(c), candidate: prev.length })
        pend = { jobId: created.data.data.jobId, aId: fa.id, cId: fc.id, a, c }
        pendingRef.current = pend
        if (!alive()) return
      }
      const { jobId, a, c } = pend
      let fails = 0
      for (;;) {
        await new Promise((r) => setTimeout(r, POLL_MS))
        if (!alive()) return
        let j
        try {
          j = (await aiApi.getInbetweenJob(jobId)).data.data
          fails = 0
        } catch (e) {
          if (getErrorStatus(e) === 404) { // 작업이 사라짐(서버 재시작·보관 시간 지남) — 다음에 새로 만듦
            pendingRef.current = null
            throw e
          }
          if (++fails >= POLL_FAILS) throw e // 작업은 남겨 둠 → 다시 누르면 같은 작업을 이어서 물음
          continue
        }
        if (!alive()) return
        if (j.status === 'queued' || j.status === 'running') {
          const st = j.status
          setProgress((p) => ({ status: st, ahead: j.ahead ?? 0, since: p?.since ?? Date.now() }))
          continue
        }
        pendingRef.current = null // 끝남(성공·실패) — 다음은 새 작업
        if (j.status === 'done' && j.image) {
          // 만드는 동안 앞·뒤 고르기는 잠겨 있으니 이 결과는 지금 고른 두 장의 것
          sideRef.current = { a, c }
          const next = [...prev, { image: j.image, model: j.model ?? '', elapsedMs: j.elapsedMs ?? 0 }].slice(-MAX_CANDIDATES)
          setPairIds([fa.id, fc.id])
          setCands(next)
          setPick(next.length - 1)
        } else {
          autoRef.current = 0
          toast.error('가운데 프레임을 만들지 못했습니다. 다시 시도해 주세요.')
        }
        break
      }
    } catch (e) {
      autoRef.current = 0
      if (alive()) toast.error(getErrorMessage(e, '가운데 프레임을 만들지 못했습니다.'))
    } finally {
      if (alive()) {
        setBusy(false)
        setProgress(null)
      }
    }
  }

  // [후보 3개 한 번에] — 한 후보가 끝나 busy가 풀리고 후보가 늘면 다음 후보를 만듦(run은 그 렌더의 최신 후보 목록을 봄)
  useEffect(() => {
    if (busy || autoRef.current <= 0) return
    autoRef.current--
    void run()
  }, [busy, cands]) // eslint-disable-line react-hooks/exhaustive-deps

  const runMany = () => {
    autoRef.current = AUTO_COUNT - 1
    setAutoTotal(AUTO_COUNT)
    void run()
  }

  // (12-02) 고른 후보 그림을 한 번만 불러 둠(패널 미리보기·크게 보기가 같이 씀)
  const [candImg, setCandImg] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    const cand = cands[pick]
    if (!cand) { setCandImg(null); return }
    let live = true
    const im = new Image()
    im.onload = () => { if (live) setCandImg(im) }
    im.src = `data:image/png;base64,${cand.image}`
    return () => { live = false }
  }, [cands, pick])

  /** 앞 | 후보 | 뒤를 한 캔버스에(칸이 뭉개지지 않게 정수 배율) */
  const drawStrip = (cv: HTMLCanvasElement | null, maxW: number, maxH: number) => {
    const side = sideRef.current
    if (!cv || !side || !candImg) return
    const { width: w, height: h } = side.a
    const scale = Math.max(1, Math.floor(Math.min(maxW / (w * 3 + 4), maxH / h)))
    const gap = Math.max(4, scale * 2)
    cv.width = w * scale * 3 + gap * 2
    cv.height = h * scale
    const ctx = cv.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.globalAlpha = 0.55
    ctx.drawImage(side.a, 0, 0, w * scale, h * scale)
    ctx.drawImage(side.c, (w * scale + gap) * 2, 0, w * scale, h * scale)
    ctx.globalAlpha = 1
    ctx.drawImage(candImg, w * scale + gap, 0, w * scale, h * scale)
  }
  /** 한 장만 크게(재생용) */
  const drawOne = (cv: HTMLCanvasElement | null, src: CanvasImageSource | null, w: number, h: number, maxW: number, maxH: number) => {
    if (!cv || !src) return
    const scale = Math.max(1, Math.floor(Math.min(maxW / w, maxH / h)))
    cv.width = w * scale
    cv.height = h * scale
    const ctx = cv.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.drawImage(src, 0, 0, w * scale, h * scale)
  }

  useEffect(() => { drawStrip(viewRef.current, 320, 200) }, [candImg]) // eslint-disable-line react-hooks/exhaustive-deps

  // 크게 보기 — 나란히 보기 / 앞 → 후보 → 뒤 → 후보 반복 재생
  const [bigOpen, setBigOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(300)
  const [tick, setTick] = useState(0)
  const bigRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!bigOpen || !playing) return
    const t = setInterval(() => setTick((x) => x + 1), speed)
    return () => clearInterval(t)
  }, [bigOpen, playing, speed])
  useEffect(() => {
    if (!bigOpen) return
    const side = sideRef.current
    if (!playing) { drawStrip(bigRef.current, 860, 520); return }
    if (!side) return
    const seq = [side.a, candImg, side.c, candImg]
    drawOne(bigRef.current, seq[tick % 4], side.a.width, side.a.height, 760, 520)
  }, [bigOpen, playing, tick, candImg]) // eslint-disable-line react-hooks/exhaustive-deps

  const insert = () => {
    const cand = cands[pick]
    if (!cand || !pairIds) return
    if (!state.frames.some((f) => f.id === pairIds[0])) {
      toast.error('앞 프레임이 지워져 넣을 수 없습니다. 다시 만들어 주세요.')
      return
    }
    const n = onInsert(pairIds[0], [{ pixelData: `data:image/png;base64,${cand.image}`, name: '가운데 프레임(AI 제안)' }])
    if (n) {
      toast.success('앞 프레임 바로 뒤에 넣었습니다. 고쳐서 쓰세요.')
      setBigOpen(false)
    }
  }

  const frameOpts = state.frames.map((_, i) => <option key={i} value={i}>프레임 {i + 1}</option>)
  const sec = progress ? Math.max(0, Math.round((now - progress.since) / 1000)) : 0
  const hasCands = cands.length > 0 && pairIds?.[0] === fa?.id && pairIds?.[1] === fc?.id
  const blocked = state.frames.length < 2 ? '프레임이 2장 이상 있어야 만들 수 있어요'
    : tooBig ? `캔버스 긴 변 ${MAX_SIDE}칸 이하만 만들 수 있어요` : ''
  const modelText = cands[pick] ? `${MODEL_LABEL[cands[pick].model] ?? cands[pick].model} · ${Math.round(cands[pick].elapsedMs / 1000)}초` : ''
  const select = 'flex-1 h-9 px-2 rounded-lg border border-outline bg-surface text-xs text-on-surface'

  return (
    <div className="space-y-4">
      <AiIntro title="중간 동작 제안" desc="고른 두 프레임 사이에 들어갈 한 장을 AI가 그려요. 작가가 손볼 초안으로 쓰세요." />
      <AiCard>
        <AiLabel>사이를 채울 두 프레임</AiLabel>
        <div className="flex items-center gap-2">
          <select value={aIdx} onChange={(e) => setAIdx(Number(e.target.value))} aria-label="앞 프레임" disabled={busy} className={select}>{frameOpts}</select>
          <span className="text-on-surface-variant text-xs" aria-hidden="true">→ ? →</span>
          <select value={cIdx} onChange={(e) => setCIdx(Number(e.target.value))} aria-label="뒤 프레임" disabled={busy} className={select}>{frameOpts}</select>
        </div>
        {blocked && <p className="text-[11px] text-warning">{blocked}</p>}
      </AiCard>
      <div className="space-y-1.5">
        <AiPrimary onClick={runMany} disabled={busy || !!blocked}>
          {busy ? `만드는 중…${autoTotal > 0 ? ` (${Math.min(autoTotal, autoTotal - autoRef.current)}/${autoTotal})` : ''}` : `후보 ${AUTO_COUNT}개 만들기`}
        </AiPrimary>
        {!busy && !blocked && (
          <AiSecondary onClick={() => { autoRef.current = 0; setAutoTotal(0); void run() }}>
            {hasCands ? '후보 하나 더' : '하나만 만들기'}
          </AiSecondary>
        )}
      </div>
      {progress && (
        <AiProgress sec={sec} pct={(sec / 120) * 100}
          text={progress.status === 'sending' ? '보내는 중…'
            : progress.status === 'queued' ? `차례를 기다리는 중 · 앞에 ${progress.ahead}개` : `그리는 중${autoTotal > 0 ? ` · 후보 ${Math.min(autoTotal, autoTotal - autoRef.current)}/${autoTotal}` : ''}`} />
      )}

      {hasCands && (
        <div className="space-y-2">
          <AiResultHead right={<AiCandPicker count={cands.length} pick={pick} onPick={setPick} />}>후보</AiResultHead>
          <div className="relative rounded-xl bg-white p-3 pt-10 flex justify-center">
            <canvas ref={viewRef} className="max-w-full" style={{ imageRendering: 'pixelated' }} aria-label={`앞 · 후보 ${pick + 1} · 뒤 미리보기`} role="img" />
            <AiZoomButton onClick={() => { setPlaying(false); setBigOpen(true) }} />
          </div>
          <div className="flex justify-between text-[10px] text-on-surface-variant px-1"><span>앞</span><span>후보 {pick + 1}</span><span>뒤</span></div>
          <p className="text-[11px] text-on-surface-variant">{modelText}{cands.length >= MAX_CANDIDATES && ' · 후보는 최근 4개까지 보여요'}</p>
          <AiPrimary onClick={insert} disabled={busy}>두 프레임 사이에 넣기</AiPrimary>
        </div>
      )}

      <AiNotes>
        <p>작은 동작(모양 변화·눈 깜빡임)에 잘 맞고, 팔·꼬리를 크게 돌리는 동작은 어색할 수 있어요.</p>
        <p>후보마다 결과가 꽤 달라서 여러 개 중 고르는 게 좋아요. 한 장에 1~2분, 캔버스 긴 변 {MAX_SIDE}칸까지.</p>
        <p>넣은 프레임은 '가운데 프레임(AI 제안)' 이름으로 앞 프레임 바로 뒤에 들어가요.</p>
      </AiNotes>

      <AiBigView open={bigOpen} onClose={() => setBigOpen(false)} title={`중간 동작 · 후보 ${pick + 1} / ${cands.length}`}
        side={(<>
          <AiLabel>후보 고르기</AiLabel>
          {cands.map((cd, i) => (
            <button key={i} type="button" aria-pressed={i === pick} onClick={() => setPick(i)}
              className={`flex items-center gap-2 p-2 rounded-xl border text-left text-xs ${i === pick ? 'border-primary bg-primary/20 text-on-surface' : 'border-outline text-on-surface-variant hover:bg-surface-container'}`}>
              <span className="bg-white rounded-md p-1 flex"><img src={`data:image/png;base64,${cd.image}`} alt="" className="w-10 h-10 object-contain" style={{ imageRendering: 'pixelated' }} /></span>
              후보 {i + 1} · {MODEL_LABEL[cd.model] ?? cd.model}
            </button>
          ))}
          <div className="flex-1" />
          <AiPrimary onClick={insert} disabled={busy}>이 후보를 사이에 넣기</AiPrimary>
        </>)}>
        <div className="rounded-xl bg-white p-4"><canvas ref={bigRef} style={{ imageRendering: 'pixelated' }} aria-label="크게 보기" role="img" /></div>
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          <button type="button" onClick={() => { setTick(0); setPlaying((p) => !p) }}
            className="h-10 px-4 rounded-xl bg-primary text-white font-bold">{playing ? '■ 나란히 보기' : '▶ 앞 → 후보 → 뒤 재생'}</button>
          <span className="text-on-surface-variant ml-2">속도</span>
          {[{ ms: 600, label: '느리게' }, { ms: 300, label: '보통' }, { ms: 150, label: '빠르게' }].map((o) => (
            <button key={o.ms} type="button" aria-pressed={speed === o.ms} onClick={() => setSpeed(o.ms)}
              className={`h-8 px-3 rounded-lg border ${speed === o.ms ? 'border-primary bg-primary/20 text-on-surface' : 'border-outline text-on-surface-variant'}`}>{o.label}</button>
          ))}
        </div>
      </AiBigView>
    </div>
  )
}
