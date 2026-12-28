import { afterEach, expect, test } from 'bun:test'
import { refreshAccessToken } from './refresh-access-token'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})
const token = { accessToken: 'a', refreshToken: 'r', accessTokenExpires: 1 } as never

test('serveur en redémarrage : la session reste ouverte', async () => {
  globalThis.fetch = (async () => new Response('', { status: 503 })) as never
  expect((await refreshAccessToken(token)).error).toBeUndefined()
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed')
  }) as never
  expect((await refreshAccessToken(token)).error).toBeUndefined()
})

test('jeton refusé : retour à la connexion', async () => {
  globalThis.fetch = (async () => new Response('{}', { status: 401 })) as never
  expect((await refreshAccessToken(token)).error).toBeTruthy()
})
