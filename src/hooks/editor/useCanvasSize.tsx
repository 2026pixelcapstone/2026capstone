import { assertResources, projectResources } from '../../utils/editorResources';
import { toast } from "../../store/toastStore";
import { MAX_CANVAS_SIZE } from "../../constants/editor/editor";
import { CanvasState, FrameData } from "../../type/editor";
import { getCacheKey } from "../../utils/editorUtils";
import { resizedLayerCanvases } from "../../utils/resizedLayerCanvas";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface UseCanvasSize{
    width: number;
    height: number;
    frame: FrameData[];
    setWithHistory: React.Dispatch<React.SetStateAction<CanvasState>>;
    setUnsaved: React.Dispatch<React.SetStateAction<boolean>>;
    peekLayerCanvas: (cachekey: string) =>  HTMLCanvasElement | null;
}

export function useCanvasSize({
    width,
    height,
    frame,
    setWithHistory,
    setUnsaved,
    peekLayerCanvas,
}: UseCanvasSize){
    const [customW, setCustomW] = useState(32);
    const [customH, setCustomH] = useState(32);
    const [isScaleImage, setIsScaleImage] = useState(false);
    // 크기 바꿀 때 기존 그림을 둘 기준점(0=왼쪽/위, 0.5=가운데, 1=오른쪽/아래) — PR-F
    const [anchor, setAnchor] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
    const latestCanvas = useRef({ width, height, frame });
    const resizeRequestId = useRef(0);
    const [pendingResize, setPendingResize] = useState<FrameData[] | null>(null);

    useLayoutEffect(() => {
        latestCanvas.current = { width, height, frame };
    }, [width, height, frame]);

    useEffect(() => () => {
        resizeRequestId.current += 1;
    }, []);

    // 리듀서에서 실제로 적용된 결과만 미저장 상태로 표시합니다.
    useEffect(() => {
        if (!pendingResize) return;
        if (frame === pendingResize) setUnsaved(true);
        setPendingResize(null);
    }, [frame, pendingResize, setUnsaved]);

    // --------  state.width/height 변경 시 CustomW/H 동기화 -----------
    useEffect(() => {
        setCustomW(width);
        setCustomH(height);
    }, [width, height])


    /** offset을 주면 그 위치에 그대로 옮겨 그림(자르기·여백 자르기용, 비율 보정 무시) */
    const resizeLayer = useCallback(async (nextWidth: number, nextHeight: number, frameId: string, layerId: string, pixelData: string, offset?: { x: number; y: number }) => {

        let sourceCanvas: HTMLCanvasElement | HTMLImageElement | null = peekLayerCanvas(getCacheKey(frameId, layerId));
        
        if (!sourceCanvas && pixelData.trim()) {
            sourceCanvas = await new Promise<HTMLImageElement>((resolve, reject) => {
                const image = new Image();
                image.onload = () => resolve(image);
                image.onerror = () => reject(new Error('레이어 이미지를 불러오지 못했습니다.'));
                image.src = pixelData;
            });
        }
        // 캐시와 저장된 이미지가 모두 없으면 정상적인 빈 레이어입니다.

        if (!sourceCanvas) return { pixelData: '', canvas: null };
        // 그림을 임시 가상 캔버스에 백업
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = nextWidth;
        tempCanvas.height = nextHeight;

        const tempCtx = tempCanvas.getContext('2d', { willReadFrequently: true });

        if (!tempCtx){
            throw new Error('리사이즈용 캔버스를 생성하지 못했습니다.');
        }
        tempCtx.imageSmoothingEnabled = false;

        if (offset) {
            tempCtx.drawImage(sourceCanvas, offset.x, offset.y);
        } else if(isScaleImage){
            tempCtx.drawImage(sourceCanvas, 0, 0, nextWidth, nextHeight);
        }else{
            const offsetX = Math.floor((nextWidth - sourceCanvas.width) * anchor.x);
            const offsetY = Math.floor((nextHeight - sourceCanvas.height) * anchor.y);
            tempCtx.drawImage(sourceCanvas, offsetX, offsetY);
        }
           
        const nextPixelData = tempCanvas.toDataURL('image/png');
        if (!nextPixelData.startsWith('data:image/png')) {
            throw new Error('리사이즈한 이미지를 저장하지 못했습니다.');
        }


        return { pixelData: nextPixelData, canvas: tempCanvas };
    },[peekLayerCanvas, isScaleImage, anchor])

    // -------- 캔버스 크기 변경 -----------
    const applyCanvasSize = useCallback(async (w: number, h: number, offset?: { x: number; y: number }) => {
        const requestId = ++resizeRequestId.current;
        if(width === w && height === h && (!offset || (offset.x === 0 && offset.y === 0))) return;

        try{
            if (!Number.isInteger(w) || !Number.isInteger(h) ||
                w < 1 || h < 1 || w > MAX_CANVAS_SIZE || h > MAX_CANVAS_SIZE) {
                throw new Error(`캔버스 크기는 1~${MAX_CANVAS_SIZE} 사이의 정수여야 합니다.`);
            }
            assertResources(projectResources({ width: w, height: h, frames: frame }), projectResources({ width, height, frames: frame }));
            const resizeFrame = await Promise.all(
                frame.map(async frame => ({
                    ...frame,
                    layers: await Promise.all(

                        frame.layers.map(async layer => {
                            const result = await resizeLayer(w, h, frame.id, layer.id, layer.pixelData, offset);
                            const resizedLayer = { ...layer, pixelData: result.pixelData };
                            if (result.canvas) resizedLayerCanvases.set(resizedLayer, result.canvas);
                            return resizedLayer;
                        })
                    ),
                }))
            )
            // 이미지 로딩 중 편집되었거나 더 최신 요청이 있으면 결과를 버립니다.
            const latest = latestCanvas.current;
            if (requestId !== resizeRequestId.current ||
                latest.frame !== frame || latest.width !== width || latest.height !== height) return;

            setWithHistory((prev) => {
                // 아직 렌더되지 않은 편집 액션도 리듀서의 최신 상태로 검사합니다.
                if (prev.frames !== frame || prev.width !== width || prev.height !== height) return prev;
                return {
                    ...prev,
                    width: w,
                    height: h,
                    frames: resizeFrame,
                };
            })
            setPendingResize(resizeFrame);
        }catch(err){
            if (requestId !== resizeRequestId.current) return;
            toast.error(err instanceof Error ? err.message : '크기를 변경하지 못했습니다.');
        }
        
    }, [width, height, frame, resizeLayer, setWithHistory, setUnsaved]);

    return{customW, customH, isScaleImage, setCustomW, setCustomH, setIsScaleImage, applyCanvasSize, anchor, setAnchor}
}
