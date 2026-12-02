import { appendSpritesheet } from '../utils/appendSpritesheet'
import { EditorResourceGauge } from '../components/editor/EditorResourceGauge';
import { ImportSpritesheet } from '../components/editor/ImportSpritesheet'
import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {createInitialCanvasData, ZOOM_LEVELS} from '../constants/editor/editor'

import { AiTool } from '../type/editor'
import {useCanvasView} from '../hooks/editor/useCanvasView'
import EditorSaveProjectModal from '../components/editor/EditorSaveProjectModal'
import EditorOpenProjectModal from '../components/editor/EditorOpenProjectModal'
import { useAuthStore } from '../store/authStore'
import { toast } from '../store/toastStore'
import {useFrame} from '../hooks/editor/useFrame'
import { useHistory } from '../hooks/editor/useHistory'
import { useLayers as useLayer } from '../hooks/editor/useLayer'
import Konva from 'konva'
import { getCacheKey, getLayerImageData, hasOpenEditorDialog } from '../utils/editorUtils'
import { aiApi } from '../api/aiApi'
import type { RelatedPost } from '../api/aiApi'
import { extractUsedColors } from '../utils/colorExtract'
import { getErrorMessage } from '../lib/errorUtils'
import MenuBar from '../components/editor/MenuBar'
import PaletteBrowserModal, { type PaletteApplyMode } from '../components/editor/PaletteBrowserModal'
import PaletteFormModal from '../components/palette/PaletteFormModal'
import { paletteApi } from '../api/paletteApi'
import { useLayerCanvas } from '../hooks/editor/useLayerCanvas'
import { useLayerCommit } from '../hooks/editor/useLayerCommit'
import { useEditorProject } from '../hooks/editor/project/useEditorProject'
import { useCanvasTool } from '../hooks/editor/canvasTool/useCanvasTool'
import { useCanvasDrawing } from '../hooks/editor/useCanvasDrawing'
import { useColor } from '../hooks/editor/color/useColor'
import { usePalette } from '../hooks/editor/color/usePalette'
import { useCanvasSize } from '../hooks/editor/useCanvasSize'
import { useCanvasPan } from '../hooks/editor/useCanvasPan'
import { useEditorShortcuts } from '../hooks/editor/useEditorShortcuts'
import { useViewOverlays } from '../hooks/editor/useViewOverlays'
import { useImageOps } from '../hooks/editor/useImageOps'
import { useLayerCacheSync } from '../hooks/editor/useLayerCacheSync'
import { useOnionSkin } from '../hooks/editor/useOnionSkin'
import { usePaletteLock } from '../hooks/editor/usePaletteLock'
import { AdjustTab, ImageAdjustModal } from '../components/editor/ImageAdjustModal'
import { ExportModal, ExportTab } from '../components/editor/ExportModal'
import { useEditorIO } from '../hooks/editor/useEditorIO'
import GalleryCreateModal from '../components/GalleryCreateModal'
import { useSelection } from '../hooks/editor/useSelection'
import { useFrameOps } from '../hooks/editor/useFrameOps'
import { GamePreviewModal } from '../components/editor/GamePreviewModal'
import type { SelectionHandlers } from '../hooks/editor/useCanvasDrawing'
import type { Selection } from '../utils/selection'
import { useAnimation } from '../hooks/editor/useAnimation'
import { useEditorExport } from '../hooks/editor/useEditorExport'
import { useEditorImport } from '../hooks/editor/useEditorImport'
import { EditorToolBar } from '../components/editor/EditorToolBar'
import { sortFrameGroups } from '../utils/editor/sortFrameGroups';
import { EditorFrameBar } from '../components/editor/EditorFrameBar'
import { EditorCanvas } from '../components/editor/EditorCanvas'
import { AnimationPreview } from '../components/editor/AnimationPreview'
import { EditorLayerBar } from '../components/editor/EditorLayerBar'
import ShadeSuggestPanel from '../components/editor/ShadeSuggestPanel'
import AnimCheckPanel from '../components/editor/AnimCheckPanel'
import AnimTimingPanel from '../components/editor/AnimTimingPanel'
import InbetweenPanel from '../components/editor/InbetweenPanel'
import { EditorRightSideBar } from '../components/editor/EditorRightSideBar'
import { EditorPalette } from '../components/editor/EditorPalette'
import { LayerDetailView } from '../components/editor/LayerDetailView'
import { PaletteTap } from '../components/editor/PaletteTap'
import { LayerTap } from '../components/editor/LayerTap'
import { LeftToolBarOptionBar } from '../components/editor/LeftToolBarOptionBar'
import { useEditorTabs } from '../hooks/editor/project/useEditorTabs'
import { useEditorAutosave } from '../hooks/editor/project/useEditorAutosave'
import { EditorTabBar } from '../components/editor/EditorTabBar'
import { SendToTabModal } from '../components/editor/SendToTabModal'
import { ShortcutsModal } from '../components/editor/ShortcutsModal'
import { useEditOps } from '../hooks/editor/useEditOps'
import { MENU_ACTION, type MenuActionId } from '../type/editor'
import { usePopoverPosition } from '../hooks/editor/usePopoverPosition';

const initialCanvasData = createInitialCanvasData(); // 캔버스 데이터 초기화 

// AI 패널 머리글(메뉴 항목 이름과 같게)
const AI_TOOL_TITLE: Record<AiTool, string> = {
  shade: '명암 가이드',
  palette: '색 팔레트 추천',
  tagColor: '태그로 색 찾기',
  concept: '컨셉 도우미',
  inbetween: '중간 동작 제안',
  animCheck: '애니메이션 일관성 검사',
  animTiming: '타이밍 점검',
};

