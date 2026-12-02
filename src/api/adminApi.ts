import api from '../lib/axios'
import type { PageResponse } from './galleryApi'

/** (12-02) 관리자 API — 모두 /api/admin/**(ADMIN만, 일반 사용자 403·비로그인 401) */

/** 대시보드 숫자(조회 시점, '오늘' = KST 0시부터) */
export interface AdminSummary {
  users: number
  usersToday: number
  posts: number
  postsToday: number
  assets: number
  activeCommissions: number
  /** 오늘 만들어진 결제 중 완료(SUCCESS·HELD·RELEASED)된 건수·금액 */
  paymentsToday: number
  paymentAmountToday: number
  /** 아직 공개 전인 사용 중 챌린지 주제 수 */
  challengeTopicsUpcoming: number
}

export type TopicSource = 'SEED' | 'AI' | 'ADMIN'
export type TopicStatus = 'ACTIVE' | 'DISABLED'

/** 챌린지 주제(usedAt == null 이면 공개 전) */
export interface ChallengeTopicItem {
  topicId: number
  topic: string
  description: string | null
  sortOrder: number
  source: TopicSource
  status: TopicStatus
  usedAt: string | null
  createdAt: string
}

export interface TopicSearch {
  status?: '' | TopicStatus
  source?: '' | TopicSource
  used?: 'all' | 'used' | 'unused'
  page?: number
  size?: number
}

export const adminApi = {
  summary: () => api.get<{ data: AdminSummary }>('/api/admin/summary'),

  topics: (q: TopicSearch = {}) =>
    api.get<{ data: PageResponse<ChallengeTopicItem> }>('/api/admin/challenge-topics', {
      params: { status: q.status ?? '', source: q.source ?? '', used: q.used ?? 'all', page: q.page ?? 0, size: q.size ?? 50 },
    }),
  createTopic: (topic: string, description?: string) =>
    api.post<{ data: ChallengeTopicItem }>('/api/admin/challenge-topics', { topic, description: description || null }),
  updateTopic: (topicId: number, topic: string, description?: string) =>
    api.patch<{ data: ChallengeTopicItem }>(`/api/admin/challenge-topics/${topicId}`, { topic, description: description || null }),
  setTopicStatus: (topicId: number, status: TopicStatus) =>
    api.patch<{ data: ChallengeTopicItem }>(`/api/admin/challenge-topics/${topicId}/status`, { status }),
  replenishTopics: () => api.post<{ data: { added: number } }>('/api/admin/challenge-topics/replenish'),

  /** 공동 캔버스 — 이번 시즌 그 사용자의 찍기를 빼고 판을 다시 만듦 */
  revertCanvasUser: (userId: number) =>
    api.post<{ data: { seasonId: number; reverted: number; version: number } }>('/api/admin/canvas/revert', { userId }),
}
