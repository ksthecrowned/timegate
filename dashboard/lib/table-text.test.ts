import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from 'react'
import { compareCells, nodeText, valueText } from './table-text'
import { fetchAllPages } from './fetch-all-pages'

describe('texte des tableaux', () => {
  it('retrouve un nom rangé dans un objet, sans exposer les identifiants', () => {
    const row = { id: 'ABS-1', employee: { id: 'EMP-9', firstName: 'Grâce', lastName: 'Ngoma' } }
    assert.equal(valueText(row).includes('Grâce Ngoma'), true)
    assert.equal(valueText(row).includes('EMP-9'), false)
  })

  it('lit le libellé affiché par une cellule', () => {
    assert.equal(nodeText('Présent'), 'Présent')
    assert.equal(nodeText(createElement('span', null, 'En ', createElement('b', null, 'retard'))), 'En retard')
    assert.equal(nodeText(createElement('i', { status: 'Validé' } as never)), 'Validé')
  })

  it('trie les dates par date, pas par année', () => {
    const dates = ['2026-12-24T00:00:00Z', '2026-01-05T00:00:00Z', '2026-07-14T00:00:00Z']
    assert.deepEqual([...dates].sort(compareCells).map((d) => d.slice(5, 7)), ['01', '07', '12'])
  })

  it('trie les nombres comme des nombres et les objets par nom', () => {
    assert.deepEqual([10, 9, 100].sort(compareCells), [9, 10, 100])
    assert.ok(compareCells({ firstName: 'Amina' }, { firstName: 'Kevin' }) < 0)
  })
})

describe('chargement complet d’une liste', () => {
  const api = (total: number) => async ({ page = 1, limit = 100 }: { page?: number; limit?: number } = {}) => ({
    data: Array.from({ length: Math.max(0, Math.min(limit, total - (page - 1) * limit)) }, (_, i) => (page - 1) * limit + i),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })

  it('va au-delà des 100 premières lignes, dans l’ordre', async () => {
    const res = await fetchAllPages(api(431), {})
    assert.equal(res.data.length, 431)
    assert.equal(res.data[430], 430)
    assert.equal(res.total, 431)
  })

  it('s’arrête au plafond et garde le vrai total', async () => {
    const res = await fetchAllPages(api(9000), {}, 300)
    assert.equal(res.data.length, 300)
    assert.equal(res.total, 9000)
  })
})
