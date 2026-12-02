import { useState } from 'react'

/**
 * (12-02) 갤러리 배너용 — 작품을 자르지 않고 상자 안에 통째로 보여 줌.
 * 상자보다 작은 그림(픽셀아트)은 정수 배율로 키우고 칸을 선명하게(pixelated),
 * 상자보다 큰 그림(일반 사진 등)은 비율을 지켜 줄이고 부드럽게.
 * 실제 크기를 읽기 전에는 보이지 않게 둬서 한 번 크게 번쩍이지 않게 함.
 */
export default function FeaturedArt({ src, alt, maxW, maxH }: { src: string; alt: string; maxW: number; maxH: number }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const fit = size ? Math.min(maxW / size.w, maxH / size.h) : 1
  const k = fit >= 1 ? Math.floor(fit) : fit
  return (
    <img src={src} alt={alt} draggable={false}
      onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })}
      style={size
        ? { width: Math.round(size.w * k), height: Math.round(size.h * k), imageRendering: k >= 2 ? 'pixelated' : 'auto' }
        : { position: 'absolute', opacity: 0, pointerEvents: 'none' }}
      className="block max-w-none" />
  )
}
