import assert from 'node:assert/strict'
import { test } from 'node:test'
import { leaveProgress } from './leave-progress'

const at = (today: string) => leaveProgress('2026-12-01', '2026-12-31', today)

test('un congé en cours compte aujourd’hui et le dernier jour', () => {
  assert.deepEqual(at('2026-12-30'), {
    phase: 'current',
    totalDays: 31,
    elapsedDays: 30,
    label: 'Se termine demain',
  })
  assert.equal(at('2026-12-31')?.label, 'Dernier jour aujourd’hui')
  assert.equal(at('2026-12-01')?.elapsedDays, 1)
})

test('avant et après, la phase change', () => {
  assert.equal(at('2026-11-30')?.label, 'Commence demain')
  assert.equal(at('2026-11-21')?.label, 'Commence dans 10 jours')
  assert.equal(at('2027-01-01')?.phase, 'past')
})

test('sans dates complètes, rien n’est inventé', () => {
  assert.equal(leaveProgress('2026-12-01', null, '2026-12-02'), null)
})
