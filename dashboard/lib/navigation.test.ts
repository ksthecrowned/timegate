import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findNavEntry, getNavSectionsForRole, navTitleForPath } from './navigation'

const items = (role: 'ADMIN' | 'MANAGER') => getNavSectionsForRole(role).flatMap((s) => s.items)

test('le titre mobile suit la page ouverte', () => {
  assert.equal(navTitleForPath('/'), "Aujourd'hui")
  assert.equal(navTitleForPath('/attendance/events'), 'Présence')
  assert.equal(navTitleForPath('/timesheets/TSD-1'), 'Présence')
  assert.equal(navTitleForPath('/late-records/LATE-1/edit'), 'Justificatifs')
})

test('une page hors menu ne se fait pas passer pour l’accueil', () => {
  assert.equal(navTitleForPath('/page-inconnue'), 'TimeGate')
})

test('l’onglet le plus précis est choisi', () => {
  assert.equal(findNavEntry('/organization/attendance-settings')?.tab.label, 'Pointage')
  assert.equal(findNavEntry('/organization')?.tab.label, 'Entreprise')
})

test('un responsable ne voit ni les réglages ni les onglets d’administration', () => {
  const manager = items('MANAGER')
  assert.equal(manager.some((i) => i.label === 'Réglages'), false)
  assert.deepEqual(manager.find((i) => i.label === 'Congés')?.tabs.map((t) => t.href), ['/manager/leaves'])
  assert.deepEqual(manager.find((i) => i.label === 'Accès')?.tabs.map((t) => t.href), ['/trusted-devices'])
})

test('un module masqué disparaît du menu, avec son entrée si elle est vide', () => {
  assert.equal(items('ADMIN').some((i) => i.label === 'Préparation de la paie'), false)
  assert.equal(items('ADMIN').length, 10)
})
