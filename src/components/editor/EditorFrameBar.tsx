import { AnimationTag, FrameData} from "../../type/editor";
import { Dispatch, DragEvent, SetStateAction, useMemo, useRef, useState} from "react";
import { FrameDetailView } from "./FrameDetailView";
import { sortFrameGroups } from "../../utils/editor/sortFrameGroups";
import { Pin, PinOff } from "lucide-react";

interface FrameProps{
    displayedFrames: { frame: FrameData; index: number }[];
    groupByTag: boolean;
    setGroupByTag: Dispatch<SetStateAction<boolean>>;
    pinnedTagIds: string[];
    setPinnedTagIds: Dispatch<SetStateAction<string[]>>;
    showFramePanel: boolean;
    activeFrameId: string | null;
    frames: FrameData[];
    animationTags: AnimationTag[] | null;
    setShowFramePanel: Dispatch<SetStateAction<boolean>>;
    setActiveFrameId: Dispatch<SetStateAction<string | null>>;
    handleSelectFrame: (frameId: string) => void;
    handleFrameDragStart: (e: DragEvent<HTMLDivElement>, frameIdx: number) => void;
    handleDragOver: (e: DragEvent<HTMLDivElement>) => void;
    handleFrameDrop: (e: DragEvent<HTMLDivElement>, frameIdx: number) => void;
    addFrame: () => void;
    deleteFrame: (frameId: string | null) => void;
    updateAnimDurations: (frameId: string | null, duration: number | null, skipHistory?: boolean, forceCommit?: boolean) => void;
    updateFrameTag: (frameId: string | null, tagId: string | null) => void;
    createAnimationTag: (name: string, color: string) => void;
    deleteAnimationTag: (animTagId: string | null) => void;
}

