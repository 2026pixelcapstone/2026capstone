import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Users, Image as ImageIcon, Package, Handshake, Wallet, Trophy, RefreshCw } from 'lucide-react'
import { adminApi, type AdminSummary } from '../../api/adminApi'
import { getErrorMessage } from '../../lib/errorUtils'

/**
 * (12-02) 종합 대시보드 — 예전 시안의 가짜 숫자를 지우고 서버에서 센 실제 숫자만 보여 줌(GET /api/admin/summary).
 * 아직 API가 없는 관리 기능(사용자·신고·정산 등)은 메뉴에서 숨기고 아래에 '준비 중'으로만 안내.
 */
const won = (n: number) => `₩${Math.round(n).toLocaleString('ko-KR')}`

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminSummary | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [at, setAt] = useState<Date | null>(null)
  const reqRef = useRef(0)

  const load = useCallback(async () => {
    const id = ++reqRef.current
    setLoading(true); setError('')
    try {
      const res = await adminApi.summary()
      if (id !== reqRef.current) return
      setData(res.data.data); setAt(new Date())
    } catch (e) {
      if (id === reqRef.current) setError(getErrorMessage(e, '숫자를 불러오지 못했습니다.'))
    } finally {
      if (id === reqRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const stats = data ? [
    { label: '활성 회원', value: `${data.users.toLocaleString('ko-KR')}명`, sub: `오늘 가입 ${data.usersToday}명`, icon: Users, color: 'text-blue-600' },
    { label: '갤러리 작품', value: `${data.posts.toLocaleString('ko-KR')}개`, sub: `오늘 올라옴 ${data.postsToday}개`, icon: ImageIcon, color: 'text-violet-600' },
    { label: '판매 중 에셋', value: `${data.assets.toLocaleString('ko-KR')}개`, sub: '판매 중지 제외', icon: Package, color: 'text-emerald-600' },
    { label: '진행 중 커미션', value: `${data.activeCommissions}건`, sub: '결제 대기·작업 중·검토', icon: Handshake, color: 'text-amber-600' },
    { label: '오늘 결제', value: won(data.paymentAmountToday), sub: `완료 ${data.paymentsToday}건`, icon: Wallet, color: 'text-green-600' },
    { label: '공개 예정 챌린지 주제', value: `${data.challengeTopicsUpcoming}개`, sub: '4개 미만이면 AI가 보충', icon: Trophy, color: 'text-orange-600' },
  ] : []

  return (
    <div className="space-y-10">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">종합 대시보드</h1>
          <p className="text-sm text-gray-500 mt-1">
            서버에서 센 실제 숫자예요. '오늘'은 한국 시간 0시부터.{at && ` · ${at.toLocaleTimeString('ko-KR')} 기준`}
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> 새로고침
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 text-red-700 px-5 py-4 text-sm">{error}</div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {!data && loading
          ? Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-32 rounded-xl bg-gray-100 animate-pulse" />)
          : stats.map((s) => (
            <div key={s.label} className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 font-medium">{s.label}</p>
                <p className="text-2xl font-bold mt-1 text-gray-900">{s.value}</p>
                <p className="text-xs text-gray-400 mt-2">{s.sub}</p>
              </div>
              <div className={`p-3 rounded-lg bg-gray-50 ${s.color}`}><s.icon size={24} /></div>
            </div>
          ))}
      </div>

      <section>
        <h2 className="text-lg font-bold text-gray-800 mb-4">관리 도구</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Link to="/admin/challenge-topics" className="block p-6 rounded-xl border border-gray-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors">
            <p className="font-bold text-gray-900">챌린지 주제 관리</p>
            <p className="text-sm text-gray-500 mt-1">공개 예정 주제를 보고, 추가·수정·사용 중지하거나 AI로 보충해요.</p>
          </Link>
          <Link to="/admin/canvas" className="block p-6 rounded-xl border border-gray-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors">
            <p className="font-bold text-gray-900">공동 캔버스 관리</p>
            <p className="text-sm text-gray-500 mt-1">이번 시즌에 특정 사용자가 찍은 칸을 한 번에 되돌려요.</p>
          </Link>
        </div>
        <p className="text-xs text-gray-400 mt-4">사용자·신고·콘텐츠·정산 등 다른 관리 기능은 준비 중이라 메뉴에서 숨겨 두었어요.</p>
      </section>
    </div>
  )
}
