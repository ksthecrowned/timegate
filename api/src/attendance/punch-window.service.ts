import { Injectable } from '@nestjs/common';
import { ShiftType, WeekDay } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  dateKeyAddDays,
  dateKeyInTimeZone,
  dateToMinutes,
  dateToMinutesInTimeZone,
  isOvernightShift,
  punchEventBoundsForWorkDate,
  resolvePunchWorkDateKey,
  resolveShiftBounds,
  shiftDurationMinutes,
  timeDateToMinutes,
  toWeekDay,
  workDateUtcFromOccurredAt,
} from '../common/utils/punch-time.util';
import { employeeTimeZone, employeeTimeZoneSelect } from '../common/utils/employee-time-zone.util';
import { ResolvedPunchWindows } from './punch-window.types';

type ShiftTypeWithWeekDays = ShiftType & {
  weekDays: Array<{ day: WeekDay; startTime: string; endTime: string }>;
  shiftName?: string;
};

export type ResolvedEmployeeSchedule = {
  isWorkDay: boolean;
  /** assignment = règle récurrente ; day_exception = override date sur l'horaire */
  source: 'assignment' | 'day_exception' | 'employee_default' | 'company_default' | null;
  shiftTypeId: string | null;
  shiftName: string | null;
  startTime: string | null;
  endTime: string | null;
  lateGraceMinutes?: number;
};

