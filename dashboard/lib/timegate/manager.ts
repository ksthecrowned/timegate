import { isIsoDate } from '@/lib/date-utils'
import { http } from '@/lib/http'
import type { EmployeeSummary } from '@/lib/timegate/types'

export type TeamMemberStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'LATE'
  | 'ON_BREAK'
  | 'ON_LEAVE'
  | 'REVIEW_REQUIRED'
  | 'OFF'
  | 'EXPECTED'

export type TeamTodayMember = {
  employeeId: string
  employeeName: string
  employee?: EmployeeSummary | null
  branch?: { id: string; name: string } | null
  department?: string | null
  status: TeamMemberStatus
  lateMinutes: number
  workedMinutes: number
  pendingReviewEvents: number
  lastEventAt: string | null
  lastEventType: string | null
  timeZone?: string
}

export type TeamTodayResponse = {
  date: string
  branchId: string | null
  summary: {
    total: number
    present: number
    absent: number
    late: number
    onBreak: number
    onLeave: number
    reviewRequired: number
    off: number
    expected: number
  }
  members: TeamTodayMember[]
}

export type InboxItemType =
  | 'ATTENDANCE_EVENT'
  | 'TIMESHEET_DAY'
  | 'LEAVE'
  | 'SHIFT_SWAP'
  | 'PUNCH_CLAIM'

export type ManagerInboxItem = {
  id: string
  type: InboxItemType
  title: string
  subtitle: string
  employee?: EmployeeSummary | null
  createdAt: string
  href: string
  meta?: Record<string, unknown>
}

export type ManagerInboxResponse = {
  counts: {
    attendanceEvents: number
    timesheetDays: number
    leaves: number
    shiftSwaps: number
    punchClaims: number
    /** Congés sans réponse dont la période est passée ; hors total. */
    expiredLeaves?: number
    total: number
  }
  items: ManagerInboxItem[]
  meta?: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export function getManagerTeamToday(params?: { date?: string; branchId?: string }) {
  // Une date vide ou illisible est rejetée par l'API (« must be a valid ISO 8601 date string »).
  const date = isIsoDate(params?.date) ? params.date : undefined
  return http.get<TeamTodayResponse>('/manager/team-today', {
    params: {
      ...(date ? { date } : {}),
      ...(params?.branchId ? { branchId: params.branchId } : {}),
    },
  })
}

export function getManagerInbox(params?: {
  branchId?: string
  page?: number
  limit?: number
  type?: InboxItemType
}) {
  return http.get<ManagerInboxResponse>('/manager/inbox', { params })
}

export type ControlCenterSite = {
  locationId: string | null
  name: string
  type: string | null
  clientLabel: string | null
  timeZone?: string
  present: number
  onBreak: number
  late: number
  absent: number
  reviewRequired: number
  expected: number
  other: number
  total: number
}

export type ControlCenterAttention = {
  employeeId: string
  employeeName: string
  status: TeamMemberStatus
  locationId: string | null
  pendingReviewEvents: number
  lastEventAt: string | null
}

export type ControlCenterResponse = {
  date: string
  asOf: string
  presence: TeamTodayResponse['summary']
  sites: ControlCenterSite[]
  anomalies: {
    open: number
    attendanceEvents: number
    punchClaims: number
    timesheetDays: number
  }
  attention: ControlCenterAttention[]
  links: {
    team: string
    inbox: string
    anomalies: string
  }
}

export function getManagerControlCenter() {
  return http.get<ControlCenterResponse>('/manager/control-center')
}

export function bulkReviewAttendanceEvents(body: {
  eventIds: string[]
  status: 'ACCEPTED' | 'REJECTED'
  reason?: string
}) {
  return http.post<{
    reviewed: number
    failed: number
    data: unknown[]
    errors: Array<{ id: string; message: string }>
  }>('/manager/review-events/bulk', body)
}

export const TEAM_STATUS_LABELS: Record<TeamMemberStatus, string> = {
  PRESENT: 'Présent',
  ABSENT: 'Absent',
  LATE: 'Non arrivé',
  ON_BREAK: 'En pause',
  ON_LEAVE: 'Congé',
  REVIEW_REQUIRED: 'À valider',
  OFF: 'Repos / férié',
  EXPECTED: 'Prévu',
}

export const INBOX_TYPE_LABELS: Record<InboxItemType, string> = {
  ATTENDANCE_EVENT: 'Pointage',
  TIMESHEET_DAY: 'Journée',
  LEAVE: 'Congé',
  SHIFT_SWAP: 'Échange de poste',
  PUNCH_CLAIM: 'Réclamation',
}
