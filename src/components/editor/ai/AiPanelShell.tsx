import { useRef, type ReactNode } from 'react'
import type { AiTool } from '../../../type/editor'

/** (12-02) AI 도우미 묶음 — 색 · 명암 · 애니메이션. 상태는 기능 하나(aiTool)로, 묶음은 거기서 정함 */
export type AiGroup = 'color' | 'shade' | 'anim'
export const AI_GROUP_OF: Record<AiTool, AiGroup> = {
  palette: 'color', tagColor: 'color', concept: 'color',
  shade: 'shade',
  inbetween: 'anim', animCheck: 'anim', animTiming: 'anim',
}
const GROUPS: { id: AiGroup; label: string; first: AiTool }[] = [
  { id: 'color', label: '색', first: 'palette' },
  { id: 'shade', label: '명암', first: 'shade' },
  { id: 'anim', label: '애니메이션', first: 'inbetween' },
]
const ANIM_TABS: { id: AiTool; label: string }[] = [
  { id: 'inbetween', label: '중간 동작' },
  { id: 'animCheck', label: '일관성 검사' },
  { id: 'animTiming', label: '타이밍 점검' },
]

interface Props {
  aiTool: AiTool | null
  setAiTool: (t: AiTool | null) => void
  children: ReactNode
}

/**
 * 오른쪽 AI 도우미 패널 틀 — 머리(AI 도우미 · 닫기) + 묶음 탭 + (애니메이션이면) 기능 탭 + 내용.
 * 묶음 탭을 누르면 그 묶음에서 마지막으로 쓴 기능으로(처음이면 첫 기능).
 */
export default function AiPanelShell({ aiTool, setAiTool, children }: Props) {
  const lastRef = useRef<Record<AiGroup, AiTool>>({ color: 'palette', shade: 'shade', anim: 'inbetween' })
  if (aiTool) lastRef.current[AI_GROUP_OF[aiTool]] = aiTool
  const group = aiTool ? AI_GROUP_OF[aiTool] : null

  return (
    <div className="flex flex-col flex-shrink-0 border-l border-outline overflow-hidden transition-all duration-300 ease-in-out bg-background"
      style={{ width: aiTool ? 380 : 0, opacity: aiTool ? 1 : 0 }} aria-hidden={!aiTool}>
      <div className="h-[52px] flex-shrink-0 flex items-center justify-between px-4 border-b border-outline">
        <div className="flex items-center gap-2 font-bold text-sm text-on-surface">
          <span className="material-symbols-outlined text-primary text-lg" aria-hidden="true">auto_awesome</span>
          AI 도우미
        </div>
        <button type="button" onClick={() => setAiTool(null)} aria-label="AI 도우미 닫기"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container">
          <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
        </button>
      </div>
      <div className="px-4 pt-3">
        <div className="flex gap-1 p-1 rounded-xl bg-surface-container" role="tablist" aria-label="AI 기능 묶음">
          {GROUPS.map((g) => (
            <button key={g.id} type="button" role="tab" aria-selected={group === g.id}
              onClick={() => setAiTool(lastRef.current[g.id] ?? g.first)}
              className={`flex-1 h-9 rounded-lg text-xs transition-colors ${group === g.id ? 'bg-primary text-white font-bold' : 'text-on-surface-variant hover:text-on-surface'}`}>
              {g.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">
        {group === 'anim' && (
          <div className="flex gap-4 border-b border-outline" role="tablist" aria-label="애니메이션 기능">
            {ANIM_TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={aiTool === t.id} onClick={() => setAiTool(t.id)}
                className={`pb-2 -mb-px text-xs border-b-2 ${aiTool === t.id ? 'border-primary text-on-surface font-bold' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
