import type { PlanningCalendarDay } from '@/lib/timegate/planning'

export type PlanningCell =
  | { kind: 'off' }
  | { kind: 'holiday'; label: string }
  | { kind: 'leave'; label: string; pending: boolean }
  | { kind: 'shift'; shift: PlanningCalendarDay['assignments'][number]; pendingLeave: boolean }

/** Ce qu'un employé fait un jour donné. Congé accepté (sauf jour de repos), puis férié, puis horaire. */
export function planningCell(day: PlanningCalendarDay, employeeId: string): PlanningCell {
  const leave = day.leaves.find((row) => row.employee.id === employeeId && row.isWorkDay !== false)
  if (leave?.status === 'APPROVED') return { kind: 'leave', label: leave.leaveType, pending: false }
  if (day.holidayEmployeeIds.includes(employeeId)) {
    return { kind: 'holiday', label: day.holidays[0]?.name ?? 'Férié' }
  }
  const shift = day.assignments.find((row) => row.employee.id === employeeId)
  if (shift) return { kind: 'shift', shift, pendingLeave: Boolean(leave) }
  return leave ? { kind: 'leave', label: leave.leaveType, pending: true } : { kind: 'off' }
}

export function plannedCount(day: PlanningCalendarDay, employeeIds: string[]): number {
  return employeeIds.filter((id) => planningCell(day, id).kind === 'shift').length
}

/** Heure d'un horaire : `1970-01-01T08:00:00Z` veut dire 8 h, partout. */
export const shiftHour = (iso: string) => iso.slice(11, 16)

export function shortHour(iso: string): string {
  const [hours, minutes] = shiftHour(iso).split(':')
  return `${Number(hours)}h${minutes === '00' ? '' : minutes}`
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10)

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return isoDay(date)
}

/** Semaine du lundi au dimanche, ou mois entier, autour d'une date. */
export function periodAround(anchor: string, view: 'week' | 'month'): { from: string; to: string } {
  const date = new Date(`${anchor}T00:00:00.000Z`)
  if (view === 'week') {
    const from = addDays(anchor, -((date.getUTCDay() + 6) % 7))
    return { from, to: addDays(from, 6) }
  }
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()]
  return { from: isoDay(new Date(Date.UTC(year, month, 1))), to: isoDay(new Date(Date.UTC(year, month + 1, 0))) }
}

/** Date de repère de la période voisine. */
export function shiftPeriod(anchor: string, view: 'week' | 'month', step: 1 | -1): string {
  const { from, to } = periodAround(anchor, view)
  return step === 1 ? addDays(to, 1) : view === 'week' ? addDays(from, -7) : periodAround(addDays(from, -1), 'month').from
}
