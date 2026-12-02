import { useRef, useState } from 'react'
import type Konva from 'konva'
import { aiApi, type RelatedPost } from '../../../api/aiApi'
import { toast } from '../../../store/toastStore'
import { getErrorMessage } from '../../../lib/errorUtils'
import { extractUsedColors } from '../../../utils/colorExtract'
import type { AiTool } from '../../../type/editor'
import { AiCard, AiIntro, AiLabel, AiNotes, AiPrimary, AiResultHead, AiSeg, AiSecondary } from './AiUi'

type ColorTool = Extract<AiTool, 'palette' | 'tagColor' | 'concept'>

interface Props {
  /** 지금 입력 방식(= aiTool: palette 지금 그림 · tagColor 태그 · concept 설명) */
  mode: ColorTool
  setMode: (t: ColorTool) => void
  stageRef: React.RefObject<Konva.Stage | null>
  /** 결과는 에디터에 둠 — '다시 칠하기'가 후보 팔레트로 씀 */
  colors: Record<ColorTool, string[]>
  setColors: (t: ColorTool, colors: string[]) => void
  selectPaletteColor: (c: string) => void
  addColorsToPalette: (colors: string[]) => void
}

const HEX = /^#[0-9a-fA-F]{6}$/
const okColors = (c: unknown): c is string[] => Array.isArray(c) && c.length > 0 && c.every((x) => typeof x === 'string' && HEX.test(x))

/**
 * (12-02) 색 추천 — 전엔 에디터에 세 기능(색 팔레트 추천·태그로 색 찾기·컨셉 도우미)이 따로 있던 것을 한 화면으로.
 * 처리(응답 검증·컨셉 세대 가드)는 EditorPage에 있던 것 그대로.
 */