// ── 컴포넌트 ──────────────────────────────────────────
export default function EditorPage() {
  // ── Ref & Navigation ──────────────────────────
  const stageRef = useRef<Konva.Stage>(null);
  const isDirty =  useRef(false); 
  const ppitInputRef = useRef<HTMLInputElement>(null)   // .ppit 불러오기 파일 입력

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams()
  const { isLoggedIn, user } = useAuthStore()

  // ── CanvasData 관련 ──────────────
  const [activeFrameId, setActiveFrameId] = useState<string | null>(
    initialCanvasData.frames[0]?.id || null
  )
  const [activeLayerId, setActiveLayerId] = useState<string | null>(
    initialCanvasData.frames[0]?.layers[0].id || null
  );

  // ── 메뉴 관련 ──────────────
  const [showGridLines, setShowGridLines] = useState(true)
  
  // ── 우측 탭 관련 ──────────────
  const [activeRightTab, setActiveRightTab] = useState<'main' | 'layers' | 'palette' | 'CanvasSize'>('main');

  // ── AI 가이드 ──────────────
  const [aiTool, setAiTool] = useState<AiTool | null>(null);   // AI 패널에 보이는 기능(null = 닫힘)
  // ── AI 색 팔레트 추천 상태 ──────────────────────────────
  // ── 커뮤니티 팔레트 연동(C-1): 가져오기 모달 / 현재 팔레트 저장 모달 ──
  const [paletteBrowserOpen, setPaletteBrowserOpen] = useState(false);
  const [paletteSaveOpen, setPaletteSaveOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');       // 원하는 느낌(선택) 자연어
  const [aiColors, setAiColors] = useState<string[]>([]); // AI가 추천한 색(스와치로 표시)
  const [aiLoading, setAiLoading] = useState(false);
  // ── AI 태그로 색 찾기 상태 ──
  const [tagInput, setTagInput] = useState('');           // 콤마 구분 태그 입력
  const [aiTagColors, setAiTagColors] = useState<string[]>([]);
  const [aiTagLoading, setAiTagLoading] = useState(false);
  // ── AI 컨셉 도우미 상태 (자연어 → 색 + 관련 작품) ──
  const [conceptInput, setConceptInput] = useState('');            // 자연어 컨셉 설명
  const [conceptColors, setConceptColors] = useState<string[]>([]);
  const [conceptKeywords, setConceptKeywords] = useState<string[]>([]);
  const [conceptRelated, setConceptRelated] = useState<RelatedPost[]>([]);
  const [conceptLoading, setConceptLoading] = useState(false);
  const conceptReqIdRef = useRef(0);   // 컨셉 추천 세대 가드(오래된/실패 응답이 최신 결과 덮지 않도록)

  // ── 프로젝트 관련  ──────────────
  const [openProjectModalOpen, setOpenProjectModalOpen] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false) 
  const [unsaved, setUnsaved] = useState(false);
  const [recentColors, setRecentColors] = useState<string[]>([]);   // 최근 쓴 색(PR-G)

  // ── hook ──────────────────────────

  // ── usePopoverPosition 훅 ──────────────
  const {panelRef, position, setPosition} = usePopoverPosition();

  // ── useHistory 훅 ──────────────
  const {state, setWithHistory, setWithoutHistory, undo, redo, reset, getSnapshot, restore, canUndo, canRedo} = useHistory(initialCanvasData);

  // 프레임 목록과 애니메이션이 동일한 정렬 순서를 공유합니다.
  const [groupByTag, setGroupByTag] = useState(false);
  const [pinnedTagIds, setPinnedTagIds] = useState<string[]>([]);
  const displayedFrames = useMemo(() => sortFrameGroups(
    state.frames,
    (state.animationTags ?? []).map(tag => tag.id),
    pinnedTagIds,
    groupByTag,
  ), [state.frames, state.animationTags, pinnedTagIds, groupByTag]);
  const playbackFrames = useMemo(() => displayedFrames.map(({ frame }) => frame), [displayedFrames]);

  // ── useAnimation 훅 ──────────────
  const {activeAnimId, isPlaying, fps, defaultDuration, setActiveAnimId, setIsPlaying, setFps, 
    createAnimationTag, deleteAnimationTag 
  } = useAnimation({
    frames: state.frames,
    setWithHistory,
  });

  // ── useFrame 훅 ──────────────
  const{showFramePanel, setShowFramePanel, addFrame, deleteFrame, reorderFrames, updateAnimDurations, updateAllAnimDurations, updateFrameTag } = useFrame({
    state,

    frames: state.frames,
    defaultDuration,
    activeFrameId,
    setWithHistory,
    setWithoutHistory,
    setActiveFrameId,
    setActiveLayerId,
    setUnsaved,
  });
  // 활성화된 프레임 찾기
  const currentFrame = state.frames.find((f) => f.id === activeFrameId) ?? state.frames[0];
  // 활성화된 레이어 찾기
  const currentLayer = currentFrame.layers.find((l) => l.id === activeLayerId) ?? currentFrame.layers[0];

  // ── useLayer 훅 ──────────────
  const {detailLayer, setDetailLayer, addLayer, updateLayer, deleteLayer, toggleVisibility, reorderLayers, resetLayerCounters} = useLayer({
    state,
    frames: state.frames,
    setWithHistory, 
    setWithoutHistory,
    activeLayer: activeLayerId, 
    setActiveLayer: setActiveLayerId,
    setUnsaved,
  });

  // ── useLayerCanvas 훅 ──────────────
  const { ensureLayerCanvas, peekLayerCanvas, clearLayerCanvas, clearAllLayerCanvas } = useLayerCanvas({
    frames: state.frames,
    width: state.width,
    height: state.height,
  });
  
  // ── useLayerCommit 훅 ──────────────
  const { commitLayerChanges } = useLayerCommit({
    activeFrameId,
    activeLayerId,
    peekLayerCanvas,
    setWithHistory,
  });

  // ── useColor 훅 ──────────────
  const { activeColorTarget, fgColor, bgColor, rgb, setActiveColorTarget, setFgColor, setBgColor, handleRgbChange, handleSwapColors } = useColor();
  
  // ── usePalette 훅 ──────────────
  const {paletteColors, setPaletteColors, selectPaletteColor, addColorsToPalette} = usePalette({
    setFgColor,
  })
  // 선택(PR-D): 선택 영역은 ref로도 둬 그리기·채우기가 지금 값을 바로 읽음, 선택 도구 마우스는 useSelection이 처리
  const selectionRef = useRef<Selection | null>(null);
  const selectionHandlersRef = useRef<SelectionHandlers | null>(null);

  // ── useCanvasTool 훅 ──────────────
  const { 
    activeTool, pixelSize, brushSize, pixelPerfect, setActiveTool, setPixelSize, setBrushSize, setPixelPerfect, applyDirectTool,
    brushOptions, toolOptions, setToolOptions, startStroke,
  } = useCanvasTool({
    fgColor,
    isDirty,
    setUnsaved,
    selectPaletteColor,
    selectionRef,
    paletteColors,
  });

  // ── 보기 메뉴 화면 보조(PR-A·B·D) — 그리드 스냅을 그리기 훅이 쓰므로 그 앞에 ──────────────
  const { pixelCounter, setPixelCounter, ratioGuide, setRatioGuide, previewOpen, setPreviewOpen, onionSkin, setOnionSkin,
    gridSnap, setGridSnap, gridSize, setGridSize, previewMode, setPreviewMode } = useViewOverlays();

  // ── useCanvasDrawing 훅 ──────────────
  const {cursorPos, dragShape, handleMouseDown, handleMouseMove, handleMouseUp, handleMouseLeave} = useCanvasDrawing({
    stageRef,
    isDirty,
    state,
    activeFrameId,
    activeLayerId,
    activeTool,
    pixelSize,
    fgColor,
    pixelPerfect,
    shapeFill: toolOptions.shapeFill,
    brushOptions,
    setUnsaved,
    commitLayerChanges,
    applyDirectTool,
    ensureLayerCanvas,
    selectionRef,
    selectionHandlersRef,
    gridSnap,
    gridSize,
    onStrokeStart: () => {
      startStroke();
      // 최근 쓴 색(PR-G): 칠하는 도구로 그은 색을 앞에, 8개까지
      if (['pencil', 'fill', 'line', 'rect', 'ellipse'].includes(activeTool)) {
        setRecentColors(prev => [fgColor, ...prev.filter(c => c.toLowerCase() !== fgColor.toLowerCase())].slice(0, 8));
      }
    },
  });

  // 잠긴 레이어에는 그리기·지우기·채우기·이동을 막음(PR-F) — 손·스포이드·선택 도구는 그대로
  const LOCK_BLOCKED_TOOLS = ['pencil', 'eraser', 'fill', 'line', 'rect', 'ellipse', 'move', 'shade'];
  const lockToastAt = useRef(0);
  const guardedMouseDown = useCallback(() => {
    if (currentLayer?.isLocked && LOCK_BLOCKED_TOOLS.includes(activeTool)) {
      const now = Date.now();
      if (now - lockToastAt.current > 1500) { lockToastAt.current = now; toast.info('잠긴 레이어예요. 레이어 목록의 자물쇠를 눌러 풀어 주세요.'); }
      return;
    }
    handleMouseDown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLayer?.isLocked, activeTool, handleMouseDown]);

  // ── 손 도구·단축키·화면 보조(PR-A) ──────────────
  const { pan, panning, startPan, resetPan } = useCanvasPan();
  useEditorShortcuts({ activeTool, setActiveTool, setPixelSize, handleSwapColors });

  // ── CanvasSize 훅 ──────────────
  const {
    customW, customH, isScaleImage, setCustomW, setCustomH, setIsScaleImage, applyCanvasSize,
    anchor: canvasAnchor, setAnchor: setCanvasAnchor,
  } = useCanvasSize({
      peekLayerCanvas,
      width: state.width,
      height: state.height,
      frame: state.frames,
      setWithHistory,
      setUnsaved,
  });

  // ── View 훅 ──────────────
  const {zoom, setZoomIdx} = useCanvasView({ width: state.width, height: state.height });

  // ── 이미지·레이어 메뉴(PR-B) ──────────────
  const { busy: imageBusy, runEdit, transformImage, applyLayerFilter, loadActiveLayerCanvas, duplicateLayer, moveLayer, mergeLayers } = useImageOps({
    state, activeFrameId, activeLayerId, setActiveLayerId, setWithHistory, setUnsaved,
  });
  useLayerCacheSync({ frames: state.frames, activeFrameId, clearLayerCanvas });
  const onionSkins = useOnionSkin({ enabled: onionSkin, frames: state.frames, activeFrameId, width: state.width, height: state.height });
  const { paletteLock, setPaletteLock } = usePaletteLock({ fgColor, setFgColor, paletteColors });
  const [adjustTab, setAdjustTab] = useState<AdjustTab | null>(null);
  const [canvasSizeRequest, setCanvasSizeRequest] = useState(0);
  // 화면 맞추기: 캔버스 영역에 여백을 두고 들어가는 가장 큰 배율 + 화면 이동 초기화
  const fitScreen = useCallback(() => {
    const area = stageRef.current?.container().closest('main');
    if (!area) return;
    const { width: aw, height: ah } = area.getBoundingClientRect();
    let idx = 0;
    ZOOM_LEVELS.forEach((z, i) => { if (state.width * z <= aw - 48 && state.height * z <= ah - 96) idx = i; });
    setZoomIdx(idx);
    resetPan();
  }, [state.width, state.height, setZoomIdx, resetPan]);

  // ── useEditorProject 훅 ──────────────
  const { 
    projectId, projectTitle,saving,isPublic,isSaveModalOpen, isSaveAsMode, setProjectTitle,
    setIsSaveModalOpen, handleSave, openSaveModal, replaceProject, restoreProject, loadProjectHere, resourceBaseLine,
  } = useEditorProject({
    isLoggedIn,
    stageRef,
    state,
    unsaved,
    setUnsaved,
    setCustomW,
    setCustomH,
    reset,
    setActiveFrameId,
    setActiveLayerId,
    resetLayerCounters,
    peekLayerCanvas,
    clearAllLayerCanvas,
    paletteColors,
    setPaletteColors,
  });

  // ── useEditorImport 훅 ──────────────
  const {loadPpitText} = useEditorImport({ replaceProject });

  // ── useEditorExport 훅 ──────────────
  // ── 들어오고 나가기(PR-C): 내보내기 창·이미지 불러오기·참조 이미지·갤러리 공유·에셋 등록 ──
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const [exportTab, setExportTab] = useState<ExportTab | null>(null);
  const [shareFile, setShareFile] = useState<{ file: File; challenge: boolean } | null>(null);
  const {
    fileInputs: ioFileInputs, openImageImport, importImageFile, openReference,
    reference, referenceOpacity, setReferenceOpacity, referenceFront, setReferenceFront, referenceVisible, setReferenceVisible, closeReference,
    buildPpitFile, registerAsset,
  } = useEditorIO({ state, activeFrameId, setActiveLayerId, runEdit, projectTitle, paletteColors, fps });
  // ── 선택·프레임 복제·게임 미리보기(PR-D) ──────────────
  const redrawLayer = useCallback((layerId: string) => {
    stageRef.current?.findOne(`#${layerId}`)?.getLayer()?.batchDraw();
  }, []);
  const sel = useSelection({
    state, activeFrameId, activeLayerId, activeTool, setActiveTool, selectionRef,
    ensureLayerCanvas, commitLayerChanges, addLayer, redrawLayer, importImageFile, gridSnap, gridSize,
    wandOptions: { contiguous: toolOptions.contiguous, tolerance: toolOptions.tolerance },
  });
  useEffect(() => { selectionHandlersRef.current = { down: sel.down, move: sel.move, up: sel.up }; }, [sel.down, sel.move, sel.up]);
  const { duplicateFrame, reverseFrames, neighborFrameId, insertFramesAfter, mergeFrames } = useFrameOps({ state, activeFrameId, activeLayerId, setActiveFrameId, setActiveLayerId, setWithHistory, setUnsaved });
  const [gamePreviewOpen, setGamePreviewOpen] = useState(false);

  // ── 여러 프로젝트 탭(PR-E) ──────────────
  const tabs = useEditorTabs({
    getHistory: getSnapshot,
    meta: { projectId, title: projectTitle, isPublic, resourceBaseLine },
    unsaved,
    palette: paletteColors,
    activeFrameId,
    activeLayerId,
    busy: saving || imageBusy,
  }, {
    restoreHistory: restore,
    restoreProject,
    loadProjectHere,
    setUnsaved,
    setPaletteColors,
    setActiveFrameId,
    setActiveLayerId,
    setCustomW,
    setCustomH,
    clearAllLayerCanvas,
    onSwitched: () => { sel.deselect(); setDetailLayer(null); resetPan(); },
  });
  const [sendTabOpen, setSendTabOpen] = useState(false);
  const openSendToTab = useCallback(() => {
    if (tabs.tabs.length < 2) { toast.info('보낼 다른 탭이 없어요. 먼저 새 탭(Ctrl+Alt+N)이나 다른 프로젝트를 열어 주세요.'); return; }
    setSendTabOpen(true);
  }, [tabs.tabs.length]);
  // 자동 저장: 그림·저장 여부·탭 목록·팔레트·제목이 바뀌면
  const autosaveKey = useMemo(() => ({}), [state, unsaved, tabs.tabs, paletteColors, projectTitle]);
  const recovery = useEditorAutosave({ userId: user?.userId ?? null, changeKey: autosaveKey, snapshotAll: tabs.snapshotAll, appendTabs: tabs.appendTabs });
  // 탭 단축키: Ctrl+Alt+N 새 탭 · Ctrl+Alt+W 닫기 · Ctrl+Alt+←/→ 이동 (Ctrl+N·W·Tab은 브라우저가 가져가서 못 씀)
  useEffect(() => {
    if (importSheetOpen) return;

    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.altKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.code === 'KeyN') { e.preventDefault(); tabs.newTab(); }
      else if (e.code === 'KeyW') { e.preventDefault(); tabs.closeTab(tabs.activeKey); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); tabs.cycleTab(1); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); tabs.cycleTab(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [importSheetOpen, tabs]);
  // 다시 칠하기 후보: 지금 팔레트 + AI가 추천한 색들(있을 때만)
  const recolorPalettes = [
    { name: '지금 팔레트', colors: paletteColors },
    { name: 'AI 색 추천', colors: aiColors },
    { name: '태그로 찾은 색', colors: aiTagColors },
    { name: '컨셉 도우미', colors: conceptColors },
  ].filter(pl => pl.colors.length >= 2);

  const shareGallery = useCallback((challenge: boolean) => {
    try { setShareFile({ file: buildPpitFile(), challenge }); }
    catch { toast.error('공유할 파일을 만들지 못했어요.'); }
  }, [buildPpitFile]);

  const {handleExportImage, handleExportPpit } = useEditorExport({
    stageRef,
    state,
    playbackFrames,
    fps,
    projectTitle,
    peekLayerCanvas,
  });


  // ── Navigation / Page Control ───────────────────────────────────
  const handleBackToMain = useCallback((e?: React.MouseEvent) => {
    e?.preventDefault();
    if (tabs.anyUnsaved && !window.confirm('저장하지 않은 탭이 있습니다. 나가면 사라질 수 있어요(다음에 에디터를 열 때 복구를 물어봐요). 계속할까요?')) return;
    navigate('/');
  }, [tabs.anyUnsaved, navigate])

  // ── 현재 프레임 및 레이어 인덱스 동기화 ────────────────
  useEffect(() => {
    if(state.frames.length === 0) return;

    if(!currentFrame) return;
    
    // 프레임 ID 유효성 보정 (activeFrameId가 유실된 경우)
    if(activeFrameId !== currentFrame.id){
      setActiveFrameId(currentFrame.id);
    }

    // 레이어 유효성 보정
    if(currentFrame.layers.length > 0){
      const hasActiveLayer = currentFrame.layers.some((l) => l.id === activeLayerId)
      if (!hasActiveLayer) {
        setActiveLayerId(currentFrame.layers[0].id);
      }
    }
  }, [currentFrame?.id, currentFrame?.layers, activeFrameId, activeLayerId, setActiveFrameId, setActiveLayerId]);

  // ── 캔버스 그리기 로직 ──────────────
  // -------- Stage 컨텍스트 튜닝 훅 추가 -----------
  useEffect(() => {
    if (!stageRef.current) return;

    const disableSmoothing = () => {
      const stage = stageRef.current;
      if(!stage) return;

      // Konva Stage 내부에 생성된 모든 실제 Canvas 엘리먼트들을 싹 긁어옵니다.
      const layers = stage.getLayers();
      layers.forEach((konvaLayer) => {
        const canvasInstance = konvaLayer.getCanvas();
        if (canvasInstance) {
          const ctx = canvasInstance.getContext();
          if (ctx) {
            // Konva 내부 캔버스 엔진의 스무딩을 차단합니다
            ctx.imageSmoothingEnabled = false;
          }
        }
      });
      stage.batchDraw();
    }
    disableSmoothing();

    // 브라우저 렌더링 프레임 단위로 한 번 더 쐐기 박기
    const rafId = requestAnimationFrame(disableSmoothing);
    return () => cancelAnimationFrame(rafId);
  }, [activeLayerId, zoom, state.width, state.height]); // 프레임이 바뀌거나 줌이 바뀔 때 동기화

  // ── 마우스 휠 스크롤을 이용한 줌 인/아웃 ──────────────
  useEffect(() => {
    const stageContainer = stageRef.current?.container();
    if (!stageContainer) return

    const handleWheelZoom = (e: WheelEvent) => {
      e.preventDefault();

      setZoomIdx((prev: number) => {
        const next = e.deltaY > 0
          ? Math.max(0, prev - 1)
          : Math.min(ZOOM_LEVELS.length - 1, prev + 1)

        return next === prev ? prev : next
      })
    }

    stageContainer.addEventListener('wheel', handleWheelZoom, { passive: false })

    return () => {
      stageContainer.removeEventListener('wheel', handleWheelZoom)
    }
  }, [setZoomIdx])
  
  // ── Ctrl 단축키 ────────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isMod = e.ctrlKey || e.metaKey;
      if (e.altKey) return;   // Ctrl+Alt 조합은 탭·크기 단축키(PR-F)
      // 글자 대신 자판 위치(e.code)로 — 한글 자판에서도 동작(PR-F, PR-A 도구 단축키와 같은 방식)
      const key = e.code === 'KeyS' ? 's' : e.code === 'KeyZ' ? 'z' : e.code === 'KeyY' ? 'y' : '';
      const t = e.target as HTMLElement | null;
      // 입력칸에서 Ctrl+Z는 글자 되돌리기로 두고 캔버스 기록은 건드리지 않음
      if ((key === 'z' || key === 'y') && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (isMod && key === 's') {
        e.preventDefault();

        if (e.shiftKey) {
          // Ctrl + Shift + S : 다른 이름으로 저장 (Save As)
          openSaveModal(true); 
        } else {
          // Ctrl + S : 일반 저장 (Save)
          openSaveModal(false); 
        }
      }
      else if(isMod && !e.shiftKey && key === 'z'){
        e.preventDefault();
        undo();
      }
      else if(isMod && (key === 'y' || (e.shiftKey && key === 'z'))){
        e.preventDefault();
        redo();
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [openSaveModal, undo, redo])

  const handleImportPpit = useCallback(async (file: File) => {
    // 지금 탭이 빈 탭이 아니면 새 탭에 엶(지금 작업은 그대로 남음)
    if (!tabs.prepareFreshTab()) return
    try {
      loadPpitText(await file.text(), file.name.replace(/\.(ppit|json)$/i, ''))
      toast.success('.ppit을 불러왔습니다.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '.ppit을 불러오지 못했습니다.')
    }
  }, [loadPpitText, tabs])

  // 저장된 프로젝트 열기 (모달에서 선택) → URL projectId로 로드 effect 트리거
  const handleOpenProject = useCallback((pid: number) => {
    if(tabs.openProjectInTab(pid)){
      setOpenProjectModalOpen(false);
    }
  }, [tabs, setOpenProjectModalOpen])

  // ── 커뮤니티 팔레트에서 진입: ?palette=<id> → 에디터 팔레트를 그 팔레트로 교체 ──
  useEffect(() => {
    const raw = searchParams.get('palette')
    if (!raw) return
    const id = Number(raw);
    let cancelled = false;
    ;(async () => {
      try {
        if (!Number.isInteger(id) || id <= 0) throw new Error('bad id')
        const p = (await paletteApi.get(id)).data.data
        if (cancelled) return
        setPaletteColors(p.colors)
        if (p.colors[0]) setFgColor(p.colors[0])
        toast.success(`'${p.name}' 팔레트를 불러왔습니다.`)
      } catch {
        if (!cancelled) toast.error('팔레트를 불러오지 못했습니다.')
      } finally {
        // palette 파라미터 제거(새로고침 시 재적용 방지)
        if (!cancelled) {
          setSearchParams(prev => {
            const next = new URLSearchParams(prev)
            next.delete('palette')
            return next
          }, { replace: true })
        }
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 진입 시 1회
  }, [])

  /** 팔레트 가져오기 모달에서 고른 색 적용 — 교체 또는 뒤에 추가(중복 제외) */
  const applyPaletteFromBrowser = (colors: string[], mode: PaletteApplyMode, name: string) => {
    if (mode === 'replace') {
      setPaletteColors(colors)
      if (colors[0]) setFgColor(colors[0])
      toast.success(`'${name}' 팔레트로 바꿨습니다.`)
    } else {
      addColorsToPalette(colors)
    }
    setPaletteBrowserOpen(false)
  }

  // ── 갤러리에서 진입(편집/리믹스): ?import=<.ppit URL> 자동 로드 ──
  useEffect(() => {
    const url = searchParams.get('import')
    if (!url) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error('fetch failed')
        const text = await res.text()
        if (cancelled) return
        if (!tabs.prepareFreshTab()) return
        loadPpitText(text, searchParams.get('remixOf') ? '리믹스 작업' : '불러온 작업')
        toast.success('작품을 에디터로 불러왔습니다.')
      } catch {
        if (!cancelled) toast.error('작품을 불러오지 못했습니다.')
      } finally {
        // import 파라미터 제거(새로고침 시 재로드 방지). remixOf는 추후 출처 추적용으로 유지
        if (!cancelled) {
          setSearchParams(prev => {
            const p = new URLSearchParams(prev)
            p.delete('import')
            return p
          }, { replace: true })
        }
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, loadPpitText])

  const handleOpenPpit = () => {
    ppitInputRef.current?.click();
  }

  // AI 색 팔레트 추천 — 현재 프레임 캔버스(PNG) + 사용된 색 + 자연어 → 서버 → 어울리는 색
  const handleSuggestPalette = async () => {
    const stage = stageRef.current;
    if (!stage) return;
    setAiLoading(true);
    try {
      // 원본 픽셀 크기로 추출(줌 상태에서 이미지·스캔 범위가 zoom²로 커지는 것 방지)
      const pixelRatio = 1;
      const imageBase64 = stage.toDataURL({ pixelRatio });            // 현재 프레임 PNG(data URL)
      const currentColors = extractUsedColors(stage.toCanvas({ pixelRatio })); // 실제 사용색
      const res = await aiApi.suggestPalette({
        imageBase64,
        currentColors,
        description: aiPrompt.trim() || undefined,
      });
      // 런타임 응답 검증(TS 제네릭은 실제 형식을 보장하지 않음) — 배열 + #RRGGBB만 수용
      const colors = res.data?.data?.colors;
      if (
        !Array.isArray(colors) ||
        colors.length === 0 ||
        !colors.every((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c))
      ) {
        throw new Error('AI 색 추천 응답 형식이 올바르지 않습니다.');
      }
      setAiColors(colors);
    } catch (e) {
      toast.error(getErrorMessage(e, 'AI 색 추천에 실패했습니다.'));
    } finally {
      setAiLoading(false);
    }
  };

  // 태그로 색 찾기 — 콤마 구분 태그 → 서버 → 어울리는 색
  const handleSuggestByTags = async () => {
    const tags = tagInput.split(',').map((t) => t.trim()).filter(Boolean);
    if (tags.length === 0) {
      toast.error('태그를 하나 이상 입력해 주세요.');
      return;
    }
    setAiTagLoading(true);
    try {
      const res = await aiApi.suggestPaletteByTags({ tags });
      const colors = res.data?.data?.colors;
      if (
        !Array.isArray(colors) ||
        colors.length === 0 ||
        !colors.every((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c))
      ) {
        throw new Error('AI 색 찾기 응답 형식이 올바르지 않습니다.');
      }
      setAiTagColors(colors);
    } catch (e) {
      toast.error(getErrorMessage(e, 'AI 색 찾기에 실패했습니다.'));
    } finally {
      setAiTagLoading(false);
    }
  };

  // 컨셉 도우미 — 자연어 설명 → 색 팔레트 + 관련 작품(우리 갤러리)
  const handleSuggestConcept = async () => {
    const description = conceptInput.trim();
    if (!description) {
      toast.error('컨셉 설명을 입력해 주세요.');
      return;
    }
    // 새 요청 시작 — 이전 결과를 즉시 비워, 실패/다른 컨셉 응답이 이전 결과와 섞여 오인 선택되는 것 방지
    const reqId = ++conceptReqIdRef.current;
    setConceptColors([]);
    setConceptKeywords([]);
    setConceptRelated([]);
    setConceptLoading(true);
    try {
      const res = await aiApi.suggestConcept({ description });
      if (conceptReqIdRef.current !== reqId) return;   // 더 최신 요청이 있으면 이 응답은 폐기
      const data = res.data?.data;
      const colors = data?.colors;
      if (
        !Array.isArray(colors) ||
        colors.length === 0 ||
        !colors.every((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c))
      ) {
        throw new Error('AI 컨셉 추천 응답 형식이 올바르지 않습니다.');
      }
      setConceptColors(colors);
      // 키워드·관련 작품은 없어도 색은 표시(옵셔널) — 형식 이상 시 빈 목록으로 방어
      setConceptKeywords(
        Array.isArray(data?.keywords)
          ? data.keywords.filter((k): k is string => typeof k === 'string')
          : [],
      );
      setConceptRelated(
        Array.isArray(data?.relatedPosts)
          ? data.relatedPosts
              // postId·title이 유효한 것만 수용(title은 alt/aria 이름에 필요)
              .filter(
                (p): p is RelatedPost =>
                  !!p && typeof p.postId === 'number' && typeof p.title === 'string',
              )
              // thumbnailUrl이 문자열이 아니면 null로 정규화(이미지 렌더 깨짐 방지)
              .map((p) => ({
                ...p,
                thumbnailUrl: typeof p.thumbnailUrl === 'string' ? p.thumbnailUrl : null,
              }))
          : [],
      );
    } catch (e) {
      if (conceptReqIdRef.current !== reqId) return;   // 최신 요청이 아니면 이 실패 토스트도 무시
      toast.error(getErrorMessage(e, 'AI 컨셉 추천에 실패했습니다.'));
    } finally {
      if (conceptReqIdRef.current === reqId) setConceptLoading(false);
    }
  };

  // ── 프레임 ───────────────────────────────────
  /* 프레임 선택 시 실행되는 함수 */
  const handleSelectFrame = (nextFrameId: string) => {
    const canvas = stageRef.current;
    if (!canvas || !activeLayerId || !activeFrameId) return;

    if(activeFrameId === nextFrameId) return;

    // 이동하려는 대상 프레임 탐색
    const nextFrame = state.frames.find((f) => f.id === nextFrameId);
    if(!nextFrame) return;

    const nextActiveLayerId = nextFrame?.layers[0]?.id || null;

    if (isDirty.current) {
        const cacheKey = getCacheKey(activeFrameId, activeLayerId);
        const cachedCanvas = peekLayerCanvas(cacheKey);
        if(cachedCanvas){
          const layerImageData = getLayerImageData(cachedCanvas);
          
          setWithHistory((prev) => ({
            ...prev,
            frames: prev.frames.map((frame) =>
              frame.id === activeFrameId
                ? { 
                  ...frame,
                  layers: frame.layers.map((layer) =>
                    layer.id === activeLayerId 
                    ? {...layer, pixelData: layerImageData}
                    : layer
                  )}
                : frame
            ),
          }));
        }
        isDirty.current = false;
    } 
    // 4. 새로운 활성 프레임 및 레이어로 전환
    setActiveFrameId(nextFrame.id);
    setActiveLayerId(nextActiveLayerId); // 붓의 타깃 동기화
  }

  // -------- 프레임 순서 변경 -----------
  const FRAME_DND_MIME = "application/x-pixelhub-frame-index";

  const handleFrameDragStart = (e: React.DragEvent<HTMLDivElement>, frameIdx: number) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(FRAME_DND_MIME, String(frameIdx));
  }

  const handleFrameDrop = (e: React.DragEvent<HTMLDivElement>, targetIdx: number) => {
    e.preventDefault();
    const rawSourceIdx = e.dataTransfer.getData(FRAME_DND_MIME);
    if(!/^\d+$/.test(rawSourceIdx)) return;

    const sourceIdx = Number(rawSourceIdx);
    const frameCount = state.frames.length;
    
    if(sourceIdx >= frameCount || targetIdx < 0 || targetIdx >= frameCount) return;

    if(sourceIdx !== targetIdx){
      reorderFrames(sourceIdx, targetIdx);
    }
  }

  // drop 이벤트를 허용하기 위해 기본 동작을 막습니다.
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault(); 
  };


  // ── 레이어 ───────────────────────────────────
  const handleAddLayer = () => {
    addLayer(activeFrameId); 
  }
  const handleDeleteLayer = () => {
    deleteLayer(activeFrameId, activeLayerId)
  }
  // 레이어 잠금·이름(PR-F) — 지금 프레임의 레이어 기준
  const toggleLayerLock = (layerId: string) => {
    const l = currentFrame.layers.find(x => x.id === layerId);
    if (l) updateLayer(activeFrameId, layerId, { isLocked: !l.isLocked }, false);
  }
  const renameLayer = (layerId: string, name: string) => {
    updateLayer(activeFrameId, layerId, { name }, false);
  }
  // AI 명암 제안 결과를 요청한 프레임에 새 레이어로(프레임이 지워졌으면 false)
  const handleAddShadeLayer = useCallback((frameId: string, pixelData: string) => {
    if (!state.frames.some((f) => f.id === frameId)) return false;
    const prevLayerId = activeLayerId;
    // 
    if(!addLayer(frameId, { name: '명암 제안', pixelData })) return false;
    if (frameId !== activeFrameId) setActiveLayerId(prevLayerId);   // 다른 프레임에 넣었으면 지금 선택 유지
    return true;
  }, [state.frames, addLayer, activeFrameId, activeLayerId, setActiveLayerId]);
  
  const selectLayer = useCallback((layerIdToSelect: string) => {
    if(activeLayerId === layerIdToSelect) return;

    const stage = stageRef.current;
    if (!stage || !activeLayerId || !activeFrameId) {
        // 기존 선택된 레이어나 활성 프레임이 없다면 즉시 선택 후 종료
        setActiveLayerId(layerIdToSelect);
        return;
    }

    // 변경 사항(Dirty)이 있을 때만 이전 작업 레이어의 픽셀 데이터 저장
    if(isDirty.current){
      const cacheKey = getCacheKey(activeFrameId, activeLayerId);
      const cachedCanvas = peekLayerCanvas(cacheKey);

     if (cachedCanvas) {
        const layerImageData = getLayerImageData(cachedCanvas)
        
        setWithHistory((prev) => {
          const updatedFrames = prev.frames.map((frame) => {
            if (frame.id !== activeFrameId) return frame;

            // 현재 프레임 내부에서 작업 중이던 레이어의 pixelData를 최신화
            const updatedLayers = frame.layers.map((layer) => 
                layer.id === activeLayerId ? { ...layer, pixelData: layerImageData } : layer
            );
            return { ...frame, layers: updatedLayers };
          });

          return {
              ...prev,
              frames: updatedFrames,
          };
        });
      }
      isDirty.current = false;
    }
    setActiveLayerId(layerIdToSelect);
  }, [activeFrameId, activeLayerId, setWithHistory, setActiveLayerId, stageRef])

  // ── 메뉴 보강(PR-F): 편집·보기·레이어·프레임·도움말 새 항목, 못 쓰는 항목 흐리게, 단축키 ──────────────
  const editOps = useEditOps({
    state, activeFrameId, activeLayerId, selectionRef, deselect: sel.deselect, applyCanvasSize,
    peekLayerCanvas, ensureLayerCanvas, redrawLayer, commitLayerChanges,
  });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const zoomBy = (d: 1 | -1) => setZoomIdx(i => Math.max(0, Math.min(ZOOM_LEVELS.length - 1, i + d)));
  const sortedLayers = [...currentFrame.layers].sort((a, b) => a.layerOrder - b.layerOrder);
  const layerPos = sortedLayers.findIndex(l => l.id === currentLayer?.id);
  const stepFrame = (dir: 1 | -1) => { const id = neighborFrameId(dir); if (id) handleSelectFrame(id); };
  const menuExtra: Partial<Record<MenuActionId, () => void>> = {
    [MENU_ACTION.INVERT_SELECTION]: sel.invert,
    [MENU_ACTION.SEL_FLIP_H]: () => sel.transformSelected('flipH'),
    [MENU_ACTION.SEL_FLIP_V]: () => sel.transformSelected('flipV'),
    [MENU_ACTION.SEL_ROT_CW]: () => sel.transformSelected('rot90cw'),
    [MENU_ACTION.SEL_ROT_CCW]: () => sel.transformSelected('rot90ccw'),
    [MENU_ACTION.TOGGLE_WRAP]: () => setToolOptions.setWrap(v => !v),
    [MENU_ACTION.CROP_TO_SELECTION]: editOps.cropToSelection,
    [MENU_ACTION.TRIM_CANVAS]: () => { void editOps.trimCanvas(); },
    [MENU_ACTION.CLEAR_LAYER]: editOps.clearLayer,
    [MENU_ACTION.ZOOM_IN]: () => zoomBy(1),
    [MENU_ACTION.ZOOM_OUT]: () => zoomBy(-1),
    [MENU_ACTION.ZOOM_ACTUAL]: () => { setZoomIdx(0); resetPan(); },
    [MENU_ACTION.MERGE_DOWN]: () => { void mergeLayers('down'); },
    [MENU_ACTION.TOGGLE_LAYER_VISIBLE]: () => { if (currentLayer) toggleVisibility(activeFrameId, currentLayer.id); },
    [MENU_ACTION.TOGGLE_LAYER_LOCK]: () => { if (currentLayer) toggleLayerLock(currentLayer.id); },
    [MENU_ACTION.ADD_FRAME]: addFrame,
    [MENU_ACTION.DELETE_FRAME]: () => deleteFrame(activeFrameId),
    [MENU_ACTION.PREV_FRAME]: () => stepFrame(-1),
    [MENU_ACTION.NEXT_FRAME]: () => stepFrame(1),
    [MENU_ACTION.TOGGLE_PLAY]: () => setIsPlaying(p => !p),
    [MENU_ACTION.REVERSE_FRAMES]: () => { reverseFrames(); },
    [MENU_ACTION.SHORTCUTS]: () => setShortcutsOpen(true),
  };
  const oneFrame = state.frames.length < 2;
  const menuDisabled = new Set<MenuActionId>([
    ...(!canUndo ? [MENU_ACTION.UNDO] : []),
    ...(!canRedo ? [MENU_ACTION.REDO] : []),
    ...(!sel.selection ? [MENU_ACTION.CROP_TO_SELECTION, MENU_ACTION.SEL_FLIP_H, MENU_ACTION.SEL_FLIP_V, MENU_ACTION.SEL_ROT_CW, MENU_ACTION.SEL_ROT_CCW] : []),
    ...(currentFrame.layers.length < 2 ? [MENU_ACTION.DELETE_LAYER, MENU_ACTION.FLATTEN] : []),
    ...(currentFrame.layers.filter(l => l.isVisible).length < 2 ? [MENU_ACTION.MERGE_VISIBLE] : []),
    ...(layerPos <= 0 ? [MENU_ACTION.MERGE_DOWN, MENU_ACTION.MOVE_DOWN] : []),
    ...(layerPos < 0 || layerPos >= sortedLayers.length - 1 ? [MENU_ACTION.MOVE_UP] : []),
    ...(oneFrame ? [MENU_ACTION.DELETE_FRAME, MENU_ACTION.PREV_FRAME, MENU_ACTION.NEXT_FRAME, MENU_ACTION.TOGGLE_PLAY, MENU_ACTION.REVERSE_FRAMES] : []),
    ...(tabs.tabs.length < 2 ? [MENU_ACTION.SEND_TO_TAB] : []),
  ]);
  const menuChecked = new Set<MenuActionId>([
    ...(currentLayer?.isLocked ? [MENU_ACTION.TOGGLE_LAYER_LOCK] : []),
    ...(isPlaying ? [MENU_ACTION.TOGGLE_PLAY] : []),
    ...(toolOptions.wrap ? [MENU_ACTION.TOGGLE_WRAP] : []),
  ]);
  // 단축키(PR-F) — 입력칸·창이 열려 있을 땐 무시. 메뉴 표에 적힌 키와 같음
  const menuExtraRef = useRef(menuExtra);
  menuExtraRef.current = menuExtra;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (hasOpenEditorDialog()) return;
      const run = (id: MenuActionId) => { e.preventDefault(); menuExtraRef.current[id]?.(); };
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.altKey && !e.shiftKey && e.code === 'KeyC') { e.preventDefault(); setCanvasSizeRequest(n => n + 1); return; }
      if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyE') { run(MENU_ACTION.MERGE_DOWN); return; }
      if (mod || e.altKey) return;
      if (e.shiftKey && e.code === 'Enter') { run(MENU_ACTION.TOGGLE_PLAY); return; }
      if (e.shiftKey && e.code === 'Slash') { run(MENU_ACTION.SHORTCUTS); return; }
      if (e.shiftKey) return;
      if (e.code === 'Equal' || e.code === 'NumpadAdd') run(MENU_ACTION.ZOOM_IN);
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') run(MENU_ACTION.ZOOM_OUT);
      else if (e.code === 'Digit1') run(MENU_ACTION.ZOOM_ACTUAL);
      else if (e.code === 'Digit0') { e.preventDefault(); fitScreen(); }
      else if (e.code === 'Comma') run(MENU_ACTION.PREV_FRAME);
      else if (e.code === 'Period') run(MENU_ACTION.NEXT_FRAME);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fitScreen]);

  // 파일을 캔버스로 끌어다 놓기(PR-F): .ppit은 새 탭으로 열기, 이미지는 새 레이어
  const [fileDragOver, setFileDragOver] = useState(false);
  const onCanvasDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!fileDragOver) setFileDragOver(true);
  };
  const onCanvasDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setFileDragOver(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (/\.(ppit|json)$/i.test(file.name)) void handleImportPpit(file);
    else if (file.type.startsWith('image/')) importImageFile(file);
    else toast.info('.ppit 파일이나 이미지(PNG·JPG·GIF·WebP)를 놓아 주세요.');
  };

  return (
    // 에디터는 뷰포트 전체 사용 (MainLayout의 pt-14 무시)
    <div className="fixed inset-0 top-0 flex flex-col" style={{ background: 'var(--color-background)', color: 'var(--color-on-surface)', zIndex: 60 }}>
      {adjustTab && (
        <ImageAdjustModal
          tab={adjustTab}
          onTab={setAdjustTab}
          onClose={() => setAdjustTab(null)}
          palette={paletteColors}
          recolorPalettes={recolorPalettes}
          fgColor={fgColor}
          busy={imageBusy}
          loadPreviewSource={loadActiveLayerCanvas}
          onApply={applyLayerFilter}
        />
      )}

      {importSheetOpen && (
        <ImportSpritesheet
          current={state}
          initialWidth={state.width}
          initialHeight={state.height}
          initialFps={fps}
          onClose={() => setImportSheetOpen(false)}
          onImport={async canvasData => {
            const ok = await runEdit('스프라이트 시트 가져오기', snap => appendSpritesheet(snap, canvasData));
            if (ok) {
              setIsPlaying(false);
              setActiveAnimId(null);
              setActiveFrameId(canvasData.frames[0]?.id ?? null);
              setActiveLayerId(canvasData.frames[0]?.layers[0]?.id ?? null);
            }
            return ok;
          }}
        />
      )}
      {ioFileInputs}
      {exportTab && (
        <ExportModal
          tab={exportTab}
          onTab={setExportTab}
          onClose={() => setExportTab(null)}
          state={state}
          activeFrameIndex={Math.max(0, state.frames.findIndex(f => f.id === activeFrameId))}
          projectTitle={projectTitle}
        />
      )}
      {/* 에디터에서 바로 공유: 지금 그림의 .ppit를 넣어 전용 갤러리 등록 창을 엶. 등록 후 에디터에 남음 */}
      <GalleryCreateModal
        type="DEDICATED"
        isOpen={!!shareFile}
        onClose={() => setShareFile(null)}
        initialPpitFile={shareFile?.file}
        initialChallengeEntry={shareFile?.challenge}
        onCreated={() => toast.success('갤러리에 올렸어요. 전용 갤러리에서 볼 수 있어요.')}
      />

      {gamePreviewOpen && <GamePreviewModal state={state} onClose={() => setGamePreviewOpen(false)} />}

      <EditorSaveProjectModal
        isOpen={isSaveModalOpen}
        isSaveAsMode = {isSaveAsMode}
        onClose={() => setIsSaveModalOpen(false)}
        onSave={handleSave}
        initialTitle={projectTitle}
        initialIsPublic={isPublic}
        saving={saving}
      />

      <EditorOpenProjectModal
        isOpen={openProjectModalOpen}
        onClose={() => setOpenProjectModalOpen(false)}
        onSelect={handleOpenProject}
        onDeleted={tabs.forgetProject}
      />

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      {sendTabOpen && (
        <SendToTabModal
          tabs={tabs.tabs.filter(t => !t.active)}
          layerName={currentLayer?.name ?? ''}
          onSend={(key, what) => { void tabs.sendToTab(key, what); }}
          onClose={() => setSendTabOpen(false)}
        />
      )}

      {paletteBrowserOpen && (
        <PaletteBrowserModal onClose={() => setPaletteBrowserOpen(false)} onApply={applyPaletteFromBrowser} />
      )}
      {paletteSaveOpen && (
        <PaletteFormModal
          initialName={projectTitle ? `${projectTitle} 팔레트` : ''}
          initialColors={paletteColors}
          onClose={() => setPaletteSaveOpen(false)}
          onSaved={p => { setPaletteSaveOpen(false); toast.success(`'${p.name}' 팔레트를 커뮤니티에 저장했습니다.`) }}
        />
      )}

      {/* .ppit 불러오기 (Open .ppit…) */}
      <input
        ref={ppitInputRef}
        type="file"
        accept=".ppit,.json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleImportPpit(f)
          e.target.value = ''   // 같은 파일 재선택 허용
        }}
      />

      {/* ── TOP BAR (Photoshop 스타일 메뉴 툴바) ─────── */}
    <header className="h-10 flex items-center flex-shrink-0 border-b select-none"
      style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
        
        {/* 좌: 로고 + 메뉴바 */}
        <div className="flex items-center h-full">
          {/* 로고 */}
          <a href="/" onClick={handleBackToMain} className="flex items-center gap-1.5 font-bold text-sm px-4 h-full hover:bg-surface-container transition-colors"
            style={{ color: 'var(--color-primary)' }}>
            <span className="material-symbols-outlined text-base">grid_view</span>
            PixelPilot
          </a>

          <div 
            className="w-px h-5 mx-1" // w -> 1픽셀, h -> 20px, mx -> 좌우 간격 4px씩
            style={{ background: 'var(--color-surface-container-highest)' }} 
          />
              <MenuBar
                fileActions={{
                  handleNewProject: () => { tabs.newTab(); },
                  closeTab: () => tabs.closeTab(tabs.activeKey),
                  openSendToTab,
                  setOpenProjectModalOpen,
                  handleOpenPpit,
                  openSaveModal,
                  handleExportImage,
                  handleExportPpit,
                  handleBackToMain
                }}
                editActions={{
                  undo,
                  redo,
                  openResize: () => setCanvasSizeRequest(n => n + 1),
                  cut: sel.cut,
                  copy: sel.copy,
                  paste: () => { void sel.paste(); },
                  selectAll: sel.selectAll,
                  deselect: sel.deselect,
                }}
                ioActions={{
                  openExport: setExportTab,
                  importImage: openImageImport,
                  importSpritesheet: () => setImportSheetOpen(true),
                  openReference,
                  shareGallery,
                  registerAsset: () => { void registerAsset(); },
                  hasReference: !!reference,
                  referenceVisible,
                  setReferenceVisible,
                }}
                imageActions={{
                  transform: transformImage,
                  openAdjust: setAdjustTab,
                  paletteLock,
                  setPaletteLock,
                }}
                viewActions={{
                  setZoomIdx,
                  showGridLines,
                  setShowGridLines,
                  pixelCounter,
                  setPixelCounter,
                  ratioGuide,
                  setRatioGuide,
                  previewOpen,
                  setPreviewOpen,
                  onionSkin,
                  setOnionSkin,
                  fitScreen,
                  gridSnap,
                  setGridSnap,
                  openTilePreview: () => { setPreviewMode('tile'); setPreviewOpen(true); },
                }}
                frameActions={{
                  duplicateFrame,
                  openGamePreview: () => setGamePreviewOpen(true),
                }}
                layerActions={{
                  handleAddLayer,
                  handleDeleteLayer,
                  duplicateLayer,
                  moveLayer,
                  mergeLayers,
                }}
                pixelGuides={{
                  aiTool,
                  setAiTool,
                }}
                extraActions={menuExtra}
                disabledIds={menuDisabled}
                checkedIds={menuChecked}
              />
        </div>
        
        {/* 상태바 */}
        <div className='min-w-0 flex-1 flex items-center gap-3 px-4 border-l ml-2 h-8 overflow-x-auto overflow-y-hidden whitespace-nowrap'
          style={{borderColor: 'var(--color-surface-container-highest)'}}
        >
          <span className='font-bold text-[13px] tracking-wider text-on-surface-variant'>캔버스 {state.width} × {state.height}</span>
          <span className="w-px h-4" style={{ background: 'var(--color-surface-container-highest)' }} />
          <span className='font-bold text-[13px] tracking-wider text-on-surface-variant'>레이어: {currentFrame?.layers.find(l => String(l.id) === String(activeLayerId))?.name || '-'}</span>
          <span className="w-px h-4 shrink-0" style={{ background: 'var(--color-surface-container-highest)' }} />
          <EditorResourceGauge
            panelRef={panelRef}
            position={position}
            activeFrameId={activeFrameId}
            state={state}
            setPosition={setPosition}
          />
        </div>
        
        {/* 우: 파일명 + 저장 */}
        <div className="ml-auto flex items-center h-full pr-2">
          <div className="flex items-center gap-1.5 px-3">
            <span className="material-symbols-outlined text-sm" style={{ color: 'var(--color-on-surface-variant)' }}>description</span>
            {editingTitle ? (
              <input
                autoFocus
                type="text"
                value={projectTitle}
                onChange={e => setProjectTitle(e.target.value)}
                onBlur={() => setEditingTitle(false)}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false) }}
                className="text-sm font-bold rounded px-1 outline-none"
                style={{ background: 'var(--color-surface-container-low)', border: '1px solid var(--color-primary)', color: 'var(--color-on-surface)', width: 160 }}
              />
            ) : (
              <span
                className="text-sm font-bold cursor-pointer hover:text-white transition-colors"
                title="클릭하여 제목 수정"
                onClick={() => setEditingTitle(true)}
              >{projectTitle}</span>

            )}
            {unsaved && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="미저장 변경사항" />}
          </div>
          
          {/* 3. 저장 버튼 구역 */}
          <div className="pl-3">
            <button
                onClick={() => openSaveModal(false)}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1 text-sm font-bold rounded-lg transition-all hover:bg-surface-container-low disabled:opacity-50"
                style={{ color: saving ? 'var(--color-primary)' : 'var(--color-on-surface-variant)' }}>
                <span className="material-symbols-outlined text-base">{saving ? 'hourglass_empty' : 'save'}</span>
                  {saving ? '저장 중…' : '저장'}
            </button>
          </div>
        </div>
      </header>


      {/* ── EDITOR BODY ──────────────────────────────── */}
      <div className="flex flex-1 min-h-0">

        {/* ── 좌측 툴바 ── */}
          <EditorToolBar
            activeTool = {activeTool}
            activeColorTarget = {activeColorTarget}
            fgColor= {fgColor}
            bgColor={bgColor}
            rgb={rgb}
            setFgColor={setFgColor}
            setBgColor={setBgColor}
            setActiveColorTarget={setActiveColorTarget}
            setActiveTool = {setActiveTool}
            handleRgbChange={handleRgbChange}
            handleSwapColors={handleSwapColors}

          />

         {/* ── 프레임 패널 ── */}
          <EditorFrameBar
            displayedFrames={displayedFrames}
            groupByTag={groupByTag}
            setGroupByTag={setGroupByTag}
            pinnedTagIds={pinnedTagIds}
            setPinnedTagIds={setPinnedTagIds}
            showFramePanel = {showFramePanel}
            activeFrameId = {activeFrameId}
            frames = {state.frames}
            animationTags={state.animationTags ?? null}
            setShowFramePanel = {setShowFramePanel}
            setActiveFrameId= {setActiveFrameId}
            handleSelectFrame = {handleSelectFrame}
            handleFrameDragStart = {handleFrameDragStart}
            handleDragOver = {handleDragOver}
            handleFrameDrop = {handleFrameDrop}
            addFrame = {addFrame}
            deleteFrame = {deleteFrame}
            updateAnimDurations = {updateAnimDurations}
            updateFrameTag={updateFrameTag}
            createAnimationTag={createAnimationTag}
            deleteAnimationTag={deleteAnimationTag}
          />
          
          {/* ── 중앙 영역 ─────────────────────────────── */}
          <div className="flex flex-col flex-1 min-w-0 relative"
            onDragOver={onCanvasDragOver}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFileDragOver(false); }}
            onDrop={onCanvasDrop}>
            {fileDragOver && (
              <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none"
                style={{ background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', border: '2px dashed var(--color-primary)' }}>
                <span className="px-4 py-2 rounded-lg text-sm font-bold" style={{ background: 'var(--color-surface)', color: 'var(--color-on-surface)' }}>
                  놓으면 열기 — .ppit은 새 탭, 이미지는 새 레이어
                </span>
              </div>
            )}
            {/* ── 왼쪽 툴바 옵션 ── */}
            {/* ── 프로젝트 탭(PR-E) ── */}
            <EditorTabBar
              tabs={tabs.tabs}
              onSwitch={tabs.switchTab}
              onClose={tabs.closeTab}
              onNew={() => { tabs.newTab(); }}
              onMove={tabs.moveTab}
            />
            {recovery.pendingCount > 0 && (
              <div role="status" className="flex items-center gap-3 px-4 py-2 text-sm border-b flex-shrink-0"
                style={{ background: 'color-mix(in srgb, var(--color-warning) 12%, transparent)', borderColor: 'var(--color-outline)', color: 'var(--color-on-surface)' }}>
                <span className="material-symbols-outlined text-base" style={{ color: 'var(--color-warning)' }}>restore</span>
                <span className="flex-1">지난번 에디터에 저장하지 않은 작업 {recovery.pendingCount}개가 남아 있어요.</span>
                <button type="button" onClick={recovery.restorePending}
                  className="px-3 py-1 rounded-lg text-xs font-bold" style={{ background: 'var(--color-primary)', color: 'var(--color-background)' }}>탭으로 복구</button>
                <button type="button" onClick={() => { if (window.confirm('남은 작업을 지울까요? 되돌릴 수 없습니다.')) recovery.discardPending(); }}
                  className="px-3 py-1 rounded-lg text-xs hover:bg-surface-container" style={{ color: 'var(--color-on-surface-variant)' }}>지우기</button>
              </div>
            )}
            <LeftToolBarOptionBar
              activeTool={activeTool}
              pixelSize={pixelSize}
              brushSize={brushSize}
              pixelPerfect={pixelPerfect}
              setPixelSize={setPixelSize}
              setBrushSize={setBrushSize}
              setPixelPerfect={setPixelPerfect}
              toolOptions={toolOptions}
              setToolOptions={setToolOptions}
              onResetPan={resetPan}
              gridSnap={gridSnap}
              setGridSnap={setGridSnap}
              gridSize={gridSize}
              setGridSize={setGridSize}
              hasSelection={!!sel.selection}
            />
            {/* ── 캔버스 영역 ── */}
            <EditorCanvas
              activeTool= {activeTool} 
              activeFrameId = {activeFrameId}
              zoom = {zoom}
              showGridLines = {showGridLines}
              cursorPos = {cursorPos}
              pixelSize = {pixelSize}
              stageRef = {stageRef}
              currentFrame = {currentFrame}
              setZoomIdx = {setZoomIdx}
              ensureLayerCanvas = {ensureLayerCanvas}

              canvasProps={{
                frames: state.frames,
                width: state.width,
                height: state.height,
              }}

              mouseEvnetProps={{
                handleMouseDown: guardedMouseDown,
                handleMouseMove,
                handleMouseUp,
                handleMouseLeave,
              }}
              panProps={{ offset: pan, panning, startPan }}
              overlayProps={{
                dragShape,
                pixelCounter,
                ratioGuide,
                symmetryX: toolOptions.symmetryX,
                symmetryY: toolOptions.symmetryY,
              }}
              previewProps={{ open: previewOpen, onClose: () => { setPreviewOpen(false); setPreviewMode('normal'); }, peekLayerCanvas, mode: previewMode }}
              selectionProps={{ outline: sel.outline, lasso: sel.lassoPoints, size: sel.selectionSize, gridSnap, gridSize }}
              onionProps={onionSkins}
              referenceProps={{
                url: reference?.url ?? null,
                visible: referenceVisible,
                opacity: referenceOpacity,
                front: referenceFront,
                setOpacity: setReferenceOpacity,
                setFront: setReferenceFront,
                close: closeReference,
              }}
            />
          </div>

        {/* ── 우측 패널 사이드 바 ──────── */}
        <div className='flex h-full z-10'>
            <EditorRightSideBar
              activeRightTab={activeRightTab}
              setActiveRightTab={setActiveRightTab}
              customW = {customW}
              customH = {customH}
              isScaleImage = {isScaleImage}
              setCustomW = {setCustomW}
              setCustomH = {setCustomH}
              setIsScaleImage = {setIsScaleImage}
              applyCanvasSize = {applyCanvasSize}
              openCanvasSizeRequest = {canvasSizeRequest}
              anchor={canvasAnchor}
              setAnchor={setCanvasAnchor}
              />

          {/* ── 우측 패널 ──────── */}
          <aside className="flex flex-col flex-shrink-0 border-l overflow-y-scroll"
            style={{ width: 300, background: 'var(--color-surface)', borderColor: 'var(--color-outline)',
              scrollbarWidth: 'thin', scrollbarColor: 'var(--color-surface-container) transparent' }}>
            {(activeRightTab === 'main' || activeRightTab === 'CanvasSize') && detailLayer === null  && (
              <div>
                {/* 애니메이션 프리뷰 섹션 */}
                <AnimationPreview 
                  fps={fps}
                  activeAnimId={activeAnimId}
                  setFps={setFps}
                  setActiveAnimId={setActiveAnimId}
                  isPlaying = {isPlaying}
                  frames = {playbackFrames}
                  animationTags={state.animationTags ?? null}
                  setIsPlaying = {setIsPlaying}
                  updateAllAnimDurations={updateAllAnimDurations}
                />
              </div>
            )}
            {/* 레이어 섹션 */}
            {detailLayer !== null && (activeRightTab === 'main' || activeRightTab === 'CanvasSize') && (
              <>
                {/*레이어 상세 뷰*/}
                <LayerDetailView
                  key = {currentLayer.id}
                  activeFrameId = {activeFrameId}
                  layerViewData = {{
                    id: currentLayer.id,
                    name: currentLayer.name,
                    opacity: currentLayer.opacity,
                    blendMode: currentLayer.blendMode,
                  }}
                  setDetailLayer={setDetailLayer}
                  updateLayer = {updateLayer}
                />
              </>
            )}
            {(activeRightTab === 'main' || activeRightTab === 'CanvasSize') && (
              <>
                {/* 레이어 바 */}
                <EditorLayerBar
                  detailLayer={detailLayer}
                  activeFrameId = {activeFrameId}
                  activeLayerId = {activeLayerId}
                  currentFrame = {currentFrame}
                  setDetailLayer = {setDetailLayer}
                  selectLayer = {selectLayer}
                  reorderLayers= {reorderLayers}
                  toggleVisibility = {toggleVisibility}
                  handleAddLayer= {handleAddLayer}
                  handleDeleteLayer= {handleDeleteLayer}
                  toggleLock={toggleLayerLock}
                  renameLayer={renameLayer}
                />
              </>
            )}
            {activeRightTab === 'layers' && (
              <>
                {/* 레이어 탭 — 전엔 머리글만 있고 비어 있었음(PR-F) */}
                <LayerTap
                  state={state}
                  activeFrameId={activeFrameId}
                  activeLayerId={activeLayerId}
                  setWithHistory={setWithHistory}
                  setUnsaved={setUnsaved}
                  peekLayerCanvas={peekLayerCanvas}
                  onSelectFrame={(id) => { setDetailLayer(null); handleSelectFrame(id); }}
                  onSelectLayer={(frameId, layerId) => {
                    setDetailLayer(null);
                    if (frameId === activeFrameId) {
                      selectLayer(layerId);
                    } else {
                      handleSelectFrame(frameId);
                      setActiveFrameId(frameId);
                      setActiveLayerId(layerId);
                    }
                  }}
                  onAddLayer={(frameId) => {
                    addLayer(frameId);
                    if (frameId !== activeFrameId) setActiveLayerId(activeLayerId);
                  }}
                  onDeleteLayer={deleteLayer}
                  onToggleVisibility={toggleVisibility}
                  onRenameLayer={(frameId, layerId, name) => updateLayer(frameId, layerId, { name }, false)}
                />

              </>
            )}

            {/* 팔레트 섹션 */}
            {(activeRightTab === 'main' || activeRightTab === 'CanvasSize') &&(
              <>
                <EditorPalette
                  paletteColors={paletteColors}
                  fgColor = {fgColor}
                  setPaletteBrowserOpen = {setPaletteBrowserOpen}
                  setPaletteSaveOpen = {setPaletteSaveOpen}
                  addColorsToPalette = {addColorsToPalette}
                  selectPaletteColor = {selectPaletteColor}
                  setPaletteColors = {setPaletteColors}
                  fileName = {projectTitle}
                  recentColors = {recentColors}
                />
              </>
            )}

            
            {activeRightTab === 'palette' &&(
              <>
                {/* 팔레트 탭 — 전엔 머리글만 있고 비어 있었음(PR-F) */}
                <PaletteTap />
                <EditorPalette
                  paletteColors={paletteColors}
                  fgColor = {fgColor}
                  setPaletteBrowserOpen = {setPaletteBrowserOpen}
                  setPaletteSaveOpen = {setPaletteSaveOpen}
                  addColorsToPalette = {addColorsToPalette}
                  selectPaletteColor = {selectPaletteColor}
                  setPaletteColors = {setPaletteColors}
                  fileName = {projectTitle}
                  recentColors = {recentColors}
                />
              </>
            )}
            

          </aside>
        </div>
        


        {/* ── AI 가이드 전용 패널 (VS Code Secondary Side Bar 스타일) ── */}
        <div className="flex flex-col flex-shrink-0 border-l transition-all duration-300 ease-in-out overflow-hidden"
          style={{ 
            width: aiTool ? 350 : 0, // AI 가이드 온오프 상태에 따라 너비 조절
            background: 'var(--color-background)',        // 메인 패널보다 살짝 더 어두운 배경 (구분감)
            borderColor: 'var(--color-outline)',
            opacity: aiTool ? 1 : 0  // 닫혔을 때 잔상 방지
          }}>
          
          {/* 헤더: VS Code 패널 느낌 */}
          <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: 'var(--color-outline)' }}>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-lg">auto_awesome</span>
              <span className="text-xs font-bold tracking-widest text-on-surface">{aiTool ? AI_TOOL_TITLE[aiTool] : 'AI 가이드'}</span>
            </div>
            <button onClick={() => setAiTool(null)} className="hover:text-on-surface text-on-surface-variant">
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          </div>

          {/* 컨텐츠: 큼직한 가이드 영역 */}
          <div className="flex-1 p-4 overflow-y-auto custom-scrollbar">
            {/* 기능마다 메뉴 항목 하나 — 고른 것만 보이고, 숨긴 기능도 결과는 유지(지우지 않고 숨김) */}
            {/* 🌓 명암 가이드 — 자체 모델(바뀌는 칸만 새 레이어로) */}
            <div hidden={aiTool !== 'shade'}>
              <ShadeSuggestPanel
                stageRef={stageRef}
                frameId={activeFrameId}
                canvasW={state.width}
                canvasH={state.height}
                onAddLayer={handleAddShadeLayer}
              />
            </div>

            {/* 🦴 중간 동작 제안 — 작업물 이해(자체 모델) → 규칙으로 사이 프레임 */}
            <div hidden={aiTool !== 'inbetween'}>
              <InbetweenPanel state={state} activeFrameId={activeFrameId} onInsert={insertFramesAfter} />
            </div>

            {/* 🎞️ 애니메이션 일관성 검사 — 색 규칙(학습 없음), 프레임마다 나머지와 비교 */}
            <div hidden={aiTool !== 'animCheck'}>
              <AnimCheckPanel state={state} activeFrameId={activeFrameId} onSelectFrame={handleSelectFrame} />
            </div>

            {/* ⏱️ 타이밍 점검 — 규칙(학습 없음): 큰 점프·거의 같은 프레임, 추천 FPS는 내지 않음(근거 ml/reports/15a) */}
            <div hidden={aiTool !== 'animTiming'}>
              <AnimTimingPanel state={state} activeFrameId={activeFrameId} onSelectFrame={handleSelectFrame} onMerge={mergeFrames} />
            </div>

            {/* 🎨 색 팔레트 추천 — 현재 작업물+자연어 기반 */}
            <div hidden={aiTool !== 'palette'} className="p-3 rounded-lg bg-surface-container-low border border-outline">
              <textarea
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="원하는 느낌 (선택) — 예: 숲속 밤, 아늑한"
                rows={2}
                maxLength={500}
                className="w-full text-xs p-2 rounded border resize-none bg-surface"
                style={{ borderColor: 'var(--color-outline)', color: 'var(--color-on-surface)' }}
              />
              <button
                onClick={handleSuggestPalette}
                disabled={aiLoading}
                className="mt-2 w-full py-1.5 text-xs font-bold rounded-lg text-white disabled:opacity-50"
                style={{ background: 'var(--color-primary)' }}
              >
                {aiLoading ? '추천 중…' : '색 추천'}
              </button>
              {aiColors.length > 0 && (
                <div className="mt-3">
                  <div className="grid grid-cols-8 gap-1 mb-2">
                    {aiColors.map((c) => (
                      <button
                        key={c}
                        title={c}
                        aria-label={`추천 색상 ${c}`}
                        onClick={() => selectPaletteColor(c)}
                        className="w-full aspect-square rounded border hover:scale-110 transition-all"
                        style={{ background: c, borderColor: 'var(--color-outline)' }}
                      />
                    ))}
                  </div>
                  <button
                    onClick={() => addColorsToPalette(aiColors)}
                    className="w-full py-1.5 text-xs font-bold rounded-lg border hover:bg-surface-container"
                    style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
                  >
                    + 팔레트에 추가
                  </button>
                </div>
              )}
            </div>

            {/* 🏷️ 태그로 색 찾기 — 키워드 기반(이미지 없음) */}
            <div hidden={aiTool !== 'tagColor'} className="p-3 rounded-lg bg-surface-container-low border border-outline">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="태그 (콤마로 구분) — 예: 석양, 숲"
                maxLength={200}
                className="w-full text-xs p-2 rounded border bg-surface"
                style={{ borderColor: 'var(--color-outline)', color: 'var(--color-on-surface)' }}
              />
              <button
                onClick={handleSuggestByTags}
                disabled={aiTagLoading}
                className="mt-2 w-full py-1.5 text-xs font-bold rounded-lg text-white disabled:opacity-50"
                style={{ background: 'var(--color-primary)' }}
              >
                {aiTagLoading ? '찾는 중…' : '색 찾기'}
              </button>
              {aiTagColors.length > 0 && (
                <div className="mt-3">
                  <div className="grid grid-cols-8 gap-1 mb-2">
                    {aiTagColors.map((c) => (
                      <button
                        key={c}
                        title={c}
                        aria-label={`추천 색상 ${c}`}
                        onClick={() => selectPaletteColor(c)}
                        className="w-full aspect-square rounded border hover:scale-110 transition-all"
                        style={{ background: c, borderColor: 'var(--color-outline)' }}
                      />
                    ))}
                  </div>
                  <button
                    onClick={() => addColorsToPalette(aiTagColors)}
                    className="w-full py-1.5 text-xs font-bold rounded-lg border hover:bg-surface-container"
                    style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
                  >
                    + 팔레트에 추가
                  </button>
                </div>
              )}
            </div>

            {/* 💡 컨셉 도우미 — 자연어 → 색 + 관련 작품(우리 갤러리) */}
            <div hidden={aiTool !== 'concept'} className="p-3 rounded-lg bg-surface-container-low border border-outline">
              <textarea
                value={conceptInput}
                onChange={(e) => setConceptInput(e.target.value)}
                placeholder="만들고 싶은 컨셉 — 예: 네온이 빛나는 사이버펑크 도시의 밤"
                rows={2}
                maxLength={500}
                className="w-full text-xs p-2 rounded border resize-none bg-surface"
                style={{ borderColor: 'var(--color-outline)', color: 'var(--color-on-surface)' }}
              />
              <button
                onClick={handleSuggestConcept}
                disabled={conceptLoading}
                className="mt-2 w-full py-1.5 text-xs font-bold rounded-lg text-white disabled:opacity-50"
                style={{ background: 'var(--color-primary)' }}
              >
                {conceptLoading ? '추천 중…' : '추천받기'}
              </button>
              {conceptColors.length > 0 && (
                <div className="mt-3">
                  <div className="grid grid-cols-8 gap-1 mb-2">
                    {conceptColors.map((c) => (
                      <button
                        key={c}
                        title={c}
                        aria-label={`추천 색상 ${c}`}
                        onClick={() => selectPaletteColor(c)}
                        className="w-full aspect-square rounded border hover:scale-110 transition-all"
                        style={{ background: c, borderColor: 'var(--color-outline)' }}
                      />
                    ))}
                  </div>
                  <button
                    onClick={() => addColorsToPalette(conceptColors)}
                    className="w-full py-1.5 text-xs font-bold rounded-lg border hover:bg-surface-container"
                    style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
                  >
                    + 팔레트에 추가
                  </button>

                  {conceptKeywords.length > 0 && (
                    <div className="mt-3">
                      <div className="text-[11px] mb-1 text-on-surface-variant">이 태그로 찾았어요</div>
                      <div className="flex flex-wrap gap-1">
                        {conceptKeywords.map((k) => (
                          <span
                            key={k}
                            className="px-1.5 py-0.5 text-[11px] rounded bg-surface-container text-on-surface-variant"
                          >
                            {k}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-3">
                    <div className="text-[11px] mb-1 text-on-surface-variant">관련 작품</div>
                    {conceptRelated.length > 0 ? (
                      <div className="grid grid-cols-3 gap-1">
                        {conceptRelated.map((p) => (
                          <a
                            key={p.postId}
                            href={`/gallery/${p.postId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={p.title}
                            aria-label={`관련 작품 열기: ${p.title}`}
                            className="block aspect-square rounded border overflow-hidden hover:opacity-80 transition-opacity bg-surface-container"
                            style={{ borderColor: 'var(--color-outline)' }}
                          >
                            {p.thumbnailUrl && (
                              <img
                                src={p.thumbnailUrl}
                                alt={p.title}
                                loading="lazy"
                                className="w-full h-full object-cover"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            )}
                          </a>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-on-surface-variant">관련 작품을 찾지 못했어요.</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
