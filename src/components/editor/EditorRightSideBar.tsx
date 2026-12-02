import React, { useEffect, useRef, useState } from "react";
import { EditorCanvasSize } from "./EditorCanvasSize";

interface RightSideBarProps{
    activeRightTab: 'main' | 'layers' | 'palette' | 'CanvasSize';
    setActiveRightTab: React.Dispatch<React.SetStateAction<'main' | 'layers' | 'palette' | 'CanvasSize'>>;
    customW: number;
    customH: number;
    isScaleImage: boolean;
    setCustomW: React.Dispatch<React.SetStateAction<number>>;
    setCustomH: React.Dispatch<React.SetStateAction<number>>;
    setIsScaleImage: React.Dispatch<React.SetStateAction<boolean>>;
    applyCanvasSize: (w: number, h: number) => void
    openCanvasSizeRequest?: number;   // 편집 > 크기 조절 메뉴: 값이 바뀌면 크기 창을 엶(PR-B)
    anchor?: { x: number; y: number };   // 크기 바꿀 때 기준점(PR-F)
    setAnchor?: (a: { x: number; y: number }) => void;
    /** (12-02) AI 도우미 패널 열림 여부·열고 닫기 — 아이콘 줄 맨 아래 ✨ 버튼 */
    aiOpen?: boolean;
    onToggleAi?: () => void;
}
export function EditorRightSideBar({
    activeRightTab,
    setActiveRightTab,
    customW, 
    customH,
    isScaleImage,
    setCustomW,
    setCustomH,
    setIsScaleImage, 
    applyCanvasSize,
    openCanvasSizeRequest = 0,
    anchor,
    setAnchor,
    aiOpen = false,
    onToggleAi,
}: RightSideBarProps){
    
    const [modalPos, setModalPos] = useState({ top: 0, left: 0 });
    const [isCanvasSizeModal, setIsCanvasSizeModal] = useState<boolean>(false);
    const sizeBtnRef = useRef<HTMLButtonElement>(null);

    // 메뉴에서 연 경우: 버튼 위치 기준으로 열기(이미 열려 있으면 그대로)
    useEffect(() => {
        if (!openCanvasSizeRequest || !sizeBtnRef.current) return;
        const rect = sizeBtnRef.current.getBoundingClientRect();
        setModalPos({ top: rect.top, left: rect.right - 310 });
        setIsCanvasSizeModal(true);
    }, [openCanvasSizeRequest]);
    
    const handleOpenModal = (e: React.MouseEvent<HTMLButtonElement>) => {
        // 버튼의 화면상 크기와 위치 정보 가져오기
        const rect = e.currentTarget.getBoundingClientRect();

        setModalPos({
            top: rect.top, // 버튼의 상단과 맞춤
            left: rect.right - 310, // 버튼의 오른쪽 끝 + 여백 10px 위치
        });
        setIsCanvasSizeModal(!isCanvasSizeModal);
    };

    return(
        <div className="w-15 flex flex-col flex-shrink-0 border-l items-center py-2 gap-3"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}>
            <div className="flex h-10 w-full shrink-0 items-center justify-center">
            <button 
                onClick={() => {
                    setActiveRightTab('main');
                }}
                title="홈"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    activeRightTab === 'main'
                    ? 'bg-primary/20 text-primary'
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}   
            >
                <span className="material-symbols-outlined text-[40px]">home</span>

            </button>
            </div>
            
            <button 
                onClick={() => {
                    setActiveRightTab('layers');
                }} 
                title="레이어"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    activeRightTab === 'layers' 
                    ? 'bg-primary/20 text-primary' 
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}
            >
                <span className="material-symbols-outlined text-[40px]">layers</span>

            </button>

            <button 
                onClick={() => {
                    setActiveRightTab('palette');
                }} 
                title="팔레트"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    activeRightTab === 'palette' 
                    ? 'bg-primary/20 text-primary' 
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}
            >
                <span className="material-symbols-outlined text-[40px]">palette</span>

            </button>
            
            {/* 크기 설정 영역 위쪽 테두리 (구분선) */}
            <div className="w-full shrink-0 border-t" style={{ borderColor: 'var(--color-outline)' }} />

            {/* 크기 설정 모달 버튼 */}
            <button
                ref={sizeBtnRef}
                onClick={(e) => {
                    handleOpenModal(e);
                }}
                title="크기 설정"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                    isCanvasSizeModal
                    ? 'bg-primary/20 text-primary'
                    : 'text-on-surface-variant hover:bg-surface-container'
                }`}
            >
                <span className="material-symbols-outlined text-[38px]">aspect_ratio</span>
            </button>

            {/* (12-02) AI 도우미 — 위쪽 'AI 가이드' 메뉴와 같은 패널 */}
            {onToggleAi && (
                <>
                    <div className="w-full shrink-0 border-t" style={{ borderColor: 'var(--color-outline)' }} />
                    <button
                        type="button"
                        onClick={onToggleAi}
                        title="AI 도우미"
                        aria-label={aiOpen ? 'AI 도우미 닫기' : 'AI 도우미 열기'}
                        aria-pressed={aiOpen}
                        className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                            aiOpen
                            ? 'bg-primary/20 text-primary'
                            : 'text-on-surface-variant hover:bg-surface-container'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[32px]" aria-hidden="true">auto_awesome</span>
                    </button>
                </>
            )}

            {/* 추후 도구 옵션 등 추가 탭 버튼이 들어갈 자리 */}
        
            {/* 캔버스 크기 섹션 */}
            <EditorCanvasSize
                position={modalPos}
                isOpen = {isCanvasSizeModal}
                customW = {customW}
                customH = {customH}
                isScaleImage = {isScaleImage}
                onClose={() => setIsCanvasSizeModal(false)}
                setCustomW = {setCustomW}
                setCustomH = {setCustomH}
                setIsScaleImage = {setIsScaleImage}
                applyCanvasSize = {applyCanvasSize}
                anchor={anchor}
                setAnchor={setAnchor}
            />
        </div>
    )
}
