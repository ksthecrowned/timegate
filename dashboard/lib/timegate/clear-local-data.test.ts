import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clearLocalUserData } from './clear-local-data'
import { notificationsCacheKey } from './notifications-cache'
import { addRecentSearch, loadRecentSearches } from './search-recents'

test('la déconnexion efface notifications et recherches, pas les préférences', () => {
  const store: Record<string, unknown> = {}
  Object.defineProperties(store, {
    getItem: { value: (key: string) => store[key] ?? null },
    setItem: { value: (key: string, value: string) => void (store[key] = value) },
    removeItem: { value: (key: string) => void delete store[key] },
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  localStorage.setItem(notificationsCacheKey('u1'), '{}')
  localStorage.setItem('hs_theme', 'dark')
  addRecentSearch('u2', { kind: 'employees', label: 'Kevin', href: '/employees/1' })
  assert.equal(loadRecentSearches('u2').length, 1)

  clearLocalUserData()
  assert.deepEqual(Object.keys(store), ['hs_theme'])
})
