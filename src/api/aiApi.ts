import api, { AI_TIMEOUT_MS } from '../lib/axios'

/** 색 팔레트 추천 결과 — hex(#RRGGBB) 목록. */
export interface PaletteSuggestResult {
  colors: string[]
}

/** 색 입혀 보기 — 부위. colors는 보낸 색 목록의 자리(0부터), 한 색은 한 부위에만 */
export interface RecolorPart {
  label: string
  kind: string
  colors: number[]
}

/** 색 입혀 보기 — 버전 하나. bases는 parts와 같은 순서의 새 기본색(null = 그대로) */
export interface RecolorVariant {
  name: string
  bases: (string | null)[]
}

/** 컨셉 도우미 관련 작품 — 카드는 썸네일만 표시(제목은 접근성 alt 용도). */
export interface RelatedPost {
  postId: number
  thumbnailUrl: string | null
  title: string
}

/** 컨셉 도우미 결과 — 색 팔레트 + 검색 키워드 + 관련 작품. */
export interface ConceptResult {
  colors: string[]
  keywords: string[]
  relatedPosts: RelatedPost[]
}

/** 명암 제안 재질 — base는 그 재질 칸의 원래 색, ramp는 단계(-2~2)별 색(#rrggbb). */
/** 가운데 프레임 생성 작업 — queued(ahead = 앞 작업 수) → running → done(image = PNG base64, 캔버스 크기) | failed */
export interface InbetweenJob {
  jobId: string
  status: 'queued' | 'running' | 'done' | 'failed'
  ahead: number | null
  image: string | null
  model: string | null
  elapsedMs: number | null
}

/**
 * AI 명암 후보 작업(명암 S1 생성 모델) — queued(ahead = 앞 작업 수, 중간 동작 포함) → running → done | failed.
 * done이면 levels = 단계 문자열(행 우선, '0'~'4' = -2~+2, '.' = 대상 아님)·materials = 명암 제안과 같은 재질 색 계열.
 */
export interface ShadeGenJob {
  jobId: string
  status: 'queued' | 'running' | 'done' | 'failed'
  ahead: number | null
  width: number | null
  height: number | null
  angle: number | null
  levels: string | null
  materials: ShadeMaterial[] | null
  model: string | null
  elapsedMs: number | null
}

export interface ShadeMaterial {
  base: string
  pixels: number
  used: number[]
  ramp: Record<string, string>
}

/**
 * 명암 제안 결과 — levels는 기본 강도의 결과(행 우선 height×width, -2~2, 외곽선·투명은 null).
 * levelsByStrength는 강도마다 단계 문자열(행 우선, '0'~'4' = -2~+2, '.' = 대상 아님), 키는 String(강도)("0.3"·"1").
 */
export interface ShadeSuggestResult {
  width: number
  height: number
  angle: number
  outlinePixels: number
  levels: (number | null)[][]
  materials: ShadeMaterial[]
  model: string
  version: string
  strengths: number[]
  defaultStrength: number
  levelsByStrength: Record<string, string>
}

export const aiApi = {
  /**
   * 내 작업물 색 추천 — 현재 캔버스 이미지 + 사용된 색 + 자연어(선택)를 근거로 어울리는 색 팔레트 제안.
   * imageBase64는 data URL 접두어 포함/미포함 둘 다 허용(서버가 처리).
   */
  suggestPalette: (body: { imageBase64: string; currentColors: string[]; description?: string }) =>
    api.post<{ success: boolean; data: PaletteSuggestResult }>('/api/ai/palette-suggest', body, { timeout: AI_TIMEOUT_MS }),

  /**
   * 색 입혀 보기 — 그림(PNG)과 쓴 색(많이 쓴 순, 64개까지)으로 부위와 부위별 새 기본색 묶음을 받음. 그늘 계산은 lib/recolor.ts
   */
  recolor: (body: { imageBase64: string; colors: { hex: string; percent: number }[]; mood?: string }) =>
    api.post<{ success: boolean; data: { parts: RecolorPart[]; variants: RecolorVariant[] } }>('/api/ai/recolor', body, { timeout: AI_TIMEOUT_MS }),

  /**
   * 태그로 색 찾기 — 태그/키워드(이미지 없음)로 어울리는 색 팔레트 제안.
   */
  suggestPaletteByTags: (body: { tags: string[] }) =>
    api.post<{ success: boolean; data: PaletteSuggestResult }>('/api/ai/palette-by-tags', body, { timeout: AI_TIMEOUT_MS }),

  /**
   * 컨셉 도우미 — 자연어 컨셉 설명으로 색 팔레트 + 우리 갤러리의 관련 작품 추천.
   */
  suggestConcept: (body: { description: string }) =>
    api.post<{ success: boolean; data: ConceptResult }>('/api/ai/concept', body, { timeout: AI_TIMEOUT_MS }),

  /**
   * 명암 제안(자체 모델) — 64×64 이하 PNG + 광원 각도(0=오른쪽, 90=위, 135=왼쪽 위) → 칸별 명암 단계.
   * 같은 사람은 5초에 한 번(429).
   */
  suggestShade: (body: { imageBase64: string; angle: number }) =>
    api.post<{ success: boolean; data: ShadeSuggestResult }>('/api/ai/shade-suggest', body, { timeout: AI_TIMEOUT_MS }),

  /**
   * 가운데 프레임 만들기(자체 생성 모델) — 키프레임 두 장(같은 캔버스, 긴 변 124칸 이하) → 작업 번호.
   * 결과는 getInbetweenJob으로 물어봄(1~2분). 같은 사람은 진행 중 1개(429 INBETWEEN_JOB_ACTIVE).
   * candidate = 몇 번째 후보인지(0 v9 · 1 v8 · 2 v7 · 3 v9 …)
   */
  createInbetweenJob: (body: { imageA: string; imageC: string; candidate: number }) =>
    api.post<{ success: boolean; data: InbetweenJob }>('/api/ai/inbetween/jobs', body, { timeout: AI_TIMEOUT_MS }),

  getInbetweenJob: (jobId: string) =>
    api.get<{ success: boolean; data: InbetweenJob }>(`/api/ai/inbetween/jobs/${encodeURIComponent(jobId)}`),

  /**
   * AI 명암 후보 만들기(명암 S1 생성 모델) — 불투명 부분을 자른 PNG(긴 변 124칸 이하) + 광원(135·90·45만) → 작업 번호.
   * 결과는 getShadeGenJob으로 물어봄(1분 안팎). 같은 사람은 진행 중 1개(429 SHADE_GEN_JOB_ACTIVE, 중간 동작과는 따로).
   */
  createShadeGenJob: (body: { imageBase64: string; angle: number }) =>
    api.post<{ success: boolean; data: ShadeGenJob }>('/api/ai/shade-gen/jobs', body, { timeout: AI_TIMEOUT_MS }),

  getShadeGenJob: (jobId: string) =>
    api.get<{ success: boolean; data: ShadeGenJob }>(`/api/ai/shade-gen/jobs/${encodeURIComponent(jobId)}`),
}