export function EditorFrameBar({
    displayedFrames,
    groupByTag,
    setGroupByTag,
    pinnedTagIds,
    setPinnedTagIds,
    showFramePanel,
    activeFrameId,
    frames,
    animationTags,
    setShowFramePanel,
    setActiveFrameId,
    handleSelectFrame,
    handleFrameDragStart,
    handleDragOver,
    handleFrameDrop,
    addFrame,
    deleteFrame,
    updateAnimDurations,
    updateFrameTag,
    createAnimationTag,
    deleteAnimationTag,
}: FrameProps){

    const contentTransitionStyle = {
        opacity: showFramePanel ? 1 : 0,
        visibility: showFramePanel ? 'visible' as const : 'hidden' as const,
        transition: showFramePanel
            ? 'opacity 120ms ease-out 60ms, visibility 0s'
            : 'opacity 100ms ease-in, visibility 0s 100ms',
        pointerEvents: showFramePanel ? 'auto' as const : 'none' as const,
    };

    const [modalPos, setModalPos] = useState({ top: 0, left: 0 });
    const [detailFrameId, setDetailFrameId] = useState<string | null>(null);
    const frameListRef = useRef<HTMLDivElement>(null);
    const [draggedFrameId, setDraggedFrameId] = useState<string | null>(null);
    const [dropTargetId, setDropTargetId] = useState<string | null>(null);
    const clearDragPreview = () => {
        setDraggedFrameId(null);
        setDropTargetId(null);
    };
    const dropPreview = useMemo(() => {
        const sourceIndex = frames.findIndex(frame => frame.id === draggedFrameId);
        const targetIndex = frames.findIndex(frame => frame.id === dropTargetId);
        if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return null;

        // 실제 드롭과 동일하게 이동한 뒤 정렬하여 최종 표시 위치를 예측합니다.
        const nextFrames = [...frames];
        const [movedFrame] = nextFrames.splice(sourceIndex, 1);
        nextFrames.splice(targetIndex, 0, movedFrame);
        const sorted = sortFrameGroups(nextFrames, (animationTags ?? []).map(tag => tag.id), pinnedTagIds, groupByTag);
        if (sorted.every(({ frame }, index) => frame.id === displayedFrames[index]?.frame.id)) return null;
        const position = sorted.findIndex(({ frame }) => frame.id === draggedFrameId);
        const next = sorted[position + 1]?.frame;
        const previous = sorted[position - 1]?.frame;
        return next ? { frameId: next.id, edge: 'before' } : previous ? { frameId: previous.id, edge: 'after' } : null;
    }, [frames, animationTags, pinnedTagIds, groupByTag, displayedFrames, draggedFrameId, dropTargetId]);

    const activeTag = animationTags?.find(tag => tag.id === frames.find(frame => frame.id === activeFrameId)?.tagId);
    const isActiveTagPinned = !!activeTag && pinnedTagIds.includes(activeTag.id);

    const toggleActiveTagPin = () => {
        if (!activeTag) return;
        setPinnedTagIds(ids => isActiveTagPinned
            ? ids.filter(id => id !== activeTag.id)
            : [...ids.filter(id => animationTags?.some(tag => tag.id === id)), activeTag.id]);
        setDetailFrameId(null);
    };

    const handleOpenModal = (e: React.MouseEvent<HTMLButtonElement>, frameId: string) => {
        // 버튼의 화면상 크기와 위치 정보 가져오기
        const rect = e.currentTarget.getBoundingClientRect();
        const frameList = frameListRef.current;
        const scrollbarWidth = frameList
            ? Math.max(0, frameList.offsetWidth - frameList.clientWidth)
            : 0;

        setModalPos({
            top: rect.top - 120, // 버튼의 상단과 맞춤
            // 목록 스크롤바가 콘텐츠 폭을 차지하면 그 폭만큼 팝업을 오른쪽으로 보정
            left: rect.right + 20 + scrollbarWidth,
        });
        setDetailFrameId(frameId);
    };
    return(
        <div
            className="flex flex-col flex-shrink-0 border-r min-h-0"
            style={{
                width: showFramePanel ? 160 : 36,
                background: 'var(--color-surface)',
                borderColor: 'var(--color-outline)',
                transition: 'width 200ms cubic-bezier(0.22, 1, 0.36, 1)'
            }}>
            {/* 토글 버튼 */}
            <div className="flex h-10 shrink-0 items-center min-w-0 overflow-hidden"
                style={{ color: showFramePanel ? 'var(--color-primary)' : 'var(--color-on-surface-variant)' }}>
            <button 
                type="button"
                onClick={() => {
                    setDetailFrameId(null);
                    setShowFramePanel(v => !v);
                }}
                aria-expanded={showFramePanel}
                aria-label="프레임 패널 접기 / 펼치기"
                className="w-9 h-10 flex items-center justify-center flex-shrink-0 transition-colors hover:bg-surface-container"
                title="프레임 패널 접기 / 펼치기">
                <span className="material-symbols-outlined text-xl w-9 flex-shrink-0">animation</span>
            </button>
                <span className="ml-2 w-[115px] shrink-0 truncate pr-2 text-xs font-bold"
                    aria-hidden={!showFramePanel}
                    style={{ ...contentTransitionStyle, color: 'var(--color-on-surface-variant)' }}
                    title={`프레임 ${frames.length}개`}>프레임 {frames.length}개</span>
            </div>

            <div className="flex flex-col flex-1 min-h-0 overflow-hidden"
                inert={!showFramePanel}
                aria-hidden={!showFramePanel}
                style={contentTransitionStyle}>
                <div className="flex flex-col flex-1 min-h-0 w-[159px] shrink-0">
                <div className='px-2 py-1.5 border-b flex items-center gap-1 min-w-0 overflow-hidden'
                    style={{ color: 'var(--color-on-surface-variant)', borderColor: 'var(--color-outline)' }} >
                    <button 
                        type="button" 
                        onClick={() => { 
                            setGroupByTag(value => !value); 
                            clearDragPreview();
                            setDetailFrameId(null); 
                        }}
                        aria-pressed={groupByTag}
                        title={groupByTag ? '태그 정렬 해제' : '태그별 정렬: 첫 등장 순서, 미지정은 마지막'}
                        className="flex h-7 flex-1 min-w-0 items-center justify-center gap-1 rounded-md border px-1.5 text-xs transition-colors hover:bg-surface-container-high"
                        style={{ borderColor: 'var(--color-outline)', backgroundColor: groupByTag ? 'var(--color-surface-container)' : 'var(--color-surface-container-low)', color: groupByTag ? 'var(--color-primary)' : undefined }}>
                        <span className="material-symbols-outlined text-base flex-shrink-0">sort</span>
                        <span className="truncate">태그 정렬</span>
                    </button>
                    <button 
                        type="button" 
                        onClick={toggleActiveTagPin}
                        disabled={!activeTag} aria-pressed={isActiveTagPinned}
                        aria-label={activeTag ? `${activeTag.name} 태그 ${isActiveTagPinned ? '고정 해제' : '고정'}` : '태그가 있는 프레임을 선택하세요'}
                        title={activeTag ? `${activeTag.name} 태그 ${isActiveTagPinned ? '고정 해제' : '상단 고정'}` : '태그가 있는 프레임을 선택하세요'}
                        className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md border transition-colors hover:bg-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{ color: isActiveTagPinned ? 'var(--color-primary)' : undefined,
                            borderColor: 'var(--color-outline)',
                            backgroundColor: isActiveTagPinned ? 'var(--color-surface-container)' : 'var(--color-surface-container-low)' }}>
                        {isActiveTagPinned ? <Pin size={16} aria-hidden="true" /> : <PinOff size={16} aria-hidden="true" />}
                    </button>
                </div>

                {/* 프레임 목록 */}
                <div ref={frameListRef} className="flex-1 overflow-y-auto p-2 space-y-1.5"
                    onDragLeave={e => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTargetId(null);
                    }}
                    onDrop={clearDragPreview}>
                    {displayedFrames.map(({ frame, index }, displayIndex) => {
                        const isActive = frame.id === activeFrameId;

                        // 현재 프레임의 tagId와 일치하는 태그 정보를 찾습니다.
                        const currentTag = animationTags?.find(tag => tag.id === frame.tagId);
                        return(
                        <div
                            key = {frame.id}
                            draggable={!groupByTag}
                            tabIndex={isActive || (!activeFrameId && displayIndex === 0) ? 0 : -1}
                            aria-label={`프레임 ${index + 1}`}
                            aria-current={isActive ? 'true' : undefined}
                            data-frame-id={frame.id}
                            onClick={(e) => {
                                e.currentTarget.focus({ preventScroll: true });
                                handleSelectFrame(frame.id);
                            }}
                            onKeyDown={(e) => {
                                if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent.isComposing) return;
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleSelectFrame(frame.id);
                                    return;
                                }
                                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                                e.preventDefault();
                                e.stopPropagation();
                                const next = displayedFrames[displayIndex + (e.key === 'ArrowDown' ? 1 : -1)];
                                if (!next) return;
                                setDetailFrameId(null);
                                handleSelectFrame(next.frame.id);
                                const nextElement = Array.from(frameListRef.current?.querySelectorAll<HTMLElement>('[data-frame-id]') ?? [])
                                    .find(element => element.dataset.frameId === next.frame.id);
                                nextElement?.focus({ preventScroll: true });
                                nextElement?.scrollIntoView({ block: 'nearest' });
                            }}
                            onDragStart={(e) => {
                                if (groupByTag) {
                                    e.preventDefault();
                                    return;
                                }
                                handleFrameDragStart(e, index);
                                setDraggedFrameId(frame.id);
                                setDropTargetId(null);
                                setDetailFrameId(null);
                            }}
                            onDragEnd={clearDragPreview}
                            onDragOver={(e) => {
                                if (groupByTag) return;
                                handleDragOver(e);
                                if (draggedFrameId) {
                                    e.dataTransfer.dropEffect = 'move';
                                    setDropTargetId(frame.id);
                                }
                            }}
                            onDrop={(e) => {
                                if (groupByTag) {
                                    e.preventDefault();
                                    clearDragPreview();
                                    return;
                                }
                                handleFrameDrop(e, index);
                                clearDragPreview();
                            }}
                            className='relative group rounded-lg border-2 p-1 cursor-pointer outline-none'
                            style={{
                            opacity: draggedFrameId === frame.id ? 0.45 : 1,
                            borderColor: isActive ? 'var(--color-primary)' : 'var(--color-outline)',
                            background: isActive ? 'var(--color-surface-container-low)' : 'transparent'
                            }}>

                            {dropPreview?.frameId === frame.id && (
                                <div
                                    role="status"
                                    className="absolute inset-x-0 z-30 pointer-events-none border-t-[3px]"
                                    style={{
                                        borderColor: 'var(--color-primary)',
                                        ...(dropPreview.edge === 'before' ? { top: -5 } : { bottom: -5 }),
                                    }}
                                >
                                    <span className="absolute right-0 -translate-y-1/2 rounded px-1.5 py-0.5 text-[10px] font-bold shadow"
                                        style={{ background: 'var(--color-primary)', color: 'var(--color-on-primary)' }}>
                                        여기로 이동
                                    </span>
                                </div>
                            )}

                            {/* 태그 라벨 (좌측 상단, Hover 시 표출) */}
                            {currentTag && (
                                <div
                                    className="absolute top-1 left-1 z-10 flex items-center gap-0.5 max-w-[calc(100%-2rem)] px-1.5 py-0.5 rounded text-[9px] font-bold text-white shadow-sm pointer-events-none"
                                    style={{ backgroundColor: currentTag.color }}
                                >
                                    {pinnedTagIds.includes(currentTag.id) && <Pin size={11} color="#FFFFFF" className="shrink-0" aria-hidden="true" />}
                                    <span className="truncate">{currentTag.name}</span>
                                </div>
                            )}
                            <button onClick={(e) => {
                                e.stopPropagation(); // 클릭 이벤트가 부모로 퍼지는 것 방지
                                deleteFrame(frame.id);
                            }}
                            className='absolute top-1 right-1 z-10 w-5 h-5 bg-red-500/80 hover:bg-red-600 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity'
                            title='프레임 삭제' aria-label='프레임 삭제'>
                            <span className='material-symbols-outlined text-[14px]'>close</span>
                            </button>

                            <button onClick={(e) => {
                                e.stopPropagation(); // 캔버스 클릭 처리 방지

                                // 설정창 팝업 토글 로직
                                if(detailFrameId === frame.id){
                                    setDetailFrameId(null);
                                }
                                else{
                                    setActiveFrameId(frame.id);
                                    handleOpenModal(e, frame.id);
                                }
                            }}
                                className='absolute bottom-1 right-1 z-10 w-5 h-5 bg-gray-600/80 hover:bg-gray-500 text-white rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity'
                                title='프레임 설정' aria-label='프레임 설정'>
                                    <span className = 'material-symbols-outlined text-[14px]'>settings</span>
                            </button>

                            {/* 미리보기 영역 (Canvas thumbnail  등을 넣을 수 있음)*/}
                            <div className="aspect-square checkerboard rounded overflow-hidden flex items-center justify-center relative">
                            {(() => {
                                // 레이어 탐색, 보이고 pixelData가 존재하는 레이어 중 첫 번째 레이어를 타깃으로 잡음
                                const layerPreviews = (frame.layers ?? [])
                                .filter((layer) => layer.isVisible) // 보이는 레이어만 필터링
                                .map((layer) => {
                                    let src: string | null = null;
                                    if(layer.pixelData){
                                    try{
                                        const frameImages = layer.pixelData;
                                        if(frameImages) src = frameImages;
                                    } catch (e){
                                        console.error("레이어 썸네일 파싱 에러", e);
                                    }
                                    }
                                    return {id: layer.id, src, opacity: layer.opacity}
                                });
                                // 만약 모든 레이어에 아무런 그림이 없다면 Empty 표시
                                const hasAnyImage = layerPreviews.some((lp) => lp.src);
                                if(!hasAnyImage){
                                    return <span className="min-w-0 truncate text-[10px] text-gray-500 z-10">빈 프레임</span>;
                                }

                                // 수집된 레이어들을 CSS 절대 좌표(absolute)를 이용해 아래서부터 위로 차곡차곡 겹쳐서 렌더링
                                return(
                                    <div className='absolute inset-0 w-full h-full pointer-events-none'>
                                    {layerPreviews.map((lp) => {
                                        if(!lp.src) return null; // 해당 프레임에 그림이 없는 레이어는 패스
                                        return (
                                        <img
                                        key={lp.id}
                                        src={lp.src}
                                        className="absolute inset-0 w-full h-full object-contain"
                                        style={{
                                            // 픽셀 아트 깨짐(뭉개짐) 방지 및 레이어별 실제 투명도 실시간 반영!
                                            imageRendering: 'pixelated',
                                            opacity: lp.opacity / 100,
                                        }}
                                        alt="layer-thumb"
                                        />
                                    );
                                    })}
                                    </div>
                                )
                            })()}
                            </div>
                        </div>
                        )
                    })}

                    {/* 프레임 추가 버튼 */}
                    <button
                    onClick={() => addFrame()}
                    className='w-full aspect-square rounded-lg border-2 border-dashed flex items-center justify-center transition-colors hover:bg-surface-container hover:border-on-surface-variant'
                    style={{ borderColor: 'var(--color-outline)', color: 'var(--color-on-surface-variant)' }}>
                    <span className="material-symbols-outlined text-lg">add</span>
                    </button>
                </div>
            </div>
            </div>
        <FrameDetailView
            key={detailFrameId ?? 'closed'}
            position={modalPos}
            detailFrameId={showFramePanel ? detailFrameId : null}
            animationTags={animationTags ?? []}
            frameViewData = {{
                id: frames.find(frame => frame.id === detailFrameId)?.id ?? null,
                duration: frames.find(frame => frame.id === detailFrameId)?.duration ?? 100,
                tagId: frames.find(frame => frame.id === detailFrameId)?.tagId ?? null,
            }}
            updateAnimDurations = {updateAnimDurations}
            updateFrameTag={updateFrameTag}
            createAnimationTag={createAnimationTag}
            deleteAnimationTag={deleteAnimationTag}
            onClose={() => setDetailFrameId(null)}
        />
    </div>
    )
}
