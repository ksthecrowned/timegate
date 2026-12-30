import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { LeaveApplicationStatus, LeaveCountMode } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { WorkCalendarService } from '../holidays/work-calendar.service';
import { fromDecimal } from '../common/utils/money.util';
import { deductDays, deductedDaysOf, totalDays, type DeductedDays } from './leave-deduction.util';

@Injectable()
export class LeaveBalancesService {
  constructor(
    private prisma: PrismaService,
    private workCalendar: WorkCalendarService,
  ) {}

  /** Jours que cette période retire du solde, par année, selon le réglage du type de congé. */
  async deduction(params: {
    employeeId: string;
    leaveTypeId: string;
    fromDate: Date;
    toDate: Date;
  }): Promise<{ countMode: LeaveCountMode; days: DeductedDays }> {
    const { countMode } = await this.prisma.leaveType.findUniqueOrThrow({
      where: { id: params.leaveTypeId },
      select: { countMode: true },
    });
    const isDayOff =
      countMode === LeaveCountMode.WORKING_DAYS
        ? await this.workCalendar.dayOffChecker([params.employeeId], params.fromDate, params.toDate)
        : () => false;
    return {
      countMode,
      days: deductDays(params.fromDate, params.toDate, countMode, (day) => isDayOff(params.employeeId, day)),
    };
  }

  /**
   * Ce que change le passage d'un type de congé à un autre décompte, sur les congés déjà acceptés.
   * Les années passées restent telles qu'elles ont été comptées.
   */
  async countModeChange(leaveTypeId: string, countMode: LeaveCountMode, now = new Date()) {
    const year = now.getUTCFullYear();
    const leaves = (
      await this.prisma.leaveApplication.findMany({
        where: {
          leaveTypeId,
          status: LeaveApplicationStatus.APPROVED,
          fromDate: { not: null },
          toDate: { gte: new Date(Date.UTC(year, 0, 1)) },
        },
        select: { id: true, employeeId: true, fromDate: true, toDate: true, deductedDays: true },
      })
    ).map((leave) => ({ ...leave, fromDate: leave.fromDate!, toDate: leave.toDate! }));

    const isDayOff =
      countMode === LeaveCountMode.WORKING_DAYS && leaves.length > 0
        ? await this.workCalendar.dayOffChecker(
            leaves.map((leave) => leave.employeeId),
            new Date(Math.min(...leaves.map((leave) => leave.fromDate.getTime()))),
            new Date(Math.max(...leaves.map((leave) => leave.toDate.getTime()))),
          )
        : () => false;

    const changes = new Map<string, number>();
    const updates = leaves.map((leave) => {
      const before = deductedDaysOf(leave);
      const after = deductDays(leave.fromDate, leave.toDate, countMode, (day) => isDayOff(leave.employeeId, day));
      for (const key of Object.keys(after)) {
        if (Number(key) < year) after[key] = before[key] ?? after[key];
      }
      changes.set(leave.employeeId, (changes.get(leave.employeeId) ?? 0) + totalDays(before) - totalDays(after));
      return { id: leave.id, deductedDays: after };
    });
    const deltas = [...changes.values()];
    const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
    return {
      updates,
      summary: {
        year,
        leaves: leaves.length,
        gaining: deltas.filter((days) => days > 0).length,
        daysReturned: sum(deltas.filter((days) => days > 0)),
        losing: deltas.filter((days) => days < 0).length,
        daysTaken: -sum(deltas.filter((days) => days < 0)),
      },
    };
  }

