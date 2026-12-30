import { expect, test } from 'bun:test';
import { deductDays, deductedDaysOf } from './leave-deduction.util';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const sunday = (day: Date) => day.getUTCDay() === 0;

test('décembre entier : 31 jours calendaires, 27 jours travaillés du lundi au samedi', () => {
  expect(deductDays(d('2026-12-01'), d('2026-12-31'), 'CALENDAR_DAYS', sunday)).toEqual({ '2026': 31 });
  expect(deductDays(d('2026-12-01'), d('2026-12-31'), 'WORKING_DAYS', sunday)).toEqual({ '2026': 27 });
});

test('à cheval sur deux années, chaque année a sa part', () => {
  expect(deductDays(d('2026-12-30'), d('2027-01-04'), 'WORKING_DAYS', sunday)).toEqual({ '2026': 2, '2027': 3 });
});

test('le décompte figé l’emporte ; sans lui, jours calendaires', () => {
  const leave = { fromDate: d('2026-12-21'), toDate: d('2026-12-27') };
  expect(deductedDaysOf({ ...leave, deductedDays: { '2026': 6 } })).toEqual({ '2026': 6 });
  expect(deductedDaysOf({ ...leave, deductedDays: null })).toEqual({ '2026': 7 });
});
