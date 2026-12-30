import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getNavSectionsForRole } from '@/lib/navigation'
import { findPages, highlightParts } from './search-helpers'

const hrefs = (role: 'ADMIN' | 'MANAGER', q: string) =>
  findPages(getNavSectionsForRole(role), q).map((page) => page.href)

test('les écrans se trouvent sans accents ni majuscules', () => {
  assert.equal(hrefs('ADMIN', 'EMPLOYES')[0], '/employees')
  assert.equal(hrefs('ADMIN', 'feries')[0], '/holidays')
  assert.deepEqual(hrefs('ADMIN', 'introuvable'), [])
})

test('un nom qui commence par la recherche passe devant', () => {
  assert.equal(hrefs('ADMIN', 'pointage')[0], '/attendance/events')
})

test('un responsable ne se voit pas proposer un écran réservé', () => {
  assert.deepEqual(hrefs('MANAGER', 'feries'), [])
})

test('la correspondance est repérée malgré les accents', () => {
  assert.deepEqual(highlightParts('Dépôt Édéa', 'edea'), [
    { text: 'Dépôt ', match: false },
    { text: 'Édéa', match: true },
  ])
  assert.deepEqual(highlightParts('Kevin', 'zz'), [{ text: 'Kevin', match: false }])
})
