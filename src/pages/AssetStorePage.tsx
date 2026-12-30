import { useState, useEffect, useRef, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { assetApi, type AssetSummary, type AssetCategory } from '../api/assetApi'
import { useAuthStore } from '../store/authStore'
import { useBlockStore } from '../store/blockStore'
import TagBlockMenu from '../components/TagBlockMenu'
import { useEmailGate } from '../hooks/useEmailGate'

export default function AssetStorePage() {
  const navigate = useNavigate()
  const { accessToken } = useAuthStore(state => state)
  const { blockedUserIds, blockedTags, loaded: blocksLoaded } = useBlockStore()
  const isLoggedIn = !!accessToken
  const { blocked: gateBlocked, guard: gate, gateProps } = useEmailGate()
  const [searchParams, setSearchParams] = useSearchParams()
  // 상단 카테고리 필터(categoryId) / 카드 태그 클릭 필터(tag) — 둘 중 하나만 활성
  const activeCategoryId = searchParams.get('category')
  const activeTag = searchParams.get('tag')
  const [categories, setCategories] = useState<AssetCategory[]>([])
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all')
  const [sort, setSort] = useState('createdAt,desc')
  const [keyword, setKeyword] = useState('')
  const [inputValue, setInputValue] = useState('')

  useEffect(() => {
    // 에셋이 하나도 없는 카테고리는 버튼에서 뺌(눌러도 빈 목록이라 미완성처럼 보임). 개수 조회가 실패하면 그 카테고리는 그대로 보여 줌
    assetApi.getCategories()
      .then(async res => {
        const all = res.data.data
        const counts = await Promise.all(all.map(c =>
          assetApi.getList({ categoryId: c.categoryId, page: 0, size: 1 })
            .then(r => r.data.data.totalElements)
            .catch(() => 1)))
        setCategories(all.filter((_, i) => counts[i] > 0))
      })
      .catch(err => console.error('카테고리 목록 로드 실패:', err))
  }, [])

  // 상단 카테고리 버튼 — categoryId 필터(null=전체). 태그 필터는 해제.
  const handleCategoryFilter = (categoryId: number | null) => {
    setKeyword('')
    setInputValue('')
    setSearchParams(categoryId != null ? { category: String(categoryId) } : {}, { replace: false })
  }
  // 카드의 태그 칩 클릭 — 태그 필터. 카테고리 필터는 해제.
  const handleCategorySelect = (tag: string) => {
    setKeyword('')
    setInputValue('')
    setSearchParams({ tag }, { replace: false })
  }
  const [assets, setAssets] = useState<AssetSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [totalStats, setTotalStats] = useState({ total: 0 })
  const inputRef = useRef<HTMLInputElement>(null)

  // 차단한 유저/태그가 포함된 에셋은 피드에서 숨김 (갤러리와 동일 정책)
  // 차단 목록 로드 전(비로그인 또는 미로드)에는 필터를 적용하지 않아 깜빡임 방지
  const visibleAssets = useMemo(
    () => (isLoggedIn && blocksLoaded)
      ? assets.filter(a =>
          !blockedUserIds.includes(a.authorId) &&
          !a.tags?.some(tag => blockedTags.includes(tag))
        )
      : assets,
    [assets, blockedUserIds, blockedTags, isLoggedIn, blocksLoaded]
  )

  useEffect(() => {
    setPage(0)
    setAssets([])
  }, [priceFilter, activeCategoryId, activeTag, sort, keyword])

  useEffect(() => {
    const fetch = async () => {
      setLoading(true)
      try {
        let content: AssetSummary[]
        let last: boolean
        let totalElements: number

        if (keyword.trim()) {
          const res = await assetApi.search(keyword.trim(), { page, size: 8 })
          content = res.data.data.content
          last = res.data.data.last
          totalElements = res.data.data.totalElements
        } else if (activeTag) {
          const isFree = priceFilter === 'all' ? undefined : priceFilter === 'free'
          const res = await assetApi.getByTag(activeTag, { page, size: 8, sort, isFree })
          content = res.data.data.content
          last = res.data.data.last
          totalElements = res.data.data.totalElements
        } else {
          const isFree = priceFilter === 'all' ? undefined : priceFilter === 'free'
          // categoryId는 숫자만 (URL 수동편집 ?category=abc 같은 NaN 차단)
          const parsedCategoryId = activeCategoryId ? Number(activeCategoryId) : undefined
          const res = await assetApi.getList({
            isFree,
            categoryId: parsedCategoryId != null && !Number.isNaN(parsedCategoryId) ? parsedCategoryId : undefined,
            page, size: 8, sort,
          })
          content = res.data.data.content
          last = res.data.data.last
          totalElements = res.data.data.totalElements
        }

        setAssets(prev => page === 0 ? content : [...prev, ...content])
        setHasMore(!last)
        if (page === 0) setTotalStats({ total: totalElements })
      } catch {
        // 에러 시 유지
      } finally {
        setLoading(false)
      }
    }
    fetch()
  }, [page, priceFilter, sort, keyword, activeCategoryId, activeTag])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setKeyword(inputValue.trim())
  }

  const clearSearch = () => {
    setKeyword('')
    setInputValue('')
    inputRef.current?.focus()
  }

  return (
    <div style={{ background: 'var(--color-background)' }}>
      {/* 히어로 */}
      <div className="relative py-20 px-8 text-center overflow-hidden"
        style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 30%, transparent) 0%, var(--color-surface) 50%, var(--color-background) 100%)' }}>
        <div className="absolute inset-0 opacity-5"
          style={{ backgroundImage: 'radial-gradient(circle, var(--color-primary) 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
        <div className="relative z-10">
          <h1 className="text-5xl font-bold mb-3 tracking-tight">에셋 스토어</h1>
          <p className="text-base mb-8" style={{ color: 'var(--color-on-surface-variant)' }}>최고의 픽셀아트 에셋을 발견하고, 만들고, 공유하세요</p>
          <div className="flex justify-center gap-10">
            <div className="text-center">
              <p className="text-3xl font-bold" style={{ color: 'var(--color-primary)' }}>
                {totalStats.total > 0 ? totalStats.total.toLocaleString() : '—'}
              </p>
              <p className="text-sm mt-1" style={{ color: 'var(--color-on-surface-variant)' }}>에셋</p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-8 py-8 pb-16">

        {/* 필터 바 + 검색창 (항상 표시) */}
        <div className="flex items-center gap-4 mb-8 flex-wrap">
          {/* 왼쪽: 필터 칩 (검색 중이 아닐 때) 또는 검색 결과 카운트 */}
          {!keyword ? (
            <>
              <div className="flex gap-2">
                {([['all', '전체'], ['free', '무료'], ['paid', '유료']] as const).map(([val, label]) => (
                  <button key={val} onClick={() => setPriceFilter(val)}
                    className="px-5 py-2.5 rounded-full text-sm font-bold transition-colors"
                    style={priceFilter === val
                      ? { background: 'var(--color-primary)', color: '#fff' }
                      : { background: 'var(--color-surface-container)', color: 'var(--color-on-surface-variant)', border: '1px solid var(--color-outline)' }}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="w-px h-6" style={{ background: 'var(--color-surface-container-highest)' }} />
              <div className="flex gap-2 flex-wrap">
                <button onClick={() => handleCategoryFilter(null)}
                  className="px-5 py-2.5 rounded-full text-sm font-bold transition-colors"
                  style={!activeCategoryId && !activeTag
                    ? { background: 'var(--color-primary)', color: '#fff' }
                    : { background: 'var(--color-surface-container)', color: 'var(--color-on-surface-variant)', border: '1px solid var(--color-outline)' }}>
                  전체
                </button>
                {categories.map(cat => (
                  <button key={cat.categoryId} onClick={() => handleCategoryFilter(cat.categoryId)}
                    className="px-5 py-2.5 rounded-full text-sm font-bold transition-colors"
                    style={activeCategoryId === String(cat.categoryId)
                      ? { background: 'var(--color-primary)', color: '#fff' }
                      : { background: 'var(--color-surface-container)', color: 'var(--color-on-surface-variant)', border: '1px solid var(--color-outline)' }}>
                    {cat.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>
              <span style={{ color: 'var(--color-on-surface)' }}>"{keyword}"</span> 검색 결과&nbsp;
              {loading ? '...' : `${totalStats.total}건`}
            </p>
          )}

          {/* 오른쪽: 업로드 버튼 + 검색창 + 정렬 */}
          <div className="w-full md:w-auto md:ml-auto flex flex-wrap md:flex-nowrap items-center gap-3">
            <button
              onClick={gate(() => accessToken ? navigate('/assets/create') : navigate('/login'))}
              {...gateProps}
              className={`w-full md:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold transition-colors ${gateBlocked ? 'opacity-50 cursor-not-allowed' : ''}`}
              style={{ background: 'var(--color-primary)', color: '#fff' }}>
              {gateBlocked && <span className="material-symbols-outlined text-base">lock</span>}
              + 에셋 업로드
            </button>
            <form onSubmit={handleSearch} className="flex-1 min-w-0 md:flex-none">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-base"
                  style={{ color: 'var(--color-on-surface-variant)' }}>search</span>
                <input
                  ref={inputRef}
                  value={inputValue}
                  onChange={e => setInputValue(e.target.value)}
                  placeholder="에셋 검색..."
                  className="w-full md:w-[200px] pl-10 pr-8 py-2.5 rounded-xl text-sm outline-none"
                  style={{ background: 'var(--color-surface-container)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface)' }}
                />
                {(inputValue || keyword) && (
                  <button type="button" onClick={clearSearch}
                    className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors hover:text-white"
                    style={{ color: 'var(--color-on-surface-variant)' }}>
                    <span className="material-symbols-outlined text-sm">close</span>
                  </button>
                )}
              </div>
            </form>
            {!keyword && (
              <select
                value={sort}
                onChange={e => setSort(e.target.value)}
                className="appearance-none px-5 py-2.5 rounded-xl text-sm outline-none"
                style={{ background: 'var(--color-surface-container)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface)' }}>
                <option value="createdAt,desc">최신순</option>
                <option value="downloadCount,desc">인기순</option>
                <option value="averageRating,desc">평점순</option>
                <option value="price,asc">낮은 가격순</option>
                <option value="price,desc">높은 가격순</option>
              </select>
            )}
          </div>
        </div>

        {/* 그리드 */}
        {loading && assets.length === 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse rounded-2xl overflow-hidden" style={{ background: 'var(--color-surface-container)' }}>
                <div className="aspect-square" style={{ background: 'var(--color-surface-container-highest)' }} />
                <div className="p-4 space-y-2">
                  <div className="h-3 rounded" style={{ background: 'var(--color-surface-container-highest)', width: '70%' }} />
                  <div className="h-3 rounded" style={{ background: 'var(--color-surface-container-highest)', width: '40%' }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5">
              {visibleAssets.map(item => (
                <div key={item.assetId} className="group relative">
                  <TagBlockMenu tags={item.tags} />
                  <Link to={`/assets/${item.assetId}`}
                  className="block rounded-2xl overflow-hidden border transition-all hover:border-primary/50 hover:-translate-y-1"
                  style={{ background: 'var(--color-surface-container)', borderColor: 'var(--color-outline)' }}>
                  <div className="aspect-square checkerboard relative bg-surface">
                    {item.thumbnailUrl
                      ? <img src={item.thumbnailUrl} alt={item.title} className="w-full h-full object-cover" style={{ imageRendering: 'pixelated' }} />
                      : <div className="w-full h-full" style={{ background: 'linear-gradient(135deg, var(--color-surface), var(--color-surface-container))' }} />
                    }
                    {(() => {
                      const isFree = item.isFree || item.price === 0
                      return (
                        <>
                          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg text-xs font-bold border"
                            style={isFree
                              ? { background: 'color-mix(in srgb, var(--color-success) 20%, transparent)', color: 'var(--color-success)', borderColor: 'color-mix(in srgb, var(--color-success) 30%, transparent)' }
                              : { background: 'color-mix(in srgb, var(--color-primary) 20%, transparent)', color: 'var(--color-primary)', borderColor: 'color-mix(in srgb, var(--color-primary) 30%, transparent)' }}>
                            {isFree ? '무료' : `₩${item.price.toLocaleString()}`}
                          </div>
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <span className="px-4 py-2 rounded-lg text-sm font-bold"
                              style={{ background: 'var(--color-primary)', color: '#fff' }}>
                              {isFree ? '다운로드' : '구매하기'}
                            </span>
                          </div>
                        </>
                      )
                    })()}
                  </div>
                  <div className="p-4">
                    <h3 className="font-bold text-sm mb-1 truncate">{item.title}</h3>
                    <p className="text-xs mb-2" style={{ color: 'var(--color-on-surface-variant)' }}>@{item.authorNickname}</p>
                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-2">
                        {item.tags.slice(0, 3).map(tag => (
                          <span key={tag}
                            role="button" tabIndex={0}
                            onClick={e => { e.preventDefault(); handleCategorySelect(tag) }}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCategorySelect(tag) } }}
                            className="px-2 py-0.5 rounded-full text-xs cursor-pointer hover:opacity-80 transition-opacity"
                            style={{ background: 'var(--color-surface)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--color-on-surface-variant)' }}>
                      {item.reviewCount >= 4 && (
                        <span className="flex items-center gap-1" style={{ color: 'var(--color-accent)' }}>
                          <span className="material-symbols-outlined text-xs" style={{ fontVariationSettings: "'FILL' 1" }}>star</span>
                          {item.averageRating.toFixed(1)}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs">favorite</span>
                        {item.likeCount.toLocaleString()}
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs">download</span>
                        {item.downloadCount.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </Link>
                </div>
              ))}
            </div>

            {hasMore && (
              <div className="flex justify-center mt-10">
                <button
                  onClick={() => setPage(p => p + 1)}
                  disabled={loading}
                  className="px-10 py-3.5 rounded-xl font-bold disabled:opacity-50"
                  style={{ background: 'var(--color-surface-container)', color: 'var(--color-primary)', border: '1px solid var(--color-outline)' }}>
                  {loading ? '불러오는 중...' : '더 보기'}
                </button>
              </div>
            )}

            {!loading && visibleAssets.length === 0 && (
              <div className="flex flex-col items-center justify-center py-32 gap-4">
                <span className="material-symbols-outlined text-5xl" style={{ color: 'var(--color-outline)' }}>
                  {keyword ? 'search_off' : 'inventory_2'}
                </span>
                <p style={{ color: 'var(--color-on-surface-variant)' }}>
                  {keyword ? `"${keyword}"에 대한 검색 결과가 없습니다.` : '에셋이 없습니다.'}
                </p>
                {keyword && (
                  <button onClick={clearSearch}
                    className="text-sm font-bold hover:underline"
                    style={{ color: 'var(--color-primary)' }}>
                    전체 에셋 보기
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