function minutesToHm(total: number): string {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

@Injectable()
export class PunchWindowService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Résolution : exception de l'horaire (date) > jours ouvrés de l'affectation.
   */
  async resolveScheduleForEmployee(
    employeeId: string,
    at: Date,
  ): Promise<ResolvedEmployeeSchedule> {
    const day = await this.workDayForEmployee(employeeId, at);
    const assignment = await this.findActiveAssignment(employeeId, day);
    const fallback = assignment?.shiftType ? null : await this.resolveFallbackShiftType(employeeId);
    const shiftType =
      (assignment?.shiftType as ShiftTypeWithWeekDays | undefined) ?? fallback?.shiftType ?? null;
    const source = fallback?.source ?? 'assignment';

    if (!shiftType) {
      return {
        isWorkDay: false,
        source: null,
        shiftTypeId: null,
        shiftName: null,
        startTime: null,
        endTime: null,
      };
    }

    const exception = await this.findDayException(shiftType.id, day);

    if (exception) {
      if (exception.isOff) {
        return {
          isWorkDay: false,
          source: 'day_exception',
          shiftTypeId: shiftType.id,
          shiftName: shiftType.shiftName ?? null,
          startTime: null,
          endTime: null,
        };
      }
      const startMin = timeDateToMinutes(exception.startTime);
      const endMin = timeDateToMinutes(exception.endTime);
      if (startMin == null || endMin == null) {
        return {
          isWorkDay: false,
          source: 'day_exception',
          shiftTypeId: shiftType.id,
          shiftName: shiftType.shiftName ?? null,
          startTime: null,
          endTime: null,
        };
      }
      return {
        isWorkDay: true,
        source: 'day_exception',
        shiftTypeId: shiftType.id,
        shiftName: shiftType.shiftName ?? null,
        startTime: minutesToHm(startMin),
        endTime: minutesToHm(endMin),
        lateGraceMinutes: shiftType.lateGraceMinutes,
      };
    }

    const weekDays = shiftType.weekDays;
    const weekDay = toWeekDay(day);
    const weekDayRow = weekDays.find((row) => row.day === weekDay);
    const singleDay =
      assignment != null &&
      this.isSingleDayAssignment(assignment.startDate, assignment.endDate, day);

    // One-day assignment from a shift swap: force the day even if weekDays differ.
    if (!weekDayRow && singleDay) {
      const { startMin, endMin } = resolveShiftBounds(
        shiftType.startTime,
        shiftType.endTime,
        null,
        null,
      );
      return {
        isWorkDay: true,
        source,
        shiftTypeId: shiftType.id,
        shiftName: shiftType.shiftName ?? null,
        startTime: minutesToHm(startMin),
        endTime: minutesToHm(endMin),
        lateGraceMinutes: shiftType.lateGraceMinutes,
      };
    }

    // Sans jours cochés, l'horaire vaut tous les jours (même règle que `resolveForEmployee`).
    if (weekDays.length > 0 && !weekDayRow) {
      return {
        isWorkDay: false,
        source,
        shiftTypeId: shiftType.id,
        shiftName: shiftType.shiftName ?? null,
        startTime: null,
        endTime: null,
      };
    }

    const { startMin, endMin } = resolveShiftBounds(
      shiftType.startTime,
      shiftType.endTime,
      weekDayRow?.startTime,
      weekDayRow?.endTime,
    );

    return {
      isWorkDay: true,
      source,
      shiftTypeId: shiftType.id,
      shiftName: shiftType.shiftName ?? null,
      startTime: minutesToHm(startMin),
      endTime: minutesToHm(endMin),
      lateGraceMinutes: shiftType.lateGraceMinutes,
    };
  }

  async resolveForEmployee(
    employeeId: string,
    at: Date,
  ): Promise<ResolvedPunchWindows | null> {
    const day = await this.workDayForEmployee(employeeId, at);
    const assignment = await this.findActiveAssignment(employeeId, day);
    let shiftType = (assignment?.shiftType as ShiftTypeWithWeekDays | undefined) ?? null;

    if (!shiftType) {
      shiftType = (await this.resolveFallbackShiftType(employeeId))?.shiftType ?? null;
      if (!shiftType) return null;
    }

    const allowCheckInAfterBreakStart = await this.resolveAllowCheckInAfterBreakStart(
      shiftType.companyId,
    );

    const exception = await this.findDayException(shiftType.id, day);
    if (exception?.isOff) return null;

    if (exception && !exception.isOff) {
      const startMin = timeDateToMinutes(exception.startTime);
      const endMin = timeDateToMinutes(exception.endTime);
      if (startMin == null || endMin == null) return null;
      return this.buildWindows(shiftType, startMin, endMin, allowCheckInAfterBreakStart);
    }

    const weekDays = shiftType.weekDays;
    const weekDay = toWeekDay(day);
    const weekDayRow = weekDays.find((row) => row.day === weekDay);
    const singleDay =
      assignment != null &&
      this.isSingleDayAssignment(assignment.startDate, assignment.endDate, day);

    if (!weekDayRow && singleDay) {
      const { startMin, endMin } = resolveShiftBounds(
        shiftType.startTime,
        shiftType.endTime,
        null,
        null,
      );
      return this.buildWindows(shiftType, startMin, endMin, allowCheckInAfterBreakStart);
    }

    if (weekDays.length === 0) {
      const { startMin, endMin } = resolveShiftBounds(
        shiftType.startTime,
        shiftType.endTime,
        null,
        null,
      );
      if (startMin == null || endMin == null) return null;
      return this.buildWindows(shiftType, startMin, endMin, allowCheckInAfterBreakStart);
    }

    if (!weekDayRow) return null;

    const { startMin, endMin } = resolveShiftBounds(
      shiftType.startTime,
      shiftType.endTime,
      weekDayRow.startTime,
      weekDayRow.endTime,
    );

    return this.buildWindows(shiftType, startMin, endMin, allowCheckInAfterBreakStart);
  }

  /** assignment → employee.defaultShift → company defaultShiftType */
  private async resolveFallbackShiftType(
    employeeId: string,
  ): Promise<{
    shiftType: ShiftTypeWithWeekDays;
    source: 'employee_default' | 'company_default';
  } | null> {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        companyId: true,
        defaultShift: { include: { weekDays: true } },
      },
    });
    if (!employee) return null;
    if (employee.defaultShift) {
      return {
        shiftType: employee.defaultShift as ShiftTypeWithWeekDays,
        source: 'employee_default',
      };
    }
    const settings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId: employee.companyId },
      select: {
        defaultShiftType: { include: { weekDays: true } },
      },
    });
    return settings?.defaultShiftType
      ? { shiftType: settings.defaultShiftType as ShiftTypeWithWeekDays, source: 'company_default' }
      : null;
  }

  /**
   * Date keys (YYYY-MM-DD UTC) in [from, to] where the employee has a planned work shift.
   */
  async listScheduledWorkDateKeys(
    employeeId: string,
    from: Date,
    to: Date,
  ): Promise<string[]> {
    const start = await this.workDayForEmployee(employeeId, from);
    const end = await this.workDayForEmployee(employeeId, to);
    if (start > end) return [];

    const assignments = await this.prisma.shiftAssignment.findMany({
      where: { employeeId },
      include: { shiftType: { include: { weekDays: true } } },
      orderBy: { startDate: 'desc' },
    });
    // Même règle que `resolveForEmployee` : sans affectation, l'horaire habituel s'applique.
    const fallback = (await this.resolveFallbackShiftType(employeeId))?.shiftType ?? null;

    const shiftTypeIds = [
      ...new Set([...assignments.map((a) => a.shiftTypeId), fallback?.id].filter(Boolean)),
    ] as string[];
    const exceptions = await this.prisma.timeGateScheduleDayException.findMany({
      where: {
        shiftTypeId: { in: shiftTypeIds },
        workDate: { gte: start, lte: end },
      },
    });
    const exceptionByKey = new Map(
      exceptions.map((e) => [`${e.shiftTypeId}|${e.workDate.toISOString().slice(0, 10)}`, e]),
    );

    const keys: string[] = [];
    for (
      let cursor = new Date(start);
      cursor.getTime() <= end.getTime();
      cursor = new Date(
        Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 1),
      )
    ) {
      const covering = assignments.filter((row) =>
        this.coversDate(row.startDate, row.endDate, cursor),
      );
      const singleDay = covering.find((row) =>
        this.isSingleDayAssignment(row.startDate, row.endDate, cursor),
      );
      const bounded = covering.find((row) => row.startDate != null && row.endDate != null);
      const assignment = singleDay ?? bounded ?? covering[0];
      const shiftType =
        (assignment?.shiftType as ShiftTypeWithWeekDays | undefined) ?? fallback;
      if (!shiftType) continue;
      const dayKey = cursor.toISOString().slice(0, 10);
      const exception = exceptionByKey.get(`${shiftType.id}|${dayKey}`);
      if (exception?.isOff) continue;
      if (exception && !exception.isOff) {
        const startMin = timeDateToMinutes(exception.startTime);
        const endMin = timeDateToMinutes(exception.endTime);
        if (startMin != null && endMin != null) keys.push(dayKey);
        continue;
      }

      const weekDay = toWeekDay(cursor);
      const weekDayRow = shiftType.weekDays.find((row) => row.day === weekDay);
      const isSingle =
        assignment != null &&
        this.isSingleDayAssignment(assignment.startDate, assignment.endDate, cursor);
      if (weekDayRow || isSingle || shiftType.weekDays.length === 0) keys.push(dayKey);
    }

    return keys;
  }

  /**
   * Number of days in [from, to] where the employee has a planned work shift
   * (assignment + week days / day exceptions). Used for payroll prorata divisor.
   */
  async countScheduledWorkDays(
    employeeId: string,
    from: Date,
    to: Date,
  ): Promise<number> {
    return (await this.listScheduledWorkDateKeys(employeeId, from, to)).length;
  }

  /**
   * Resolve the punch work date (previous local day when still in an overnight
   * morning segment), windows for that day, and event query bounds spanning midnight.
   */
  async resolvePunchContext(
    employeeId: string,
    at: Date,
    timeZone: string,
  ): Promise<{
    workDateKey: string;
    windows: ResolvedPunchWindows | null;
    bounds: { start: Date; end: Date };
    atMin: number;
  }> {
    const todayKey = dateKeyInTimeZone(at, timeZone);
    const yesterdayKey = dateKeyAddDays(todayKey, -1);
    const atMin = dateToMinutesInTimeZone(at, timeZone);

    const yesterdayWindows = await this.resolveForEmployee(
      employeeId,
      new Date(`${yesterdayKey}T00:00:00.000Z`),
    );
    const workDateKey = resolvePunchWorkDateKey(todayKey, atMin, yesterdayWindows);

    const windows =
      workDateKey === yesterdayKey
        ? yesterdayWindows
        : await this.resolveForEmployee(employeeId, new Date(`${todayKey}T00:00:00.000Z`));

    const overnight = Boolean(
      windows && isOvernightShift(windows.shiftStartMin, windows.shiftEndMin),
    );
    const bounds = punchEventBoundsForWorkDate(workDateKey, timeZone, overnight);

    return { workDateKey, windows, bounds, atMin };
  }

  private buildWindows(
    shiftType: ShiftType,
    shiftStartMin: number,
    shiftEndMin: number,
    allowCheckInAfterBreakStart: boolean,
  ): ResolvedPunchWindows {
    const overnight = isOvernightShift(shiftStartMin, shiftEndMin);
    const checkInStartMin =
      timeDateToMinutes(shiftType.checkInWindowStart) ??
      Math.max(0, shiftStartMin - 60);
    const checkInEndMin =
      timeDateToMinutes(shiftType.checkInWindowEnd) ??
      (overnight
        ? (shiftStartMin + 120) % (24 * 60)
        : shiftStartMin < 12 * 60
          ? 12 * 60
          : shiftStartMin + 120);
    const checkOutStartMin =
      timeDateToMinutes(shiftType.checkOutWindowStart) ?? shiftEndMin;
    const checkOutEndMin =
      timeDateToMinutes(shiftType.checkOutWindowEnd) ??
      (overnight ? (shiftEndMin + 120) % (24 * 60) : 24 * 60);
    const breakStartMin = timeDateToMinutes(shiftType.breakWindowStart);
    const breakEndMin = timeDateToMinutes(shiftType.breakWindowEnd);
    const breakDurationMinutes =
      breakStartMin != null && breakEndMin != null
        ? shiftDurationMinutes(breakStartMin, breakEndMin)
        : 0;

    return {
      shiftTypeId: shiftType.id,
      lateGraceMinutes: shiftType.lateGraceMinutes,
      allowCheckInAfterBreakStart,
      shiftStartMin,
      shiftEndMin,
      checkInStartMin,
      checkInEndMin,
      checkOutStartMin,
      checkOutEndMin,
      breakStartMin,
      breakEndMin,
      breakDurationMinutes,
    };
  }

  private async resolveAllowCheckInAfterBreakStart(companyId: string | null): Promise<boolean> {
    if (!companyId) {
      return process.env.TIMEGATE_ALLOW_CHECKIN_AFTER_BREAK_START !== '0';
    }
    const settings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId },
      select: { allowCheckInAfterBreakStart: true },
    });
    if (settings?.allowCheckInAfterBreakStart != null) {
      return settings.allowCheckInAfterBreakStart;
    }
    return process.env.TIMEGATE_ALLOW_CHECKIN_AFTER_BREAK_START !== '0';
  }

  /** Fuseau du site de l'employé (voir `employeeTimeZone`). */
  async timeZoneForEmployee(employeeId: string): Promise<string> {
    return employeeTimeZone(
      await this.prisma.employee.findUnique({
        where: { id: employeeId },
        select: employeeTimeZoneSelect,
      }),
    );
  }

  private async workDayForEmployee(employeeId: string, at: Date): Promise<Date> {
    // Minuit UTC pile = une date métier déjà résolue, pas un instant à convertir :
    // à l'ouest de Greenwich, la conversion renverrait la veille.
    if (at.getTime() % 86_400_000 === 0) return at;
    return workDateUtcFromOccurredAt(at, await this.timeZoneForEmployee(employeeId));
  }

  private async findDayException(shiftTypeId: string, day: Date) {
    return this.prisma.timeGateScheduleDayException.findUnique({
      where: {
        shiftTypeId_workDate: {
          shiftTypeId,
          workDate: day,
        },
      },
    });
  }

  private async findActiveAssignment(employeeId: string, day: Date) {
    const rows = await this.prisma.shiftAssignment.findMany({
      where: { employeeId },
      include: {
        shiftType: { include: { weekDays: true } },
      },
      orderBy: { startDate: 'desc' },
    });

    const covering = rows.filter((row) => this.coversDate(row.startDate, row.endDate, day));
    if (covering.length === 0) return null;

    // One-day overrides (shift swaps / night fixtures) must win over open-ended ranges.
    const singleDay = covering.find((row) =>
      this.isSingleDayAssignment(row.startDate, row.endDate, day),
    );
    if (singleDay) return singleDay;

    const bounded = covering.find((row) => row.startDate != null && row.endDate != null);
    if (bounded) return bounded;

    return covering[0] ?? null;
  }

  private coversDate(start: Date | null, end: Date | null, day: Date): boolean {
    const target = day.toISOString().slice(0, 10);
    const s = start ? start.toISOString().slice(0, 10) : null;
    const e = end ? end.toISOString().slice(0, 10) : null;
    if (!s && !e) return true;
    if (s && !e) return target >= s;
    if (!s && e) return target <= e;
    return target >= s! && target <= e!;
  }

  private isSingleDayAssignment(start: Date | null, end: Date | null, day: Date): boolean {
    if (!start || !end) return false;
    const d = day.toISOString().slice(0, 10);
    return start.toISOString().slice(0, 10) === d && end.toISOString().slice(0, 10) === d;
  }
}

export function buildDayPunchStateFromEvents(
  events: Array<{ type: string; occurredAt: Date }>,
  timeZone?: string,
): import('./punch-window.types').DayPunchState {
  const accepted = events;
  const checkIn = accepted.find((e) => e.type === 'CHECK_IN');
  const checkOut = accepted.some((e) => e.type === 'CHECK_OUT');
  const breakEnd = accepted.some((e) => e.type === 'BREAK_END');

  return {
    hasCheckIn: Boolean(checkIn),
    hasCheckOut: checkOut,
    hasBreakEnd: breakEnd,
    checkInAtMin: checkIn
      ? timeZone
        ? dateToMinutesInTimeZone(checkIn.occurredAt, timeZone)
        : dateToMinutes(checkIn.occurredAt)
      : null,
  };
}
