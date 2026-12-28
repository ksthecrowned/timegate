import { describe, expect, test } from 'bun:test';

import { deriveDayStatus, formatClock, heroSummary, scheduleSummary } from './home-summary';

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m).toISOString();
const punch = (type: string, h: number, m = 0, status = 'ACCEPTED') => ({ type, status, occurredAt: at(h, m) });
const shift = { kind: 'scheduled' as const, leaveType: null, holidayName: null, shift: { startTime: '08:00', endTime: '17:30' } };

describe('formatClock', () => {
  test('écrit les heures à la française', () => {
    expect(formatClock(at(7, 52))).toBe('7 h 52');
    expect(formatClock('08:00')).toBe('8 h');
    expect(formatClock('17:05:00')).toBe('17 h 05');
  });
});

describe('heroSummary', () => {
  test("montre l'heure d'arrivée, pas celle du retour de pause", () => {
    const events = [punch('BREAK_END', 13, 2), punch('CHECK_IN', 7, 52), punch('BREAK_START', 12)];
    expect(heroSummary(deriveDayStatus(events, shift), events, shift)).toEqual({
      label: 'Arrivée ce matin',
      value: '7 h 52',
      icon: 'checkmark',
    });
  });
  test("ignore un pointage refusé", () => {
    const events = [punch('CHECK_IN', 7, 40, 'REJECTED')];
    expect(heroSummary(deriveDayStatus(events, shift), events, shift).label).toBe('Pas encore pointé, début à');
  });
  test('signale la pause en cours', () => {
    const events = [punch('CHECK_IN', 7, 52), punch('BREAK_START', 12, 5)];
    expect(heroSummary(deriveDayStatus(events, shift), events, shift)).toMatchObject({ label: 'En pause depuis', value: '12 h 05' });
  });
  test('résume la journée terminée', () => {
    const events = [punch('CHECK_IN', 7, 52), punch('CHECK_OUT', 17, 4)];
    expect(heroSummary(deriveDayStatus(events, shift), events, shift)).toMatchObject({ label: 'Journée terminée', value: '7 h 52 – 17 h 04' });
  });
  test('un départ de nuit sans arrivée du jour reste lisible', () => {
    const events = [punch('CHECK_OUT', 6)];
    expect(heroSummary(deriveDayStatus(events, shift), events, shift).value).toBe('6 h');
  });
  test('jour de repos', () => {
    const off = { ...shift, kind: 'off' as const, shift: null };
    expect(heroSummary(deriveDayStatus([], off), [], off)).toMatchObject({ value: 'Repos' });
  });
  test('sans horaire connu', () => {
    expect(heroSummary(deriveDayStatus([], null), [], null)).toMatchObject({ value: 'Pas encore pointé' });
  });
});

describe('scheduleSummary', () => {
  test('horaires, repos, congé, férié', () => {
    expect(scheduleSummary(shift)).toBe('8 h – 17 h 30');
    expect(scheduleSummary({ ...shift, kind: 'off', shift: null })).toBe('Repos');
    expect(scheduleSummary({ ...shift, kind: 'leave', leaveType: 'Congé annuel', shift: null })).toBe('En congé');
    expect(scheduleSummary({ ...shift, kind: 'holiday', holidayName: 'Nouvel an', shift: null })).toBe('Nouvel an');
  });
  test('ancienne API sans horaire du lendemain', () => {
    expect(scheduleSummary(undefined)).toBeNull();
  });
});
