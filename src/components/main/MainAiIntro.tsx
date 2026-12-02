import type { AiTool } from '../../type/editor'
import { SectionHeader } from './MainShared'
import type { useEmailGate } from '../../hooks/useEmailGate'

/** (12-02) 메인 'AI 도우미' 소개 줄 — 기능 4개 카드, 누르면 에디터가 그 기능의 AI 패널을 연 채로 열림(?ai=) */
const CARDS: { tool: AiTool; title: string; desc: string; src: string; alt: string }[] = [
  { tool: 'palette', title: '색 추천', desc: '지금 그림이나 태그·설명으로 어울리는 팔레트를 받아요.',
    src: '/main-ai/ai_color.gif', alt: '흑백 방이 추천 팔레트 순서대로 칠해지는 그림' },
  { tool: 'shade', title: '명암 제안', desc: '빛 방향을 고르면 명암을 새 레이어로 얹어 줘요.',
    src: '/main-ai/ai_shade.gif', alt: '해가 옮겨 가며 투구의 명암이 바뀌는 그림' },
  { tool: 'inbetween', title: '중간 동작', desc: '두 프레임 사이 한 장을 AI가 초안으로 그려요.',
    src: '/main-ai/ai_inbetween.gif', alt: '자던 고양이가 일어나 앉고 가운데 자세가 채워지는 그림' },
  { tool: 'animCheck', title: '일관성 검사', desc: '애니메이션에서 색이 튀는 프레임을 찾아 줘요.',
    src: '/main-ai/ai_check.gif', alt: '도는 금화 중 색이 다른 한 프레임을 돋보기가 찾는 그림' },
]

interface Props {
  onOpen: (tool: AiTool) => void
  /** 이메일 미인증 안내(useEmailGate의 gateProps) */
  gateProps?: ReturnType<typeof useEmailGate>['gateProps']
}

export default function MainAiIntro({ onOpen, gateProps }: Props) {
  return (
    <section aria-label="AI 도우미">
      <SectionHeader eyebrow="AI 도우미" title="그리는 건 직접, 막힐 땐 AI에게" />
      <p className="-mt-2 mb-4 text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>
        에디터 오른쪽 ✦ 버튼에서 바로 써요. AI는 제안만 하고, 넣을지는 작가가 골라요.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {CARDS.map((c) => (
          <button key={c.tool} type="button" {...gateProps} onClick={() => onOpen(c.tool)}
            className="group flex flex-col gap-2.5 p-3 rounded-xl border text-left transition-colors hover:border-primary"
            style={{ borderColor: 'var(--color-outline)', background: 'var(--color-surface)' }}>
            <span className="h-[152px] rounded-lg flex items-center justify-center" style={{ background: 'var(--color-background)' }}>
              <img src={c.src} alt={c.alt} width={144} loading="lazy" className="block h-auto" style={{ imageRendering: 'pixelated' }} />
            </span>
            <span className="text-sm font-bold">{c.title}</span>
            <span className="text-xs leading-relaxed min-h-[36px]" style={{ color: 'var(--color-on-surface-variant)' }}>{c.desc}</span>
            <span className="text-xs font-semibold group-hover:underline" style={{ color: 'var(--color-primary)' }}>써 보기 →</span>
          </button>
        ))}
      </div>
    </section>
  )
}
