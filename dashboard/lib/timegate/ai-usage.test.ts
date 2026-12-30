import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aiUsagePeriod } from './ai-usage'

const history = {
  daily: [],
  sessions: 3,
  questions: [
    { date: '2026-12-10', userId: 'U1', questions: 9 },
    { date: '2026-12-29', userId: 'U1', questions: 1 },
    { date: '2026-12-29', userId: 'U2', questions: 3 },
    { date: '2026-12-30', userId: 'U3', questions: 1 },
  ],
  users: [{ id: 'U1', name: 'Ada' }, { id: 'U2', name: 'Alan' }],
}

test('la période filtre les totaux, les personnes et le graphique', () => {
  const week = aiUsagePeriod(history, 7, '2026-12-30')
  assert.equal(week.total, 5)
  assert.deepEqual(week.people.map((p) => [p.name, p.questions]), [['Alan', 3], ['Ada', 1], ['Compte supprimé', 1]])
  assert.deepEqual(week.daily.map((d) => d.questions), [0, 0, 0, 0, 0, 4, 1])
  assert.equal(aiUsagePeriod(history, 30, '2026-12-30').total, 14)
})

test('sans données : des jours à zéro, pas d’erreur', () => {
  assert.equal(aiUsagePeriod(null, 30, '2026-12-30').daily.length, 30)
})
