import {
  TimeGateAttendanceEventStatus,
  TimeGateAttendanceEventType,
} from '@prisma/client';
import { dateToMinutesInTimeZone, minutesSinceOrigin } from './punch-time.util';
import { ResolvedPunchWindows } from '../../attendance/punch-window.types';

type BreakEvent = {
  type: TimeGateAttendanceEventType;
  status: TimeGateAttendanceEventStatus;
  occurredAt: Date;
};

export type BreakDeductionResult = {
  breakMinutes: number;
  breakSurplusMinutes: number;
};

/**
 * Lot E — pause auto-déduite + ajustement si reprise (BREAK_END) après fin de plage.
 */
export function computeBreakDeduction(
  events: BreakEvent[],
  windows: ResolvedPunchWindows | null,
  timeZone: string,
): BreakDeductionResult {
  const accepted = events.filter(
    (e) => e.status === TimeGateAttendanceEventStatus.ACCEPTED,
  );
  const hasCheckIn = accepted.some((e) => e.type === TimeGateAttendanceEventType.CHECK_IN);
  if (!hasCheckIn) {
    return { breakMinutes: 0, breakSurplusMinutes: 0 };
  }

  const authorizedBreak = windows?.breakDurationMinutes ?? 0;
  if (authorizedBreak <= 0) {
    return { breakMinutes: 0, breakSurplusMinutes: 0 };
  }

  const breakEndEvent = accepted.find((e) => e.type === TimeGateAttendanceEventType.BREAK_END);
  const breakStartMin = windows?.breakStartMin ?? null;
  const breakEndMin = windows?.breakEndMin ?? null;

  if (breakEndEvent && breakStartMin != null) {
    // Heures locales de l'entreprise : le serveur, lui, tourne en UTC.
    const resumeMin = dateToMinutesInTimeZone(breakEndEvent.occurredAt, timeZone);
    const actualBreak = minutesSinceOrigin(resumeMin, breakStartMin);
    const plannedBreak = breakEndMin != null ? minutesSinceOrigin(breakEndMin, breakStartMin) : null;
    const resumedBeforeWindow = actualBreak > 12 * 60;

    if (plannedBreak != null && !resumedBeforeWindow && actualBreak > plannedBreak) {
      const surplus = Math.max(0, actualBreak - authorizedBreak);
      return { breakMinutes: actualBreak, breakSurplusMinutes: surplus };
    }

    return { breakMinutes: authorizedBreak, breakSurplusMinutes: 0 };
  }

  return { breakMinutes: authorizedBreak, breakSurplusMinutes: 0 };
}
