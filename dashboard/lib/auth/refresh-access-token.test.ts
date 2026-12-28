import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import type { JWT } from 'next-auth/jwt'
import { refreshAccessToken } from './refresh-access-token'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const token = {
  accessToken: 'a',
  refreshToken: 'r',
  accessTokenExpires: 1,
} as JWT

test('serveur en redémarrage : la session reste ouverte', async () => {
  globalThis.fetch = (async () => new Response('', { status: 503 })) as typeof fetch
  assert.equal((await refreshAccessToken(token)).error, undefined)
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed')
  }) as typeof fetch
  assert.equal((await refreshAccessToken(token)).error, undefined)
})

test('jeton refusé : retour à la connexion', async () => {
  globalThis.fetch = (async () => new Response('{}', { status: 401 })) as typeof fetch
  assert.ok((await refreshAccessToken(token)).error)
})
