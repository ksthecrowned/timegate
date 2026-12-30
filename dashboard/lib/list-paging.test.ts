import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { matchesSearch, pageOf } from './list-paging'

describe('recherche dans une liste', () => {
  it('ignore accents, majuscules et ordre des mots', () => {
    assert.equal(matchesSearch('Kévin Mballa Dépôt Édéa', 'edea kevin'), true)
    assert.equal(matchesSearch('Kévin Mballa', 'kevin douala'), false)
  })
  it('garde tout sans recherche', () => {
    assert.equal(matchesSearch('Kévin', '  '), true)
  })
})

describe('pagination dans une liste', () => {
  const items = Array.from({ length: 51 }, (_, i) => i)
  it('découpe sans perdre la dernière ligne', () => {
    assert.deepEqual(pageOf(items, 3, 25), { page: 3, totalPages: 3, rows: [50] })
  })
  it('revient à la dernière page quand la liste raccourcit', () => {
    assert.deepEqual(pageOf(items.slice(0, 26), 3, 25), { page: 2, totalPages: 2, rows: [25] })
    assert.deepEqual(pageOf([], 4, 25), { page: 1, totalPages: 1, rows: [] })
  })
})
