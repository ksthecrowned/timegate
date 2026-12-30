import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deviceFacts } from './trusted-devices'

test('modèle et système du téléphone, même sans modèle connu', () => {
  assert.deepEqual(deviceFacts({ platform: 'ANDROID', deviceLabel: 'Samsung SM-A155F · Android 14' }), {
    model: 'Samsung SM-A155F',
    system: 'Android 14',
  })
  assert.deepEqual(deviceFacts({ platform: 'IOS', deviceLabel: 'iPhone 13' }), { model: 'iPhone 13', system: 'iOS' })
  assert.deepEqual(deviceFacts({ platform: 'ANDROID', deviceLabel: null }), { model: null, system: 'Android' })
})
