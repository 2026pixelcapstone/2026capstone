import { AxiosRequestConfig } from 'axios'
import api from '../lib/axios'
import type { PageResponse } from './galleryApi'

export interface CanvasResponse{
  frameResponses: FrameResponse[]
}

export interface FrameResponse{
  frameId: number | null
  frameOrder: number | null
  duration: number | null
  layerResponses: LayerResponse[]
}

export interface LayerResponse {
  layerId: number | null
  name: string
  layerOrder: number
  blendMode: 'NORMAL' | 'MULTIPLY' | 'SCREEN' | 'OVERLAY' | 'DARKEN' | 'LIGHTEN'
  isLocked: boolean
  isVisible: boolean
  opacity: number
  fileUrl: string | null
  //pixelData: string | null   // canvas base64 데이터
  createdAt: string
  updatedAt: string
}

export interface ProjectSummary {
  projectId: number
  title: string
  thumbnailUrl: string | null
  width: number
  height: number
  backgroundColor: string | null
  isPublic: boolean
  /** 서버가 boolean 이름을 'public'으로 보냄(isPublic 게터 직렬화) — 둘 다 받아 씀 */
  public?: boolean
  status: string
  createdAt: string
  updatedAt: string
}

export interface ProjectResponse extends ProjectSummary {
  fileUrl: string | null
  aiAnalyzed: boolean
  canvasResponse: CanvasResponse
  /** 프로젝트 팔레트(저장한 적 없으면 null) */
  palette?: string[] | null
  /** 외부 이미지를 넣은 적이 있음(전용 갤러리 공유 불가) */
  externalImage?: boolean
}

export interface ProjectUpdateResponse{
  title?: string
  thumbnailUrl?: string
  isPublic?: boolean
}
export interface ProjectCreateRequest {
  title: string
  backgroundColor?: string
  isPublic?: boolean
  thumbnailUrl?: string
  canvasSaveRequest: CanvasSaveRequest
}

export interface ProjectUpdateRequest {
  title?: string
  thumbnailUrl?: string
  isPublic?: boolean
}

export interface CanvasSaveRequest {
  frameSaveRequests: FrameSaveRequest[];
  /** 프로젝트 팔레트(#RRGGBB·#RRGGBBAA, 최대 256) — 안 보내면 서버가 기존 값 유지 */
  palette?: string[];
  /** true면 서버가 '외부 이미지 사용' 표시를 켬(끄지는 않음) */
  externalImage?: boolean;
  width: number;
  height: number;
}

export interface FrameSaveRequest {
  frameId: number | null
  frameOrder?: number | null;
  duration?: number | null;
  layerSaveRequests: LayerSaveRequest[];
}

export interface LayerSaveRequest {
  layerId: number | null
  name: string
  layerOrder: number
  blendMode: 'NORMAL' | 'MULTIPLY' | 'SCREEN' | 'OVERLAY' | 'DARKEN' | 'LIGHTEN'
  isLocked: boolean
  isVisible: boolean
  opacity: number | 1.0
  fileUrl?: string | null
  //pixelData: string
}

export const editorApi = {
  // 내 프로젝트 목록
  getProjects: (params?: { page?: number; size?: number }) =>
    api.get<{ success: boolean; data: PageResponse<ProjectSummary> }>('/api/editor/projects', { params }),

  // 프로젝트 생성
  createProjectWithCanvas: (data: ProjectCreateRequest) =>
    api.post<{ success: boolean; data: ProjectResponse }>('/api/editor/projects', data),

  // 프로젝트 상세 (캔버스 데이터 포함)
  getProject: (projectId: number,  config?: AxiosRequestConfig) =>
    api.get<{ success: boolean; data: ProjectResponse }>(`/api/editor/projects/${projectId}`, config),

  // 프로젝트 메타 수정
  updateProject: (projectId: number, data: ProjectUpdateRequest) =>
    api.patch<{ success: boolean; data: ProjectResponse }>(`/api/editor/projects/${projectId}`, data),

  // 프로젝트 삭제
  deleteProject: (projectId: number) =>
    api.delete<{ success: boolean }>(`/api/editor/projects/${projectId}`),

  // 캔버스 데이터 저장 (전체 교체)
  saveCanvasData: (projectId: number, canvasData: CanvasSaveRequest) =>
    api.post<{ success: boolean; data: ProjectResponse }>(`/api/editor/projects/${projectId}/canvasData`, canvasData),

  // 협업 멤버 추가
  addMember: (projectId: number, targetUserId: number) =>
    api.post<{ success: boolean }>(`/api/editor/projects/${projectId}/members/${targetUserId}`),

  // 협업 멤버 제거
  removeMember: (projectId: number, targetUserId: number) =>
    api.delete<{ success: boolean }>(`/api/editor/projects/${projectId}/members/${targetUserId}`),
}