  async getUsedDays(
    employeeId: string,
    leaveTypeId: string,
    year: number,
    excludeLeaveId?: string,
  ): Promise<number> {
    const yearStart = new Date(Date.UTC(year, 0, 1));
    const yearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));

    const leaves = await this.prisma.leaveApplication.findMany({
      where: {
        employeeId,
        leaveTypeId,
        status: LeaveApplicationStatus.APPROVED,
        ...(excludeLeaveId ? { NOT: { id: excludeLeaveId } } : {}),
        fromDate: { lte: yearEnd },
        toDate: { gte: yearStart },
      },
      select: { fromDate: true, toDate: true, deductedDays: true },
    });

    return leaves.reduce((total, leave) => total + (deductedDaysOf(leave)[String(year)] ?? 0), 0);
  }

  async ensureAllocation(employeeId: string, leaveTypeId: string, year: number) {
    const existing = await this.prisma.leaveAllocation.findUnique({
      where: {
        employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year },
      },
    });
    if (existing) return existing;

    const leaveType = await this.prisma.leaveType.findUnique({ where: { id: leaveTypeId } });
    if (!leaveType) throw new NotFoundException('Type de congé introuvable');

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        employmentType: { select: { accruesLeave: true } },
      },
    });
    const accruesLeave = employee?.employmentType?.accruesLeave ?? true;

    const allocatedDays = accruesLeave ? (leaveType.maxDaysPerYear ?? 0) : 0;
    return this.prisma.leaveAllocation.create({
      data: {
        id: generateDocId('LALLOC'),
        employeeId,
        leaveTypeId,
        year,
        allocatedDays,
      },
    });
  }

  async getBalance(employeeId: string, leaveTypeId: string, year: number, excludeLeaveId?: string) {
    const leaveType = await this.prisma.leaveType.findUnique({ where: { id: leaveTypeId } });
    if (!leaveType) throw new NotFoundException('Type de congé introuvable');

    if (leaveType.isLwp || leaveType.maxDaysPerYear == null) {
      return {
        leaveTypeId,
        leaveTypeName: leaveType.leaveTypeName,
        countMode: leaveType.countMode,
        year,
        allocated: null,
        used: 0,
        remaining: null,
        unlimited: true,
      };
    }

    const allocation = await this.ensureAllocation(employeeId, leaveTypeId, year);
    const allocated = fromDecimal(allocation.allocatedDays);
    const used = await this.getUsedDays(employeeId, leaveTypeId, year, excludeLeaveId);

    return {
      leaveTypeId,
      leaveTypeName: leaveType.leaveTypeName,
      countMode: leaveType.countMode,
      year,
      allocated,
      used,
      remaining: allocated - used,
      unlimited: false,
    };
  }

  async getEmployeeBalances(employeeId: string, year?: number) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, companyId: true },
    });
    if (!employee) throw new NotFoundException('Employé introuvable');

    const targetYear = year ?? new Date().getUTCFullYear();
    const leaveTypes = await this.prisma.leaveType.findMany({
      where: { companyId: employee.companyId },
      orderBy: { leaveTypeName: 'asc' },
    });

    const balances = await Promise.all(
      leaveTypes.map((type) => this.getBalance(employeeId, type.id, targetYear)),
    );

    return { employeeId, year: targetYear, balances };
  }

  async assertSufficientBalance(params: {
    employeeId: string;
    leaveTypeId: string;
    /** Jours à retirer, par année (`deduction`). */
    days: DeductedDays;
    excludeLeaveId?: string;
  }) {
    const leaveType = await this.prisma.leaveType.findUnique({
      where: { id: params.leaveTypeId },
    });
    if (!leaveType) throw new NotFoundException('Type de congé introuvable');
    if (leaveType.isLwp || leaveType.maxDaysPerYear == null) return;

    for (const [key, requestedDays] of Object.entries(params.days)) {
      const year = Number(key);
      if (requestedDays <= 0) continue;

      const balance = await this.getBalance(
        params.employeeId,
        params.leaveTypeId,
        year,
        params.excludeLeaveId,
      );
      if (balance.remaining !== null && requestedDays > balance.remaining) {
        throw new BadRequestException(
          `Solde congés insuffisant pour ${leaveType.leaveTypeName} (${year}) : ${balance.remaining} jour(s) restant(s), ${requestedDays} demandé(s)`,
        );
      }
    }
  }

  async upsertAllocation(
    employeeId: string,
    leaveTypeId: string,
    year: number,
    allocatedDays: number,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, companyId: true },
    });
    if (!employee) throw new NotFoundException('Employé introuvable');

    const leaveType = await this.prisma.leaveType.findUnique({ where: { id: leaveTypeId } });
    if (!leaveType) throw new NotFoundException('Type de congé introuvable');
    if (leaveType.companyId && leaveType.companyId !== employee.companyId) {
      throw new NotFoundException('Type de congé introuvable');
    }

    return this.prisma.leaveAllocation.upsert({
      where: {
        employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year },
      },
      create: {
        id: generateDocId('LALLOC'),
        employeeId,
        leaveTypeId,
        year,
        allocatedDays,
      },
      update: { allocatedDays },
    });
  }
}
