import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  groupNotificationsByDay,
  mergeNotifications,
  nextNotificationsPage,
} from './notification-groups'
import type { NotificationItem } from './notifications'

const item = (id: string, date: Date): NotificationItem => ({
  id,
  type: 'PUNCH_LATE',
  title: id,
  body: '',
  readAt: null,
  createdAt: date.toISOString(),
})

test('les notifications sont regroupées par jour, dans leur ordre', () => {
  const now = new Date(2026, 11, 30, 9, 0)
  const groups = groupNotificationsByDay(
    [
      item('a', new Date(2026, 11, 30, 8, 0)),
      item('b', new Date(2026, 11, 30, 0, 5)),
      item('c', new Date(2026, 11, 29, 23, 55)),
      item('d', new Date(2026, 11, 25, 12, 0)),
      item('e', new Date(2026, 10, 2, 12, 0)),
    ],
    now,
  )
  assert.deepEqual(
    groups.map((g) => [g.label, g.items.map((i) => i.id).join('')]),
    [["Aujourd'hui", 'ab'], ['Hier', 'c'], ['7 derniers jours', 'd'], ['Plus ancien', 'e']],
  )
})

test('charger la suite ne saute rien quand des alertes ont été lues entre-temps', () => {
  assert.equal(nextNotificationsPage(20, 20), 2)
  assert.equal(nextNotificationsPage(17, 20), 1)
  const day = new Date()
  const merged = mergeNotifications([item('a', day), item('b', day)], [item('b', day), item('c', day)])
  assert.deepEqual(merged.map((i) => i.id), ['a', 'b', 'c'])
})
