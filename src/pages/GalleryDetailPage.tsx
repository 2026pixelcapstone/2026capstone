import { useState, useEffect, useRef } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { galleryApi, type GalleryPostResponse, type GalleryCommentResponse } from '../api/galleryApi'
import { useAuthStore } from '../store/authStore'
import { useLikeStore } from '../store/likeStore'
import { useBlockStore } from '../store/blockStore'
import { toast } from '../store/toastStore'
import { getErrorMessage, getErrorStatus } from '../lib/errorUtils'
import { downloadFileForced } from '../lib/download'
import { paletteApi } from '../api/paletteApi'
import GalleryCreateModal from '../components/GalleryCreateModal'
import ChallengeEntryCard from '../components/challenge/ChallengeEntryCard'
import PixelFitImage from '../components/PixelFitImage'

/** 상세 뷰어에서 작은 그림을 키울 때 긴 변 목표(px) — 자유 갤러리 뷰어·전용 뷰어 처음 배율 */
const VIEW_TARGET = 480
/** 라이트박스(크게 보기)에서 작은 그림 긴 변 목표(px) */
const LIGHTBOX_TARGET = 640

/** 전용 갤러리 처음 배율 — 캔버스 긴 변이 VIEW_TARGET에 가깝게(1~32배, 캔버스 정보 없으면 64 기준) */
function fitZoom(w?: number | null, h?: number | null): number {
  const side = Math.max(w ?? 64, h ?? 64)
  return Math.min(32, Math.max(1, Math.floor(VIEW_TARGET / side)))
}

