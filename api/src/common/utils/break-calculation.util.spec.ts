import { describe, expect, it } from 'bun:test';
import { computeBreakDeduction } from './break-calculation.util';

const windows = (breakStartMin: number, breakEndMin: number) =>
  ({ breakStartMin, breakEndMin, breakDurationMinutes: 60 }) as never;
const day = (resume: string) =>
  [
    { type: 'CHECK_IN', status: 'ACCEPTED', occurredAt: new Date('2026-12-14T07:00:00Z') },
    { type: 'BREAK_END', status: 'ACCEPTED', occurredAt: new Date(resume) },
  ] as never;

describe('computeBreakDeduction', () => {
  it('compte le dépassement à l’heure de l’entreprise, pas à celle du serveur', () => {
    // 12 h 30 UTC = 13 h 30 à Brazzaville : 1 h 30 de pause.
    expect(computeBreakDeduction(day('2026-12-14T12:30:00Z'), windows(720, 780), 'Africa/Brazzaville')).toEqual({
      breakMinutes: 90,
      breakSurplusMinutes: 30,
    });
    expect(computeBreakDeduction(day('2026-12-14T12:00:00Z'), windows(720, 780), 'Africa/Brazzaville').breakSurplusMinutes).toBe(0);
  });

  it('suit une pause qui passe minuit', () => {
    // Pause prévue de 23 h 30 à 0 h 30, reprise à 1 h.
    expect(computeBreakDeduction(day('2026-12-15T00:00:00Z'), windows(1410, 30), 'Africa/Brazzaville')).toEqual({
      breakMinutes: 90,
      breakSurplusMinutes: 30,
    });
  });

  it('retire la durée prévue si l’employé reprend avant la plage', () => {
    expect(computeBreakDeduction(day('2026-12-14T10:50:00Z'), windows(720, 780), 'Africa/Brazzaville').breakMinutes).toBe(60);
  });
});
