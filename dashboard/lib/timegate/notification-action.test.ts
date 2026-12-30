import assert from 'node:assert/strict'
import { test } from 'node:test'
import { notificationAction } from './notification-action'

const now = new Date(2026, 11, 30, 15, 0)
const today = new Date(2026, 11, 30, 8, 15).toISOString()
const yesterday = new Date(2026, 11, 29, 8, 15).toISOString()
const next = (type: string, meta?: unknown, createdAt = today) => {
  const action = notificationAction({ type, meta, createdAt }, now)
  return action && [action.label, action.href]
}

test('une alerte qui informe ne propose pas de « Traiter »', () => {
  const meta = { employeeId: 'E1', href: '/?status=LATE' }
  assert.deepEqual(next('SHIFT_START_MISSING', meta), ['Voir la présence du jour', '/?status=LATE'])
  assert.deepEqual(next('SHIFT_START_MISSING', meta, yesterday), ['Voir l’employé', '/employees/E1'])
  assert.deepEqual(next('LEAVE_BALANCE_LOW', { employeeId: 'E1' }), ['Voir l’employé', '/employees/E1'])
  assert.deepEqual(next('KIOSK_OFFLINE', { kioskId: 'K1' }), ['Voir la borne', '/kiosks/K1'])
})

test('une alerte à traiter mène au bon écran, même envoyée sans lien', () => {
  assert.deepEqual(next('UNCLOSED_CHECK_IN', { employeeId: 'E1' }), ['Traiter', '/manager/inbox'])
  assert.deepEqual(next('PUNCH_REVIEW_REQUIRED', { branchId: null }), ['Traiter', '/manager/inbox'])
  assert.deepEqual(next('LEAVE_REQUEST_PENDING', { leaveId: 'L1' }), ['Traiter', '/leaves/L1'])
  assert.deepEqual(next('DEVICE_APPROVAL_PENDING', { employeeId: 'E1', deviceId: 'D1' }), ['Traiter', '/employees/E1?tab=access'])
  assert.deepEqual(next('HR_CONTRACT_EXPIRING', { employeeId: 'E1' }), ['Traiter', '/employees/E1?tab=contracts'])
})

test('rien à proposer : pas de bouton', () => {
  assert.equal(next('PUNCH_REVIEW_REQUIRED', { employeeId: 'E1' }), null)
  assert.equal(next('MESSAGE_RECEIVED'), null)
  assert.equal(next('MISSION_NO_PUNCH', { href: '//ailleurs.test' }), null)
})
