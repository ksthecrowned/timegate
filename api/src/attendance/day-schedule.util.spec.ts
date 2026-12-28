import { expect, test } from 'bun:test';
import { resolveDaySchedule } from './day-schedule.util';

const at = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00.000Z`);
const day = (key: string) => new Date(`${key}T00:00:00.000Z`);
const shift = (id: string, start: string, end: string, days: string[]) =>
  ({ id, startTime: at(start), endTime: at(end), weekDays: days.map((d) => ({ day: d, startTime: start, endTime: end })) }) as any;
const office = shift('BUREAU', '08:00', '17:00', ['MONDAY']);
const night = shift('NUIT', '22:00', '06:00', ['TUESDAY']);
const MONDAY = day('2026-12-14');
const none = () => undefined;
const hours = (r: ReturnType<typeof resolveDaySchedule>) => r && [r.shiftType.id, r.startMin, r.endMin];

test('sans affectation, l’horaire habituel s’applique, ses jours seulement', () => {
  const base = { assignments: [], fallback: office, exceptionFor: none };
  expect(hours(resolveDaySchedule({ ...base, day: MONDAY }))).toEqual(['BUREAU', 480, 1020]);
  expect(resolveDaySchedule({ ...base, day: day('2026-12-15') })).toBeNull();
});

test('une affectation d’un jour l’emporte, même hors des jours de l’horaire', () => {
  const assignments = [
    { startDate: null, endDate: null, shiftType: office },
    { startDate: MONDAY, endDate: MONDAY, shiftType: night },
  ];
  expect(hours(resolveDaySchedule({ assignments, fallback: null, exceptionFor: none, day: MONDAY }))).toEqual(['NUIT', 1320, 360]);
});

test('une exception de l’horaire ferme le jour ou change ses heures', () => {
  const base = { assignments: [], fallback: office, day: MONDAY };
  expect(resolveDaySchedule({ ...base, exceptionFor: () => ({ isOff: true, startTime: null, endTime: null }) })).toBeNull();
  expect(
    hours(resolveDaySchedule({ ...base, exceptionFor: () => ({ isOff: false, startTime: at('10:00'), endTime: at('14:00') }) })),
  ).toEqual(['BUREAU', 600, 840]);
});
