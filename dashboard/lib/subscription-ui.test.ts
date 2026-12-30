import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planFeatures, subscriptionDeadline, usageLeft } from './subscription-ui'
import type { SubscriptionStatus } from './timegate/types'

const live = (status: SubscriptionStatus['status'], extra: object = {}) =>
  ({ status, subscription: { expiresAt: '2027-09-04T00:00:00Z', daysUntilExpiry: 248, ...extra } }) as SubscriptionStatus

test('l’échéance tient en une phrase', () => {
  assert.equal(subscriptionDeadline(live('ACTIVE')), 'Valable jusqu’au 4 septembre 2027, encore 248 jours')
  assert.match(subscriptionDeadline(live('ACTIVE', { daysUntilExpiry: 0 })), /dernier jour$/)
  assert.match(subscriptionDeadline(live('TRIAL', { daysUntilExpiry: 1 })), /^Essai jusqu’au .*encore 1 jour$/)
  assert.match(subscriptionDeadline(live('GRACE_READ_ONLY', { graceEndsAt: '2027-09-11T00:00:00Z', daysUntilGraceEnd: 5 })), /Lecture seule jusqu’au 11 septembre 2027, encore 5 jours$/)
})

test('les places restantes alertent à partir de 80 %', () => {
  assert.deepEqual(usageLeft(10, 200), { text: 'Encore 190 possibles', alert: false })
  assert.deepEqual(usageLeft(19, 20), { text: 'Encore 1 possible', alert: true })
  assert.deepEqual(usageLeft(20, 20), { text: 'Maximum atteint', alert: true })
})

test('les fonctions non incluses restent visibles', () => {
  const features = planFeatures(['multi_locations'])
  assert.deepEqual(features.filter((f) => f.included).map((f) => f.label), ['Plusieurs sites'])
  assert.equal(features.length, 5)
})
