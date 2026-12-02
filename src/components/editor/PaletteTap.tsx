import { useEffect, useState } from 'react'
import { paletteApi, type PaletteSummary } from '../../api/paletteApi'
import { useAuthStore } from '../../store/authStore'

interface PaletteTapProps {
    /** 고른 팔레트로 에디터 팔레트를 바꿈(팔레트 가져오기 창의 '교체'와 같은 처리) */
    onApply: (colors: string[], name: string) => void
    /** 전체 목록(팔레트 가져오기 창) 열기 */
    onOpenBrowser: () => void
}

const LIMIT = 6

/**
 * 오른쪽 '팔레트' 탭 — 팔레트 빠르게 바꾸기(12-03, 전엔 머리글만 있는 빈 틀).
 * 내 팔레트(로그인 시)·인기 팔레트를 몇 개씩 보여 주고, 누르면 지금 팔레트를 그것으로 바꿈.
 */
export function PaletteTap({ onApply, onOpenBrowser }: PaletteTapProps) {
    const userId = useAuthStore(s => s.user?.userId)
    const [mine, setMine] = useState<PaletteSummary[] | null>(null)
    const [popular, setPopular] = useState<PaletteSummary[] | null>(null)
    const [failed, setFailed] = useState(false)

    useEffect(() => {
        let alive = true
        setFailed(false)
        paletteApi.search({ sort: 'popular', size: LIMIT })
            .then(r => { if (alive) setPopular(r.data.data.content) })
            .catch(() => { if (alive) { setPopular([]); setFailed(true) } })
        if (userId) {
            paletteApi.search({ authorId: userId, sort: 'recent', size: LIMIT })
                .then(r => { if (alive) setMine(r.data.data.content) })
                .catch(() => { if (alive) setMine([]) })
        } else {
            setMine(null)
        }
        return () => { alive = false }
    }, [userId])

    const section = (title: string, list: PaletteSummary[] | null, empty: string) => (
        <div className="px-3 pt-3">
            <p className="text-xs font-bold mb-2" style={{ color: 'var(--color-on-surface-variant)' }}>{title}</p>
            {list === null ? (
                <div className="space-y-1.5">
                    {[0, 1, 2].map(i => <div key={i} className="h-9 rounded-lg animate-pulse" style={{ background: 'var(--color-surface-container)' }} />)}
                </div>
            ) : list.length === 0 ? (
                <p className="text-xs py-2" style={{ color: 'var(--color-on-surface-variant)' }}>{empty}</p>
            ) : (
                <ul className="space-y-1.5">
                    {list.map(p => (
                        <li key={p.paletteId}>
                            <button type="button" onClick={() => onApply(p.colors, p.name)}
                                title={`'${p.name}' 팔레트로 바꾸기`}
                                className="w-full text-left rounded-lg px-2 py-1.5 hover:bg-surface-container transition-colors"
                                style={{ border: '1px solid var(--color-outline)' }}>
                                <span className="flex h-3 rounded overflow-hidden mb-1">
                                    {p.colors.slice(0, 16).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
                                </span>
                                <span className="flex items-center justify-between gap-2 text-xs">
                                    <span className="truncate" style={{ color: 'var(--color-on-surface)' }}>{p.name}</span>
                                    <span className="shrink-0" style={{ color: 'var(--color-on-surface-variant)' }}>{p.colorCount}색</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )

    return (
        <div className="flex flex-col flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-3" style={{ background: 'var(--color-surface)' }}>
            <div className="flex items-center justify-between px-4 py-3 border-b flex-shrink-0" style={{ borderColor: 'var(--color-outline)' }}>
                <span className="text-xs font-bold tracking-wider text-on-surface-variant">팔레트 바꾸기</span>
                <button type="button" onClick={onOpenBrowser} title="팔레트 더 찾아보기"
                    className="flex items-center gap-1 px-2 py-1 rounded text-xs hover:bg-surface-container transition-colors text-on-surface-variant">
                    <span className="material-symbols-outlined text-sm">travel_explore</span>
                    더 보기
                </button>
            </div>
            {userId && section('내 팔레트', mine, '저장한 팔레트가 없어요. 아래 저장 버튼으로 지금 팔레트를 남길 수 있어요.')}
            {section('인기 팔레트', popular, failed ? '팔레트를 불러오지 못했어요.' : '아직 팔레트가 없어요.')}
        </div>
    )
}
