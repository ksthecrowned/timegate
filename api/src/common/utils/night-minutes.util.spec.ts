import { describe, expect, test } from 'bun:test';
import { computeNightMinutes } from './night-minutes.util';

const base = { breakStartMin: null, breakMinutes: 0, timeZone: 'Africa/Brazzaville', nightStart: '22:00', nightEnd: '05:00' };
const period = (start: string, end: string) => ({ start: new Date(`${start}:00+01:00`), end: new Date(`${end}:00+01:00`) });

describe('computeNightMinutes', () => {
  test('journée : aucune heure de nuit', () => {
    expect(computeNightMinutes({ ...base, periods: [period('2026-11-02T08:00', '2026-11-02T17:00')] })).toBe(0);
  });
  test('poste 22 h – 6 h : 7 h de nuit', () => {
    expect(computeNightMinutes({ ...base, periods: [period('2026-11-02T22:00', '2026-11-03T06:00')] })).toBe(420);
  });
  test('arrivée à 1 h du matin : 4 h de nuit', () => {
    expect(computeNightMinutes({ ...base, periods: [period('2026-11-03T01:00', '2026-11-03T09:00')] })).toBe(240);
  });
  test('la pause prise la nuit n’est pas majorée', () => {
    expect(computeNightMinutes({ ...base, breakStartMin: 120, breakMinutes: 60, periods: [period('2026-11-02T22:00', '2026-11-03T06:00')] })).toBe(360);
  });
});
