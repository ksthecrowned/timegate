import { http } from '@/lib/http'

export type PlanningCalendarDay = {
  date: string
  assignments: Array<{
    id: string
    /** Horaire habituel de l'employé : aucune affectation derrière. */
    isDefault: boolean
    employee: { id: string; firstName: string; lastName: string }
    shiftType: { id: string; name: string; startTime: string; endTime: string }
    shiftLocation: { id: string; name: string } | null
    startDate: string | null
    endDate: string | null
    exception?: {
      id: string
      isOff: boolean
      startTime: string | null
      endTime: string | null
    } | null
  }>
  exceptions?: Array<{
    id: string
    isOff: boolean
    startTime: string | null
    endTime: string | null
    note: string | null
    shiftType: { id: string; name: string }
  }>
  leaves: Array<{
    id: string
    employee: { id: string; firstName: string; lastName: string; photoUrl?: string | null }
    leaveType: string
    status: string
    /** Faux un jour de repos ou férié de l'employé. */
    isWorkDay?: boolean
    fromDate: string | null
    toDate: string | null
  }>
  holidays: Array<{ id: string; name: string; holidayListName: string }>
  holidayEmployeeIds: string[]
}

export type PlanningEmployee = {
  id: string
  firstName: string
  lastName: string
  branch: string | null
}

export type PlanningCalendar = {
  from: string
  to: string
  branchId: string | null
  employees: PlanningEmployee[]
  days: PlanningCalendarDay[]
}

export async function getPlanningCalendar(params: {
  from: string
  to: string
  branchId?: string
}) {
  return http.get<PlanningCalendar>('/planning/calendar', { params })
}
