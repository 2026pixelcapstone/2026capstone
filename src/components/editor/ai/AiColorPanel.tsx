import { useRef, useState } from 'react'
import { aiApi, type RelatedPost } from '../../../api/aiApi'
import { toast } from '../../../store/toastStore'
import { getErrorMessage } from '../../../lib/errorUtils'
import type { AiTool, CanvasState } from '../../../type/editor'
import { AiCard, AiIntro, AiLabel, AiPrimary, AiResultHead, AiSeg } from './AiUi'
import AiRecolorPanel from './AiRecolorPanel'

type ColorTool = Extract<AiTool, 'palette' | 'tagColor'>

interface Props {
  /** 색 기능이 화면에 보이는지(다른 AI 기능을 보는 동안엔 숨겨져 있음) */
  active: boolean
  /** 지금 방식(= aiTool: palette 내 그림에 입히기 · tagColor 글로 찾기) */
  mode: ColorTool
  setMode: (t: ColorTool) => void
  state: CanvasState
  activeFrameId: string | null
  setPreview: (c: HTMLCanvasElement | null) => void
  onApply: (fn: (c: HTMLCanvasElement) => HTMLCanvasElement) => Promise<boolean>
  busy: boolean
  /** 글로 찾은 색 — 에디터에 둠('팔레트로 다시 칠하기' 후보로도 씀) */
  textColors: string[]
  setColors: (t: ColorTool, colors: string[]) => void
  selectPaletteColor: (c: string) => void
  addColorsToPalette: (colors: string[]) => void
}

const HEX = /^#[0-9a-fA-F]{6}$/
const okColors = (c: unknown): c is string[] => Array.isArray(c) && c.length > 0 && c.every((x) => typeof x === 'string' && HEX.test(x))
/** 눌러서 고르는 느낌 — 치지 않아도 되게 */
const QUICK = ['봄', '여름', '가을', '겨울', '노을', '밤', '바다', '숲', '사막', '우주', '네온', '파스텔']
const split = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean)

/**
 * (12-31) 색 추천 — '내 그림에 입히기'(AiRecolorPanel)와 '글로 찾기'.
 * 글로 찾기 = 전의 태그·설명 두 방식을 합침(태그든 문장이든 한 칸에, 관련 작품은 있을 때만).
 */
export default function AiColorPanel({ active, mode, setMode, state, activeFrameId, setPreview, onApply, busy, textColors, setColors, selectPaletteColor, addColorsToPalette }: Props) {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [related, setRelated] = useState<RelatedPost[]>([])
  const reqRef = useRef(0)               // 오래된 응답이 최신 결과를 덮지 않게

  const byText = async () => {
    const description = text.trim()
    if (!description) { toast.error('느낌을 하나 고르거나 적어 주세요.'); return }
    const id = ++reqRef.current
    setLoading(true)
    try {
      const d = (await aiApi.suggestConcept({ description })).data?.data
      if (reqRef.current !== id) return
      if (!okColors(d?.colors)) throw new Error('색을 읽지 못했어요. 다시 눌러 주세요.')
      setColors('tagColor', d.colors)
      setRelated(Array.isArray(d.relatedPosts)
        ? d.relatedPosts.filter((p): p is RelatedPost => !!p && typeof p.postId === 'number' && typeof p.title === 'string')
        : [])
    } catch (e) {
      if (reqRef.current === id) toast.error(getErrorMessage(e, '색 찾기에 실패했어요. 잠시 후 다시 눌러 주세요.'))
    } finally {
      if (reqRef.current === id) setLoading(false)
    }
  }

  const words = split(text)
  const toggleWord = (w: string) => setText(words.includes(w) ? words.filter((x) => x !== w).join(', ') : [...words, w].join(', '))

  return (
    <div className="space-y-4">
      <AiIntro title="색 추천" desc={mode === 'palette' ? '지금 그림에 다른 색을 입힌 모습을 보여 줘요. 모양과 명암은 그대로예요.' : '느낌을 고르거나 적으면 어울리는 색을 찾아 줘요.'} />
      <AiSeg label="색을 찾는 방법" value={mode} onChange={setMode}
        options={[{ id: 'palette', label: '내 그림에 입히기' }, { id: 'tagColor', label: '글로 찾기' }]} />

      {/* 결과가 남도록 숨기기만 */}
      <div hidden={mode !== 'palette'}>
        <AiRecolorPanel active={active && mode === 'palette'} state={state} activeFrameId={activeFrameId} setPreview={setPreview} onApply={onApply} busy={busy}
          setColors={(c) => setColors('palette', c)} selectPaletteColor={selectPaletteColor} addColorsToPalette={addColorsToPalette} onUseText={() => setMode('tagColor')} />
      </div>

      <div hidden={mode !== 'tagColor'} className="space-y-4">
        <AiCard>
          <AiLabel>느낌 고르기(여러 개 가능)</AiLabel>
          <div className="flex flex-wrap gap-1.5">
            {QUICK.map((w) => {
              const on = words.includes(w)
              return (
                <button key={w} type="button" aria-pressed={on} onClick={() => toggleWord(w)}
                  className={`h-8 px-3 rounded-full border text-xs ${on ? 'border-primary bg-primary/20 text-on-surface font-bold' : 'border-outline text-on-surface-variant hover:bg-surface-container'}`}>{w}</button>
              )
            })}
          </div>
          <AiLabel htmlFor="ai-color-text">직접 적기</AiLabel>
          <input id="ai-color-text" type="text" value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !loading) void byText() }}
            placeholder="태그나 문장 — 예: 네온이 빛나는 밤 골목" className="w-full text-xs p-2 rounded-lg border border-outline bg-surface text-on-surface" />
        </AiCard>
        <AiPrimary onClick={() => void byText()} disabled={loading}>{loading ? '찾는 중…' : '색 찾기'}</AiPrimary>
        {textColors.length > 0 && (
          <div className="space-y-2">
            <AiResultHead>찾은 색 · 누르면 전경색</AiResultHead>
            <div className="grid grid-cols-4 gap-2">
              {textColors.map((c, i) => (
                <button key={`${c}-${i}`} type="button" title={c} aria-label={`추천 색상 ${c}`} onClick={() => selectPaletteColor(c)}
                  className="h-12 rounded-lg border border-outline hover:scale-105 transition-transform" style={{ background: c }} />
              ))}
            </div>
            <AiPrimary onClick={() => addColorsToPalette(textColors)}>{textColors.length}색 팔레트에 추가</AiPrimary>
          </div>
        )}
        {textColors.length > 0 && related.length > 0 && (
          <div className="space-y-2">
            <AiResultHead>이런 작품도 있어요</AiResultHead>
            <div className="grid grid-cols-3 gap-2">
              {related.map((p) => (
                <a key={p.postId} href={`/gallery/${p.postId}`} target="_blank" rel="noopener noreferrer" title={p.title} aria-label={`관련 작품 열기: ${p.title}`}
                  className="block aspect-square rounded-lg border border-outline overflow-hidden hover:opacity-80 transition-opacity bg-surface-container">
                  {typeof p.thumbnailUrl === 'string' && <img src={p.thumbnailUrl} alt={p.title} loading="lazy" className="w-full h-full object-cover" style={{ imageRendering: 'pixelated' }} />}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
