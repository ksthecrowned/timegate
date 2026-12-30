import { expect, test } from 'bun:test';
import { buildDeviceLabel } from './deviceLabel';

const label = (brand: string | null, modelName: string | null, osName: string | null, osVersion: string | null) =>
  buildDeviceLabel({ brand, modelName, osName, osVersion });

test('marque, modèle et système, sans répéter la marque', () => {
  expect(label('samsung', 'SM-A155F', 'Android', '14')).toBe('Samsung SM-A155F · Android 14');
  expect(label('TECNO', 'TECNO KJ5', 'Android', '13')).toBe('TECNO KJ5 · Android 13');
  expect(label('Apple', 'iPhone 13', 'iOS', '18.1')).toBe('iPhone 13 · iOS 18.1');
});

test('modèle inconnu : rien plutôt qu’un nom vide', () => {
  expect(label(null, null, 'Android', '14')).toBeUndefined();
  expect(label('Itel', 'Itel A70', null, null)).toBe('Itel A70');
});
