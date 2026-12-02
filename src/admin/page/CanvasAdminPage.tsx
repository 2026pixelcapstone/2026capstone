import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Undo2 } from 'lucide-react'
import { adminApi } from '../../api/adminApi'
import { userApi } from '../../api/userApi'
import { getErrorMessage } from '../../lib/errorUtils'
import { toast } from '../../store/toastStore'

/**
 * (12-02) 공동 캔버스 관리 — 이미 있던 POST /api/admin/canvas/revert 연결.
 * 닉네임으로 사용자를 찾아(프로필 조회 API) 확인한 뒤, 이번 시즌 그 사용자의 찍기를 모두 빼고 판을 다시 만든다.
 * 칸마다 남은 마지막 기록으로 다시 그리므로, 다른 사람이 나중에 찍은 칸은 그대로·그 사람이 덮었던 칸은 이전 색으로 돌아감.
 */
export default function CanvasAdminPage() {
  const [name, setName] = useState('')
  const [found, setFound] = useState<{ userId: number; nickname: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<{ nickname: string; reverted: number; seasonId: number } | null>(null)

  const find = async () => {
    const n = name.trim()
    if (!n || busy) return
    setBusy(true); setFound(null)
    try {
      const u = (await userApi.getUserByNickname(n)).data.data
      setFound({ userId: u.userId, nickname: u.nickname })
    } catch (e) {
      toast.error(getErrorMessage(e, '그 닉네임의 사용자를 찾지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  const revert = async () => {
    if (!found || busy) return
    if (!window.confirm(`'${found.nickname}'(#${found.userId})이 이번 시즌에 찍은 칸을 모두 빼고 판을 다시 만듭니다.\n되돌릴 수 없어요. 계속할까요?`)) return
    setBusy(true)
    try {
      const r = (await adminApi.revertCanvasUser(found.userId)).data.data
      setLast({ nickname: found.nickname, reverted: Number(r.reverted), seasonId: Number(r.seasonId) })
      toast.success(`'${found.nickname}'의 찍기 ${Number(r.reverted)}번을 되돌렸습니다.`)
      setFound(null); setName('')
    } catch (e) {
      toast.error(getErrorMessage(e, '되돌리지 못했습니다.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">공동 캔버스 관리</h1>
        <p className="text-sm text-gray-500 mt-1">
          낙서·도배처럼 문제가 된 사용자의 이번 시즌 찍기를 한 번에 되돌려요.
          다른 사람이 나중에 찍은 칸은 그대로 두고, 그 사람이 덮었던 칸은 이전 색으로 돌아가요.
        </p>
      </div>

      <form className="flex flex-wrap gap-3 items-end p-5 rounded-xl bg-gray-50 border border-gray-100"
        onSubmit={(e) => { e.preventDefault(); void find() }}>
        <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
          닉네임
          <input value={name} onChange={(e) => { setName(e.target.value); setFound(null) }}
            className="h-10 w-56 px-3 rounded-lg border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-blue-500" placeholder="프로필 주소의 이름" />
        </label>
        <button type="submit" disabled={!name.trim() || busy}
          className="flex items-center gap-1.5 h-10 px-4 rounded-lg border border-gray-300 bg-white text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          <Search size={16} /> 찾기
        </button>
      </form>

      {found && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 rounded-xl border border-red-200 bg-red-50/50">
          <p className="text-sm text-gray-800"><b>{found.nickname}</b> <span className="text-gray-500">#{found.userId}</span></p>
          <button type="button" onClick={() => void revert()} disabled={busy}
            className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-red-600 text-white text-sm font-bold hover:bg-red-700 disabled:opacity-50">
            <Undo2 size={16} /> {busy ? '되돌리는 중…' : '이번 시즌 찍은 칸 되돌리기'}
          </button>
        </div>
      )}

      {last && (
        <p role="status" className="text-sm text-gray-700">
          시즌 #{last.seasonId}: '{last.nickname}'의 찍기 <b>{last.reverted}</b>번을 되돌렸어요.
        </p>
      )}

      <p className="text-xs text-gray-400">
        판은 <Link to="/community/canvas" className="underline">공동 캔버스</Link>에서 확인하세요. 되돌린 뒤에는 보고 있던 사람들 화면도 새 판으로 바뀌어요.
      </p>
    </div>
  )
}
