import { useState, useEffect, useCallback } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { assetApi, type AssetResponse, type AssetCommentResponse, type AssetRatingSummary } from '../api/assetApi'
import { useAuthStore } from '../store/authStore'
import { toast } from '../store/toastStore'
import { getErrorMessage, getErrorStatus } from '../lib/errorUtils'
import { downloadFileForced } from '../lib/download'
import { startAssetPayment } from '../lib/toss'
import StarRating from '../components/StarRating'
import PixelFitImage from '../components/PixelFitImage'

const MIN_RATINGS = 4   // 이 개수 미만이면 "평가 부족" 표시(유니티 방식)

export default function AssetDetailPage() {
  const { id } = useParams<{ id: string }>()
  const assetId = Number(id)
  const { isLoggedIn, user } = useAuthStore()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const [asset, setAsset] = useState<AssetResponse | null>(null)
  const [comments, setComments] = useState<AssetCommentResponse[]>([])
  const [ratingSummary, setRatingSummary] = useState<AssetRatingSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedThumb, setSelectedThumb] = useState(0)
  const [purchasing, setPurchasing] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [reviewRating, setReviewRating] = useState(0)   // 입력 중인 별점(0=미선택)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async (initial = false) => {
    if (initial) setLoading(true)
    try {
      // 평점 요약은 보조 데이터 — 실패해도 상세 페이지는 떠야 하므로 분리 처리(allSettled)
      const [assetRes, commentsRes, summaryRes] = await Promise.allSettled([
        assetApi.getAsset(assetId),
        assetApi.getComments(assetId, { size: 20 }),
        assetApi.getRatingSummary(assetId),
      ])
      if (assetRes.status === 'rejected') throw assetRes.reason
      if (commentsRes.status === 'rejected') throw commentsRes.reason
      setAsset(assetRes.value.data.data)
      setComments(commentsRes.value.data.data.content)
      setRatingSummary(summaryRes.status === 'fulfilled' ? summaryRes.value.data.data : null)
      setReviewRating(assetRes.value.data.data.myRating ?? 0)
    } catch (err) {
      const status = getErrorStatus(err)
      if (status === 403) navigate('/403', { replace: true })
      else if (status && status >= 500) navigate('/500', { replace: true })
      else if (initial) setAsset(null)
    } finally {
      if (initial) setLoading(false)
    }
  }, [assetId, navigate])

  useEffect(() => {
    if (assetId) load(true)
  }, [assetId, load])

  const handleLike = async () => {
    if (!isLoggedIn || !asset) return
    try {
      const res = await assetApi.toggleLike(assetId)
      const isLiked = res.data.data
      setAsset(prev => prev ? {
        ...prev,
        isLiked,
        likeCount: isLiked ? prev.likeCount + 1 : prev.likeCount - 1,
      } : prev)
    } catch (err) {
      toast.error(getErrorMessage(err, '좋아요 처리에 실패했습니다.'))
    }
  }

  // 유료 에셋 구매 = 토스 결제창 → success 콜백에서 confirm(구매 확정). 성공 시 결제창이
  // successUrl로 리다이렉트하므로 이 아래로는 보통 안 온다.
  const handlePurchase = async () => {
    if (!isLoggedIn || !asset || purchasing) return
    setPurchasing(true)
    try {
      await startAssetPayment(assetId)
    } catch (err) {
      // 결제창 닫기/준비 실패 — 청구는 일어나지 않음
      toast.error(getErrorMessage(err, '결제를 시작하지 못했습니다.'))
      setPurchasing(false)
    }
  }

  const handleDelete = async () => {
    if (!asset || deleting) return
    if (!window.confirm(
      '정말 이 에셋을 삭제하시겠습니까? 되돌릴 수 없습니다.\n'
      + '구매자가 있으면 완전히 지우지 않고 판매 중지로 처리되며, 구매자는 계속 다운로드할 수 있습니다.'
    )) return
    setDeleting(true)
    try {
      const res = await assetApi.deleteAsset(assetId)
      toast.success(res.data.data?.discontinued
        ? '구매자가 있어 판매 중지로 처리했습니다. 스토어에서는 더 이상 보이지 않습니다.'
        : '에셋이 삭제되었습니다.')
      navigate('/assets')
    } catch (err) {
      toast.error(getErrorMessage(err, '삭제에 실패했습니다.'))
      setDeleting(false)
    }
  }

  const handleComment = async () => {
    if (!commentText.trim() || !isLoggedIn || !asset) return
    const isAuthorSelf = user?.userId === asset.authorId
    const canReview = asset.status === 'ACTIVE' && !isAuthorSelf && (asset.isFree || asset.price === 0 || asset.isPurchased)
    const rating = canReview && reviewRating > 0 ? reviewRating : undefined
    setSubmitting(true)
    try {
      await assetApi.createComment(assetId, { content: commentText.trim(), rating })
      setCommentText('')
      // 리뷰는 유저당 1개라 갱신될 수 있어, 낙관적 추가 대신 재조회로 동기화(요약/카운트 포함)
      await load()
    } catch (err) {
      toast.error(getErrorMessage(err, '등록에 실패했습니다.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: 'var(--color-background)' }}>
        <div className="animate-spin rounded-full w-10 h-10 border-2" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
      </div>
    )
  }

  if (!asset) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4" style={{ background: 'var(--color-background)', color: 'var(--color-on-surface)' }}>
        <span className="material-symbols-outlined text-5xl" style={{ color: 'var(--color-outline)' }}>inventory_2</span>
        <p style={{ color: 'var(--color-on-surface-variant)' }}>에셋을 찾을 수 없습니다.</p>
        <Link to="/assets" className="text-sm font-bold" style={{ color: 'var(--color-primary)' }}>에셋 스토어로 돌아가기</Link>
      </div>
    )
  }

  const images = asset.imageUrls.length > 0 ? asset.imageUrls : [asset.thumbnailUrl].filter(Boolean) as string[]
  const isFreeAsset = asset.isFree || asset.price === 0
  // 판매 중지 — 작성자·소유자만 이 화면에 들어옴(그 외 404). 구매·좋아요·댓글·수정은 막고 소유자 다운로드만 유지
  const discontinued = asset.status !== 'ACTIVE'
  // 다운로드는 로그인 필수 (비로그인은 fileUrl이 내려오지 않음). isPurchased = 유료 구매 또는 무료일 때 받은 소유권
  const canDownload = isLoggedIn && (asset.isPurchased || (isFreeAsset && !discontinued))
  const isAuthor = user?.userId === asset.authorId
  // 평가 자격: 판매 중 + 로그인 + 작성자 본인 아님 + (무료거나 구매자)
  const canReview = !discontinued && isLoggedIn && !isAuthor && (isFreeAsset || asset.isPurchased)

  return (
    <div style={{ background: 'var(--color-background)', color: 'var(--color-on-surface)' }}>
      <div className="max-w-[1440px] mx-auto px-8 py-8">
        {/* 브레드크럼 */}
        <div className="flex items-center gap-2 mb-6 text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>
          <Link to="/assets" className="hover:text-white transition-colors">에셋 스토어</Link>
          <span className="material-symbols-outlined text-sm">chevron_right</span>
          <span style={{ color: 'var(--color-on-surface)' }}>{asset.title}</span>
        </div>

        {/* 상단: 프리뷰 + 구매 패널 */}
        <div className="flex flex-col lg:flex-row gap-8 mb-12">
          {/* 프리뷰 */}
          <div className="lg:flex-1 min-w-0">
            <div className="checkerboard rounded-2xl border mb-3 flex items-center justify-center overflow-hidden"
              style={{ height: 320, borderColor: 'var(--color-outline)' }}>
              {images[selectedThumb]
                ? <PixelFitImage src={images[selectedThumb]} target={288} alt={asset.title}
                    className="max-w-full max-h-full object-contain"
                    style={{ imageRendering: 'pixelated' }} />
                : <div className="w-48 h-48 rounded-xl" style={{ background: 'linear-gradient(135deg, var(--color-surface), var(--color-surface-container))' }} />
              }
            </div>
            {images.length > 1 && (
              <div className="flex gap-2 flex-wrap">
                {images.slice(0, 7).map((url, i) => (
                  <button key={i} onClick={() => setSelectedThumb(i)}
                    className="w-16 h-16 checkerboard rounded-xl border-2 transition-all overflow-hidden"
                    style={{ borderColor: selectedThumb === i ? 'var(--color-primary)' : 'var(--color-outline)' }}>
                    <img src={url} alt="" className="w-full h-full object-cover" style={{ imageRendering: 'pixelated' }} />
                  </button>
                ))}
                {images.length > 7 && (
                  <div className="w-16 h-16 checkerboard rounded-xl border-2 flex items-center justify-center text-sm font-bold"
                    style={{ borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                    +{images.length - 7}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 구매 패널 */}
          <div className="w-full lg:w-80 shrink-0">
            {discontinued && (
              <div role="status" className="rounded-xl border px-4 py-3 mb-3 text-sm flex gap-2"
                style={{ background: 'color-mix(in srgb, var(--color-warning) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--color-warning) 35%, transparent)', color: 'var(--color-on-surface)' }}>
                <span className="material-symbols-outlined text-base" style={{ color: 'var(--color-warning)' }}>info</span>
                <span>
                  판매가 중지된 에셋입니다.
                  {asset.isPurchased ? ' 보유하신 파일은 계속 다운로드할 수 있어요.' : ' 스토어에 더 이상 노출되지 않습니다.'}
                </span>
              </div>
            )}
            <div className="rounded-2xl border p-6" style={{ background: 'var(--color-surface-container-high)', borderColor: 'var(--color-outline)' }}>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-2 py-0.5 rounded-lg text-xs font-bold"
                  style={{ background: 'color-mix(in srgb, var(--color-success) 10%, transparent)', color: 'var(--color-success)', border: '1px solid color-mix(in srgb, var(--color-success) 20%, transparent)' }}>
                  {isFreeAsset ? '무료' : '유료'}
                </span>
                {asset.licenseTypeName && (
                  <span className="px-2 py-0.5 rounded-lg text-xs font-bold"
                    style={{ background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)', color: 'var(--color-primary)', border: '1px solid color-mix(in srgb, var(--color-primary) 20%, transparent)' }}>
                    {asset.licenseTypeName}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-bold mb-1">{asset.title}</h1>
              <Link to={`/profile/${asset.authorNickname}`} className="text-sm hover:underline" style={{ color: 'var(--color-primary)' }}>
                @{asset.authorNickname}
              </Link>
              <div className="grid grid-cols-3 gap-2 my-4 text-center">
                {[
                  [asset.reviewCount >= MIN_RATINGS ? '★ ' + asset.averageRating.toFixed(1) : '—', '평점'],
                  [asset.downloadCount.toLocaleString(), '다운로드'],
                  [asset.commentCount.toString(), '댓글'],
                ].map(([val, label]) => (
                  <div key={label} className="rounded-xl py-2" style={{ background: 'var(--color-surface-container)' }}>
                    <p className="font-bold text-sm">{val}</p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--color-on-surface-variant)' }}>{label}</p>
                  </div>
                ))}
              </div>

              <div className="py-4 border-y mb-4" style={{ borderColor: 'var(--color-outline)' }}>
                <p className="text-4xl font-bold" style={{ color: isFreeAsset ? 'var(--color-success)' : 'var(--color-primary)' }}>
                  {isFreeAsset ? '무료' : `₩${asset.price.toLocaleString()}`}
                </p>
              </div>

              {canDownload ? (
                asset.downloadFiles.length === 0 ? (
                  <p className="text-sm mb-2" style={{ color: 'var(--color-on-surface-variant)' }}>다운로드 파일이 없습니다.</p>
                ) : (
                  <div className="flex flex-col gap-2 mb-2">
                    {asset.downloadFiles.map((f, i) => (
                      <button key={i} type="button" disabled={downloading || !f.fileUrl}
                        onClick={async () => {
                          if (!f.fileUrl) { toast.error('다운로드 파일이 없습니다.'); return }
                          setDownloading(true)
                          // 다운로드 수 기록(사람당 1회만 카운트) — 실패해도 다운로드는 진행
                          assetApi.recordDownload(assetId).catch(() => {})
                          try {
                            // cross-origin(R2)이라 <a download>는 무시됨 → blob으로 강제 저장
                            await downloadFileForced(f.fileUrl, f.fileName ?? undefined)
                          } finally {
                            setDownloading(false)
                          }
                        }}
                        className="w-full py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-50"
                        style={{ background: 'var(--color-primary)', color: '#fff' }}>
                        <span className="material-symbols-outlined text-base">download</span>
                        <span className="truncate">
                          {asset.downloadFiles.length > 1 ? (f.fileName ?? `파일 ${i + 1}`) : (downloading ? '다운로드 중...' : '다운로드')}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : discontinued ? (
                // 판매 중지 + 미소유(작성자 본인) — 구매 불가
                <p className="text-sm mb-2" style={{ color: 'var(--color-on-surface-variant)' }}>판매 중지된 에셋은 구매할 수 없습니다.</p>
              ) : isFreeAsset ? (
                // 무료지만 비로그인 → 로그인 유도
                <button
                  onClick={() => navigate('/login')}
                  className="w-full py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 mb-2 hover:opacity-90 transition-opacity"
                  style={{ background: 'var(--color-primary)', color: '#fff' }}>
                  <span className="material-symbols-outlined text-base">login</span>
                  로그인 후 다운로드
                </button>
              ) : (
                <button
                  onClick={handlePurchase}
                  disabled={!isLoggedIn || purchasing}
                  className="w-full py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 mb-2 hover:opacity-90 transition-opacity disabled:opacity-50"
                  style={{ background: 'var(--color-primary)', color: '#fff' }}>
                  <span className="material-symbols-outlined text-base">shopping_cart</span>
                  {purchasing ? '결제창 여는 중…' : `구매하기 · ₩${Number(asset.price).toLocaleString()}`}
                </button>
              )}

              <button
                onClick={handleLike}
                disabled={discontinued}
                className="w-full py-2.5 rounded-xl text-sm font-bold transition-colors hover:bg-surface-container flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ border: `1px solid ${asset.isLiked ? '#e11d48' : 'var(--color-outline)'}`, color: asset.isLiked ? '#e11d48' : 'var(--color-on-surface-variant)' }}>
                <span className="material-symbols-outlined text-base"
                  style={{ fontVariationSettings: asset.isLiked ? "'FILL' 1" : "'FILL' 0" }}>favorite</span>
                좋아요 {asset.likeCount.toLocaleString()}
              </button>

              {/* 작성자 전용 — 수정 / 삭제 (판매 중지 후엔 둘 다 불가) */}
              {isAuthor && !discontinued && (
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => navigate(`/assets/${assetId}/edit`)}
                    className="flex-1 py-2.5 rounded-xl text-sm transition-colors hover:bg-surface-container flex items-center justify-center gap-1.5"
                    style={{ border: '1px solid var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                    <span className="material-symbols-outlined text-base">edit</span>
                    수정
                  </button>
                  <button
                    onClick={handleDelete}
                    disabled={deleting}
                    className="flex-1 py-2.5 rounded-xl text-sm transition-colors hover:bg-surface-container flex items-center justify-center gap-1.5 disabled:opacity-50"
                    style={{ border: '1px solid #e11d48', color: '#e11d48' }}>
                    <span className="material-symbols-outlined text-base">delete</span>
                    {deleting ? '삭제 중...' : '삭제'}
                  </button>
                </div>
              )}

              <div className="mt-4 space-y-1.5 text-xs" style={{ color: 'var(--color-on-surface-variant)' }}>
                <p className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm">update</span>
                  최종 업데이트: {new Date(asset.updatedAt).toLocaleDateString('ko-KR')}
                </p>
                <p className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm">calendar_today</span>
                  등록일: {new Date(asset.createdAt).toLocaleDateString('ko-KR')}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 하단: 설명 + 댓글 + 사이드바 */}
        <div className="flex flex-col lg:flex-row gap-8">
          <div className="lg:flex-1 min-w-0 space-y-10">
            {/* 설명 */}
            {asset.description && (
              <section>
                <h2 className="text-xl font-bold mb-4">에셋 설명</h2>
                <div className="rounded-2xl border p-6 text-sm leading-relaxed"
                  style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                  <p className="whitespace-pre-line">{asset.description}</p>
                  {asset.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-4">
                      {asset.tags.map(tag => (
                        <Link key={tag} to={`/assets?tag=${encodeURIComponent(tag)}`}
                          className="px-3 py-1 rounded-full text-xs hover:opacity-80 transition-opacity"
                          style={{ background: 'var(--color-surface-container)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                          #{tag}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* 댓글 */}
            <section>
              <h2 className="text-xl font-bold mb-4">댓글 ({asset.commentCount})</h2>

              {/* 평점 요약 (실제 데이터) */}
              <div className="rounded-2xl border p-5 mb-6" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
                {ratingSummary && ratingSummary.count >= MIN_RATINGS ? (
                  <div className="flex items-center gap-6">
                    <div className="text-center shrink-0">
                      <p className="text-5xl font-bold">{ratingSummary.average.toFixed(1)}</p>
                      <div className="mt-1"><StarRating value={ratingSummary.average} size={16} /></div>
                      <p className="text-xs mt-1" style={{ color: 'var(--color-on-surface-variant)' }}>{ratingSummary.count}개 평가</p>
                    </div>
                    <div className="flex-1 space-y-2">
                      {ratingSummary.distribution.map((cnt, i) => {
                        const star = 5 - i
                        const pct = ratingSummary.count > 0 ? Math.round((cnt / ratingSummary.count) * 100) : 0
                        return (
                          <div key={star} className="flex items-center gap-3 text-xs" style={{ color: 'var(--color-on-surface-variant)' }}>
                            <span className="w-5">{star}★</span>
                            <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-container)' }}>
                              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-accent)' }} />
                            </div>
                            <span className="w-8 text-right">{cnt}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 py-2" style={{ color: 'var(--color-on-surface-variant)' }}>
                    <StarRating value={0} size={18} />
                    <span className="text-sm">
                      아직 평가가 충분하지 않습니다{ratingSummary && ratingSummary.count > 0 ? ` (${ratingSummary.count}개)` : ''}.
                    </span>
                  </div>
                )}
              </div>

              {/* 리뷰 별점 입력 (평가 자격자만) */}
              {canReview && (
                <div className="flex items-center gap-3 mb-3 px-1">
                  <span className="text-sm font-bold" style={{ color: 'var(--color-on-surface)' }}>
                    {asset.myRating ? '내 평점' : '평점 남기기'}
                  </span>
                  <StarRating value={reviewRating} size={26} interactive onChange={setReviewRating} />
                  {reviewRating > 0 && (
                    <button type="button" onClick={() => setReviewRating(0)}
                      className="text-xs hover:underline" style={{ color: 'var(--color-on-surface-variant)' }}>지우기</button>
                  )}
                </div>
              )}

              {/* 댓글 입력 */}
              <div className="flex gap-3 mb-6">
                <div className="w-9 h-9 rounded-full shrink-0" style={{ background: 'linear-gradient(135deg, var(--color-primary), #1a3a6b)' }} />
                <div className="flex-1">
                  <textarea
                    rows={3}
                    value={commentText}
                    onChange={e => setCommentText(e.target.value)}
                    placeholder={discontinued ? '판매 중지된 에셋에는 댓글을 남길 수 없습니다.'
                      : isLoggedIn ? '댓글을 입력하세요...' : '로그인 후 댓글을 남길 수 있습니다.'}
                    disabled={!isLoggedIn || discontinued}
                    className="w-full px-4 py-3 rounded-xl text-sm resize-none outline-none disabled:opacity-50"
                    style={{ background: 'var(--color-surface-container-low)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface)' }}
                  />
                  {isLoggedIn && !discontinued && (
                    <div className="flex justify-end mt-2">
                      <button
                        onClick={handleComment}
                        disabled={submitting || !commentText.trim()}
                        className="px-4 py-2 rounded-xl text-sm font-bold disabled:opacity-50"
                        style={{ background: 'var(--color-primary)', color: '#fff' }}>
                        {submitting ? '등록 중...' : (canReview && reviewRating > 0 ? '리뷰 등록' : '등록')}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 댓글 목록 */}
              <div className="space-y-4">
                {comments.map(c => (
                  <div key={c.commentId} className="rounded-2xl border p-5"
                    style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full overflow-hidden shrink-0"
                          style={{ background: c.authorProfileImageUrl ? `url(${c.authorProfileImageUrl}) center/cover` : 'linear-gradient(135deg, var(--color-primary), #1a3a6b)' }} />
                        <div>
                          <span className="font-bold text-sm">@{c.authorNickname}</span>
                          {c.rating != null && (
                            <span className="ml-2 align-middle"><StarRating value={c.rating} size={14} /></span>
                          )}
                          <p className="text-xs mt-0.5" style={{ color: 'var(--color-on-surface-variant)' }}>
                            {new Date(c.createdAt).toLocaleDateString('ko-KR')}
                          </p>
                        </div>
                      </div>
                    </div>
                    <p className="text-sm" style={{ color: c.isDeleted ? 'var(--color-outline-strong)' : 'var(--color-on-surface-variant)', fontStyle: c.isDeleted ? 'italic' : 'normal' }}>
                      {c.content}
                    </p>
                  </div>
                ))}
                {comments.length === 0 && (
                  <p className="text-sm text-center py-8" style={{ color: 'var(--color-outline-strong)' }}>첫 댓글을 남겨보세요!</p>
                )}
              </div>
            </section>
          </div>

          {/* 사이드바 */}
          <div className="w-full lg:w-80 shrink-0 space-y-4">
            {/* 작가 정보 */}
            <div className="rounded-2xl border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
              <p className="font-bold mb-3 text-sm">작가</p>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl overflow-hidden"
                  style={{ background: asset.authorProfileImageUrl ? `url(${asset.authorProfileImageUrl}) center/cover` : 'linear-gradient(135deg, #2c1810, #6b3020)' }} />
                <div>
                  <p className="font-bold text-sm">{asset.authorNickname}</p>
                </div>
              </div>
              <Link to={`/profile/${asset.authorNickname}`}
                className="block w-full text-center py-2 rounded-xl text-sm transition-colors hover:bg-surface-container"
                style={{ border: '1px solid var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                프로필 보기
              </Link>
            </div>

            {/* 에셋 상태 */}
            <div className="rounded-2xl border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
              <p className="font-bold mb-3 text-sm">에셋 정보</p>
              {[
                ['상태', discontinued ? '판매 중지' : '판매 중'],
                ['카테고리', asset.categoryName ?? '—'],
                ['조회수', asset.viewCount.toLocaleString()],
                ['등록일', new Date(asset.createdAt).toLocaleDateString('ko-KR')],
                ['라이선스', asset.licenseTypeName ?? '—'],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between py-2 border-b last:border-0 text-sm"
                  style={{ borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                  <span>{label}</span>
                  <span style={{ color: 'var(--color-on-surface)' }}>{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
