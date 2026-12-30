import type { WeekDay } from '@prisma/client';
import { assignmentLevel, pickAssignment } from '../common/utils/assignment-precedence.util';
import { resolveShiftBounds, timeDateToMinutes, toWeekDay } from '../common/utils/punch-time.util';

type ShiftLike = {
  id: string;
  startTime: Date | null;
  endTime: Date | null;
  weekDays: Array<{ day: WeekDay; startTime: string; endTime: string }>;
};
type AssignmentLike<S> = {
  id?: string;
  createdAt?: Date;
  startDate: Date | null;
  endDate: Date | null;
  shiftType: S;
};
type ExceptionLike = { isOff: boolean; startTime: Date | null; endTime: Date | null };

const keyOf = (date: Date) => date.toISOString().slice(0, 10);

/** L'horaire applicable est connu et dit que l'employé ne travaille pas ce jour-là. */
export function isKnownRestDay<S extends ShiftLike, A extends AssignmentLike<S>, E extends ExceptionLike>(
  params: Parameters<typeof resolveDaySchedule<S, A, E>>[0],
): boolean {
  const known = pickAssignment(params.assignments, params.day)?.shiftType ?? params.fallback;
  return known != null && resolveDaySchedule(params) == null;
}

/**
 * Horaire prévu d'un employé un jour donné, ou `null` s'il ne travaille pas.
 * Même règle que le pointage (`pickAssignment`), et à défaut l'horaire habituel.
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
  const assignment = pickAssignment(params.assignments, params.day);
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
  if (!weekDay && shiftType.weekDays.length > 0 && !(assignment && assignmentLevel(assignment) === 0)) return null;
  const bounds = resolveShiftBounds(
    shiftType.startTime,
    shiftType.endTime,
    weekDay?.startTime,
    weekDay?.endTime,
  );
  return { assignment, shiftType, exception, ...bounds };
}
