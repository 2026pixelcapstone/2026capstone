import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Sparkles, Pencil, Check, X, EyeOff, Eye } from 'lucide-react'
import { adminApi, type ChallengeTopicItem, type TopicSearch } from '../../api/adminApi'
import { getErrorMessage } from '../../lib/errorUtils'
import { toast } from '../../store/toastStore'

/**
 * (12-02) 챌린지 주제 관리 — 이미 있던 /api/admin/challenge-topics(C-2b)를 화면에 연결.
 * 목록은 공개 예정 순서. 주제 2~10자·설명 100자·중복 검사는 서버가 하고, 여기서는 오류 문구만 보여 줌.
 */
const SOURCE_LABEL: Record<string, string> = { SEED: '기본', AI: 'AI', ADMIN: '관리자' }
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString('ko-KR') : '')

export default function ChallengeTopicPage() {
  const [filter, setFilter] = useState<TopicSearch>({ used: 'unused', status: '', source: '' })
  const [items, setItems] = useState<ChallengeTopicItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [newTopic, setNewTopic] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [edit, setEdit] = useState<{ id: number; topic: string; desc: string } | null>(null)
  const reqRef = useRef(0)

  const load = useCallback(async (f: TopicSearch) => {
    const id = ++reqRef.current
    setLoading(true); setError('')
    try {
      const res = await adminApi.topics({ ...f, size: 100 })
      if (id !== reqRef.current) return
      setItems(res.data.data.content); setTotal(res.data.data.totalElements)
    } catch (e) {
      if (id === reqRef.current) setError(getErrorMessage(e, '주제 목록을 불러오지 못했습니다.'))
    } finally {
      if (id === reqRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => { void load(filter) }, [filter, load])

  /** 쓰기 공통: 실행 → 성공 문구 → 목록 다시 받기(실패면 서버 문구) */
  const act = async <T,>(run: () => Promise<T>, ok: string | ((r: T) => string)) => {
    if (busy) return
    setBusy(true)
    try {
      const r = await run()
      toast.success(typeof ok === 'string' ? ok : ok(r))
      await load(filter)
      return true
    } catch (e) {
      toast.error(getErrorMessage(e, '처리하지 못했습니다.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async () => {
    const t = newTopic.trim()
    if (!t) return
    if (await act(() => adminApi.createTopic(t, newDesc.trim()), `'${t}' 주제를 맨 뒤에 추가했습니다.`)) {
      setNewTopic(''); setNewDesc('')
    }
  }
  const saveEdit = async () => {
    if (!edit) return
    if (await act(() => adminApi.updateTopic(edit.id, edit.topic.trim(), edit.desc.trim()), '주제를 고쳤습니다.')) setEdit(null)
  }
  const replenish = () => act(() => adminApi.replenishTopics(),
    (r) => r.data.data.added > 0 ? `AI가 주제 ${r.data.data.added}개를 맨 뒤에 추가했습니다.` : 'AI가 새 주제를 만들지 못했습니다(겹치는 주제 제외).')

  const sel = 'h-10 px-3 rounded-lg border border-gray-200 bg-white text-sm text-gray-700'
  const input = 'h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-blue-500'

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">챌린지 주제 관리</h1>
          <p className="text-sm text-gray-500 mt-1">매주 월요일 0시에 위에서부터 차례로 공개돼요. 공개 전 주제가 4개 미만이면 AI가 자동으로 채워요.</p>
        </div>
        <button type="button" onClick={() => void replenish()} disabled={busy}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 disabled:opacity-50">
          <Sparkles size={16} /> AI로 지금 보충
        </button>
      </div>

      {/* 추가 */}
      <form className="flex flex-wrap gap-3 items-end p-5 rounded-xl bg-gray-50 border border-gray-100"
        onSubmit={(e) => { e.preventDefault(); void add() }}>
        <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
          주제(2~10자)
          <input value={newTopic} onChange={(e) => setNewTopic(e.target.value)} maxLength={10} className={`${input} w-48`} placeholder="예: 눈 오는 마을" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 flex-1 min-w-[240px]">
          설명(선택, 100자)
          <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} maxLength={100} className={input} placeholder="참가자에게 보일 한 줄 설명" />
        </label>
        <button type="submit" disabled={busy || !newTopic.trim()}
          className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50">
          <Plus size={16} /> 맨 뒤에 추가
        </button>
      </form>

      {/* 거르기 */}
      <div className="flex flex-wrap gap-3 items-center">
        <select aria-label="공개 여부" className={sel} value={filter.used}
          onChange={(e) => setFilter((f) => ({ ...f, used: e.target.value as TopicSearch['used'] }))}>
          <option value="unused">공개 전</option><option value="used">이미 공개</option><option value="all">전체</option>
        </select>
        <select aria-label="상태" className={sel} value={filter.status}
          onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value as TopicSearch['status'] }))}>
          <option value="">상태 전체</option><option value="ACTIVE">사용</option><option value="DISABLED">사용 중지</option>
        </select>
        <select aria-label="출처" className={sel} value={filter.source}
          onChange={(e) => setFilter((f) => ({ ...f, source: e.target.value as TopicSearch['source'] }))}>
          <option value="">출처 전체</option><option value="SEED">기본</option><option value="AI">AI</option><option value="ADMIN">관리자</option>
        </select>
        <span className="text-sm text-gray-500">{loading ? '불러오는 중…' : `${total}개`}</span>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 text-red-700 px-5 py-4 text-sm">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-left">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold w-16">순서</th>
              <th scope="col" className="px-4 py-3 font-semibold">주제 · 설명</th>
              <th scope="col" className="px-4 py-3 font-semibold w-20">출처</th>
              <th scope="col" className="px-4 py-3 font-semibold w-24">상태</th>
              <th scope="col" className="px-4 py-3 font-semibold w-28">공개일</th>
              <th scope="col" className="px-4 py-3 font-semibold w-44 text-right">관리</th>
            </tr>
          </thead>
          <tbody>
            {!loading && items.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">해당하는 주제가 없어요.</td></tr>
            )}
            {items.map((t) => {
              const editing = edit?.id === t.topicId
              return (
                <tr key={t.topicId} className={`border-t border-gray-100 ${t.status === 'DISABLED' ? 'text-gray-400' : 'text-gray-800'}`}>
                  <td className="px-4 py-3">{t.sortOrder}</td>
                  <td className="px-4 py-3">
                    {editing ? (
                      <div className="flex flex-col gap-2">
                        <input aria-label="주제 수정" value={edit.topic} maxLength={10} className={`${input} w-48`}
                          onChange={(e) => setEdit({ ...edit, topic: e.target.value })} />
                        <input aria-label="설명 수정" value={edit.desc} maxLength={100} className={input}
                          onChange={(e) => setEdit({ ...edit, desc: e.target.value })} />
                      </div>
                    ) : (
                      <>
                        <p className="font-semibold">{t.topic}</p>
                        {t.description && <p className="text-xs text-gray-500 mt-0.5">{t.description}</p>}
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3">{SOURCE_LABEL[t.source] ?? t.source}</td>
                  <td className="px-4 py-3">{t.status === 'ACTIVE' ? '사용' : '사용 중지'}</td>
                  <td className="px-4 py-3">{t.usedAt ? date(t.usedAt) : <span className="text-gray-400">공개 전</span>}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {editing ? (
                        <>
                          <button type="button" onClick={() => void saveEdit()} disabled={busy} aria-label="저장"
                            className="p-2 rounded-lg text-blue-600 hover:bg-blue-50 disabled:opacity-50"><Check size={16} /></button>
                          <button type="button" onClick={() => setEdit(null)} aria-label="취소"
                            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"><X size={16} /></button>
                        </>
                      ) : (
                        <>
                          <button type="button" disabled={busy} aria-label={`${t.topic} 고치기`}
                            onClick={() => setEdit({ id: t.topicId, topic: t.topic, desc: t.description ?? '' })}
                            className="p-2 rounded-lg text-gray-600 hover:bg-gray-100 disabled:opacity-50"><Pencil size={16} /></button>
                          <button type="button" disabled={busy}
                            onClick={() => void act(() => adminApi.setTopicStatus(t.topicId, t.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'),
                              t.status === 'ACTIVE' ? `'${t.topic}' 사용을 중지했습니다.` : `'${t.topic}'을 다시 사용합니다.`)}
                            className="flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                            {t.status === 'ACTIVE' ? <><EyeOff size={14} /> 사용 중지</> : <><Eye size={14} /> 다시 사용</>}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {total > items.length && <p className="text-xs text-gray-400">앞의 {items.length}개만 보여요. 거르기로 범위를 좁혀 주세요.</p>}
    </div>
  )
}
