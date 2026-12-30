import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inboxItemDetail, inboxItemTitle, leaveUrgency, overlappingLeaveIds, validatableMinutes } from './inbox-item'
import type { ManagerInboxItem } from './manager'

const today = '2026-12-30'
const item = (type: ManagerInboxItem['type'], meta: Record<string, unknown>, id = '1', employee = 'E1') =>
  ({ id, type, title: 'Demande de congé', subtitle: 'Awa Mabiala — Congés annuels', employee: { id: employee, firstName: 'Awa', lastName: 'Mabiala' }, createdAt: '', href: '', meta }) as ManagerInboxItem

test('un congé montre ses dates, sa durée et son motif', () => {
  const leave = item('LEAVE', { fromDate: '2027-01-04', toDate: '2027-01-08', reason: 'Mariage' })
  assert.equal(inboxItemTitle(leave), 'Congés annuels')
  assert.match(inboxItemDetail(leave), /4 janv\..*→.*8 janv\..*5 jours · Mariage/)
})

test('un congé proche ou commencé est urgent', () => {
  const at = (fromDate: string, toDate: string) => leaveUrgency(item('LEAVE', { fromDate, toDate }), today)
  assert.deepEqual(at('2027-01-04', '2027-01-08'), { label: 'Commence dans 5 jours', urgent: true })
  assert.equal(at('2027-03-01', '2027-03-02')?.urgent, false)
  assert.deepEqual(at('2026-12-29', '2026-12-31'), { label: 'Déjà commencé', urgent: true })
  assert.equal(at('2026-12-20', '2026-12-21')?.label, 'Déposée après coup')
})

test('un départ oublié se corrige, il ne se valide pas d’un clic', () => {
  assert.equal(validatableMinutes(item('TIMESHEET_DAY', { workedMinutes: 440 })), 440)
  assert.equal(validatableMinutes(item('TIMESHEET_DAY', { workedMinutes: 440, unclosed: true })), null)
  assert.match(
    inboxItemDetail(item('TIMESHEET_DAY', { workDate: '2026-12-29', workedMinutes: 440, lateMinutes: 40, anomalyFlags: ['BREAK_OVERRUN'] })),
    /29 déc\. · 7 h 20 de travail · 40 min de retard · Pause dépassée/,
  )
})

test('deux demandes qui se chevauchent sont signalées, pour la même personne seulement', () => {
  const dates = { fromDate: '2027-01-04', toDate: '2027-01-08' }
  const rows = [item('LEAVE', dates, 'a'), item('LEAVE', { fromDate: '2027-01-08', toDate: '2027-01-09' }, 'b'), item('LEAVE', dates, 'c', 'E2')]
  assert.deepEqual([...overlappingLeaveIds(rows)], ['a', 'b'])
})
