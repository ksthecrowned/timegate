import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeeStatus, LeaveApplicationStatus } from '@prisma/client';
import { resolveDaySchedule } from '../attendance/day-schedule.util';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
import { isEmployeeHoliday } from '../common/utils/holiday-calendar.util';
import { pendingLeaveWhere } from '../common/utils/pending-leave.util';
import { formatTimeOnly } from '../common/utils/time.util';
import { HolidayCalendarService } from '../holidays/holiday-calendar.service';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlanningCalendarQueryDto } from './dto/planning-calendar-query.dto';

@Injectable()
export class PlanningService {
  constructor(
    private prisma: PrismaService,
    private managerScope: ManagerScopeService,
    private holidayCalendar: HolidayCalendarService,
  ) {}

  async getCalendar(query: PlanningCalendarQueryDto, user: JwtUser) {
    const from = this.toDateOnly(query.from);
    const to = this.toDateOnly(query.to);
    if (from > to) {
      throw new BadRequestException('Période invalide : la date de début doit précéder la date de fin');
    }

    const companyId = this.resolveCompanyFilter(user);
    if (!companyId) {
      throw new BadRequestException('Organisation requise');
    }

    const branchId = query.branchId?.trim() || undefined;
    if (branchId) {
      await this.ensureBranchForCompany(branchId, companyId);
    }
    const scopedEmployee = await this.managerScope.employeeFilter(user);
    const shiftInclude = { weekDays: { select: { day: true, startTime: true, endTime: true } } };

    // Un employé ne voit que son planning et ses congés, jamais ceux de ses collègues.
    const employees = await this.prisma.employee.findMany({
      where: {
        companyId,
        status: EmployeeStatus.ACTIVE,
        ...(branchId ? { branchId } : {}),
        ...(user.role === 'EMPLOYEE' ? { id: user.employeeId ?? '' } : {}),
        ...(scopedEmployee ? { AND: [scopedEmployee] } : {}),
      },
      select: {
        ...employeeSummarySelect,
        companyId: true,
        holidayListId: true,
        branch: { select: { branchName: true } },
        defaultShift: { include: shiftInclude },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    const employeeIds = employees.map((employee) => employee.id);
    const settings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId },
      select: { defaultShiftType: { include: shiftInclude } },
    });
    const holidayIndex = await this.holidayCalendar.buildIndexForEmployees(employees, from, to);

    const [assignments, leaves, holidays, exceptions] = await Promise.all([
      this.prisma.shiftAssignment.findMany({
        where: {
          employeeId: { in: employeeIds },
          AND: [
            { OR: [{ startDate: null }, { startDate: { lte: to } }] },
            { OR: [{ endDate: null }, { endDate: { gte: from } }] },
          ],
        },
        include: {
          shiftType: { include: shiftInclude },
          shiftLocation: { select: { id: true, locationName: true } },
        },
        orderBy: { startDate: 'desc' },
      }),
      this.prisma.leaveApplication.findMany({
        where: {
          employeeId: { in: employeeIds },
          OR: [{ status: LeaveApplicationStatus.APPROVED }, pendingLeaveWhere(this.prisma.leaveApplication.fields)],
          fromDate: { lte: to },
          toDate: { gte: from },
        },
        include: {
          employee: { select: employeeSummarySelect },
          leaveType: { select: { id: true, leaveTypeName: true } },
        },
        orderBy: { fromDate: 'asc' },
      }),
      this.prisma.holiday.findMany({
        where: {
          holidayDate: { gte: from, lte: to },
          holidayList: { companyId },
        },
        include: { holidayList: { select: { id: true, holidayListName: true } } },
        orderBy: { holidayDate: 'asc' },
        take: 100,
      }),
      this.prisma.timeGateScheduleDayException.findMany({
        where: {
          companyId,
          workDate: { gte: from, lte: to },
        },
        include: { shiftType: { select: { id: true, shiftName: true } } },
      }),
    ]);

    const exceptionsByDate = new Map<string, typeof exceptions>();
    for (const ex of exceptions) {
      const key = this.formatDateOnly(ex.workDate);
      const bucket = exceptionsByDate.get(key) ?? [];
      bucket.push(ex);
      exceptionsByDate.set(key, bucket);
    }

    const assignmentsByEmployee = new Map<string, typeof assignments>();
    for (const row of assignments) {
      assignmentsByEmployee.set(row.employeeId, [...(assignmentsByEmployee.get(row.employeeId) ?? []), row]);
    }
    const exceptionFor = (shiftTypeId: string, dayKey: string) =>
      exceptionsByDate.get(dayKey)?.find((ex) => ex.shiftTypeId === shiftTypeId);

    const fallbackFor = (employee: (typeof employees)[number]) =>
      employee.defaultShift ?? settings?.defaultShiftType ?? null;
    /** Sans aucun horaire connu, on ne peut pas dire quels jours sont de repos. */
    const unscheduledIds = new Set(
      employees.filter((e) => !fallbackFor(e) && !assignmentsByEmployee.has(e.id)).map((e) => e.id),
    );

    const days = this.enumerateDates(from, to).map((date) => {
      const iso = this.formatDateOnly(date);
      const dayExceptions = exceptionsByDate.get(iso) ?? [];

      const planned = employees.flatMap((employee) => {
        const schedule = resolveDaySchedule({
          assignments: assignmentsByEmployee.get(employee.id) ?? [],
          fallback: fallbackFor(employee),
          exceptionFor,
          day: date,
        });
        if (!schedule) return [];
        const { assignment, shiftType, exception } = schedule;
        const startTime = this.timeOnly(schedule.startMin);
        const endTime = this.timeOnly(schedule.endMin);
        return [
          {
            id: assignment?.id ?? `habituel:${employee.id}`,
            /** Horaire habituel : aucune affectation à ouvrir. */
            isDefault: !assignment,
            employee: toEmployeeSummary(employee),
            shiftType: { id: shiftType.id, name: shiftType.shiftName, startTime, endTime },
            shiftLocation: assignment?.shiftLocation
              ? { id: assignment.shiftLocation.id, name: assignment.shiftLocation.locationName }
              : null,
            startDate: assignment?.startDate ? this.formatDateOnly(assignment.startDate) : null,
            endDate: assignment?.endDate ? this.formatDateOnly(assignment.endDate) : null,
            exception: exception
              ? {
                  id: exception.id,
                  isOff: false,
                  startTime: formatTimeOnly(startTime),
                  endTime: formatTimeOnly(endTime),
                }
              : null,
          },
        ];
      });

      const scheduledIds = new Set(planned.map((row) => row.employee?.id));
      const isWorkDay = (employeeId: string) =>
        !isEmployeeHoliday(holidayIndex, employeeId, date) &&
        (scheduledIds.has(employeeId) || unscheduledIds.has(employeeId));

      return {
        date: iso,
        assignments: planned,
        holidayEmployeeIds: employeeIds.filter((id) => isEmployeeHoliday(holidayIndex, id, date)),
        exceptions: dayExceptions.map((ex) => ({
          id: ex.id,
          isOff: ex.isOff,
          startTime: ex.startTime ? formatTimeOnly(ex.startTime) : null,
          endTime: ex.endTime ? formatTimeOnly(ex.endTime) : null,
          note: ex.note,
          shiftType: { id: ex.shiftType.id, name: ex.shiftType.shiftName },
        })),
        leaves: leaves
          .filter((row) => row.fromDate && row.toDate && this.coversDate(row.fromDate, row.toDate, date))
          .map((row) => ({
            id: row.id,
            employee: toEmployeeSummary(row.employee),
            leaveType: row.leaveType.leaveTypeName,
            status: row.status,
            /** Faux un jour de repos ou férié : la période le couvre, mais ce n'est pas un jour de congé. */
            isWorkDay: isWorkDay(row.employeeId),
            fromDate: row.fromDate ? this.formatDateOnly(row.fromDate) : null,
            toDate: row.toDate ? this.formatDateOnly(row.toDate) : null,
          })),
        holidays: holidays
          .filter((row) => row.holidayDate && this.formatDateOnly(row.holidayDate) === iso)
          .map((row) => ({
            id: row.id,
            name: row.description ?? 'Férié',
            holidayListName: row.holidayList.holidayListName,
          })),
      };
    });

    return {
      from: query.from,
      to: query.to,
      branchId: query.branchId ?? null,
      employees: employees.map((employee) => ({
        ...toEmployeeSummary(employee),
        branch: employee.branch?.branchName ?? null,
      })),
      days,
    };
  }

