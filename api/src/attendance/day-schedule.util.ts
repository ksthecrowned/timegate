import type { WeekDay } from '@prisma/client';
import { resolveShiftBounds, timeDateToMinutes, toWeekDay } from '../common/utils/punch-time.util';

type ShiftLike = {
  id: string;
  startTime: Date | null;
  endTime: Date | null;
  weekDays: Array<{ day: WeekDay; startTime: string; endTime: string }>;
};
type AssignmentLike<S> = { startDate: Date | null; endDate: Date | null; shiftType: S };
type ExceptionLike = { isOff: boolean; startTime: Date | null; endTime: Date | null };

const keyOf = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Horaire prévu d'un employé un jour donné, ou `null` s'il ne travaille pas.
 * Même règle que le pointage : affectation d'un jour, puis à durée limitée, puis ouverte,
 * et à défaut l'horaire habituel. `assignments` : les plus récentes d'abord.
 */
export function resolveDaySchedule<
  S extends ShiftLike,
  A extends AssignmentLike<S>,
  E extends ExceptionLike,
>(params: {
  assignments: A[];
  fallback: S | null;
  exceptionFor: (shiftTypeId: string, dayKey: string) => E | undefined;
  day: Date;
}) {
  const dayKey = keyOf(params.day);
  const covering = params.assignments.filter(
    (row) =>
      (!row.startDate || keyOf(row.startDate) <= dayKey) && (!row.endDate || dayKey <= keyOf(row.endDate)),
  );
  const isSingle = (row: A) =>
    row.startDate != null &&
    row.endDate != null &&
    keyOf(row.startDate) === dayKey &&
    keyOf(row.endDate) === dayKey;
  const assignment =
    covering.find(isSingle) ??
    covering.find((row) => row.startDate != null && row.endDate != null) ??
    covering[0] ??
    null;
  const shiftType = assignment?.shiftType ?? params.fallback;
  if (!shiftType) return null;

  const exception = params.exceptionFor(shiftType.id, dayKey) ?? null;
  if (exception) {
    const startMin = timeDateToMinutes(exception.startTime);
    const endMin = timeDateToMinutes(exception.endTime);
    if (exception.isOff || startMin == null || endMin == null) return null;
    return { assignment, shiftType, exception, startMin, endMin };
  }

  const weekDay = shiftType.weekDays.find((row) => row.day === toWeekDay(params.day));
  if (!weekDay && shiftType.weekDays.length > 0 && !(assignment && isSingle(assignment))) return null;
  const bounds = resolveShiftBounds(
    shiftType.startTime,
    shiftType.endTime,
    weekDay?.startTime,
    weekDay?.endTime,
  );
  return { assignment, shiftType, exception, ...bounds };
}