export default function AiColorPanel({ mode, setMode, stageRef, colors, setColors, selectPaletteColor, addColorsToPalette }: Props) {
  const [prompt, setPrompt] = useState('')        // 지금 그림: 원하는 느낌(선택)
  const [tagInput, setTagInput] = useState('')    // 태그: 쉼표 구분
  const [concept, setConcept] = useState('')      // 설명: 만들고 싶은 컨셉
  const [loading, setLoading] = useState<ColorTool | null>(null)
  const [keywords, setKeywords] = useState<string[]>([])
  const [related, setRelated] = useState<RelatedPost[]>([])
  const conceptReqIdRef = useRef(0)               // 컨셉 세대 가드(오래된/실패 응답이 최신 결과를 덮지 않게)

  const byWork = async () => {
    const stage = stageRef.current
    if (!stage) return
    setLoading('palette')
    try {
      const pixelRatio = 1                         // 원본 픽셀 크기(줌 상태에서 커지지 않게)
      const res = await aiApi.suggestPalette({
        imageBase64: stage.toDataURL({ pixelRatio }),
        currentColors: extractUsedColors(stage.toCanvas({ pixelRatio })),
        description: prompt.trim() || undefined,
      })
      const c = res.data?.data?.colors
      if (!okColors(c)) throw new Error('AI 색 추천 응답 형식이 올바르지 않습니다.')
      setColors('palette', c)
    } catch (e) {
      toast.error(getErrorMessage(e, 'AI 색 추천에 실패했습니다.'))
    } finally {
      setLoading(null)
    }
  }

  const byTags = async () => {
    const tags = tagInput.split(',').map((t) => t.trim()).filter(Boolean)
    if (tags.length === 0) {
      toast.error('태그를 하나 이상 입력해 주세요.')
      return
    }
    setLoading('tagColor')
    try {
      const res = await aiApi.suggestPaletteByTags({ tags })
      const c = res.data?.data?.colors
      if (!okColors(c)) throw new Error('AI 색 찾기 응답 형식이 올바르지 않습니다.')
      setColors('tagColor', c)
    } catch (e) {
      toast.error(getErrorMessage(e, 'AI 색 찾기에 실패했습니다.'))
    } finally {
      setLoading(null)
    }
  }

  const byConcept = async () => {
    const description = concept.trim()
    if (!description) {
      toast.error('컨셉 설명을 입력해 주세요.')
      return
    }
    const reqId = ++conceptReqIdRef.current
    setColors('concept', []); setKeywords([]); setRelated([])   // 이전 결과와 섞이지 않게 먼저 비움
    setLoading('concept')
    try {
      const res = await aiApi.suggestConcept({ description })
      if (conceptReqIdRef.current !== reqId) return
      const data = res.data?.data
      if (!okColors(data?.colors)) throw new Error('AI 컨셉 추천 응답 형식이 올바르지 않습니다.')
      setColors('concept', data.colors)
      setKeywords(Array.isArray(data?.keywords) ? data.keywords.filter((k): k is string => typeof k === 'string') : [])
      setRelated(Array.isArray(data?.relatedPosts)
        ? data.relatedPosts
          .filter((p): p is RelatedPost => !!p && typeof p.postId === 'number' && typeof p.title === 'string')
          .map((p) => ({ ...p, thumbnailUrl: typeof p.thumbnailUrl === 'string' ? p.thumbnailUrl : null }))
        : [])
    } catch (e) {
      if (conceptReqIdRef.current !== reqId) return
      toast.error(getErrorMessage(e, 'AI 컨셉 추천에 실패했습니다.'))
    } finally {
      if (conceptReqIdRef.current === reqId) setLoading(null)
    }
  }

  const run = mode === 'palette' ? byWork : mode === 'tagColor' ? byTags : byConcept
  const shown = colors[mode]
  const field = 'w-full text-xs p-2 rounded-lg border border-outline bg-surface text-on-surface'

  return (
    <div className="space-y-4">
      <AiIntro title="색 추천" desc="지금 그림·태그·설명 중 하나로 어울리는 색을 받아요. 색을 누르면 전경색이 되고, 한 번에 팔레트에도 넣을 수 있어요." />
      <AiCard>
        <AiLabel>무엇으로 찾을까요</AiLabel>
        <AiSeg label="색을 찾는 방법" value={mode} onChange={setMode} disabled={!!loading}
          options={[{ id: 'palette', label: '지금 그림' }, { id: 'tagColor', label: '태그' }, { id: 'concept', label: '설명' }]} />
        {mode === 'palette' && (<>
          <AiLabel htmlFor="ai-color-mood">원하는 느낌(선택)</AiLabel>
          <textarea id="ai-color-mood" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} maxLength={500}
            placeholder="예: 숲속 밤, 아늑한" className={`${field} resize-none`} />
        </>)}
        {mode === 'tagColor' && (<>
          <AiLabel htmlFor="ai-color-tags">태그(쉼표로 구분)</AiLabel>
          <input id="ai-color-tags" type="text" value={tagInput} onChange={(e) => setTagInput(e.target.value)} maxLength={200}
            placeholder="예: 석양, 숲" className={field} />
        </>)}
        {mode === 'concept' && (<>
          <AiLabel htmlFor="ai-color-concept">만들고 싶은 컨셉</AiLabel>
          <textarea id="ai-color-concept" value={concept} onChange={(e) => setConcept(e.target.value)} rows={2} maxLength={500}
            placeholder="예: 네온이 빛나는 사이버펑크 도시의 밤" className={`${field} resize-none`} />
        </>)}
      </AiCard>
      <AiPrimary onClick={() => void run()} disabled={!!loading}>
        {loading === mode ? '찾는 중…' : '색 추천 받기'}
      </AiPrimary>

      {shown.length > 0 && (
        <div className="space-y-2">
          <AiResultHead>추천 색 · 누르면 전경색</AiResultHead>
          <div className="grid grid-cols-4 gap-2">
            {shown.map((c) => (
              <button key={c} type="button" title={c} aria-label={`추천 색상 ${c}`} onClick={() => selectPaletteColor(c)}
                className="h-12 rounded-lg border border-outline hover:scale-105 transition-transform" style={{ background: c }} />
            ))}
          </div>
          <AiPrimary onClick={() => addColorsToPalette(shown)}>{shown.length}색 팔레트에 추가</AiPrimary>
        </div>
      )}

      {mode === 'concept' && shown.length > 0 && (
        <div className="space-y-2">
          {keywords.length > 0 && (<>
            <AiResultHead>이 태그로 찾았어요</AiResultHead>
            <div className="flex flex-wrap gap-1">
              {keywords.map((k) => <span key={k} className="px-1.5 py-0.5 text-[11px] rounded bg-surface-container text-on-surface-variant">{k}</span>)}
            </div>
          </>)}
          <AiResultHead>관련 작품</AiResultHead>
          {related.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {related.map((p) => (
                <a key={p.postId} href={`/gallery/${p.postId}`} target="_blank" rel="noopener noreferrer" title={p.title}
                  aria-label={`관련 작품 열기: ${p.title}`}
                  className="block aspect-square rounded-lg border border-outline overflow-hidden hover:opacity-80 transition-opacity bg-surface-container">
                  {p.thumbnailUrl && <img src={p.thumbnailUrl} alt={p.title} loading="lazy" className="w-full h-full object-cover" style={{ imageRendering: 'pixelated' }} />}
                </a>
              ))}
            </div>
          ) : <p className="text-[11px] text-on-surface-variant">관련 작품을 찾지 못했어요.</p>}
        </div>
      )}

      {shown.length === 0 && colors.palette.length + colors.tagColor.length + colors.concept.length > 0 && (
        <AiSecondary onClick={() => setMode(colors.palette.length ? 'palette' : colors.tagColor.length ? 'tagColor' : 'concept')}>
          다른 방법으로 받은 색 보기
        </AiSecondary>
      )}

      <AiNotes>
        <p>지금 그림으로 찾으면 캔버스 그림과 쓰인 색을 함께 보내요.</p>
        <p>태그는 쉼표로 여러 개, 설명은 500자까지예요. 설명으로 찾으면 우리 갤러리의 관련 작품도 보여 줘요.</p>
      </AiNotes>
    </div>
  )
}
