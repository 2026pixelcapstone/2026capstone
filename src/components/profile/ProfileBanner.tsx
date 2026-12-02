import { useState, type ReactNode } from 'react'

interface ProfileBannerProps {
  /** 작가가 올린 배너 — 있으면 가득 채워 보여 줌 */
  bannerUrl?: string | null
  /** 배너가 없을 때 흐리게 깔 그림(예: 작가 포트폴리오 첫 작품) */
  fallbackArtUrl?: string | null
  /** 둘 다 없을 때 배경(CSS background) */
  fallbackBackground: string
  className?: string
  children?: ReactNode
}

/**
 * 프로필 배너 공용(12-03) — 마이페이지·프로필·작가 서비스 상세.
 * ① 작가 배너: 가득 채움(cover). 칸보다 작은 그림(픽셀아트)은 키울 때 칸을 선명하게(pixelated)
 * ② 대신 그림: 흐리게 + 어둡게 덮어 글자와 아바타가 묻히지 않게
 * ③ 기본 배경
 */
export default function ProfileBanner({ bannerUrl, fallbackArtUrl, fallbackBackground, className = '', children }: ProfileBannerProps) {
  const [small, setSmall] = useState(false)
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: fallbackBackground }}>
      {bannerUrl ? (
        <img src={bannerUrl} alt="" aria-hidden draggable={false}
          onLoad={e => setSmall(e.currentTarget.naturalWidth < e.currentTarget.clientWidth)}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ imageRendering: small ? 'pixelated' : 'auto' }} />
      ) : fallbackArtUrl ? (
        <>
          <img src={fallbackArtUrl} alt="" aria-hidden draggable={false}
            className="absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-70" />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.15), rgba(0,0,0,0.55))' }} />
        </>
      ) : null}
      {children}
    </div>
  )
}
