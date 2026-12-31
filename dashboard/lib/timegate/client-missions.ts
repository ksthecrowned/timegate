import { http } from '@/lib/http'
import type { PaginatedResponse } from '@/lib/http/types'

export type ClientMissionStatus = 'DRAFT' | 'ACTIVE' | 'CLOSED'

export const CLIENT_MISSION_STATUS_LABELS: Record<ClientMissionStatus, string> = {
  DRAFT: 'Brouillon',
  ACTIVE: 'Ouverte',
  CLOSED: 'Clôturée',
}

export type ClientMission = {
  id: string
  companyId: string
  title: string
  status: ClientMissionStatus
  locationId: string
  branchId: string
  kioskId: string
  publicSlug: string
  publicPath: string
  startsAt: string | null
  endsAt: string | null
  createdAt: string
  updatedAt: string
  location?: {
    id: string
    name: string
    type: string
    clientLabel: string | null
    address: string | null
  }
  branch?: { id: string; name: string }
  kiosk?: { id: string; name: string; isActive: boolean; qrEnabled: boolean }
}

export type ClientMissionPayload = {
  title: string
  locationId?: string
  clientLabel?: string
  address?: string
  branchId?: string
  startsAt?: string | null
  endsAt?: string | null
  status?: ClientMissionStatus
}

/** Une mission dure du début du premier jour à la fin du dernier, à l'heure de la personne qui la règle. */
export function missionPeriodToApi(from: string, to: string) {
  return {
    startsAt: from ? new Date(`${from}T00:00:00`).toISOString() : null,
    endsAt: to ? new Date(`${to}T23:59:59`).toISOString() : null,
  }
}

export function missionDateInput(value: string | null): string {
  if (!value) return ''
  const d = new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function missionPeriodLabel(mission: Pick<ClientMission, 'startsAt' | 'endsAt'>): string {
  const day = (value: string) => new Date(value).toLocaleDateString('fr-FR')
  if (mission.startsAt && mission.endsAt) return `Du ${day(mission.startsAt)} au ${day(mission.endsAt)}`
  if (mission.startsAt) return `À partir du ${day(mission.startsAt)}`
  if (mission.endsAt) return `Jusqu’au ${day(mission.endsAt)}`
  return 'Sans limite'
}

export function listClientMissions(params?: {
  page?: number
  limit?: number
  status?: ClientMissionStatus
}): Promise<PaginatedResponse<ClientMission>> {
  return http.get<PaginatedResponse<ClientMission>>('/client-missions', { params })
}

export function getClientMission(id: string): Promise<ClientMission> {
  return http.get<ClientMission>(`/client-missions/${id}`)
}

export function createClientMission(body: ClientMissionPayload): Promise<ClientMission> {
  return http.post<ClientMission>('/client-missions', body)
}

export function updateClientMission(
  id: string,
  body: Partial<ClientMissionPayload> & { status?: ClientMissionStatus },
): Promise<ClientMission> {
  return http.patch<ClientMission>(`/client-missions/${id}`, body)
}

export type PublicClientMissionMeta = {
  slug: string
  title: string
  clientLabel: string
  locationName: string
  companyName: string | null
}

export function getPublicClientMission(slug: string): Promise<PublicClientMissionMeta> {
  return http.get<PublicClientMissionMeta>(`/public/client-missions/${slug}`, {
    skipAuth: true,
  })
}

export function createPublicQrChallenge(slug: string): Promise<{
  id: string
  payload: string
  expiresAt: string
}> {
  return http.post(
    `/public/client-missions/${slug}/qr-challenge`,
    {},
    { skipAuth: true },
  )
}

export function getPublicQrChallengeResult(
  slug: string,
  challengeId: string,
): Promise<{
  status: 'PENDING' | 'REDEEMED' | 'EXPIRED'
  result: unknown
}> {
  return http.get(`/public/client-missions/${slug}/qr-challenge/${challengeId}/result`, {
    skipAuth: true,
  })
}
