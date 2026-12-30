import { LeaveCountMode, Prisma } from '@prisma/client';

/** Jours décomptés par année, ex. `{ "2026": 4, "2027": 2 }`. */
export type DeductedDays = Record<string, number>;

/** Jours de `from` à `to` compris, par année. `isDayOff` est ignoré en jours calendaires. */
export function deductDays(
  from: Date,
  to: Date,
  mode: LeaveCountMode,
  isDayOff: (day: Date) => boolean = () => false,
): DeductedDays {
  const result: DeductedDays = {};
  const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  for (; day <= to; day.setUTCDate(day.getUTCDate() + 1)) {
    const year = String(day.getUTCFullYear());
    result[year] ??= 0;
    if (mode === LeaveCountMode.CALENDAR_DAYS || !isDayOff(new Date(day))) result[year] += 1;
  }
  return result;
}

/** Décompte figé à l'acceptation ; sans lui (congés plus anciens), jours calendaires. */
export function deductedDaysOf(leave: {
  fromDate: Date | null;
  toDate: Date | null;
  deductedDays: Prisma.JsonValue;
}): DeductedDays {
  if (leave.deductedDays && typeof leave.deductedDays === 'object') return leave.deductedDays as DeductedDays;
  if (!leave.fromDate || !leave.toDate) return {};
  return deductDays(leave.fromDate, leave.toDate, LeaveCountMode.CALENDAR_DAYS);
}

export const totalDays = (days: DeductedDays) => Object.values(days).reduce((sum, value) => sum + value, 0);