  private resolveCompanyFilter(user: JwtUser): string | null {
    if (user.role === 'PLATFORM_ADMIN') return null;
    return user.companyId ?? null;
  }

  private async ensureBranchForCompany(branchId: string, companyId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, companyId: true },
    });
    if (!branch || branch.companyId !== companyId) {
      throw new NotFoundException('Site introuvable');
    }
    return branch;
  }

  private toDateOnly(value: string): Date {
    const d = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException('Date invalide');
    }
    return d;
  }

  private formatDateOnly(value: Date): string {
    return value.toISOString().slice(0, 10);
  }

  private enumerateDates(from: Date, to: Date): Date[] {
    const days: Date[] = [];
    const cursor = new Date(from);
    while (cursor <= to) {
      days.push(new Date(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return days;
  }

  private coversDate(start: Date | null, end: Date | null, day: Date): boolean {
    const d = this.formatDateOnly(day);
    const s = start ? this.formatDateOnly(start) : null;
    const e = end ? this.formatDateOnly(end) : null;
    if (!s && !e) return true;
    if (s && !e) return d >= s;
    if (!s && e) return d <= e;
    return d >= s! && d <= e!;
  }

  private timeOnly(minutes: number): Date {
    return new Date(Date.UTC(1970, 0, 1, Math.floor(minutes / 60) % 24, minutes % 60));
  }
}
