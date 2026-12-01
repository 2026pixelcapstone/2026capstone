import { MAX_FRAME_LAYERS, MAX_PROJECT_FRAMES, MAX_PROJECT_PIXELS } from '../constants/editor/editor';
import type { CanvasState, ProjectResources } from '../type/editor';

// 받은 정보를 기반으로 리소스 상태를 리턴함
export function projectResources(state: CanvasState) : ProjectResources {
    const layers = state.frames.reduce((sum, frame) => sum + frame.layers.length, 0);
    return { 
        layerCount: layers, 
        pixelCount: state.width * state.height * layers,
        frameCount: state.frames.length, 
        maxLayerCount: Math.max(0, ...state.frames.map(f => f.layers.length)),
        layerCountByFrameId: Object.fromEntries(
            state.frames.map(f => [f.id, f.layers.length]),
        ),
    };
}

// 리소스 한도를 초과하였는지 체크함 
export function resourceError(next: ProjectResources, resourceBaseline?: ProjectResources): string | null {
    if (next.frameCount > MAX_PROJECT_FRAMES && (!resourceBaseline || next.frameCount > resourceBaseline.frameCount))
        return `프레임은 최대 ${MAX_PROJECT_FRAMES}개까지 추가할 수 있어요.`;
    
    if (Object.entries(next.layerCountByFrameId).some(([frameId, layers]) => layers > MAX_FRAME_LAYERS && 
        (!resourceBaseline || layers > (resourceBaseline.layerCountByFrameId[frameId] ?? 0))))
        return `한 프레임의 레이어는 최대 ${MAX_FRAME_LAYERS}개예요.`;
    
    if (next.pixelCount > MAX_PROJECT_PIXELS && (!resourceBaseline || next.pixelCount > resourceBaseline.pixelCount))
        return '프로젝트 리소스 한도를 초과해요. 캔버스 크기나 프레임·레이어 수를 줄여 주세요.';

    return null;
}

// 리소스 한도를 초과하였는지 체크하고, 초과하였다면 에러를 발생시킴
export function assertResources(next: ProjectResources, resourceBaseline?: ProjectResources) {
    const error = resourceError(next, resourceBaseline);
    if (error) throw new Error(error);
}

// 이전 자동 저장에는 기준이 없을 수 있습니다. 기존 프로젝트의 기준을 모르면
// 서버가 projectId로 조회한 저장 데이터와 비교하도록 맡깁니다.
// 신규 저장(다른 이름으로 저장 포함)은 항상 절대 한도를 적용합니다.
export function assertSaveResources(
    next: ProjectResources,
    projectId: number | null,
    resourceBaseline: ProjectResources | null,
) {
    if (projectId !== null && resourceBaseline == null) return;
    assertResources(next, projectId === null ? undefined : resourceBaseline ?? undefined);
}
