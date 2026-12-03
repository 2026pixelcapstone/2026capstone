import { getLabel } from "../../utils/editorUtils";
import { DRAW_TOOLS, SELECT_TOOLS, SHAPE_TOOLS, VIEW_TOOLS } from "../../constants/editor/editor";

/** (12-03) 묶음 다시 짬 — 2열이 비지 않게: 그리기 4·선택 4·도형 3·보조(스포이드·손) 2 */
const ALL_TOOLS = [...DRAW_TOOLS, ...SELECT_TOOLS, ...SHAPE_TOOLS, ...VIEW_TOOLS];
const pick = (ids: string[]) => ids.map(id => ALL_TOOLS.find(t => t.id === id)!).filter(Boolean);
const GROUPS = [
    { name: "그리기", tools: pick(["pencil", "eraser", "fill", "shade"]) },
    { name: "선택", tools: pick(["marquee", "lasso", "wand", "move"]) },
    { name: "도형", tools: pick(["line", "rect", "ellipse"]) },
    { name: "보조", tools: pick(["eyedrop", "pan"]) },
];
import { Dispatch, SetStateAction, useState } from "react";
import { EditorToolId } from "../../type/editor";
import { ColorPickerModal } from "./ColorPickerModal";

interface EditorToolProps{
    activeTool: EditorToolId;
    activeColorTarget: 'fg' | 'bg';
    fgColor: string;
    bgColor: string;
    rgb:{ r: number; g: number; b: number; }
    setActiveColorTarget: Dispatch<SetStateAction<'fg' | 'bg'>>;
    setActiveTool: Dispatch<SetStateAction<EditorToolId>>;
    setFgColor: Dispatch<SetStateAction<string>>;
    setBgColor: Dispatch<SetStateAction<string>>;
    handleRgbChange: (channel: "r" | "g" | "b", value: number) => void;
    handleSwapColors: () => void;
    handleResetColors?: () => void;
    /** 색 칸 아래 빠른 고르기(오른쪽 팔레트가 숨는 좁은 화면·AI 사용 중에도 쓰도록) — 고르기만, 편집은 오른쪽 팔레트 */
    recentColors?: string[];
    paletteColors?: string[];
}

