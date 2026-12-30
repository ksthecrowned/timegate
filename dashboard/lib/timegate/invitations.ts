import { http } from '@/lib/http'

export type InvitableRole = 'ADMIN' | 'MANAGER'

export type Invitation = {
  id: string
  email: string
  role: InvitableRole
  sentAt: string
  expiresAt: string
  expired: boolean
  locations?: { id: string; name: string }[]
}

/** Le jeton n'est rendu qu'à la création et au renvoi. */
export type SentInvitation = Invitation & { token: string; emailed: boolean }

export function listInvitations() {
  return http.get<Invitation[]>('/auth/invitations')
}

export function inviteUser(payload: { email: string; role: InvitableRole; locationIds?: string[] }) {
  return http.post<SentInvitation>('/auth/invitations', payload)
}

export function resendInvitation(id: string) {
  return http.post<SentInvitation>(`/auth/invitations/${id}/resend`, {})
}

export function cancelInvitation(id: string) {
  return http.delete<{ ok: true }>(`/auth/invitations/${id}`)
}

/** Dans le fragment (#), le jeton n'arrive ni au serveur du site ni dans ses journaux. */
export const invitationUrl = (token: string) => `${window.location.origin}/invitation#${token}`

export function lookupInvitation(token: string) {
  return http.post<{ email: string; role: InvitableRole; companyName: string }>(
    '/auth/invitations/lookup',
    { token },
    { skipAuth: true },
  )
}

export function acceptInvitation(payload: {
  token: string
  password: string
  firstName?: string
  lastName?: string
}) {
  return http.post<{ ok: true; email: string }>('/auth/invitations/accept', payload, { skipAuth: true })
}
