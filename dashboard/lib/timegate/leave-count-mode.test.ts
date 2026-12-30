import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countedDays, countModeEffect } from './leave-count-mode'

const none = { year: 2026, leaves: 0, gaining: 0, daysReturned: 0, losing: 0, daysTaken: 0 }

test('l’effet dit qui gagne et qui perd des jours', () => {
  assert.equal(countModeEffect({ ...none, gaining: 12, daysReturned: 31 }), 'Sur les congés déjà acceptés depuis le 1er janvier 2026 : 12 employés récupèrent 31 jours au total.')
  assert.match(countModeEffect({ ...none, losing: 1, daysTaken: 1 }), /1 employé perd 1 jour au total\.$/)
  assert.match(countModeEffect(none), /^Aucun solde ne change/)
})

test('l’unité suit le réglage', () => {
  assert.equal(countedDays(12, 'WORKING_DAYS'), '12 jours travaillés')
  assert.equal(countedDays(1, 'CALENDAR_DAYS'), '1 jour calendaire')
  assert.equal(countedDays(0), '0 jour')
})
