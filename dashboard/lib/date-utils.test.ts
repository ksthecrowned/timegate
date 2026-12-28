import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isIsoDate } from './date-utils'

describe('isIsoDate', () => {
  it('accepte un jour civil réel', () => {
    assert.equal(isIsoDate('2026-12-28'), true)
  })

  it('refuse une date vide, un statut ou un jour inexistant', () => {
    assert.equal(isIsoDate(''), false)
    assert.equal(isIsoDate(null), false)
    assert.equal(isIsoDate('ABSENT'), false)
    assert.equal(isIsoDate('2026-02-31'), false)
    assert.equal(isIsoDate('2026-12-28T00:00:00.000Z'), false)
  })
})
