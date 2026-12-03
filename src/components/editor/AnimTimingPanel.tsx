import { useRef, useState } from 'react'
import type { CanvasState } from '../../type/editor'
import { renderFrames } from '../../lib/editorExport'
import { checkTiming, MIN_FRAMES, type Step } from '../../lib/animTiming'
import { toast } from '../../store/toastStore'
import { AiCard, AiIntro, AiLabel, AiPrimary } from './ai/AiUi'

interface Props {
  state: CanvasState
  activeFrameId: string | null
  onSelectFrame: (frameId: string) => void
  /** 거의 같은 두 프레임을 하나로(앞 프레임 길이 += 뒤 프레임 길이, 뒤 프레임 삭제) — 되돌리기 한 번 */
  onMerge: (keepId: string, dropId: string) => boolean
}

interface Result {
  steps: Step[]
  frameIds: string[]
  durations: number[]
  /** 점검한 순간의 상태(프레임 배열은 바뀔 때마다 새 배열 — 그림·순서·길이가 바뀌면 결과를 무효로, 리뷰 #142) */
  frames: CanvasState['frames']
  w: number
  h: number
  /** 프레임 그림 줄에 쓸 작은 그림(점검한 순간) */
  thumbs: string[]
}

/**
 * 에디터 AI 패널 — 타이밍 점검(학습 없는 규칙, lib/animTiming.ts). 속도는 작가가 정하고, 여기선 계산으로 확실한 것만 알려 줌:
 * 구간별 이동·바뀐 칸, 큰 점프(프레임 추가 후보), 거의 같은 프레임(합치고 길게).
 */
