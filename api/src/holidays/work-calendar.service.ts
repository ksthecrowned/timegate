import { Injectable } from '@nestjs/common';
import { isKnownRestDay } from '../attendance/day-schedule.util';
import { isEmployeeHoliday } from '../common/utils/holiday-calendar.util';
import { PrismaService } from '../prisma/prisma.service';
import { HolidayCalendarService } from './holiday-calendar.service';

export type DayOffChecker = (employeeId: string, day: Date) => boolean;

@Injectable()
export class WorkCalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly holidayCalendar: HolidayCalendarService,
  ) {}

  /**
   * Dit si un jour (minuit UTC) est un repos ou un férié pour l'employé.
   * Un jour dont l'horaire n'est pas connu n'est pas un repos.
   */
  async dayOffChecker(employeeIds: string[], from: Date, to: Date): Promise<DayOffChecker> {
    const ids = [...new Set(employeeIds)];
    if (ids.length === 0) return () => false;
    const shiftInclude = { weekDays: { select: { day: true, startTime: true, endTime: true } } } as const;

    const employees = await this.prisma.employee.findMany({
      where: { id: { in: ids } },
      select: { id: true, companyId: true, holidayListId: true, defaultShift: { include: shiftInclude } },
    });
    const companyIds = [...new Set(employees.map((e) => e.companyId))];
    const [settings, assignments, exceptions, holidays] = await Promise.all([
      this.prisma.timeGateSystemSettings.findMany({
        where: { companyId: { in: companyIds } },
        select: { companyId: true, defaultShiftType: { include: shiftInclude } },
      }),
      this.prisma.shiftAssignment.findMany({
        where: {
          employeeId: { in: ids },
          AND: [
            { OR: [{ startDate: null }, { startDate: { lte: to } }] },
            { OR: [{ endDate: null }, { endDate: { gte: from } }] },
          ],
        },
        include: { shiftType: { include: shiftInclude } },
      }),
      this.prisma.timeGateScheduleDayException.findMany({
        where: { companyId: { in: companyIds }, workDate: { gte: from, lte: to } },
      }),
      this.holidayCalendar.buildIndexForEmployees(employees, from, to),
    ]);

    const defaultByCompany = new Map(settings.map((row) => [row.companyId, row.defaultShiftType]));
    const fallbackById = new Map(
      employees.map((e) => [e.id, e.defaultShift ?? defaultByCompany.get(e.companyId) ?? null]),
    );
    const assignmentsById = new Map<string, typeof assignments>();
    for (const row of assignments) {
      assignmentsById.set(row.employeeId, [...(assignmentsById.get(row.employeeId) ?? []), row]);
    }
    const exceptionByKey = new Map(
      exceptions.map((row) => [`${row.shiftTypeId}|${row.workDate.toISOString().slice(0, 10)}`, row]),
    );

    return (employeeId, day) =>
      isEmployeeHoliday(holidays, employeeId, day) ||
      isKnownRestDay({
        assignments: assignmentsById.get(employeeId) ?? [],
        fallback: fallbackById.get(employeeId) ?? null,
        exceptionFor: (shiftTypeId, dayKey) => exceptionByKey.get(`${shiftTypeId}|${dayKey}`),
        day,
      });
  }
}
