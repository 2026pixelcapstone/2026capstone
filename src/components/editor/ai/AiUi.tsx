import { useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useFocusTrap } from '../../../hooks/useFocusTrap'

/**
 * (12-02) 에디터 AI 도우미 공통 부품 — 모든 AI 기능을 같은 순서로:
 * 소개(이름·한 줄 설명) → 설정 카드 → 큰 실행 버튼 → 진행 줄 → 결과(후보·미리보기·크게 보기) → 적용 버튼 → 알아 두기(접힘).
 * 시안: claude.ai 아티팩트 '에디터 AI 패널 시안'.
 */

export function AiIntro({ title, desc }: { title: string; desc: ReactNode }) {
  return (
    <div>
      <div className="text-base font-bold text-on-surface">{title}</div>
      <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">{desc}</p>
    </div>
  )
}

/** 설정을 묶는 카드 */
export function AiCard({ children }: { children: ReactNode }) {
  return <div className="p-3 rounded-xl bg-surface-container-low border border-outline space-y-2.5">{children}</div>
}

export function AiLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return htmlFor
    ? <label htmlFor={htmlFor} className="block text-[11px] text-on-surface-variant">{children}</label>
    : <div className="text-[11px] text-on-surface-variant">{children}</div>
}

/** 여럿 중 하나 고르기(방식·빛 방향·입력 방식) */
export function AiSeg<T extends string | number>({ options, value, onChange, disabled, label, tall }: {
  options: { id: T; label: string; sub?: string }[]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
  label: string
  tall?: boolean
}) {
  return (
    <div className="flex gap-1.5" role="group" aria-label={label}>
      {options.map((o) => {
        const on = o.id === value
        return (
          <button key={String(o.id)} type="button" aria-pressed={on} disabled={disabled} onClick={() => onChange(o.id)}
            className={`flex-1 ${tall ? 'h-12' : 'h-9'} rounded-lg border text-xs flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-50 ${on
              ? 'border-primary bg-primary/20 text-on-surface font-bold'
              : 'border-outline text-on-surface-variant hover:bg-surface-container'}`}>
            <span className={tall ? 'text-sm' : ''}>{o.label}</span>
            {o.sub && <span className="text-[10px] font-normal">{o.sub}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** 큰 실행·적용 버튼(기능마다 하나) */
export function AiPrimary({ className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p}
    className={`w-full h-11 rounded-xl bg-primary text-white text-sm font-bold disabled:opacity-50 ${className}`} />
}

/** 보조 버튼 */
export function AiSecondary({ className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p}
    className={`w-full h-9 rounded-xl border border-outline text-xs text-on-surface hover:bg-surface-container disabled:opacity-50 ${className}`} />
}

/** 진행 줄 — 상태 문구 · 경과 초 · 막대(대략) */
export function AiProgress({ text, sec, pct }: { text: string; sec: number; pct: number }) {
  return (
    <div className="px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline" role="status" aria-live="polite">
      <div className="flex justify-between text-xs text-on-surface"><span>{text}</span><span className="text-on-surface-variant">{sec}초</span></div>
      <div className="mt-2 h-1 rounded bg-surface overflow-hidden">
        <div className="h-full bg-primary transition-all" style={{ width: `${Math.max(4, Math.min(95, pct))}%` }} />
      </div>
    </div>
  )
}

/** 결과 머리(이름 + 오른쪽에 후보 버튼 등) */
export function AiResultHead({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="flex items-center justify-between gap-2"><span className="text-[11px] text-on-surface-variant">{children}</span>{right}</div>
}

/** 후보 고르기 버튼 줄 */
export function AiCandPicker({ count, pick, onPick, label = '후보' }: { count: number; pick: number; onPick: (i: number) => void; label?: string }) {
  return (
    <div className="flex gap-1 flex-wrap justify-end" role="radiogroup" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <button key={i} type="button" role="radio" aria-checked={i === pick} onClick={() => onPick(i)}
          className={`h-7 min-w-7 px-2 rounded-md border text-[11px] ${i === pick ? 'border-primary bg-primary/20 text-on-surface font-bold' : 'border-outline text-on-surface-variant hover:bg-surface-container'}`}>
          {i + 1}
        </button>
      ))}
    </div>
  )
}

/** 미리보기 상자 오른쪽 위 [크게 보기] */
export function AiZoomButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="크게 보기"
      className="absolute top-2 right-2 h-7 px-2.5 rounded-lg bg-surface/90 text-on-surface text-[11px] flex items-center gap-1 hover:bg-surface">
      <span className="material-symbols-outlined text-sm" aria-hidden="true">open_in_full</span>크게 보기
    </button>
  )
}

/** 제한·주의는 접어 두기 */
export function AiNotes({ children }: { children: ReactNode }) {
  return (
    <details className="rounded-xl border border-outline px-3 py-2.5 text-on-surface-variant">
      <summary className="text-xs text-on-surface cursor-pointer">알아 두기</summary>
      <div className="mt-2 text-[11px] leading-relaxed space-y-1">{children}</div>
    </details>
  )
}

/** 크게 보기 창 — 가운데(화면 92%까지), ESC·바깥 누르면 닫힘, 포커스는 창 안 */
export function AiBigView({ open, title, onClose, children, side }: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  side?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(open, ref, onClose)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className="w-[min(1120px,96vw)] h-[min(780px,92vh)] rounded-2xl border border-outline bg-background flex flex-col overflow-hidden">
        <div className="h-14 flex-shrink-0 flex items-center justify-between px-5 border-b border-outline">
          <span className="font-bold text-on-surface">{title}</span>
          <button type="button" onClick={onClose} aria-label="크게 보기 닫기"
            className="w-9 h-9 rounded-lg bg-surface-container text-on-surface flex items-center justify-center">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
          </button>
        </div>
        <div className="flex-1 flex min-h-0">
          <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-4 p-4 bg-surface overflow-auto">{children}</div>
          {side && <div className="w-64 flex-shrink-0 border-l border-outline p-4 flex flex-col gap-3 overflow-y-auto">{side}</div>}
        </div>
      </div>
    </div>
  )
}
