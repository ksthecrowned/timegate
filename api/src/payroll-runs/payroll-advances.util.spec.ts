import { expect, test } from 'bun:test';
import { allocateAdvances } from './payroll-advances.util';

const amounts = (rows: { amount: number }[]) => rows.map((row) => row.amount);

test('retient tout ce que le salaire couvre, reporte le reste', () => {
  const { retained, deferred } = allocateAdvances([{ amount: 60 }, { amount: 50 }, { amount: 40 }], 100);
  expect(amounts(retained)).toEqual([60, 40]);
  expect(amounts(deferred)).toEqual([50]);
});

test('reporte tout quand il ne reste rien', () => {
  expect(amounts(allocateAdvances([{ amount: 10 }], -5).deferred)).toEqual([10]);
});
