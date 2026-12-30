import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlanningCalendarDay } from './planning'
import { periodAround, plannedCount, planningCell, shiftPeriod, shortHour } from './planning-grid'

const who = { id: 'E1', firstName: 'Amina', lastName: 'Nzassi' }
const shift = {
  id: 'S1', isDefault: true, employee: who, shiftLocation: null, startDate: null, endDate: null,
  shiftType: { id: 'T1', name: 'Bureau', startTime: '1970-01-01T08:00:00.000Z', endTime: '1970-01-01T17:30:00.000Z' },
}
const leave = (status: string) => ({ id: 'L1', employee: who, leaveType: 'Annuel', status, fromDate: null, toDate: null })
const day = (over: Partial<PlanningCalendarDay>): PlanningCalendarDay => ({
  date: '2026-12-28', assignments: [shift], leaves: [], holidays: [], holidayEmployeeIds: [], ...over,
})

test('un congé accepté ou un férié remplace l’horaire', () => {
  assert.equal(planningCell(day({}), 'E1').kind, 'shift')
  assert.equal(planningCell(day({ leaves: [leave('APPROVED')] }), 'E1').kind, 'leave')
  assert.equal(planningCell(day({ holidayEmployeeIds: ['E1'] }), 'E1').kind, 'holiday')
  assert.equal(planningCell(day({}), 'E2').kind, 'off')
})

test('un jour de repos pendant un congé reste un jour de repos', () => {
  const rest = { ...leave('APPROVED'), isWorkDay: false }
  assert.equal(planningCell(day({ assignments: [], leaves: [rest] }), 'E1').kind, 'off')
  assert.equal(planningCell(day({ holidayEmployeeIds: ['E1'], leaves: [rest] }), 'E1').kind, 'holiday')
})

test('un congé en attente laisse la personne prévue, et le signale', () => {
  const cell = planningCell(day({ leaves: [leave('OPEN')] }), 'E1')
  assert.equal(cell.kind === 'shift' && cell.pendingLeave, true)
  assert.equal(plannedCount(day({ leaves: [leave('OPEN')] }), ['E1', 'E2']), 1)
})

test('la semaine va du lundi au dimanche, même à cheval sur deux années', () => {
  assert.deepEqual(periodAround('2027-01-03', 'week'), { from: '2026-12-28', to: '2027-01-03' })
  assert.equal(shiftPeriod('2026-12-28', 'week', 1), '2027-01-04')
  assert.equal(shiftPeriod('2027-01-15', 'month', -1), '2026-12-01')
  assert.deepEqual(periodAround('2027-02-10', 'month'), { from: '2027-02-01', to: '2027-02-28' })
})

test('les heures restent courtes', () => {
  assert.equal(shortHour('1970-01-01T08:00:00.000Z'), '8h')
  assert.equal(shortHour('1970-01-01T17:30:00.000Z'), '17h30')
})
