import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { paletteApi, type PaletteSummary } from '../api/paletteApi'
import { challengeApi, type Challenge } from '../api/challengeApi'
import { canvasApi, type CanvasSnapshot } from '../api/canvasApi'
import { getRemaining } from '../lib/challengeWeek'
import { PaletteStrip } from '../components/palette/PaletteCard'
import { CanvasThumb } from '../components/main/MainRightRail'

/**
 * 커뮤니티 허브 — 게시판형이 아니라 함께 만들고 나누는 공간. 팔레트·주간 챌린지·공동 캔버스
 * (12-02) 카드마다 실제 내용 미리보기(메인에서 쓰는 API 그대로: 인기 팔레트 3개·이번 주 챌린지·공동 캔버스 판).
 * 불러오는 중엔 자리 표시, 실패하면 설명만 남김(카드 자체는 항상 눌러서 들어갈 수 있음).
 */
type Load<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: 'fail' }

const muted = { color: 'var(--color-on-surface-variant)' }
const skeleton = (h: string) => <div className={`${h} rounded-lg animate-pulse`} style={{ background: 'var(--color-surface-container-high)' }} />

function HubCard({ to, icon, title, desc, children }: { to: string; icon: string; title: string; desc: string; children: ReactNode }) {
  return (
    <Link to={to} className="group flex flex-col rounded-2xl border p-5 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:border-primary"
      style={{ background: 'var(--color-surface-container)', borderColor: 'var(--color-outline)' }}>
      <span className="material-symbols-outlined text-3xl" style={{ color: 'var(--color-primary)' }} aria-hidden="true">{icon}</span>
      <h2 className="font-bold mt-3">{title}</h2>
      <p className="text-sm mt-1.5 leading-relaxed" style={muted}>{desc}</p>
      <div className="mt-5 flex-1">{children}</div>
      <span className="mt-4 text-sm font-semibold group-hover:underline" style={{ color: 'var(--color-primary)' }}>바로 가기 →</span>
    </Link>
  )
}

export default function CommunityPage() {
  const [palettes, setPalettes] = useState<Load<PaletteSummary[]>>({ state: 'loading' })
  const [challenge, setChallenge] = useState<Load<Challenge | null>>({ state: 'loading' })
  const [canvas, setCanvas] = useState<Load<CanvasSnapshot>>({ state: 'loading' })

  useEffect(() => {
    let alive = true
    paletteApi.search({ sort: 'popular', size: 3 })
      .then(r => alive && setPalettes({ state: 'ok', data: r.data.data.content }))
      .catch(() => alive && setPalettes({ state: 'fail' }))
    challengeApi.getCurrent()
      .then(r => alive && setChallenge({ state: 'ok', data: r.data.data }))
      .catch(() => alive && setChallenge({ state: 'fail' }))
    canvasApi.getSnapshot()
      .then(r => alive && setCanvas({ state: 'ok', data: r.data.data }))
      .catch(() => alive && setCanvas({ state: 'fail' }))
    return () => { alive = false }
  }, [])

  const left = challenge.state === 'ok' && challenge.data ? getRemaining(new Date(challenge.data.endsAt)) : null

  return (
    <div className="min-h-screen" style={{ background: 'var(--color-background)', color: 'var(--color-on-surface)' }}>
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-2xl font-bold">커뮤니티</h1>
        <p className="text-sm mt-1 mb-8" style={muted}>픽셀 아티스트들과 함께 만들고 나누는 공간</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <HubCard to="/community/palettes" icon="palette" title="팔레트"
            desc="색 조합을 공유하고, 마음에 드는 팔레트를 받아 에디터에서 바로 써 보세요.">
            {palettes.state === 'loading' ? (
              <div className="space-y-3">{skeleton('h-9')}{skeleton('h-9')}{skeleton('h-9')}</div>
            ) : palettes.state === 'ok' && palettes.data.length > 0 ? (
              <ul className="space-y-3" aria-label="인기 팔레트">
                {palettes.data.map(p => (
                  <li key={p.paletteId}>
                    <PaletteStrip colors={p.colors} height={22} />
                    <p className="text-xs mt-1 flex justify-between gap-2"><span className="truncate">{p.name}</span><span style={muted}>♥ {p.likeCount}</span></p>
                  </li>
                ))}
              </ul>
            ) : palettes.state === 'ok' ? <p className="text-xs" style={muted}>아직 팔레트가 없어요. 첫 팔레트를 올려 보세요.</p> : null}
          </HubCard>

          <HubCard to="/community/challenge" icon="emoji_events" title="주간 챌린지"
            desc="매주 새 주제로 그리고, 좋아요를 가장 많이 받은 작품을 뽑아요. 연습 주제 뽑기도 있어요.">
            {challenge.state === 'loading' ? (
              <div className="space-y-3">{skeleton('h-6 w-1/3')}{skeleton('h-10')}{skeleton('h-5 w-2/3')}</div>
            ) : challenge.state === 'ok' && challenge.data ? (
              <div className="rounded-xl p-4" style={{ background: 'var(--color-surface-container-high)' }}>
                <p className="text-xs font-bold" style={{ color: 'var(--color-warning)' }}>이번 주 주제</p>
                <p className="text-xl font-bold mt-1">{challenge.data.topic}</p>
                {challenge.data.description && <p className="text-xs mt-1 leading-relaxed" style={muted}>{challenge.data.description}</p>}
                <p className="text-xs mt-3" style={muted}>
                  {left && `마감까지 ${left.days}일 ${left.hours}시간`} · 참가작 {challenge.data.entryCount}개
                </p>
              </div>
            ) : challenge.state === 'ok' ? <p className="text-xs" style={muted}>이번 주 챌린지를 준비하고 있어요.</p> : null}
          </HubCard>

          <HubCard to="/community/canvas" icon="grid_on" title="공동 픽셀 캔버스"
            desc="모두가 한 칸씩 찍어 함께 완성하는 큰 캔버스.">
            {canvas.state === 'loading' ? skeleton('aspect-square') : canvas.state === 'ok' ? (
              <div className="rounded-xl overflow-hidden border" style={{ borderColor: 'var(--color-outline)' }}>
                <CanvasThumb snap={canvas.data} />
              </div>
            ) : null}
          </HubCard>
        </div>
      </div>
    </div>
  )
}
