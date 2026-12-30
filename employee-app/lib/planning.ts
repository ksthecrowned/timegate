import type { PlanningDay } from './types';

/** Réponse brute de `/planning/calendar`. */
export type PlanningCalendarDay = {
  date: string;
  assignments: Array<{
    id: string;
    employee: { id: string };
    shiftType: { name: string | null; startTime: string | null; endTime: string | null };
    shiftLocation: { name: string } | null;
  }>;
  leaves: Array<{ id: string; status: string; isWorkDay?: boolean; employee: { id: string } }>;
  holidays: Array<{ id: string; name: string }>;
};

/** Les horaires n'ont pas de fuseau : `1970-01-01T08:00:00Z` veut dire 8 h, partout. */
function toHm(value: string | null): string | undefined {
  return /(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?Z?)?$/.exec(value ?? '')?.[1];
}

/** Ne garde que les lignes de l'employé : un manager reçoit celles de toute l'équipe. */
export function toMyPlanning(days: PlanningCalendarDay[], employeeId: string): PlanningDay[] {
  return days.map((day) => ({
    date: day.date,
    holidays: day.holidays,
    // Un jour de repos pendant un congé reste un jour de repos.
    leaves: day.leaves.filter((leave) => leave.employee.id === employeeId && leave.isWorkDay !== false),
    assignments: day.assignments
      .filter((row) => row.employee.id === employeeId)
      .map((row) => ({
        id: row.id,
        date: day.date,
        shiftName: row.shiftType.name ?? undefined,
        startTime: toHm(row.shiftType.startTime),
        endTime: toHm(row.shiftType.endTime),
        location: row.shiftLocation?.name ?? null,
      })),
  }));
}
