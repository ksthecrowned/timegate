import { expect, test } from 'bun:test';
import { resolveNotificationHref } from './notificationDeepLink';

test('la décision sur le téléphone ouvre l’accueil', () => {
  expect(resolveNotificationHref({ type: 'DEVICE_DECISION' })).toBe('/');
  expect(resolveNotificationHref({ data: { notificationType: 'DEVICE_DECISION' } })).toBe('/');
});
