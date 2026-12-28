import type { AttendanceEventRow } from './types';

export type DayStatus =
  | 'not_started'
  | 'on_site'
  | 'on_break'
  | 'done'
  | 'off'
  | 'leave'
  | 'holiday';

export type DaySchedule = {
  kind: 'scheduled' | 'off' | 'leave' | 'holiday';
  leaveType: string | null;
  holidayName: string | null;
  shift: { startTime: string | null; endTime: string | null } | null;
};

type Punch = Pick<AttendanceEventRow, 'type' | 'status' | 'occurredAt'>;

export type HeroSummary = {
  label: string;
  value: string;
  icon: 'checkmark' | 'checkmark-done' | 'cafe-outline' | 'time-outline' | 'sunny-outline';
};

/** `7 h 52`, `8 h` : accepte une date ISO ou un horaire `HH:mm`. */
export function formatClock(value: string): string {
  const hm = /^(\d{1,2}):(\d{2})/.exec(value);
  const date = hm ? null : new Date(value);
  const hours = hm ? Number(hm[1]) : date!.getHours();
  const minutes = hm ? Number(hm[2]) : date!.getMinutes();
  return minutes === 0 ? `${hours} h` : `${hours} h ${String(minutes).padStart(2, '0')}`;
}

function valid(events: Punch[]): Punch[] {
  return events
    .filter((event) => event.status !== 'REJECTED')
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
}

export function deriveDayStatus(events: Punch[], schedule: DaySchedule | null): DayStatus {
  const last = valid(events).at(-1);
  if (last?.type === 'CHECK_OUT') return 'done';
  if (last?.type === 'BREAK_START') return 'on_break';
  if (last) return 'on_site';
  if (schedule && schedule.kind !== 'scheduled') return schedule.kind;
  return 'not_started';
}

export function scheduleSummary(schedule: DaySchedule | null | undefined): string | null {
  if (!schedule) return null;
  if (schedule.kind === 'off') return 'Repos';
  if (schedule.kind === 'leave') return 'En congé';
  if (schedule.kind === 'holiday') return schedule.holidayName ?? 'Férié';
  const { startTime, endTime } = schedule.shift ?? {};
  if (!startTime) return null;
  return endTime ? `${formatClock(startTime)} – ${formatClock(endTime)}` : formatClock(startTime);
}

function arrivalLabel(iso: string): string {
  const hour = new Date(iso).getHours();
  if (hour < 12) return 'Arrivée ce matin';
  return hour < 18 ? 'Arrivée cet après-midi' : 'Arrivée ce soir';
}

/** Contenu de la grande carte bleue de l'accueil. */
export function heroSummary(
  status: DayStatus,
  events: Punch[],
  schedule: DaySchedule | null,
): HeroSummary {
  const sorted = valid(events);
  const arrival = sorted.find((event) => event.type === 'CHECK_IN') ?? sorted[0];
  const last = sorted.at(-1);

  if (status === 'done' && last) {
    const end = formatClock(last.occurredAt);
    const value = arrival && arrival !== last ? `${formatClock(arrival.occurredAt)} – ${end}` : end;
    return { label: 'Journée terminée', value, icon: 'checkmark-done' };
  }
  if (status === 'on_break') {
    const start = sorted.findLast((event) => event.type === 'BREAK_START');
    return start
      ? { label: 'En pause depuis', value: formatClock(start.occurredAt), icon: 'cafe-outline' }
      : { label: 'Aujourd’hui', value: 'En pause', icon: 'cafe-outline' };
  }
  if (status === 'on_site' && arrival) {
    return { label: arrivalLabel(arrival.occurredAt), value: formatClock(arrival.occurredAt), icon: 'checkmark' };
  }
  if (status === 'off' || status === 'leave' || status === 'holiday') {
    return { label: 'Aujourd’hui', value: scheduleSummary(schedule) ?? 'Repos', icon: 'sunny-outline' };
  }
  return schedule?.shift?.startTime
    ? { label: 'Pas encore pointé, début à', value: formatClock(schedule.shift.startTime), icon: 'time-outline' }
    : { label: 'Aujourd’hui', value: 'Pas encore pointé', icon: 'time-outline' };
}
