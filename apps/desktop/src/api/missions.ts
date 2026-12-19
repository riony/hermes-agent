import type {
  MissionDetail,
  MissionEscalationResponse,
  MissionInboxResponse,
  MissionSessionsResponse,
  MissionsListResponse,
  MissionTranscriptResponse
} from '@/types/missions'

import { hermesApi, STARTUP_REQUEST_TIMEOUT_MS } from './client'

// Missions live on the gateway host (the plans root), not in a profile store,
// so these reads are host-global: no profile scope rides along.
export function listMissions(): Promise<MissionsListResponse> {
  return hermesApi<MissionsListResponse>({
    path: '/api/missions',
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}

export function getMission(id: string): Promise<MissionDetail> {
  return hermesApi<MissionDetail>({
    path: `/api/missions/${encodeURIComponent(id)}`,
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}

export function getMissionSessions(id: string): Promise<MissionSessionsResponse> {
  return hermesApi<MissionSessionsResponse>({
    path: `/api/missions/${encodeURIComponent(id)}/sessions`,
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}

export function getMissionTranscript(id: string, sessionId: string): Promise<MissionTranscriptResponse> {
  return hermesApi<MissionTranscriptResponse>({
    path: `/api/missions/${encodeURIComponent(id)}/sessions/${encodeURIComponent(sessionId)}/messages`,
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}

export function postMissionInbox(id: string, text: string): Promise<MissionInboxResponse> {
  return hermesApi<MissionInboxResponse>({
    path: `/api/missions/${encodeURIComponent(id)}/inbox`,
    method: 'POST',
    body: { text },
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}

export function postMissionEscalation(
  id: string,
  decision: 'approve' | 'deny',
  text?: string | null
): Promise<MissionEscalationResponse> {
  return hermesApi<MissionEscalationResponse>({
    path: `/api/missions/${encodeURIComponent(id)}/escalation`,
    method: 'POST',
    body: { decision, text: text ?? null },
    timeoutMs: STARTUP_REQUEST_TIMEOUT_MS
  })
}