export default function GalleryDetailPage() {
  const { id } = useParams<{ id: string }>()
  const postId = Number(id)
  const { isLoggedIn, user } = useAuthStore()
  const { setGalleryLike, getGalleryLike } = useLikeStore()
  const { blockUser, unblockUser, isUserBlocked, blockTag, unblockTag, isTagBlocked } = useBlockStore()
  const navigate = useNavigate()

  const [post, setPost] = useState<GalleryPostResponse | null>(null)
  const [comments, setComments] = useState<GalleryCommentResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [commentText, setCommentText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [zoom, setZoom] = useState(4)   // 전용 뷰어 배율 — 작품을 불러오면 캔버스 크기에 맞춰 다시 정함
  const [downloading, setDownloading] = useState(false)
  const [activeImageIdx, setActiveImageIdx] = useState(0)   // 자유 갤러리 다중 이미지 캐러셀
  const [showEditModal, setShowEditModal] = useState(false) // 작성자 수정 모달
  const [lightboxOpen, setLightboxOpen] = useState(false)   // 사진 클릭 확대(라이트박스)
  const [lightboxZoom, setLightboxZoom] = useState(1)
  const lightboxRef = useRef<HTMLDivElement>(null)
  const lightboxCloseRef = useRef<HTMLButtonElement>(null)
  const lastFocusedRef = useRef<HTMLElement | null>(null)

  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null)   // 자유 갤러리 사진 실제 크기(해상도 표시)
  const [savedPaletteId, setSavedPaletteId] = useState<number | null>(null)          // '내 팔레트로 저장' 결과
  const [savingPalette, setSavingPalette] = useState(false)
  const viewCountedRef = useRef<number | null>(null)

  // 데이터 조회
  useEffect(() => {
    let cancelled = false;

    const fetchAll = async () => {
      setLoading(true)
      try {
        const [postRes, commentsRes] = await Promise.all([
          galleryApi.getPost(postId),
          galleryApi.getComments(postId, { size: 20 }),
        ]);

        if (cancelled) return;

        const postData = postRes.data.data;
        const cachedLike = getGalleryLike(postData.postId)
        setPost(cachedLike !== undefined ? { ...postData, isLiked: cachedLike } : postData);
        setZoom(fitZoom(postData.canvasWidth, postData.canvasHeight));
        setComments(commentsRes.data.data.content);
        setImageSize(null)
        setSavedPaletteId(null)
      } catch (err) {
        if (cancelled) return;
        const status = getErrorStatus(err)
        if (status === 403) navigate('/403', { replace: true })
        else if (status && status >= 500) navigate('/500', { replace: true })
        else setPost(null)
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (postId && Number.isFinite(Number(postId)) && Number(postId) > 0) {
      fetchAll();
    } else {
      setPost(null);
      setLoading(false);
    }

    return () => { cancelled = true; };
  }, [postId, navigate])

  // 조회수 증가 — StrictMode 이중 실행 방지: cleanup 시 취소, 실제 마운트에서만 실행
  // viewCountedRef에 postId를 저장해 게시글 이동 시 각각 1회씩 정상 증가
  useEffect(() => {
    if (!(postId && Number.isFinite(Number(postId)) && Number(postId) > 0)) return
    if (viewCountedRef.current === postId) return

    const controller = new AbortController()
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) {
        viewCountedRef.current = postId
        galleryApi.incrementView(postId)
          .then(() => {
            // 증가 성공 시 화면의 viewCount도 즉시 반영 (새로고침 전까지 숫자가 낮게 보이는 문제 방지)
            setPost(prev => prev ? { ...prev, viewCount: prev.viewCount + 1 } : prev)
          })
          .catch(() => {/* 조회수 실패는 무시 */})
      }
    }, 0)

    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [postId])

  // 게시글 이동 시 다중 이미지 인덱스 초기화
  useEffect(() => { setActiveImageIdx(0) }, [postId])

  // 라이트박스: 열 때 줌 1배 리셋 + ESC 닫기 + 배경 스크롤 잠금 + 포커스 트랩/복원
  useEffect(() => {
    if (!lightboxOpen) return
    setLightboxZoom(1)
    lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setLightboxOpen(false); return }
      if (e.key !== 'Tab' || !lightboxRef.current) return
      const f = lightboxRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      if (f.length === 0) return
      const first = f[0], last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    queueMicrotask(() => lightboxCloseRef.current?.focus())
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
      lastFocusedRef.current?.focus()
    }
  }, [lightboxOpen])

  const handleLike = async () => {
    if (!isLoggedIn || !post) return
    try {
      const res = await galleryApi.toggleLike(postId)
      const isLiked = res.data.data
      // 로컬 캐시에 저장하여 페이지 이동 후에도 유지
      setGalleryLike(postId, isLiked)
      setPost(prev => prev ? {
        ...prev,
        isLiked,
        likeCount: isLiked ? prev.likeCount + 1 : prev.likeCount - 1,
      } : prev)
    } catch (err) {
      toast.error(getErrorMessage(err, '좋아요 처리에 실패했습니다.'))
    }
  }

  const handleComment = async () => {
    if (!commentText.trim() || !isLoggedIn) return
    setSubmitting(true)
    try {
      const res = await galleryApi.createComment(postId, { content: commentText.trim() })
      setComments(prev => [res.data.data, ...prev])
      setCommentText('')
      setPost(prev => prev ? { ...prev, commentCount: prev.commentCount + 1 } : prev)
    } catch (err) {
      toast.error(getErrorMessage(err, '댓글 등록에 실패했습니다.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteComment = async (commentId: number) => {
    try {
      await galleryApi.deleteComment(postId, commentId)
      setComments(prev => prev.map(c =>
        c.commentId === commentId ? { ...c, isDeleted: true, content: '삭제된 댓글입니다.' } : c
      ))
    } catch (err) {
      toast.error(getErrorMessage(err, '댓글 삭제에 실패했습니다.'))
    }
  }

  // 공유 — 지금 주소를 복사(브라우저가 막으면 주소를 보여 줌)
  const handleShare = () => {
    const url = window.location.href
    navigator.clipboard?.writeText(url)
      .then(() => toast.success('작품 링크를 복사했어요.'))
      .catch(() => toast.info(url))
  }

  // 전용 작품 팔레트 — 전체 색 복사 / 내 팔레트로 저장(커뮤니티 팔레트, 에디터에서 불러오기 가능)
  const copyAllColors = (colors: string[]) => {
    navigator.clipboard?.writeText(colors.join(' '))
      .then(() => toast.success(`${colors.length}색을 복사했어요.`))
      .catch(() => {})
  }
  const savePalette = async (colors: string[]) => {
    if (!post || savingPalette) return
    if (!isLoggedIn) { navigate('/login', { state: { from: `/gallery/${post.postId}` } }); return }
    setSavingPalette(true)
    try {
      const name = (post.palette?.name || `${post.title} 팔레트`).slice(0, 50)
      const res = await paletteApi.create({ name, description: `작품 '${post.title}'에서 가져온 색`.slice(0, 500), colors })
      setSavedPaletteId(res.data.data.paletteId)
      toast.success('내 팔레트에 저장했어요. 에디터에서 바로 쓸 수 있어요.')
    } catch (err) {
      toast.error(getErrorMessage(err, '팔레트를 저장하지 못했습니다.'))
    } finally {
      setSavingPalette(false)
    }
  }

  // .ppit 원본 다운로드 — 공용 downloadFileForced(캐시 우회 + blob 강제 저장 + 빈 탭 선점 폴백) 사용.
  // 기존 인라인 대비 개선: 실패 시 window.open이 사용자 활성화 만료로 팝업 차단되던 잠재 이슈 해소(빈 탭 선점).
  const handleDownloadPpit = async () => {
    if (!post?.fileUrl || downloading) return   // 진행 중 더블클릭 방지
    setDownloading(true)
    try {
      await downloadFileForced(post.fileUrl, `${post.title || 'artwork'}.ppit`)
    } finally {
      setDownloading(false)
    }
  }

  const copyColor = (hex: string) => {
    navigator.clipboard?.writeText(hex)
      .then(() => toast.success(`${hex} 복사됨`))
      .catch(() => {})
  }

  // 에디터에서 열기 — 내 작품=편집, 타인 작품=리믹스(원본 출처 전달)
  const openInEditor = (remixOf?: number) => {
    if (!post?.fileUrl) return
    const params = new URLSearchParams({ import: post.fileUrl })
    if (remixOf) params.set('remixOf', String(remixOf))
    navigate(`/editor?${params.toString()}`)
  }

  const handleDeletePost = async () => {
    if (!post) return
    if (!confirm('게시글을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.')) return
    try {
      await galleryApi.deletePost(post.postId)
      toast.success('게시글이 삭제되었습니다.')
      navigate(post.galleryType === 'DEDICATED' ? '/gallery/exclusive' : '/gallery/free', { replace: true })
    } catch (err) {
      toast.error(getErrorMessage(err, '게시글 삭제에 실패했습니다.'))
    }
  }
  
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: 'var(--color-background)' }}>
        <div className="animate-spin rounded-full w-10 h-10 border-2" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
      </div>
    )
  }

  if (!post) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4" style={{ background: 'var(--color-background)', color: 'var(--color-on-surface)' }}>
        <span className="material-symbols-outlined text-5xl" style={{ color: 'var(--color-outline)' }}>image_not_supported</span>
        <p style={{ color: 'var(--color-on-surface-variant)' }}>작품을 찾을 수 없습니다.</p>
        <Link to="/gallery/free" className="text-sm font-bold" style={{ color: 'var(--color-primary)' }}>갤러리로 돌아가기</Link>
      </div>
    )
  }

  // ── 전용 갤러리(.ppit) 파생값 ──
  const isOwner = isLoggedIn && user?.userId === post.authorId
  const isDedicated = post.galleryType === 'DEDICATED'
  const vis = post.dedicatedVisibility ?? {}
  const showCanvasInfo = !isDedicated || vis.canvas !== false           // 캔버스 정보 노출 여부
  const paletteColors = post.palette?.colors ?? []
  const showPalette = isDedicated && vis.palette !== false && paletteColors.length > 0
  const isAnimated = !!post.thumbnailUrl && /\.gif(\?|$)/i.test(post.thumbnailUrl)
  const maxZoom = Math.max(8, fitZoom(post.canvasWidth, post.canvasHeight) * 2)

  // 자유 갤러리 다중 이미지 캐러셀 (전용은 .ppit 합성 썸네일 1장 → 픽셀 뷰어)
  const galleryImages = (post.imageUrls && post.imageUrls.length > 0)
    ? post.imageUrls
    : (post.thumbnailUrl ? [post.thumbnailUrl] : [])
  const isPhotoGallery = !isDedicated && galleryImages.length > 0
  const safeImageIdx = Math.max(0, Math.min(activeImageIdx, galleryImages.length - 1))
  const activeImage = galleryImages[safeImageIdx] ?? post.thumbnailUrl
  const multiImage = galleryImages.length > 1

  // 정보 그리드 항목 (캔버스 정보는 토글에 따라)
  const infoItems: [string, string][] = [
    ...(showCanvasInfo
      ? (() => {
          // 전용 = 캔버스 크기, 자유 = 사진 실제 크기(읽기 전·실패면 칸을 숨김)
          const w = isDedicated ? post.canvasWidth : imageSize?.w
          const h = isDedicated ? post.canvasHeight : imageSize?.h
          return w && h ? [['해상도', `${w} × ${h}`] as [string, string]] : []
        })()
      : []),
    ['갤러리 유형', post.galleryType === 'FREE' ? '자유 갤러리' : '전용 갤러리'],
    ['공개 범위', post.visibility === 'PUBLIC' ? '전체 공개' : post.visibility === 'PRIVATE' ? '비공개' : '링크 공유'],
  ]

  return (
    <div style={{ background: 'var(--color-background)', color: 'var(--color-on-surface)' }}>
      {/* 뷰어 */}
      <div className="flex flex-col items-center py-12 relative"
        style={{ background: 'repeating-conic-gradient(var(--color-surface-container-low) 0% 25%, var(--color-surface-container) 0% 50%) 0 0 / 16px 16px', minHeight: 480 }}>
        {isPhotoGallery ? (
          /* ── 자유 갤러리: 사진 캐러셀 (contain + 화살표 + 썸네일 스트립) ── */
          <>
            <div className="relative flex items-center justify-center w-full px-12" style={{ maxWidth: 1100 }}>
              {multiImage && (
                <button
                  onClick={() => setActiveImageIdx(i => (i - 1 + galleryImages.length) % galleryImages.length)}
                  aria-label="이전 이미지"
                  className="absolute left-2 z-10 w-10 h-10 rounded-full flex items-center justify-center transition-opacity hover:opacity-90"
                  style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
                  <span className="material-symbols-outlined">chevron_left</span>
                </button>
              )}
              <button type="button" onClick={() => setLightboxOpen(true)}
                className="cursor-zoom-in" aria-label="사진 크게 보기">
                {activeImage && (
                  <PixelFitImage src={activeImage} target={VIEW_TARGET} alt={post.title}
                    onLoad={(e) => { if (safeImageIdx === 0) setImageSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }) }}
                    className="max-w-full rounded-lg shadow-[0_0_80px_color-mix(in srgb, var(--color-primary) 25%, transparent)]"
                    style={{ maxHeight: 600, objectFit: 'contain' }} />
                )}
              </button>
              {multiImage && (
                <button
                  onClick={() => setActiveImageIdx(i => (i + 1) % galleryImages.length)}
                  aria-label="다음 이미지"
                  className="absolute right-2 z-10 w-10 h-10 rounded-full flex items-center justify-center transition-opacity hover:opacity-90"
                  style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
                  <span className="material-symbols-outlined">chevron_right</span>
                </button>
              )}
              {multiImage && (
                <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg text-xs text-white"
                  style={{ background: 'rgba(0,0,0,0.6)' }}>{safeImageIdx + 1} / {galleryImages.length}</span>
              )}
            </div>
            {multiImage && (
              <div className="flex gap-2 mt-4 px-8 overflow-x-auto max-w-full">
                {galleryImages.map((url, i) => (
                  <button key={i} onClick={() => setActiveImageIdx(i)}
                    aria-label={`이미지 ${i + 1}`}
                    className="flex-shrink-0 rounded-lg overflow-hidden transition-all"
                    style={{ width: 64, height: 64, outline: i === safeImageIdx ? '2px solid var(--color-primary)' : '2px solid transparent', outlineOffset: 2 }}>
                    <img src={url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          /* ── 전용 갤러리(.ppit)/단일: 픽셀아트 뷰어 (zoom + 애니 배지) ── */
          <div className="relative">
            {post.thumbnailUrl
              ? (
                <img
                  src={post.thumbnailUrl}
                  alt={post.title}
                  className="shadow-[0_0_80px_color-mix(in srgb, var(--color-primary) 30%, transparent)]"
                  style={{ width: (post.canvasWidth ?? 64) * zoom, height: (post.canvasHeight ?? 64) * zoom, imageRendering: 'pixelated', objectFit: 'cover' }}
                />
              )
              : (
                <div className="shadow-[0_0_80px_color-mix(in srgb, var(--color-primary) 30%, transparent)]"
                  style={{ width: (post.canvasWidth ?? 64) * zoom, height: (post.canvasHeight ?? 64) * zoom, background: 'linear-gradient(135deg, #0a1628, #1a3a5c, var(--color-primary))' }} />
              )
            }
            {isAnimated && (
              <span className="absolute top-3 left-3 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-white"
                style={{ background: 'rgba(240,136,62,0.85)' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 13 }}>animation</span>
                애니메이션
              </span>
            )}
            {/* 확대 조절 — 그림을 가리지 않게 그림 아래 */}
            <div className="mt-4 mx-auto w-fit flex items-center gap-1 px-3 py-1.5 rounded-xl"
              style={{ background: 'rgba(0,0,0,0.6)' }}>
              <button type="button" onClick={() => setZoom(z => Math.max(1, z - 1))} className="text-white" aria-label="축소">
                <span className="material-symbols-outlined text-sm">remove</span>
              </button>
              <span className="text-white text-xs px-2">{zoom * 100}%</span>
              <button type="button" onClick={() => setZoom(z => Math.min(maxZoom, z + 1))} className="text-white" aria-label="확대">
                <span className="material-symbols-outlined text-sm">add</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 액션 바 */}
      <div className="border-y h-14 flex items-center px-8"
        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
        <div className="max-w-[1440px] mx-auto w-full flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button onClick={handleLike}
              className="flex items-center gap-2 px-4 py-2 rounded-xl transition-colors hover:bg-surface-container-low"
              style={{ color: post.isLiked ? '#e11d48' : 'var(--color-on-surface-variant)' }}>
              <span className="material-symbols-outlined text-base"
                style={{ fontVariationSettings: post.isLiked ? "'FILL' 1" : "'FILL' 0" }}>favorite</span>
              <span className="text-sm font-medium">{post.likeCount.toLocaleString()}</span>
            </button>
            <span className="flex items-center gap-2 text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>
              <span className="material-symbols-outlined text-base">visibility</span>
              {post.viewCount.toLocaleString()}
            </span>
            <span className="flex items-center gap-2 text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>
              <span className="material-symbols-outlined text-base">chat_bubble</span>
              {post.commentCount}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleShare} title="링크 복사" aria-label="작품 링크 복사"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm hover:bg-surface-container-low transition-colors" style={{ color: 'var(--color-on-surface-variant)' }}>
              <span className="material-symbols-outlined text-base">share</span>
              공유
            </button>
            {/* 작성자 본인만 수정/삭제 버튼 표시 */}
            {isLoggedIn && user?.userId === post.authorId && (
              <>
                <button
                  onClick={() => setShowEditModal(true)}
                  className="p-2 rounded-xl hover:bg-surface-container-low transition-colors"
                  title="게시글 수정"
                  style={{ color: 'var(--color-on-surface-variant)' }}>
                  <span className="material-symbols-outlined">edit</span>
                </button>
                <button
                  onClick={handleDeletePost}
                  className="p-2 rounded-xl hover:bg-surface-container-low transition-colors"
                  title="게시글 삭제"
                  style={{ color: 'var(--color-error)' }}>
                  <span className="material-symbols-outlined">delete</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 본문 */}
      <div className="max-w-[1440px] mx-auto px-8 py-10 flex gap-10">
        {/* 왼쪽 */}
        <div className="flex-1 min-w-0 space-y-10">
          {/* 작품 정보 */}
          <div>
            <h1 className="text-3xl font-bold mb-2">{post.title}</h1>
            <Link to={`/profile/${post.authorNickname}`} className="text-sm font-medium hover:underline" style={{ color: 'var(--color-primary)' }}>
              @{post.authorNickname}
            </Link>
            {post.description && (
              <p className="mt-3 text-base leading-relaxed" style={{ color: 'var(--color-on-surface-variant)' }}>{post.description}</p>
            )}
            {post.tags.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-4">
                {post.tags.map(tag => (
                  <div key={tag} className="flex items-center gap-0.5 rounded-full"
                    style={isTagBlocked(tag)
                      ? { background: 'color-mix(in srgb, var(--color-error) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--color-error) 30%, transparent)' }
                      : { background: 'var(--color-surface-container)', border: '1px solid var(--color-outline)' }}>
                    <Link to={`/gallery/${isDedicated ? 'exclusive' : 'free'}?tag=${encodeURIComponent(tag)}`}
                      className="pl-3 pr-1 py-1 text-sm hover:underline transition-colors"
                      style={{ color: isTagBlocked(tag) ? 'var(--color-error)' : 'var(--color-on-surface-variant)' }}>
                      #{tag}
                    </Link>
                    {isLoggedIn && (
                      <button
                        onClick={async () => {
                          try {
                            if (isTagBlocked(tag)) await unblockTag(tag)
                            else await blockTag(tag)
                          } catch (err) {
                            toast.error(getErrorMessage(err, '처리에 실패했습니다.'))
                          }
                        }}
                        title={isTagBlocked(tag) ? '태그 차단 해제' : '태그 차단'}
                        className="pr-2 py-1 transition-colors hover:text-error"
                        style={{ color: isTagBlocked(tag) ? 'var(--color-error)' : 'var(--color-outline-strong)' }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 12 }}>
                          {isTagBlocked(tag) ? 'close' : 'block'}
                        </span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 grid grid-cols-3 gap-4 text-sm">
              {infoItems.map(([k, v]) => (
                <div key={k} className="rounded-xl p-3" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-outline)' }}>
                  <p style={{ color: 'var(--color-on-surface-variant)' }}>{k}</p>
                  <p className="font-bold mt-0.5">{v}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 댓글 */}
          <div>
            <h3 className="font-bold mb-6">댓글 {post.commentCount}</h3>
            {/* 댓글 입력 */}
            <div className="flex gap-3 mb-8">
              <div className="w-9 h-9 rounded-full shrink-0" style={{ background: 'linear-gradient(135deg, var(--color-primary), #1a3a6b)' }} />
              <div className="flex-1">
                <textarea
                  rows={3}
                  value={commentText}
                  onChange={e => setCommentText(e.target.value)}
                  placeholder={isLoggedIn ? '댓글을 입력하세요...' : '로그인 후 댓글을 남길 수 있습니다.'}
                  disabled={!isLoggedIn}
                  className="w-full px-4 py-3 rounded-xl text-sm resize-none outline-none disabled:opacity-50"
                  style={{ background: 'var(--color-surface-container-low)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface)' }}
                />
                {isLoggedIn && (
                  <div className="flex justify-end mt-2">
                    <button
                      onClick={handleComment}
                      disabled={submitting || !commentText.trim()}
                      className="px-4 py-2 rounded-xl text-sm font-bold disabled:opacity-50"
                      style={{ background: 'var(--color-primary)', color: '#fff' }}>
                      {submitting ? '등록 중...' : '등록'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 댓글 목록 */}
            <div className="space-y-8">
              {comments.map(c => (
                <div key={c.commentId} className="flex gap-3">
                  <div className="w-9 h-9 rounded-full shrink-0"
                    style={{ background: c.authorProfileImageUrl ? `url(${c.authorProfileImageUrl})` : 'linear-gradient(135deg, var(--color-primary), #1a3a6b)', backgroundSize: 'cover' }} />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold text-sm">@{c.authorNickname}</span>
                      <span className="text-xs" style={{ color: 'var(--color-on-surface-variant)' }}>
                        {new Date(c.createdAt).toLocaleDateString('ko-KR')}
                      </span>
                      {!c.isDeleted && isLoggedIn && c.authorId === user?.userId && (
                        <button type="button" onClick={() => handleDeleteComment(c.commentId)}
                          className="ml-auto text-xs transition-colors hover:text-error"
                          style={{ color: 'var(--color-outline-strong)' }}>
                          삭제
                        </button>
                      )}
                    </div>
                    <p className="text-sm leading-relaxed" style={{ color: c.isDeleted ? 'var(--color-outline-strong)' : 'var(--color-on-surface-variant)', fontStyle: c.isDeleted ? 'italic' : 'normal' }}>
                      {c.content}
                    </p>
                  </div>
                </div>
              ))}
              {comments.length === 0 && (
                <p className="text-sm text-center py-8" style={{ color: 'var(--color-outline-strong)' }}>첫 댓글을 남겨보세요!</p>
              )}
            </div>
          </div>
        </div>

        {/* 오른쪽 사이드바 */}
        <div className="w-72 shrink-0 space-y-5">
          <div className="rounded-2xl border p-5" style={{ background: 'var(--color-surface-container)', borderColor: 'var(--color-outline)' }}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-full overflow-hidden"
                style={{
                  background: post.authorProfileImageUrl ? `url(${post.authorProfileImageUrl}) center/cover` : 'linear-gradient(135deg, #8b2de0, #4a1060)',
                }} />
              <div>
                <p className="font-bold">{post.authorNickname}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Link to={`/profile/${post.authorNickname}`}
                className="flex-1 py-2 rounded-xl font-bold text-sm text-center"
                style={{ background: 'var(--color-primary)', color: '#fff' }}>
                프로필 보기
              </Link>
              {isLoggedIn && user?.userId !== post.authorId && (
                <button
                  onClick={async () => {
                    try {
                      if (isUserBlocked(post.authorId)) {
                        await unblockUser(post.authorId)
                        toast.success('차단이 해제되었습니다.')
                      } else {
                        await blockUser(post.authorId)
                        toast.success('사용자를 차단했습니다. 마이페이지 > 차단 관리에서 확인하세요.')
                      }
                    } catch (err) {
                      toast.error(getErrorMessage(err, '처리에 실패했습니다.'))
                    }
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-bold transition-colors"
                  style={isUserBlocked(post.authorId)
                    ? { background: 'color-mix(in srgb, var(--color-error) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--color-error) 30%, transparent)', color: 'var(--color-error)' }
                    : { background: 'var(--color-surface-container-low)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                  {isUserBlocked(post.authorId) ? '차단됨' : '차단'}
                </button>
              )}
            </div>
          </div>

          {/* 이번 주 챌린지 참가·교체·취소 (작성자 본인, 조건 맞을 때만 그려짐) */}
          {isOwner && <ChallengeEntryCard post={post} />}

          {/* ── 전용 갤러리: 팔레트 ── */}
          {showPalette && (
            <div className="rounded-2xl border p-5" style={{ background: 'var(--color-surface-container)', borderColor: 'var(--color-outline)' }}>
              <div className="flex items-center justify-between mb-3">
                <p className="font-bold">
                  팔레트{post.palette?.name ? ` · ${post.palette.name}` : ''}
                </p>
                <span className="text-xs" style={{ color: 'var(--color-on-surface-variant)' }}>{paletteColors.length}색</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {paletteColors.map((c, i) => (
                  <button
                    key={`${c}-${i}`}
                    type="button"
                    onClick={() => copyColor(c)}
                    title={`${c} (클릭하여 복사)`}
                    aria-label={`색상 ${c} 복사`}
                    className="w-7 h-7 rounded-md transition-transform hover:scale-110"
                    style={{ background: c, border: '1px solid var(--color-outline)' }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 mt-4">
                <button type="button" onClick={() => copyAllColors(paletteColors)}
                  className="py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-surface-container-high transition-colors"
                  style={{ background: 'var(--color-surface-container-low)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                  <span className="material-symbols-outlined text-base">content_copy</span>
                  색 코드 복사
                </button>
                {savedPaletteId ? (
                  <Link to={`/editor?palette=${savedPaletteId}`}
                    className="py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 hover:opacity-90"
                    style={{ background: 'var(--color-primary)', color: 'var(--color-on-primary)' }}>
                    <span className="material-symbols-outlined text-base">brush</span>
                    에디터에서 쓰기
                  </Link>
                ) : (
                  <button type="button" onClick={() => savePalette(paletteColors)} disabled={savingPalette}
                    className="py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                    style={{ background: 'var(--color-primary)', color: 'var(--color-on-primary)' }}>
                    <span className="material-symbols-outlined text-base">bookmark_add</span>
                    {savingPalette ? '저장 중...' : '내 팔레트로 저장'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ── 전용 갤러리: .ppit 다운로드 ── */}
          {isDedicated && (
            <div className="rounded-2xl border p-5" style={{ background: 'var(--color-surface-container)', borderColor: 'var(--color-outline)' }}>
              <p className="font-bold mb-3">원본 파일</p>
              {post.fileUrl ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleDownloadPpit}
                    disabled={downloading}
                    className="w-full py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 disabled:opacity-60"
                    style={{ background: 'var(--color-accent)', color: '#fff' }}>
                    <span className={`material-symbols-outlined text-base${downloading ? ' animate-spin' : ''}`}>
                      {downloading ? 'progress_activity' : 'download'}
                    </span>
                    {downloading ? '내려받는 중...' : '.ppit 다운로드'}
                  </button>
                  {/* 에디터에서 열기 — 내 작품=편집 / 타인 작품=리믹스 */}
                  {isLoggedIn && (
                    <button
                      type="button"
                      onClick={() => openInEditor(isOwner ? undefined : post.postId)}
                      className="w-full py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                      style={{ background: 'var(--color-surface-container-low)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface)' }}>
                      <span className="material-symbols-outlined text-base" style={{ color: 'var(--color-primary)' }}>
                        {isOwner ? 'edit' : 'fork_right'}
                      </span>
                      {isOwner ? '에디터에서 편집' : '리믹스'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>
                  <span className="material-symbols-outlined text-base" style={{ color: 'var(--color-outline-strong)' }}>lock</span>
                  작성자가 원본 다운로드를 비공개로 설정했습니다.
                </div>
              )}
            </div>
          )}

          {/* 다중 이미지는 상단 뷰어의 캐러셀(화살표+썸네일 스트립)에서 확인 */}
        </div>
      </div>

      {/* 작성자 수정 모달 */}
      {showEditModal && (
        <GalleryCreateModal
          type={post.galleryType}
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          editPost={post}
          onUpdated={(updated) => setPost(updated)}
        />
      )}

      {/* 사진 라이트박스 (자유 갤러리) — 클릭 확대 + 줌(+/−) */}
      {lightboxOpen && isPhotoGallery && activeImage && (
        <div ref={lightboxRef} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxOpen(false)} role="dialog" aria-modal="true" aria-label="사진 확대">
          <button ref={lightboxCloseRef} type="button" onClick={() => setLightboxOpen(false)} aria-label="닫기"
            className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center bg-black/60 hover:bg-black/80 text-white">
            <span className="material-symbols-outlined">close</span>
          </button>
          {multiImage && (
            <>
              <button type="button" onClick={(e) => { e.stopPropagation(); setActiveImageIdx(i => (i - 1 + galleryImages.length) % galleryImages.length) }}
                aria-label="이전 사진"
                className="absolute left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center bg-black/60 hover:bg-black/80 text-white">
                <span className="material-symbols-outlined text-2xl">chevron_left</span>
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); setActiveImageIdx(i => (i + 1) % galleryImages.length) }}
                aria-label="다음 사진"
                className="absolute right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center bg-black/60 hover:bg-black/80 text-white">
                <span className="material-symbols-outlined text-2xl">chevron_right</span>
              </button>
            </>
          )}
          {/* 줌 스크롤 가능한 이미지 영역 */}
          <div className="max-w-[92vw] max-h-[88vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <PixelFitImage src={activeImage} target={LIGHTBOX_TARGET} alt={post.title}
              style={{ transform: `scale(${lightboxZoom})`, transformOrigin: 'center', transition: 'transform 0.1s' }}
              className="max-w-[92vw] max-h-[88vh] object-contain select-none" draggable={false} />
          </div>
          {/* 줌 컨트롤 + 카운터 */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 px-3 py-1.5 rounded-xl bg-black/60 text-white"
            onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setLightboxZoom(z => Math.max(1, +(z - 0.5).toFixed(1)))} aria-label="축소">
              <span className="material-symbols-outlined text-base">remove</span>
            </button>
            <span className="text-xs px-2 tabular-nums">{Math.round(lightboxZoom * 100)}%</span>
            <button type="button" onClick={() => setLightboxZoom(z => Math.min(5, +(z + 0.5).toFixed(1)))} aria-label="확대">
              <span className="material-symbols-outlined text-base">add</span>
            </button>
            {multiImage && <span className="text-xs pl-2 border-l ml-1" style={{ borderColor: 'rgba(255,255,255,0.3)' }}>{safeImageIdx + 1} / {galleryImages.length}</span>}
          </div>
        </div>
      )}
    </div>
  )
}