export default function AnimTimingPanel({ state, activeFrameId, onSelectFrame, onMerge }: Props) {
  const tags = state.animationTags ?? []
  const [range, setRange] = useState<string>('all')
  const [loading, setLoading] = useState(false)
  const [res, setRes] = useState<Result | null>(null)
  const reqRef = useRef(0)
  const latest = useRef(state)
  latest.current = state
  const stale = !!res && (res.frames !== state.frames || res.w !== state.width || res.h !== state.height)

  const changeRange = (v: string) => {
    reqRef.current++                                     // 진행 중 점검도 버림
    setLoading(false)
    setRange(v)
    setRes(null)
  }

  const run = async () => {
    const tag = tags.find((t) => t.id === range)
    const from = tag ? tag.fromIndex : 0
    const to = tag ? tag.toIndex : state.frames.length - 1
    const frames = state.frames.slice(from, to + 1)
    if (frames.length < MIN_FRAMES) {
      toast.error(`프레임이 ${MIN_FRAMES}장 이상이어야 점검할 수 있습니다.`)
      return
    }
    const id = ++reqRef.current
    setLoading(true)
    try {
      const canvases = await renderFrames({ ...state, frames })
      const images = canvases.map((c) => c.getContext('2d')!.getImageData(0, 0, state.width, state.height))
      const durations = frames.map((f) => (f.duration && f.duration > 0 ? f.duration : 100))
      const steps = checkTiming(images, durations)
      if (id !== reqRef.current) return
      const now = latest.current
      if (now.frames !== state.frames || now.width !== state.width || now.height !== state.height) {
        toast.error('점검하는 동안 그림이 바뀌었습니다. 다시 점검해 주세요.')
        setRes(null)
        return
      }
      setRes({ steps, frameIds: frames.map((f) => f.id), durations, frames: state.frames, w: state.width, h: state.height,
        thumbs: canvases.map((c) => c.toDataURL()) })
    } catch {
      if (id === reqRef.current) toast.error('점검하지 못했습니다.')
    } finally {
      if (id === reqRef.current) setLoading(false)
    }
  }

  const num = (fid: string) => state.frames.findIndex((f) => f.id === fid) + 1
  /** 두 프레임이 같은 애니메이션 태그들에 속하는가(다르면 합치면 태그 범위가 어긋나므로 막음) */
  const sameTags = (a: string, b: string) => {
    const ia = state.frames.findIndex((f) => f.id === a)
    const ib = state.frames.findIndex((f) => f.id === b)
    return tags.every((t) => (t.fromIndex <= ia && ia <= t.toIndex) === (t.fromIndex <= ib && ib <= t.toIndex))
  }

  const merge = (keep: string, drop: string) => {
    if (stale) {
      toast.error('점검한 뒤 그림이 바뀌었습니다. 다시 점검해 주세요.')
      return
    }
    if (!sameTags(keep, drop)) {
      toast.error('두 프레임이 서로 다른 애니메이션 태그에 걸쳐 있어 합칠 수 없습니다.')
      return
    }
    if (onMerge(keep, drop)) {
      toast.success('합쳤습니다. 되돌리기(Ctrl+Z)로 되돌릴 수 있어요.')
      setRes(null)                                       // 프레임이 바뀌었으니 다시 점검
    }
  }

  const avgFps = res ? Math.round(1000 / (res.durations.reduce((s, d) => s + d, 0) / res.durations.length)) : 0
  const jumps = res?.steps.filter((s) => s.jump) ?? []
  const sames = res?.steps.filter((s) => s.same && !s.wrap) ?? []
  const issueCount = jumps.length + sames.length
  /** 프레임 i와 i+1 사이 표시(그림 줄) */
  const markAfter = (i: number) => {
    const st = res?.steps.find((s) => s.from === i && !s.wrap)
    return st?.jump ? 'jump' : st?.same ? 'same' : null
  }
  const thumbSide = 44

  return (
    <div className="space-y-4">
      <AiIntro title="타이밍 점검" desc="움직임이 크게 튀거나 거의 같은 프레임을 찾아요." />
      <AiCard>
        {tags.length > 0 && (
          <>
            <AiLabel htmlFor="timing-range">점검할 범위</AiLabel>
            <select id="timing-range" value={range} onChange={(e) => changeRange(e.target.value)}
              className="w-full h-9 text-xs px-2 rounded-lg border bg-surface border-outline text-on-surface">
              <option value="all">전체 프레임</option>
              {tags.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.fromIndex + 1}~{t.toIndex + 1}번)</option>)}
            </select>
          </>
        )}
        <AiPrimary onClick={run} disabled={loading}>{loading ? '점검 중…' : '점검하기'}</AiPrimary>
      </AiCard>

      {res && stale && (
        <p className="text-xs text-on-surface-variant" role="status">그림이 바뀌었어요. 다시 점검해 주세요.</p>
      )}

      {res && !stale && (
        <div className="space-y-3" role="status">
          {/* 요약 */}
          <div className={`flex items-center gap-2 p-3 rounded-xl border ${issueCount ? 'border-warning/50 bg-warning/10' : 'border-success/50 bg-success/10'}`}>
            <span className={`material-symbols-outlined text-xl ${issueCount ? 'text-warning' : 'text-success'}`} aria-hidden="true">
              {issueCount ? 'priority_high' : 'check_circle'}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-on-surface">{issueCount ? `살펴볼 곳 ${issueCount}곳` : '고칠 곳이 없어요'}</div>
              <div className="text-[11px] text-on-surface-variant">{res.frameIds.length}프레임 · 평균 {avgFps} FPS</div>
            </div>
          </div>

          {/* 프레임 그림 줄 — 사이에 ⚡ 크게 튐 / = 거의 같음 */}
          <div className="rounded-xl border border-outline bg-surface-container-low p-2">
            <div className="flex items-center overflow-x-auto pb-1" style={{ scrollbarWidth: 'thin' }}>
              {res.frameIds.map((fid, i) => {
                const mark = markAfter(i)
                return (
                  <div key={fid} className="flex items-center shrink-0">
                    <button type="button" onClick={() => onSelectFrame(fid)} title={`${num(fid)}번 프레임 보기`}
                      className={`flex flex-col items-center gap-0.5 rounded-md p-0.5 ${fid === activeFrameId ? 'ring-2 ring-primary' : ''}`}>
                      <img src={res.thumbs[i]} alt={`${num(fid)}번 프레임`} className="checkerboard rounded"
                        style={{ width: thumbSide, height: thumbSide, objectFit: 'contain', imageRendering: 'pixelated' }} />
                      <span className="text-[10px] text-on-surface-variant tabular-nums">{num(fid)}</span>
                    </button>
                    {i < res.frameIds.length - 1 && (
                      <span className={`w-5 text-center text-sm font-bold ${mark === 'jump' ? 'text-warning' : mark === 'same' ? 'text-primary' : 'text-outline'}`}
                        title={mark === 'jump' ? '크게 튐' : mark === 'same' ? '거의 같음' : ''} aria-hidden="true">
                        {mark === 'jump' ? '⚡' : mark === 'same' ? '=' : '·'}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="mt-1 flex gap-3 text-[10px] text-on-surface-variant">
              <span><b className="text-warning">⚡</b> 크게 튐</span><span><b className="text-primary">=</b> 거의 같음</span>
            </div>
          </div>

          {/* 살펴볼 곳 */}
          {jumps.map((s) => {
            const a = res.frameIds[s.from], b = res.frameIds[s.to]
            return (
              <div key={`j${s.from}`} className="p-3 rounded-xl border border-outline space-y-2">
                <div className="flex items-start gap-2">
                  <span className="text-warning text-base leading-none" aria-hidden="true">⚡</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-on-surface">
                      {s.wrap ? `마지막 → 첫 프레임: 반복될 때 크게 튀어요` : `${num(a)} → ${num(b)}번: 움직임이 커요`}
                    </div>
                    <div className="text-[11px] text-on-surface-variant">사이에 한 장을 넣으면 부드러워져요.</div>
                  </div>
                </div>
                <button type="button" onClick={() => onSelectFrame(b)}
                  className="h-8 px-3 rounded-lg border border-outline text-xs text-on-surface hover:bg-surface-container">{num(b)}번 보기</button>
              </div>
            )
          })}

          {sames.map((s) => {
            const a = res.frameIds[s.from], b = res.frameIds[s.to]
            return (
              <div key={`s${s.from}`} className="p-3 rounded-xl border border-outline space-y-2">
                <div className="flex items-start gap-2">
                  <span className="text-primary text-base font-bold leading-none" aria-hidden="true">=</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-on-surface">{num(a)}·{num(b)}번: 거의 같아요</div>
                    <div className="text-[11px] text-on-surface-variant">하나로 합쳐도 똑같이 움직여요(길이는 더해져요).</div>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => onSelectFrame(b)}
                    className="h-8 px-3 rounded-lg border border-outline text-xs text-on-surface hover:bg-surface-container">보기</button>
                  <button type="button" onClick={() => merge(a, b)}
                    className="h-8 px-3 rounded-lg bg-primary text-white text-xs font-bold hover:opacity-90">하나로 합치기</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
