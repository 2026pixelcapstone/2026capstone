import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { authApi } from '../api/authApi'
import NotificationBell from './NotificationBell'
import { toast } from '../store/toastStore'
import { useEmailGate } from '../hooks/useEmailGate'

const NAV_LINKS = [
  { label: '에셋 스토어', to: '/assets',     icon: 'storefront' },
  { label: '에디터',     to: '/editor',     icon: 'brush' },
  { label: '커미션',     to: '/commission', icon: 'handshake' },
  { label: '커뮤니티',   to: '/community',  icon: 'groups' },
]
const GALLERY_LINKS = [
  { label: '자유 갤러리', to: '/gallery/free',      icon: 'photo_library' },
  { label: '전용 갤러리', to: '/gallery/exclusive', icon: 'grid_view' },
]

export default function Navbar() {
  const location = useLocation()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  // 작품 검색 — Enter면 자유 갤러리 검색 결과로(전엔 입력만 되고 아무 동작이 없었음)
  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    setMenuOpen(false)
    navigate(`/gallery/free?q=${encodeURIComponent(q)}`)
  }
  const { isLoggedIn, user, logout } = useAuthStore()
  const { blocked: gateBlocked, message: gateMessage } = useEmailGate()
  const [galleryOpen, setGalleryOpen] = useState(false)
  // 좁은 화면(768px 미만) 메뉴
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { setMenuOpen(false) }, [location.pathname])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const handleLogout = async () => {
    try {
      await authApi.logout()
    } catch {
      // 실패해도 클라이언트 로그아웃은 진행
    } finally {
      // 전체 새로고침으로 메인 이동 — 라우터 이동은 전환(transition)으로 늦게 반영돼, 로그인 필수 화면(마이페이지 등)에서는
      // 로그아웃이 먼저 그려져 /login으로 보내졌음. 새로고침은 메모리에 남은 사용자별 상태도 함께 비움(공용 PC 대비)
      logout()
      window.location.replace('/')
    }
  }

  const isGalleryActive = location.pathname.startsWith('/gallery')

  return (
    <nav className="fixed top-0 w-full z-50 border-b"
      style={{ background: 'color-mix(in srgb, var(--color-surface) 95%, transparent)', backdropFilter: 'blur(20px)', borderColor: 'var(--color-surface-container)' }}>
      <div className="flex justify-between items-center h-20 px-4 md:px-8 max-w-[1440px] mx-auto">

        {/* 로고 */}
        <Link to="/" className="text-2xl md:text-3xl font-bold tracking-tighter hover:opacity-80 transition-opacity"
          style={{ color: 'var(--color-primary)', fontFamily: 'Galmuri11' }}>
          PixelPilot
        </Link>

        {/* 네비게이션 링크 */}
        <div className="hidden md:flex items-center space-x-8 whitespace-nowrap">

          {/* Gallery — 드롭다운 */}
          <div className="relative"
            onMouseEnter={() => setGalleryOpen(true)}
            onMouseLeave={() => setGalleryOpen(false)}>
            <button
              className="flex items-center gap-1 text-base font-semibold tracking-tight transition-colors"
              style={{
                color: isGalleryActive ? 'var(--color-primary)' : 'var(--color-on-surface-variant)',
                borderBottom: isGalleryActive ? '2px solid var(--color-primary)' : '2px solid transparent',
                paddingBottom: 3,
              }}>
              갤러리
              <span className="material-symbols-outlined text-sm" style={{ fontSize: 16 }}>
                {galleryOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {galleryOpen && (
              <div className="absolute top-full left-1/2 -translate-x-1/2 pt-2">
                <div className="rounded-xl border overflow-hidden shadow-xl"
                  style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)', minWidth: 160 }}>
                  <Link to="/gallery/free"
                    onClick={() => setGalleryOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-3 text-sm font-semibold transition-colors hover:bg-surface-container-low"
                    style={{ color: location.pathname === '/gallery/free' ? 'var(--color-primary)' : 'var(--color-on-surface)' }}>
                    <span className="material-symbols-outlined text-base"
                      style={{ color: location.pathname === '/gallery/free' ? 'var(--color-primary)' : 'var(--color-on-surface-variant)' }}>
                      photo_library
                    </span>
                    자유 갤러리
                  </Link>
                  <div className="h-px mx-3" style={{ background: 'var(--color-surface-container-highest)' }} />
                  <Link to="/gallery/exclusive"
                    onClick={() => setGalleryOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-3 text-sm font-semibold transition-colors hover:bg-surface-container-low"
                    style={{ color: location.pathname === '/gallery/exclusive' ? 'var(--color-primary)' : 'var(--color-on-surface)' }}>
                    <span className="material-symbols-outlined text-base"
                      style={{ color: location.pathname === '/gallery/exclusive' ? 'var(--color-primary)' : 'var(--color-on-surface-variant)' }}>
                      grid_view
                    </span>
                    전용 갤러리
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* 나머지 링크 */}
          {NAV_LINKS.map(link => {
            const active = location.pathname.startsWith(link.to)
            // 에디터는 콘텐츠 생성(저장)이 미인증 차단 대상 → 진입 자체를 비활성 + 호버 안내
            if (link.to === '/editor' && gateBlocked) {
              return (
                <button key={link.to} type="button" aria-disabled="true" title={gateMessage}
                  onClick={() => toast.error(gateMessage)}
                  className="flex items-center gap-1 p-0 bg-transparent text-base font-semibold tracking-tight cursor-not-allowed select-none"
                  style={{ color: 'var(--color-outline-strong)', borderBottom: '2px solid transparent', paddingBottom: 3 }}>
                  <span className="material-symbols-outlined text-base">lock</span>
                  {link.label}
                </button>
              )
            }
            return (
              <Link key={link.to} to={link.to}
                className="text-base font-semibold tracking-tight transition-colors"
                style={{
                  color: active ? 'var(--color-primary)' : 'var(--color-on-surface-variant)',
                  borderBottom: active ? '2px solid var(--color-primary)' : '2px solid transparent',
                  paddingBottom: 3,
                }}>
                {link.label}
              </Link>
            )
          })}
        </div>

        {/* 우측 영역 */}
        <div className="flex items-center space-x-1 md:space-x-4">

          {/* 검색창 */}
          <form role="search" onSubmit={submitSearch} className="relative hidden lg:block">
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              maxLength={100}
              aria-label="작품 검색"
              className="rounded-full py-2.5 pl-11 pr-5 w-72 text-sm outline-none"
              placeholder="작품 검색..."
              style={{ background: 'var(--color-surface-container)', color: 'var(--color-on-surface)' }}
            />
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-xl"
              style={{ color: 'var(--color-on-surface-variant)' }}>search</span>
          </form>

          {isLoggedIn ? (
            <div className="flex items-center space-x-1">
              <NotificationBell />
              <Link to="/mypage"
                className="flex items-center gap-2 px-3 py-2 rounded-lg transition-all hover:bg-surface-container-low"
                style={{ color: 'var(--color-on-surface)' }}>
                {user?.profileImageUrl ? (
                  <img src={user.profileImageUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <span className="material-symbols-outlined text-2xl" style={{ color: 'var(--color-on-surface-variant)' }}>
                    account_circle
                  </span>
                )}
                {user?.nickname && (
                  <span className="text-sm font-bold hidden xl:inline">{user.nickname}</span>
                )}
              </Link>
              <button onClick={handleLogout}
                className="hidden md:block p-2.5 rounded-lg transition-all hover:bg-surface-container-low"
                style={{ color: 'var(--color-on-surface-variant)' }}
                title="로그아웃">
                <span className="material-symbols-outlined text-2xl">logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login"
                className="hidden md:block px-4 py-2 rounded-xl text-sm font-bold transition-colors hover:bg-surface-container-low"
                style={{ color: 'var(--color-on-surface-variant)' }}>
                로그인
              </Link>
              <Link to="/signup"
                className="px-4 py-2 rounded-xl text-sm font-bold transition-all hover:opacity-90"
                style={{ background: 'var(--color-primary)', color: '#fff' }}>
                회원가입
              </Link>
            </div>
          )}

          {/* 좁은 화면 메뉴 버튼 */}
          <button ref={menuButtonRef} type="button" onClick={() => setMenuOpen(o => !o)}
            aria-label={menuOpen ? '메뉴 닫기' : '메뉴 열기'} aria-expanded={menuOpen} aria-controls="mobile-nav-menu"
            className="md:hidden w-11 h-11 flex items-center justify-center rounded-lg hover:bg-surface-container-low"
            style={{ color: 'var(--color-on-surface)' }}>
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">{menuOpen ? 'close' : 'menu'}</span>
          </button>
        </div>
      </div>

      {/* 좁은 화면 메뉴 — 넓은 화면에서 숨는 링크·검색·로그인/로그아웃을 모두 담음 */}
      {menuOpen && (
        <div id="mobile-nav-menu" className="md:hidden border-t px-4 py-4 overflow-y-auto"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-surface-container)', maxHeight: 'calc(100dvh - 5rem)' }}>
          <form role="search" onSubmit={submitSearch} className="relative mb-3">
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} maxLength={100}
              aria-label="작품 검색" placeholder="작품 검색..."
              className="w-full rounded-full py-3 pl-11 pr-5 text-base outline-none"
              style={{ background: 'var(--color-surface-container)', color: 'var(--color-on-surface)' }} />
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-xl" aria-hidden="true"
              style={{ color: 'var(--color-on-surface-variant)' }}>search</span>
          </form>
          {[...GALLERY_LINKS, ...NAV_LINKS].map(link => {
            const active = location.pathname.startsWith(link.to)
            const locked = link.to === '/editor' && gateBlocked
            const row = 'w-full flex items-center gap-3 px-3 h-12 rounded-lg text-base font-semibold text-left'
            return locked ? (
              <button key={link.to} type="button" aria-disabled="true" onClick={() => toast.error(gateMessage)}
                className={`${row} cursor-not-allowed`} style={{ color: 'var(--color-outline-strong)' }}>
                <span className="material-symbols-outlined text-xl" aria-hidden="true">lock</span>
                {link.label}
              </button>
            ) : (
              <Link key={link.to} to={link.to} onClick={() => setMenuOpen(false)} aria-current={active ? 'page' : undefined}
                className={`${row} hover:bg-surface-container-low`}
                style={{ color: active ? 'var(--color-primary)' : 'var(--color-on-surface)' }}>
                <span className="material-symbols-outlined text-xl" aria-hidden="true">{link.icon}</span>
                {link.label}
              </Link>
            )
          })}
          <div className="mt-3 pt-3 border-t" style={{ borderColor: 'var(--color-surface-container)' }}>
            {isLoggedIn ? (
              <button type="button" onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 h-12 rounded-lg text-base font-semibold hover:bg-surface-container-low"
                style={{ color: 'var(--color-on-surface-variant)' }}>
                <span className="material-symbols-outlined text-xl" aria-hidden="true">logout</span>
                로그아웃
              </button>
            ) : (
              <Link to="/login" onClick={() => setMenuOpen(false)}
                className="w-full flex items-center gap-3 px-3 h-12 rounded-lg text-base font-semibold hover:bg-surface-container-low"
                style={{ color: 'var(--color-on-surface-variant)' }}>
                <span className="material-symbols-outlined text-xl" aria-hidden="true">login</span>
                로그인
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  )
}
