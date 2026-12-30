import { expect, test } from 'bun:test';

import { toMyPlanning } from './planning';

const row = (id: string, employeeId: string) => ({
  id,
  employee: { id: employeeId },
  shiftType: { name: 'Journée', startTime: '1970-01-01T08:00:00.000Z', endTime: '17:30:00' },
  shiftLocation: { name: 'Siège' },
});

test('garde mes affectations et mes congés, avec des horaires lisibles', () => {
  const [day] = toMyPlanning(
    [
      {
        date: '2026-12-28',
        assignments: [row('a', 'moi'), row('b', 'collègue')],
        leaves: [{ id: 'l', status: 'APPROVED', employee: { id: 'collègue' } }],
        holidays: [],
      },
    ],
    'moi',
  );
  expect(day.assignments).toEqual([
    { id: 'a', date: '2026-12-28', shiftName: 'Journée', startTime: '08:00', endTime: '17:30', location: 'Siège' },
  ]);
  expect(day.leaves).toEqual([]);
});

test('un jour de repos pendant mon congé reste un jour de repos', () => {
  const on = (isWorkDay: boolean) =>
    toMyPlanning(
      [{ date: '2026-12-27', assignments: [], leaves: [{ id: 'l', status: 'APPROVED', isWorkDay, employee: { id: 'moi' } }], holidays: [] }],
      'moi',
    )[0].leaves.length;
  expect([on(true), on(false)]).toEqual([1, 0]);
});
