import { projectResources, resourceError } from '../../utils/editorResources';
import { toast } from '../../store/toastStore';
import { CanvasState, FrameData, LayerData } from "../../type/editor";
import { useCallback, useRef, useState } from "react";

interface UseLayersProps{
    state: CanvasState;
    frames: FrameData[];
    setWithHistory: React.Dispatch<React.SetStateAction<CanvasState>>;
    setWithoutHistory: React.Dispatch<React.SetStateAction<CanvasState>>;
    activeLayer: string | null;
    setActiveLayer: React.Dispatch<React.SetStateAction<string | null>>;
    setUnsaved: React.Dispatch<React.SetStateAction<boolean>>;
}

export const useLayers = ({
    state,
    frames,
    setWithHistory,
    setWithoutHistory,
    activeLayer,
    setActiveLayer,
    setUnsaved,
}: UseLayersProps) => {

    const[detailLayer, setDetailLayer] = useState<string | null>(null);

    // 프레임별 카운터를 맵 형태로 저장
    const layerCountersRef = useRef<Record<string, number>>({});
    
    // ── 레이어 추가 ───────────────────────────────────
    // init: 이름·그림을 채운 레이어로 추가(AI 명암 제안 등). 없으면 기존처럼 빈 'Layer N'
    const addLayer = useCallback((targetFrameId: string | null, init?: { name: string; pixelData: string }) => {
        if(!targetFrameId){
            return false;
        }
        const target = frames.find(f => f.id === targetFrameId);
        if (!target) return false;
        const error = resourceError(
            // 대상 프레임에 레이어를 하나 추가했을 때의 리소스와 현재 상태의 리소스를 비교함.
            projectResources({ ...state, frames: frames.map(f => f === target
            ? { ...f, layers: [...f.layers, f.layers[0]] } : f) }), 
            projectResources(state)
        );
        
        if (error) { toast.error(error); return false; }
        const newLayerId = `layer-${crypto.randomUUID().slice(0, 8)}`;
        
        if(!layerCountersRef.current[targetFrameId]){
            layerCountersRef.current[targetFrameId] = 2;
        }

        const currentLayerCount = layerCountersRef.current[targetFrameId];
        if(!init) layerCountersRef.current[targetFrameId] += 1; // 이름을 받은 레이어는 번호를 쓰지 않음

        setWithHistory((prev: any) => {
            const updatedFrames = prev.frames.map((frame: FrameData) => {
                if(frame.id !== targetFrameId) return frame; // 타깃 프레임이 아니면 패스
                
                const newLayer: LayerData = {
                    id: newLayerId,
                    name: init?.name ?? `Layer ${currentLayerCount}`,
                    layerOrder: frame.layers.length, // 현재 프레임의 레이어 개수를 기준으로 순서 부여
                    blendMode: 'NORMAL',
                    isLocked: false,
                    isVisible: true,
                    opacity: 100, // 0~100 스케일 통일
                    color: '#818cf8',
                    pixelData: init?.pixelData ?? '', // 새 레이어니까 도화지는 깨끗하게 빈 값
                };
                return{...frame, layers: [...frame.layers, newLayer]};
            });
            return { ...prev, frames: updatedFrames };
        })
        setActiveLayer(newLayerId); // 생성 직후 방금 만든 레이어를 활성화
        setUnsaved(true);
        return true;
    }, [state, frames, setWithHistory, setActiveLayer, setUnsaved]);

    // ── 레이어 삭제 ───────────────────────────────────
    const deleteLayer = useCallback((targetFrameId: string | null, layerIdToDelete: string | null) => {
        if(!targetFrameId || !layerIdToDelete) return;

        const targetFrame = frames.find((f: FrameData) => f.id === targetFrameId);
        if(!targetFrame || !targetFrame.layers) return;        

        // 최소 1개 레이어 유지 조건 방어
        if(targetFrame.layers.length <= 1){
            return;
        }
        // 레이어 네이밍 카운터 롤백
        const layerToSubtract = targetFrame.layers.find((l: LayerData) => l.id === layerIdToDelete);
        if(layerToSubtract && layerToSubtract.name.startsWith("Layer ")){
            const layerNum = parseInt(layerToSubtract.name.replace("Layer ", ""), 10); // 10: 10진수로 읽으라고 지정
            const currentCounter = layerCountersRef.current[targetFrameId] || 2;
            
            if (layerNum === currentCounter - 1) {
                // 삭제한 레이어가 가장 마지막 번호였다면 번호 재활용
                layerCountersRef.current[targetFrameId] = Math.max(2, currentCounter - 1);
            }
        }
        setWithHistory((prev: CanvasState) => {
            const updatedFrames = prev.frames.map((frame: FrameData) => {
                if( frame.id !== targetFrameId) return frame;

                // 해당 프레임 내부에서 지정된 레이어만 필터링
                const remainingLayers = frame.layers.filter((layer: LayerData) => layer.id !== layerIdToDelete);
                
                // 레이어가 순서대로 정렬되도록 레이어 오더 재정렬(Optional)
                const reorderedLayers = remainingLayers.map((layer: LayerData, idx: number) => ({
                    ...layer,
                    layerOrder: idx
                }));
                return { ...frame, layers: reorderedLayers };
            });
            return { ...prev, frames: updatedFrames };
        });

        // 만약 지운 레이어가 내가 칠하고 있던 레이어였다면 타깃 재조정
        if (activeLayer === layerIdToDelete) {
            const remainingLayers = targetFrame.layers.filter((layer: any) => layer.id !== layerIdToDelete);
            const nextActiveId = remainingLayers[remainingLayers.length - 1]?.id || null;
            setActiveLayer(nextActiveId);
        }
        setUnsaved(true);
    }, [frames, activeLayer, setWithHistory, setActiveLayer, setUnsaved]);

    // ── 레이어 눈 켜기/끄기 ───────────────────────────────────
    const toggleVisibility = useCallback((targetFrameId: string | null, layerId: string | null) => {
        if(!targetFrameId || !layerId) return;

        setWithHistory((prev: CanvasState) => {
            const updatedFrames = prev.frames.map((frame: FrameData) => {
                if (frame.id !== targetFrameId) return frame;
                
                const updatedLayers = frame.layers.map((layer: LayerData) =>
                    layer.id === layerId ? { ...layer, isVisible: !layer.isVisible } : layer
                );
                return { ...frame, layers: updatedLayers };
            });
            return { ...prev, frames: updatedFrames };
        });
        setUnsaved(true);
    }, [setWithHistory, setUnsaved]);
    
    // ── 레이어의 순서 바꾸기 ───────────────────────────────────
    const reorderLayers = useCallback((targetFrameId: string | null, layerStartIndex: number , layerEndIndex: number) => {
        if(!targetFrameId) return;

        setWithHistory((prev: CanvasState) => {
            const updatedFrames = prev.frames.map((frame: FrameData) => {
                if (frame.id !== targetFrameId) return frame;

                const newLayers = [...frame.layers];

                const [removed] = newLayers.splice(layerStartIndex, 1);
                newLayers.splice(layerEndIndex, 0, removed);

                const reorderedLayers = newLayers.map((layer: LayerData, idx: number) =>({
                    ...layer,
                    layerOrder: idx,
                }));

                return { ...frame, layers: reorderedLayers};
            });
            return { ...prev, frames: updatedFrames };
        });
        setUnsaved(true);
    },[setWithHistory, setUnsaved]);
    
    // ── 단일 레이어 속성 업데이트 ───────────────────────────────────
    const updateLayer = useCallback((frameId: string | null, layerId: string | null, updates: Partial<LayerData>, skipHistory: boolean) =>{
        if(!frameId || !layerId) return;

        const updateLogic = (prev: CanvasState) => {
            const updatedFrames = prev.frames.map((frame: FrameData)=> {
                if(frame.id !== frameId) return frame;

                const updatedLayers = frame.layers.map((layer: LayerData) =>
                    layer.id === layerId ? { ...layer, ...updates } : layer
                );
                return { ...frame, layers: updatedLayers };
            });
            return { ...prev, frames: updatedFrames };
        }

        if(skipHistory){
            setWithoutHistory(updateLogic);
        }
        else
        {
            setWithHistory(updateLogic);
        }
        
        setUnsaved(true);
    },[setWithHistory, setWithoutHistory, setUnsaved]);
    
    // ── 레이어 카운터 초기화 ───────────────────────────────────
    const resetLayerCounters = useCallback(() => {
        layerCountersRef.current = {};
    }, [layerCountersRef]);

    return {detailLayer, setDetailLayer ,addLayer, updateLayer, deleteLayer, toggleVisibility, reorderLayers, resetLayerCounters};
}