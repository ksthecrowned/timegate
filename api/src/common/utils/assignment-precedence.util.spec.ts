import { expect, test } from 'bun:test';
import { assignmentsConflict, pickAssignment } from './assignment-precedence.util';

const period = (start: string | null, end: string | null, extra: object = {}) => ({
  startDate: start ? new Date(start) : null,
  endDate: end ? new Date(end) : null,
  ...extra,
});
const year = period('2026-01-01', '2026-12-31');
const week = period('2026-12-14', '2026-12-20');
const oneDay = period('2026-12-14', '2026-12-14');

test('une période plus courte dans une plus longue est une exception, pas un doublon', () => {
  expect(assignmentsConflict(year, week)).toBe(false);
  expect(assignmentsConflict(week, oneDay)).toBe(false);
  expect(assignmentsConflict(period('2026-01-01', null), year)).toBe(false);
});

test('mêmes dates ou chevauchement partiel : doublon', () => {
  expect(assignmentsConflict(week, { ...week })).toBe(true);
  expect(assignmentsConflict(oneDay, { ...oneDay })).toBe(true);
  expect(assignmentsConflict(week, period('2026-12-18', '2026-12-25'))).toBe(true);
  expect(assignmentsConflict(period(null, null), period(null, null))).toBe(true);
  expect(assignmentsConflict(week, period('2026-12-21', '2026-12-25'))).toBe(false);
});

test('la plus précise s’applique, quel que soit l’ordre des lignes', () => {
  const rows = [period('2026-01-01', null, { id: 'ouverte' }), { ...year, id: 'année' }, { ...week, id: 'semaine' }, { ...oneDay, id: 'jour' }];
  for (const list of [rows, [...rows].reverse()]) {
    expect(pickAssignment(list, new Date('2026-12-14'))).toMatchObject({ id: 'jour' });
    expect(pickAssignment(list, new Date('2026-12-15'))).toMatchObject({ id: 'semaine' });
    expect(pickAssignment(list, new Date('2026-06-01'))).toMatchObject({ id: 'année' });
    expect(pickAssignment(list, new Date('2027-06-01'))).toMatchObject({ id: 'ouverte' });
  }
  expect(pickAssignment(rows, new Date('2025-06-01'))).toBeNull();
});

test('doublon exact : toujours la dernière créée', () => {
  const old = { ...week, id: 'b', createdAt: new Date('2026-01-01') };
  const recent = { ...week, id: 'a', createdAt: new Date('2026-02-01') };
  expect(pickAssignment([old, recent], new Date('2026-12-15'))).toBe(recent);
  expect(pickAssignment([recent, old], new Date('2026-12-15'))).toBe(recent);
});