export function EditorToolBar({
    activeTool,
    activeColorTarget,
    fgColor,
    bgColor,
    rgb,
    setActiveColorTarget,
    setActiveTool,
    setFgColor,
    setBgColor,
    handleRgbChange,
    handleSwapColors,
    handleResetColors,
    recentColors = [],
    paletteColors = [],
}: EditorToolProps){
    const isFg = (c: string) => c.toLowerCase() === fgColor.toLowerCase();
    const swatch = (c: string, label: string) => (
        <button key={c} type="button" title={c} aria-label={`${label} ${c}`} aria-pressed={isFg(c)}
            onClick={() => setFgColor(c)}
            className="w-full aspect-square rounded-[4px] border cursor-pointer hover:scale-110 transition-transform"
            style={{ background: c, borderColor: isFg(c) ? 'var(--color-on-surface)' : 'var(--color-outline)', borderWidth: isFg(c) ? 2 : 1 }} />
    );

    const [isHexModal, setIsHexModal] = useState(false);
    const [modalPos, setModalPos] = useState({ top: 0, left: 0 });

    // 툴 버튼 공통 스타일
    const toolBtn = (id: string) => ({
        background: activeTool === id ? 'color-mix(in srgb, var(--color-primary) 15%, transparent)' : 'transparent',
        color: activeTool === id ? 'var(--color-primary)' : 'var(--color-on-surface-variant)',
    })

    const handleOpenModal = (e: React.MouseEvent<HTMLButtonElement>) => {
        // 버튼의 화면상 크기와 위치 정보 가져오기
        const rect = e.currentTarget.getBoundingClientRect();
        setModalPos({
            top: rect.top - 100, // 버튼의 상단과 맞춤
            left: rect.right + 10, // 버튼의 오른쪽 끝 + 여백 10px 위치
        });
        setIsHexModal(true)
    };

    const handleColorPickerChange = (newColor: string) => {
        // 1. 타겟에 맞는 캔버스/배경 색상 업데이트
        if (activeColorTarget === 'fg') {
            setFgColor(newColor);
        } else {
            setBgColor(newColor);
        }
        
    };
    {/* ── 좌측 툴바 ── */}
    return (
        <aside className="flex flex-col py-2 flex-shrink-0 border-r overflow-y-auto overflow-x-hidden"
            aria-label="도구 모음"
            style={{ width: 100, background: 'var(--color-surface)', borderColor: 'var(--color-outline)', scrollbarWidth: 'none' }}>

            {GROUPS.map(g => (
                <div key={g.name} className="w-full px-2 pb-2 mb-1 border-b" style={{ borderColor: 'var(--color-outline)' }}>
                    <p className="px-1 pt-0.5 pb-1 text-[10px] font-bold tracking-wider" style={{ color: 'var(--color-on-surface-variant)' }}>{g.name}</p>
                    <div className="grid grid-cols-2 gap-1 justify-items-center">
                        {g.tools.map(t => (
                            <button key={t.id} type="button" title={getLabel(t.label)} aria-label={getLabel(t.label)}
                                aria-pressed={activeTool === t.id}
                                onClick={() => setActiveTool(t.id)}
                                className="w-11 h-11 flex items-center justify-center rounded-xl transition-colors cursor-pointer hover:bg-surface-container"
                                style={toolBtn(t.id)}>
                                <span className="material-symbols-outlined text-[22px]">{t.icon}</span>
                            </button>
                        ))}
                    </div>
                </div>
            ))}

            {/* 색 — 전경(크게)·배경(뒤), 오른쪽 위 바꾸기(X), 왼쪽 아래 기본색(D) */}
            <div className="w-full flex justify-center pt-3 pb-4">
                <div className="relative w-[60px] h-[56px]">
                    <button type="button"
                        className="absolute right-0 bottom-0 w-8 h-8 rounded-lg border-2 shadow-sm cursor-pointer hover:scale-105 transition-transform"
                        style={{ background: bgColor, borderColor: 'var(--color-outline)' }}
                        title="배경색 (누르면 바꾸기)" aria-label="배경색"
                        onClick={(e) => { setActiveColorTarget('bg'); handleOpenModal(e); }} />
                    <button type="button"
                        className="absolute left-1 top-0 w-10 h-10 rounded-lg border-2 cursor-pointer shadow-md z-10"
                        style={{ background: fgColor, borderColor: 'var(--color-outline)' }}
                        title="전경색" aria-label="전경색"
                        onClick={(e) => { setActiveColorTarget('fg'); handleOpenModal(e); }} />
                    <button type="button"
                        className="absolute -right-1 -top-1 w-6 h-6 flex items-center justify-center rounded-md border shadow-sm cursor-pointer hover:bg-surface-container-high transition-colors z-20"
                        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}
                        title="전경·배경색 바꾸기 (X)" aria-label="전경·배경색 바꾸기"
                        onClick={handleSwapColors}>
                        <span className="material-symbols-outlined text-[14px]" style={{ color: 'var(--color-on-surface-variant)' }}>swap_horiz</span>
                    </button>
                    {handleResetColors && (
                        <button type="button"
                            className="absolute -left-2 -bottom-2 w-6 h-6 flex items-center justify-center rounded-md border shadow-sm cursor-pointer hover:bg-surface-container-high transition-colors z-20"
                            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-outline)' }}
                            title="기본색으로 — 검정·흰색 (D)" aria-label="기본색으로"
                            onClick={handleResetColors}>
                            <span className="material-symbols-outlined text-[14px]" style={{ color: 'var(--color-on-surface-variant)' }}>restart_alt</span>
                        </button>
                    )}
                </div>
            </div>

            {/* 최근 색·팔레트 — 남는 높이를 채우고, 넘치면 팔레트 칸 안에서만 스크롤 */}
            {recentColors.length > 0 && (
                <div className="w-full px-2 pb-2" aria-label="최근 쓴 색">
                    <p className="px-1 pb-1 text-[10px] font-bold tracking-wider" style={{ color: 'var(--color-on-surface-variant)' }}>최근</p>
                    <div className="grid grid-cols-4 gap-1">
                        {recentColors.slice(0, 8).map(c => swatch(c, '최근 색'))}
                    </div>
                </div>
            )}
            {paletteColors.length > 0 && (
                <div className="w-full px-2 pb-2 flex-1 min-h-[64px] flex flex-col" aria-label="팔레트 색">
                    <p className="px-1 pb-1 text-[10px] font-bold tracking-wider flex-shrink-0" style={{ color: 'var(--color-on-surface-variant)' }}>팔레트</p>
                    <div className="grid grid-cols-4 gap-1 content-start overflow-y-auto min-h-0 flex-1 p-0.5" style={{ scrollbarWidth: 'thin' }}>
                        {paletteColors.map(c => swatch(c, '팔레트 색'))}
                    </div>
                </div>
            )}

            <ColorPickerModal
                isOpen = {isHexModal}
                position = {modalPos}
                color = {activeColorTarget === 'fg' ? fgColor : bgColor}
                rgb={rgb}
                handleRgbChange = {handleRgbChange}
                onClose = {() => setIsHexModal(false)}
                onChange = {handleColorPickerChange}
            />
        </aside>
    )
}