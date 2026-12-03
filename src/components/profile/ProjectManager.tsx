import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { editorApi, type ProjectSummary } from '../../api/editorApi'
import { toast } from '../../store/toastStore'
import { getErrorMessage } from '../../lib/errorUtils'
import { useFocusTrap } from '../../hooks/useFocusTrap'

type SortKey = 'updated' | 'created' | 'title'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'updated', label: '최근 수정순' },
  { key: 'created', label: '만든 순' },
  { key: 'title', label: '이름순' },
]

/** '방금 전 / 3분 전 / 2일 전' — 일주일이 넘으면 날짜 */
function ago(iso: string) {
  const d = new Date(iso)
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000)
  if (s < 60) return '방금 전'
  if (s < 3600) return `${Math.floor(s / 60)}분 전`
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`
  return d.toLocaleDateString('ko-KR')
}

interface Props {
  projects: ProjectSummary[]
  loaded: boolean
  /** 이름 바꾸기·삭제 뒤 목록·개수를 서버에서 다시 받음 */
  onChanged: () => void
}

/**
 * 마이페이지 '저장된 프로젝트'(12-03) — 열기만 되던 카드에 관리 기능.
 * 카드 ⋯ 메뉴(열기·이름 바꾸기·삭제), 선택 모드(여러 개 삭제), 정렬·검색(불러온 목록 안에서).
 * 삭제는 서버가 '삭제됨' 표시만 함(soft delete).
 */
export default function ProjectManager({ projects, loaded, onChanged }: Props) {
  const navigate = useNavigate()
  const [sort, setSort] = useState<SortKey>('updated')
  const [q, setQ] = useState('')
  const [menuFor, setMenuFor] = useState<number | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [rename, setRename] = useState<{ id: number; title: string } | null>(null)
  const [confirmDel, setConfirmDel] = useState<ProjectSummary[] | null>(null)
  const [busy, setBusy] = useState(false)
  const renameRef = useRef<HTMLDivElement>(null)
  const delRef = useRef<HTMLDivElement>(null)
  useFocusTrap(!!rename, renameRef, () => { if (!busy) setRename(null) })
  useFocusTrap(!!confirmDel, delRef, () => { if (!busy) setConfirmDel(null) })

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase()
    const list = k ? projects.filter(p => p.title.toLowerCase().includes(k)) : [...projects]
    list.sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, 'ko')
      : sort === 'created' ? b.createdAt.localeCompare(a.createdAt)
      : b.updatedAt.localeCompare(a.updatedAt))
    return list
  }, [projects, q, sort])

  const togglePick = (id: number) => setPicked(prev => {
    const n = new Set(prev)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })
  const endSelect = () => { setSelecting(false); setPicked(new Set()) }

  const doRename = async () => {
    if (!rename || busy) return
    const title = rename.title.trim()
    if (!title) { toast.error('이름을 입력해 주세요.'); return }
    if (title.length > 100) { toast.error('이름은 100자까지예요.'); return }
    setBusy(true)
    try {
      await editorApi.updateProject(rename.id, { title })
      toast.success('이름을 바꿨어요.')
      setRename(null)
      onChanged()
    } catch (e) {
      toast.error(getErrorMessage(e, '이름을 바꾸지 못했어요.'))
    } finally {
      setBusy(false)
    }
  }

  const doDelete = async () => {
    if (!confirmDel || busy) return
    setBusy(true)
    const results = await Promise.allSettled(confirmDel.map(p => editorApi.deleteProject(p.projectId)))
    const ok = results.filter(r => r.status === 'fulfilled').length
    const fail = results.length - ok
    if (ok) toast.success(ok === 1 ? '프로젝트를 삭제했어요.' : `프로젝트 ${ok}개를 삭제했어요.`)
    if (fail) toast.error(`${fail}개는 삭제하지 못했어요. 다시 시도해 주세요.`)
    setBusy(false)
    setConfirmDel(null)
    endSelect()
    onChanged()
  }

  const btn = 'px-3 py-1.5 rounded-lg text-sm font-bold transition-colors'
  const outline = { border: '1px solid var(--color-outline)', color: 'var(--color-on-surface-variant)' }

  return (
    <div>
      {/* 도구 줄: 검색 · 정렬 · 선택 */}
      {projects.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-base" style={{ color: 'var(--color-on-surface-variant)' }}>search</span>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="프로젝트 이름 검색" aria-label="프로젝트 이름 검색"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg text-sm outline-none"
              style={{ background: 'var(--color-surface-container)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface)' }} />
          </div>
          <select value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="정렬"
            className="px-2 py-1.5 rounded-lg text-sm"
            style={{ background: 'var(--color-surface-container)', border: '1px solid var(--color-outline)', color: 'var(--color-on-surface)' }}>
            {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <div className="ml-auto flex items-center gap-2">
            {selecting ? (
              <>
                <span className="text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>{picked.size}개 선택</span>
                <button type="button" className={btn} style={outline}
                  onClick={() => setPicked(picked.size === shown.length ? new Set() : new Set(shown.map(p => p.projectId)))}>
                  {picked.size === shown.length && shown.length > 0 ? '전체 해제' : '전체 선택'}
                </button>
                <button type="button" className={btn} disabled={picked.size === 0}
                  style={{ background: 'var(--color-error)', color: '#fff', opacity: picked.size === 0 ? 0.5 : 1 }}
                  onClick={() => setConfirmDel(projects.filter(p => picked.has(p.projectId)))}>
                  선택한 {picked.size}개 삭제
                </button>
                <button type="button" className={btn} style={outline} onClick={endSelect}>취소</button>
              </>
            ) : (
              <button type="button" className={btn} style={outline} onClick={() => { setSelecting(true); setMenuFor(null) }}>
                <span className="material-symbols-outlined text-base align-middle mr-1">checklist</span>선택
              </button>
            )}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
        {shown.map(p => {
          const isPicked = picked.has(p.projectId)
          const card = (
            <>
              <div className="aspect-video checkerboard bg-surface relative">
                {p.thumbnailUrl
                  ? <img src={p.thumbnailUrl} alt={p.title} className="w-full h-full object-contain" style={{ imageRendering: 'pixelated' }} />
                  : <div className="w-full h-full" style={{ background: 'linear-gradient(135deg, var(--color-surface), var(--color-surface-container))' }} />}
                {(p.isPublic ?? p.public) && (
                  <span className="absolute left-2 top-2 px-2 py-0.5 rounded-md text-[11px] font-bold" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>공개</span>
                )}
                {selecting && (
                  <span className="absolute right-2 top-2 w-6 h-6 rounded-md flex items-center justify-center"
                    style={{ background: isPicked ? 'var(--color-primary)' : 'rgba(0,0,0,0.55)', border: '2px solid #fff' }}>
                    {isPicked && <span className="material-symbols-outlined text-sm text-white">check</span>}
                  </span>
                )}
              </div>
              <div className="p-3 pr-10">
                <div className="font-bold text-sm truncate" title={p.title}>{p.title}</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--color-on-surface-variant)' }}>
                  {p.width}×{p.height} · {ago(p.updatedAt)} 수정
                </div>
              </div>
            </>
          )
          return (
            <div key={p.projectId} className="relative group rounded-xl border overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-xl"
              style={{ background: 'var(--color-surface-container)', borderColor: isPicked ? 'var(--color-primary)' : 'var(--color-outline)' }}>
              {selecting ? (
                <button type="button" className="block w-full text-left" aria-pressed={isPicked} onClick={() => togglePick(p.projectId)}>{card}</button>
              ) : (
                <Link to={`/editor?projectId=${p.projectId}`} className="block">{card}</Link>
              )}
              {!selecting && (
                <div className="absolute right-1.5 bottom-2">
                  <button type="button" aria-label={`${p.title} 메뉴`} aria-expanded={menuFor === p.projectId}
                    onClick={() => setMenuFor(menuFor === p.projectId ? null : p.projectId)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high"
                    style={{ color: 'var(--color-on-surface-variant)' }}>
                    <span className="material-symbols-outlined text-lg">more_vert</span>
                  </button>
                  {menuFor === p.projectId && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
                      <div role="menu" className="absolute right-0 bottom-9 z-50 w-40 rounded-lg border shadow-xl py-1"
                        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
                        {[
                          { icon: 'edit_square', label: '에디터에서 열기', on: () => navigate(`/editor?projectId=${p.projectId}`) },
                          { icon: 'drive_file_rename_outline', label: '이름 바꾸기', on: () => setRename({ id: p.projectId, title: p.title }) },
                          { icon: 'delete', label: '삭제', on: () => setConfirmDel([p]), danger: true },
                        ].map(m => (
                          <button key={m.label} type="button" role="menuitem"
                            onClick={() => { setMenuFor(null); m.on() }}
                            className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left hover:bg-surface-container-high"
                            style={{ color: m.danger ? 'var(--color-error)' : 'var(--color-on-surface)' }}>
                            <span className="material-symbols-outlined text-base">{m.icon}</span>{m.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {loaded && projects.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center py-20 gap-3">
            <span className="material-symbols-outlined text-4xl" style={{ color: 'var(--color-outline)' }}>folder_open</span>
            <p className="text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>저장된 프로젝트가 없습니다.</p>
          </div>
        )}
        {loaded && projects.length > 0 && shown.length === 0 && (
          <p className="col-span-full text-sm py-10 text-center" style={{ color: 'var(--color-on-surface-variant)' }}>'{q}'(이)가 들어간 프로젝트가 없어요.</p>
        )}
      </div>

      {/* 이름 바꾸기 */}
      {rename && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => { if (!busy) setRename(null) }}>
          <div ref={renameRef} role="dialog" aria-modal="true" aria-labelledby="rename-title" onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
            <h3 id="rename-title" className="font-bold mb-3">이름 바꾸기</h3>
            <input autoFocus value={rename.title} maxLength={100}
              onChange={e => setRename({ ...rename, title: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') void doRename() }}
              aria-label="새 이름"
              className="w-full px-3 py-2 rounded-lg text-sm outline-none"
              style={{ background: 'var(--color-surface-container)', border: '1px solid var(--color-primary)', color: 'var(--color-on-surface)' }} />
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" className={btn} style={outline} disabled={busy} onClick={() => setRename(null)}>취소</button>
              <button type="button" className={btn} disabled={busy} onClick={() => void doRename()}
                style={{ background: 'var(--color-primary)', color: '#fff' }}>{busy ? '바꾸는 중…' : '바꾸기'}</button>
            </div>
          </div>
        </div>
      )}

      {/* 삭제 확인 */}
      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => { if (!busy) setConfirmDel(null) }}>
          <div ref={delRef} role="alertdialog" aria-modal="true" aria-labelledby="del-title" onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
            <h3 id="del-title" className="font-bold mb-2">
              {confirmDel.length === 1 ? `'${confirmDel[0].title}' 프로젝트를 삭제할까요?` : `프로젝트 ${confirmDel.length}개를 삭제할까요?`}
            </h3>
            <p className="text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>삭제하면 목록과 에디터에서 다시 열 수 없어요.</p>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" className={btn} style={outline} disabled={busy} onClick={() => setConfirmDel(null)}>취소</button>
              <button type="button" className={btn} disabled={busy} onClick={() => void doDelete()}
                style={{ background: 'var(--color-error)', color: '#fff' }}>{busy ? '삭제 중…' : '삭제'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
