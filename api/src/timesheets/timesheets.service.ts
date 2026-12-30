import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EmployeeStatus,
  Prisma,
  TimeGateAttendanceEventStatus,
  TimeGateAttendanceEventType,
  TimeGatePunchClaimStatus,
  TimeGatePunchClaimType,
  TimeGateTimesheetDayStatus,
  TimeGateUserRole,
} from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { generateDocId } from '../common/utils/doc-id.util';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
import { FindTimesheetsQueryDto } from './dto/find-timesheets-query.dto';
import { OverrideTimesheetDto } from './dto/override-timesheet.dto';
import { RecalculateTimesheetsDto } from './dto/recalculate-timesheets.dto';
import { HolidayCalendarService } from '../holidays/holiday-calendar.service';
import { employeeTimeZone, employeeTimeZoneSelect } from '../common/utils/employee-time-zone.util';
import { computeNightMinutes } from '../common/utils/night-minutes.util';
import { isEmployeeHoliday } from '../common/utils/holiday-calendar.util';
import { computeBreakDeduction } from '../common/utils/break-calculation.util';
import { PunchWindowService } from '../attendance/punch-window.service';
import { ResolvedPunchWindows } from '../attendance/punch-window.types';
import {
  dateKeyAddDays,
  dateKeyInTimeZone,
  dateToMinutesInTimeZone,
  minutesSinceOrigin,
  resolveOrgTimeZone,
  resolvePunchWorkDateKey,
  shiftDurationMinutes,
  workDateUtcFromOccurredAt,
} from '../common/utils/punch-time.util';
import {
  roundMinutesToStep,
  TimesheetPolicy,
  DEFAULT_TIMESHEET_POLICY,
} from '../common/utils/timesheet-policy.util';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditTrailService } from '../audit/audit-trail.service';

const RULE_VERSION = 'v6';
const DAY_MS = 86_400_000;

type DayEvent = {
  type: TimeGateAttendanceEventType;
  status: TimeGateAttendanceEventStatus;
  occurredAt: Date;
};

type ShiftWindow = {
  startTime: Date;
  endTime: Date;
  lateGraceMinutes: number;
  scheduledMinutes: number;
};

@Injectable()
export class TimesheetsService {
  constructor(
    private prisma: PrismaService,
    private managerScope: ManagerScopeService,
    private holidayCalendar: HolidayCalendarService,
    private punchWindows: PunchWindowService,
    private notifications: NotificationsService,
    private auditTrail: AuditTrailService,
  ) {}

  async findAll(query: FindTimesheetsQueryDto, user?: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const companyId = this.resolveCompanyFilter(user);
    const branchId = query.resolvedBranchId();

    if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
      throw new BadRequestException('Période invalide : la date de début doit précéder la date de fin');
    }

    const scopedEmployee = await this.managerScope.employeeFilter(user);
    const where: Prisma.TimeGateTimesheetDayWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(branchId || scopedEmployee
        ? { employee: { ...(branchId ? { branchId } : {}), ...(scopedEmployee ?? {}) } }
        : {}),
      ...(query.from || query.to
        ? {
            workDate: {
              ...(query.from ? { gte: this.toDateOnly(query.from) } : {}),
              ...(query.to ? { lte: this.toDateOnly(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.timeGateTimesheetDay.findMany({
        where,
        orderBy: [{ workDate: 'desc' }, { employeeId: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          employee: {
            select: employeeSummarySelect,
          },
        },
      }),
      this.prisma.timeGateTimesheetDay.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toApiShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user: JwtUser) {
    const row = await this.prisma.timeGateTimesheetDay.findUnique({
      where: { id },
      include: {
        employee: {
          select: employeeSummarySelect,
        },
      },
    });
    if (!row) throw new NotFoundException('Feuille de temps introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);
    return this.toApiShape(row);
  }

  async recalculate(dto: RecalculateTimesheetsDto, user: JwtUser) {
    const from = this.toDateOnly(dto.from);
    const to = this.toDateOnly(dto.to);
    if (from > to) {
      throw new BadRequestException('Période invalide : la date de début doit précéder la date de fin');
    }

    const companyId =
      this.resolveCompanyFilter(user) ?? dto.companyId?.trim() ?? undefined;
    if (!companyId) {
      throw new BadRequestException('Organisation requise');
    }

    const branchId = dto.branchId;
    const scopedEmployee = await this.managerScope.employeeFilter(user);
    const employees = await this.prisma.employee.findMany({
      where: {
        companyId,
        ...(branchId ? { branchId } : {}),
        ...(dto.employeeId ? { id: dto.employeeId } : {}),
        ...(scopedEmployee ? { AND: [scopedEmployee] } : {}),
        status: EmployeeStatus.ACTIVE,
      },
      select: {
        id: true,
        companyId: true,
        defaultShiftId: true,
        holidayListId: true,
        firstName: true,
        lastName: true,
        employeeName: true,
        branchId: true,
        ...employeeTimeZoneSelect,
      },
    });

    if (!employees.length) {
      return { processed: 0, created: 0, updated: 0, employees: 0, days: 0 };
    }

    const days = this.enumerateDates(from, to);
    const holidayIndex = await this.holidayCalendar.buildIndexForEmployees(employees, from, to);
    const now = new Date();
    const timeZoneByEmployee = new Map(employees.map((e) => [e.id, employeeTimeZone(e)]));
    // Assez large pour tous les fuseaux, la veille et les sorties du lendemain matin :
    // chaque passage est ensuite rangé à la date locale de son site.
    const eventFetchStart = new Date(from.getTime() - 2 * DAY_MS);
    const eventFetchEnd = new Date(to.getTime() + 3 * DAY_MS);
    const employeeIds = employees.map((e) => e.id);

    const shiftIds = [
      ...new Set(employees.map((e) => e.defaultShiftId).filter((id): id is string => !!id)),
    ];
    const shifts =
      shiftIds.length > 0
        ? await this.prisma.shiftType.findMany({
            where: { id: { in: shiftIds } },
            select: {
              id: true,
              startTime: true,
              endTime: true,
              lateGraceMinutes: true,
            },
          })
        : [];
    const shiftById = new Map(shifts.map((s) => [s.id, s]));

    const settings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId },
    });
    const defaultGrace = settings?.lateThreshold ?? DEFAULT_TIMESHEET_POLICY.lateGraceMinutes;
    const policy: TimesheetPolicy = {
      lateGraceMinutes: defaultGrace,
      roundingMinutes: settings?.timesheetRoundingMinutes ?? 0,
      minRestMinutes: settings?.minMinutesBetweenShifts ?? DEFAULT_TIMESHEET_POLICY.minRestMinutes,
      overtimeAlertThresholdMinutes:
        settings?.overtimeAlertThresholdMinutes ??
        DEFAULT_TIMESHEET_POLICY.overtimeAlertThresholdMinutes,
      nightStart: settings?.nightStart ?? DEFAULT_TIMESHEET_POLICY.nightStart,
      nightEnd: settings?.nightEnd ?? DEFAULT_TIMESHEET_POLICY.nightEnd,
    };

    const events = await this.prisma.timeGateAttendanceEvent.findMany({
      where: {
        companyId,
        employeeId: { in: employeeIds },
        occurredAt: { gte: eventFetchStart, lte: eventFetchEnd },
      },
      select: {
        employeeId: true,
        type: true,
        status: true,
        occurredAt: true,
      },
      orderBy: { occurredAt: 'asc' },
    });

    const windowsCache = new Map<string, ResolvedPunchWindows | null>();
    const resolveWindows = async (employeeId: string, dateKey: string) => {
      const cacheKey = `${employeeId}:${dateKey}`;
      if (windowsCache.has(cacheKey)) return windowsCache.get(cacheKey) ?? null;
      const windows = await this.punchWindows.resolveForEmployee(
        employeeId,
        new Date(`${dateKey}T00:00:00.000Z`),
      );
      windowsCache.set(cacheKey, windows);
      return windows;
    };

    const eventsByEmployeeDay = new Map<string, DayEvent[]>();
    for (const event of events) {
      if (!event.employeeId) continue;
      const timeZone = timeZoneByEmployee.get(event.employeeId)!;
      const todayKey = dateKeyInTimeZone(event.occurredAt, timeZone);
      const yesterdayKey = dateKeyAddDays(todayKey, -1);
      const atMin = dateToMinutesInTimeZone(event.occurredAt, timeZone);
      const yesterdayWindows = await resolveWindows(event.employeeId, yesterdayKey);
      const workDateKey = resolvePunchWorkDateKey(todayKey, atMin, yesterdayWindows);
      const dayIso = new Date(`${workDateKey}T00:00:00.000Z`).toISOString();
      const dayKey = `${event.employeeId}:${dayIso}`;
      const bucket = eventsByEmployeeDay.get(dayKey) ?? [];
      bucket.push({
        type: event.type,
        status: event.status,
        occurredAt: event.occurredAt,
      });
      eventsByEmployeeDay.set(dayKey, bucket);
    }

    let created = 0;
    let updated = 0;

    // Pause que le responsable a reconnue comme non prise : rien à déduire ces jours-là.
    const breakNotTaken = new Set(
      (
        await this.prisma.timeGatePunchClaim.findMany({
          where: {
            employeeId: { in: employeeIds },
            type: TimeGatePunchClaimType.BREAK_NOT_TAKEN,
            status: TimeGatePunchClaimStatus.APPROVED,
            workDate: { gte: from, lte: to },
          },
          select: { employeeId: true, workDate: true },
        })
      ).map((claim) => `${claim.employeeId}:${claim.workDate.toISOString()}`),
    );

    // Décisions déjà prises : un nouveau calcul ne doit pas les défaire.
    const decisionRange = { employeeId: { in: employeeIds } };
    const dayOf = (employeeId: string, day: Date) => `${employeeId}:${day.toISOString()}`;
    const [justifiedLates, overrides, reviewedClaims] = await Promise.all([
      this.prisma.timeGateLateRecord.findMany({
        where: { ...decisionRange, justified: true, recordDate: { gte: from, lte: to } },
        select: { employeeId: true, recordDate: true },
      }),
      this.prisma.timeGateTimesheetOverride.findMany({
        where: { timesheetDay: { ...decisionRange, workDate: { gte: from, lte: to } } },
        select: { createdAt: true, timesheetDay: { select: { employeeId: true, workDate: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.timeGatePunchClaim.findMany({
        where: {
          ...decisionRange,
          status: TimeGatePunchClaimStatus.APPROVED,
          workDate: { gte: from, lte: to },
        },
        select: { employeeId: true, workDate: true, reviewedAt: true },
      }),
    ]);
    const justifiedLate = new Set(justifiedLates.map((r) => dayOf(r.employeeId, r.recordDate)));
    const correctedByHand = new Map(
      overrides.map((o) => [
        dayOf(o.timesheetDay.employeeId, o.timesheetDay.workDate),
        o.createdAt,
      ]),
    );
    // Une réclamation approuvée après la correction la remplace.
    for (const claim of reviewedClaims) {
      const key = dayOf(claim.employeeId, claim.workDate);
      const correctedAt = correctedByHand.get(key);
      if (correctedAt && claim.reviewedAt && claim.reviewedAt > correctedAt) {
        correctedByHand.delete(key);
      }
    }
    let kept = 0;

    for (const employee of employees) {
      const timeZone = timeZoneByEmployee.get(employee.id)!;
      const todayStart = workDateUtcFromOccurredAt(now, timeZone);
      const shift = employee.defaultShiftId
        ? shiftById.get(employee.defaultShiftId)
        : undefined;
      const shiftWindow =
        shift?.startTime && shift?.endTime
          ? this.buildShiftWindow(shift.startTime, shift.endTime, shift.lateGraceMinutes)
          : null;

      for (const day of days) {
        const dayKey = dayOf(employee.id, day);
        if (correctedByHand.has(dayKey)) {
          kept += 1;
          continue;
        }
        const dayEvents = eventsByEmployeeDay.get(dayKey) ?? [];
        const workDateKey = day.toISOString().slice(0, 10);
        const prevDayKey = `${employee.id}:${new Date(`${dateKeyAddDays(workDateKey, -1)}T00:00:00.000Z`).toISOString()}`;
        const previousDayEvents = eventsByEmployeeDay.get(prevDayKey) ?? [];
        const punchWindows = await resolveWindows(employee.id, workDateKey);
        const resolvedShiftWindow = punchWindows
          ? this.shiftWindowFromPunchWindows(punchWindows, punchWindows.lateGraceMinutes)
          : shiftWindow;
        const shiftGrace = resolvedShiftWindow?.lateGraceMinutes ?? policy.lateGraceMinutes;
        const metrics = this.computeDayMetrics(
          day,
          dayEvents,
          resolvedShiftWindow,
          shiftGrace,
          todayStart,
          isEmployeeHoliday(holidayIndex, employee.id, day),
          punchWindows,
          policy,
          previousDayEvents,
          timeZone,
          breakNotTaken.has(dayKey),
        );

        const existing = await this.prisma.timeGateTimesheetDay.findUnique({
          where: {
            employeeId_workDate: {
              employeeId: employee.id,
              workDate: day,
            },
          },
        });

        // Départ oublié : la durée estimée à la clôture tient tant qu'aucun départ n'est enregistré.
        const flags = this.normalizeAnomalyFlags(existing?.anomalyFlags ?? null) ?? [];
        if (
          existing &&
          flags.includes('CHECKOUT_INFERRED') &&
          metrics.anomalyFlags?.flags.includes('UNCLOSED_CHECKIN')
        ) {
          metrics.workedMinutes = existing.workedMinutes;
          metrics.breakMinutes = existing.breakMinutes;
          metrics.status = TimeGateTimesheetDayStatus.REVIEW_REQUIRED;
          metrics.anomalyFlags = { flags: [...new Set([...metrics.anomalyFlags.flags, 'CHECKOUT_INFERRED'])] };
        }

        const metricsData = {
          workedMinutes: metrics.workedMinutes,
          breakMinutes: metrics.breakMinutes,
          lateMinutes: justifiedLate.has(dayKey) ? 0 : metrics.lateMinutes,
          overtimeMinutes: metrics.overtimeMinutes,
          nightMinutes: metrics.nightMinutes,
          status: metrics.status,
          ruleVersion: RULE_VERSION,
          anomalyFlags: metrics.anomalyFlags
            ? (metrics.anomalyFlags as Prisma.InputJsonValue)
            : Prisma.DbNull,
        };

        const sheetId = existing?.id ?? generateDocId('TSD');
        if (existing) {
          await this.prisma.timeGateTimesheetDay.update({
            where: { id: existing.id },
            data: metricsData,
          });
          updated += 1;
        } else {
          await this.prisma.timeGateTimesheetDay.create({
            data: {
              id: sheetId,
              companyId: employee.companyId!,
              employeeId: employee.id,
              workDate: day,
              ...metricsData,
            },
          });
          created += 1;
        }
        if (!justifiedLate.has(dayKey)) {
          await this.syncLateRecord({
            companyId: employee.companyId!,
            employeeId: employee.id,
            recordDate: day,
            timesheetDayId: sheetId,
            latenessMinutes: metrics.lateMinutes,
          });
        }

        const isPastDay = day < todayStart;
        if (
          isPastDay &&
          metrics.overtimeMinutes >= policy.overtimeAlertThresholdMinutes &&
          policy.overtimeAlertThresholdMinutes > 0
        ) {
          const employeeName =
            `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
            employee.employeeName;
          void this.notifications
            .notifyOvertimeThreshold({
              companyId: employee.companyId!,
              employeeId: employee.id,
              employeeName,
              branchId: employee.branchId ?? undefined,
              workDate: day,
              overtimeMinutes: metrics.overtimeMinutes,
              thresholdMinutes: policy.overtimeAlertThresholdMinutes,
            })
            .catch(() => undefined);
        }
        if (isPastDay && metrics.breakOverrunMinutes > 0) {
          const employeeName =
            `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
            employee.employeeName;
          void this.notifications
            .notifyBreakOverrun({
              companyId: employee.companyId!,
              employeeId: employee.id,
              employeeName,
              branchId: employee.branchId ?? undefined,
              workDate: day,
              overrunMinutes: metrics.breakOverrunMinutes,
            })
            .catch(() => undefined);
        }
      }
    }

    return {
      processed: days.length * employees.length,
      created,
      updated,
      /** Journées corrigées à la main, laissées telles quelles. */
      kept,
      employees: employees.length,
      days: days.length,
      ruleVersion: RULE_VERSION,
    };
  }

  /** Tient la liste des retards à justifier au même niveau que la feuille de temps. */
  private async syncLateRecord(late: {
    companyId: string;
    employeeId: string;
    recordDate: Date;
    timesheetDayId: string;
    latenessMinutes: number;
  }) {
    const { employeeId, recordDate, timesheetDayId, latenessMinutes } = late;
    if (latenessMinutes > 0) {
      await this.prisma.timeGateLateRecord.upsert({
        where: { employeeId_recordDate: { employeeId, recordDate } },
        create: {
          id: generateDocId('LATE'),
          ...late,
          recordAt: new Date(recordDate.getTime() + 9 * 3_600_000),
        },
        update: { latenessMinutes, timesheetDayId },
      });
      return;
    }
    // Retard disparu (arrivée corrigée) : on retire la ligne posée d'office, jamais une saisie ou un motif.
    await this.prisma.timeGateLateRecord.deleteMany({
      where: {
        employeeId,
        recordDate,
        justified: false,
        timesheetDayId: { not: null },
        reason: null,
        justificationFileUrl: null,
      },
    });
  }

  async override(id: string, dto: OverrideTimesheetDto, user: JwtUser) {
    const row = await this.prisma.timeGateTimesheetDay.findUnique({
      where: { id },
      include: {
        employee: {
          select: employeeSummarySelect,
        },
      },
    });
    if (!row) throw new NotFoundException('Feuille de temps introuvable');

    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);

    const previous = {
      workedMinutes: row.workedMinutes,
      lateMinutes: row.lateMinutes,
      breakMinutes: row.breakMinutes,
      overtimeMinutes: row.overtimeMinutes,
      status: row.status,
    };

    const [updated] = await this.prisma.$transaction([
      this.prisma.timeGateTimesheetDay.update({
        where: { id },
        data: {
          workedMinutes: dto.workedMinutes,
          lateMinutes: dto.lateMinutes,
          ...(dto.breakMinutes !== undefined ? { breakMinutes: dto.breakMinutes } : {}),
          ...(dto.overtimeMinutes !== undefined ? { overtimeMinutes: dto.overtimeMinutes } : {}),
          status: TimeGateTimesheetDayStatus.CLOSED,
        },
        include: {
          employee: {
            select: employeeSummarySelect,
          },
        },
      }),
      this.prisma.timeGateTimesheetOverride.create({
        data: {
          id: generateDocId('TSO'),
          timesheetDayId: id,
          companyId: row.companyId,
          managerUserId: user.sub,
          reason: dto.reason.trim(),
          meta: {
            previous,
            next: {
              workedMinutes: dto.workedMinutes,
              lateMinutes: dto.lateMinutes,
              ...(dto.breakMinutes !== undefined ? { breakMinutes: dto.breakMinutes } : {}),
              ...(dto.overtimeMinutes !== undefined ? { overtimeMinutes: dto.overtimeMinutes } : {}),
            },
          },
        },
      }),
    ]);

    if (dto.lateMinutes !== row.lateMinutes) {
      await this.syncLateRecord({
        companyId: row.companyId,
        employeeId: row.employeeId,
        recordDate: row.workDate,
        timesheetDayId: id,
        latenessMinutes: dto.lateMinutes,
      });
    }

    await this.auditTrail.record({
      userId: user.sub,
      companyId: row.companyId,
      action: 'TIMESHEET_DAY_OVERRIDE',
      entity: 'TimeGateTimesheetDay',
      entityId: id,
      reason: dto.reason.trim(),
      before: previous,
      after: {
        workedMinutes: dto.workedMinutes,
        lateMinutes: dto.lateMinutes,
        ...(dto.breakMinutes !== undefined ? { breakMinutes: dto.breakMinutes } : {}),
        ...(dto.overtimeMinutes !== undefined ? { overtimeMinutes: dto.overtimeMinutes } : {}),
        status: TimeGateTimesheetDayStatus.CLOSED,
      },
      extra: { anomalyKind: 'TIMESHEET_DAY' },
    });

    return this.toApiShape(updated);
  }

  async listOverrides(timesheetDayId: string, user: JwtUser) {
    const row = await this.prisma.timeGateTimesheetDay.findUnique({
      where: { id: timesheetDayId },
    });
    if (!row) throw new NotFoundException('Feuille de temps introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);

    const items = await this.prisma.timeGateTimesheetOverride.findMany({
      where: { timesheetDayId },
      orderBy: { createdAt: 'desc' },
      include: {
        managerUser: { select: { id: true, email: true } },
      },
    });

    return items.map((item) => ({
      id: item.id,
      timesheetDayId: item.timesheetDayId,
      companyId: item.companyId,
      managerUserId: item.managerUserId,
      manager: item.managerUser
        ? { id: item.managerUser.id, email: item.managerUser.email }
        : null,
      reason: item.reason,
      meta: item.meta,
      createdAt: item.createdAt.toISOString(),
    }));
  }

  private computeDayMetrics(
    day: Date,
    events: DayEvent[],
    shift: ShiftWindow | null,
    defaultGrace: number,
    todayStart: Date,
    isHoliday: boolean,
    punchWindows: ResolvedPunchWindows | null,
    policy: TimesheetPolicy,
    previousDayEvents: DayEvent[] = [],
    timeZone: string = resolveOrgTimeZone(null),
    breakNotTaken = false,
  ) {
    const hasReview = events.some(
      (e) => e.status === TimeGateAttendanceEventStatus.REVIEW_REQUIRED,
    );
    const accepted = events.filter(
      (e) => e.status === TimeGateAttendanceEventStatus.ACCEPTED,
    );

    const grossWorkedMinutes = this.sumPairedMinutes(
      accepted,
      TimeGateAttendanceEventType.CHECK_IN,
      TimeGateAttendanceEventType.CHECK_OUT,
    );
    const breakResult = breakNotTaken
      ? { breakMinutes: 0, breakSurplusMinutes: 0 }
      : computeBreakDeduction(events, punchWindows, timeZone);
    const breakMinutes = breakResult.breakMinutes;
    const nightMinutes = computeNightMinutes({
      periods: this.pairPeriods(
        accepted,
        TimeGateAttendanceEventType.CHECK_IN,
        TimeGateAttendanceEventType.CHECK_OUT,
      ),
      breakStartMin: punchWindows?.breakStartMin ?? null,
      breakMinutes,
      timeZone,
      nightStart: policy.nightStart,
      nightEnd: policy.nightEnd,
    });
    let workedMinutes = Math.max(0, grossWorkedMinutes - breakMinutes);
    workedMinutes = roundMinutesToStep(workedMinutes, policy.roundingMinutes);

    const anomalies: string[] = [];
    if (breakResult.breakSurplusMinutes > 0) {
      anomalies.push('BREAK_OVERRUN');
    }
    if (policy.minRestMinutes > 0) {
      const prevAccepted = previousDayEvents.filter(
        (e) => e.status === TimeGateAttendanceEventStatus.ACCEPTED,
      );
      const prevCheckOut = [...prevAccepted]
        .reverse()
        .find((e) => e.type === TimeGateAttendanceEventType.CHECK_OUT);
      const todayCheckIn = accepted.find((e) => e.type === TimeGateAttendanceEventType.CHECK_IN);
      if (prevCheckOut && todayCheckIn) {
        const restMinutes = this.diffMinutes(prevCheckOut.occurredAt, todayCheckIn.occurredAt);
        if (restMinutes < policy.minRestMinutes) {
          anomalies.push('INSUFFICIENT_REST');
        }
      }
    }
    if (this.hasUnclosedPair(accepted, TimeGateAttendanceEventType.CHECK_IN, TimeGateAttendanceEventType.CHECK_OUT)) {
      anomalies.push('UNCLOSED_CHECKIN');
    }
    if (this.hasUnclosedPair(accepted, TimeGateAttendanceEventType.BREAK_START, TimeGateAttendanceEventType.BREAK_END)) {
      anomalies.push('UNCLOSED_BREAK');
    }

    let lateMinutes = 0;
    let overtimeMinutes = 0;
    const firstCheckIn = accepted.find((e) => e.type === TimeGateAttendanceEventType.CHECK_IN);
    if (firstCheckIn) {
      const grace = shift?.lateGraceMinutes ?? defaultGrace;
      if (punchWindows) {
        const checkInMin = dateToMinutesInTimeZone(firstCheckIn.occurredAt, timeZone);
        const sinceStart = minutesSinceOrigin(checkInMin, punchWindows.shiftStartMin);
        // La tolérance décide s'il y a retard ; elle n'en retire rien.
        if (sinceStart > grace && sinceStart < shiftDurationMinutes(punchWindows.shiftStartMin, punchWindows.shiftEndMin)) {
          lateMinutes = roundMinutesToStep(sinceStart, policy.roundingMinutes);
        }
      }
    }

    if (shift && workedMinutes > 0) {
      const authorizedBreak = punchWindows?.breakDurationMinutes ?? 0;
      const expectedNet = Math.max(0, shift.scheduledMinutes - authorizedBreak);
      overtimeMinutes = roundMinutesToStep(
        Math.max(0, workedMinutes - expectedNet),
        policy.roundingMinutes,
      );
      if (overtimeMinutes >= policy.overtimeAlertThresholdMinutes && policy.overtimeAlertThresholdMinutes > 0) {
        anomalies.push('OVERTIME_THRESHOLD');
      }
    }

    const isPastDay = day < todayStart;
    let status: TimeGateTimesheetDayStatus;
    if (hasReview) {
      status = TimeGateTimesheetDayStatus.REVIEW_REQUIRED;
    } else if (isHoliday && workedMinutes === 0) {
      status = isPastDay
        ? TimeGateTimesheetDayStatus.CLOSED
        : TimeGateTimesheetDayStatus.OPEN;
      if (!anomalies.includes('HOLIDAY')) {
        anomalies.push('HOLIDAY');
      }
    } else if (!isPastDay) {
      status = TimeGateTimesheetDayStatus.OPEN;
    } else if (anomalies.length > 0 || workedMinutes === 0) {
      status = TimeGateTimesheetDayStatus.OPEN;
    } else {
      status = TimeGateTimesheetDayStatus.CLOSED;
    }

    return {
      workedMinutes: Math.max(0, workedMinutes),
      breakMinutes,
      breakOverrunMinutes: breakResult.breakSurplusMinutes,
      lateMinutes,
      overtimeMinutes,
      nightMinutes,
      status,
      anomalyFlags: anomalies.length ? { flags: anomalies } : null,
    };
  }

  private pairPeriods(
    events: DayEvent[],
    startType: TimeGateAttendanceEventType,
    endType: TimeGateAttendanceEventType,
  ): { start: Date; end: Date }[] {
    const periods: { start: Date; end: Date }[] = [];
    let openAt: Date | null = null;
    for (const event of events) {
      if (event.type === startType) {
        openAt = event.occurredAt;
      } else if (event.type === endType && openAt) {
        periods.push({ start: openAt, end: event.occurredAt });
        openAt = null;
      }
    }
    return periods;
  }

  private sumPairedMinutes(
    events: DayEvent[],
    startType: TimeGateAttendanceEventType,
    endType: TimeGateAttendanceEventType,
  ): number {
    return this.pairPeriods(events, startType, endType).reduce(
      (total, { start, end }) => total + this.diffMinutes(start, end),
      0,
    );
  }

  private hasUnclosedPair(
    events: DayEvent[],
    startType: TimeGateAttendanceEventType,
    endType: TimeGateAttendanceEventType,
  ): boolean {
    let open = false;
    for (const event of events) {
      if (event.type === startType) open = true;
      if (event.type === endType) open = false;
    }
    return open;
  }

  private buildShiftWindow(
    startTime: Date,
    endTime: Date,
    lateGraceMinutes: number,
  ): ShiftWindow {
    const scheduledMinutes = this.diffMinutes(
      new Date(Date.UTC(1970, 0, 1, startTime.getUTCHours(), startTime.getUTCMinutes())),
      new Date(Date.UTC(1970, 0, 1, endTime.getUTCHours(), endTime.getUTCMinutes())),
    );
    return { startTime, endTime, lateGraceMinutes, scheduledMinutes };
  }

  /** Prefer assignment/punch windows over employee default shift (overnight-safe). */
  private shiftWindowFromPunchWindows(
    punch: ResolvedPunchWindows,
    lateGraceMinutes: number,
  ): ShiftWindow {
    const startTime = new Date(
      Date.UTC(
        1970,
        0,
        1,
        Math.floor(punch.shiftStartMin / 60),
        punch.shiftStartMin % 60,
      ),
    );
    const endTime = new Date(
      Date.UTC(1970, 0, 1, Math.floor(punch.shiftEndMin / 60), punch.shiftEndMin % 60),
    );
    return {
      startTime,
      endTime,
      lateGraceMinutes,
      scheduledMinutes: shiftDurationMinutes(punch.shiftStartMin, punch.shiftEndMin),
    };
  }

  private diffMinutes(start: Date, end: Date): number {
    let ms = end.getTime() - start.getTime();
    // Overnight shift stored as same-day clock times (end ≤ start) → add 24h.
    if (ms <= 0) ms += 24 * 60 * 60_000;
    return Math.round(ms / 60_000);
  }

  private resolveCompanyFilter(user?: JwtUser): string | undefined {
    if (!user) return undefined;
    if (user.role === PLATFORM_ADMIN) return undefined;
    return user.companyId ?? undefined;
  }

  private assertCompanyAccess(user: JwtUser, companyId: string) {
    if (user.role === PLATFORM_ADMIN) return;
    if (!user.companyId || user.companyId !== companyId) {
      throw new ForbiddenException('Accès refusé pour cette organisation');
    }
  }

  private toDateOnly(value: string | Date): Date {
    const d = value instanceof Date ? value : new Date(value);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  private startOfUtcDay(value: Date): Date {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }

  private endOfUtcDay(value: Date): Date {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), 23, 59, 59, 999),
    );
  }

  private enumerateDates(from: Date, to: Date): Date[] {
    const days: Date[] = [];
    const cursor = this.startOfUtcDay(from);
    const end = this.startOfUtcDay(to);
    while (cursor <= end) {
      days.push(new Date(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return days;
  }

  private toApiShape(
    row: Prisma.TimeGateTimesheetDayGetPayload<{
      include: {
        employee: {
          select: { id: true; firstName: true; lastName: true; employeeName: true; faceEnrollmentPhoto: true };
        };
      };
    }>,
  ) {
    return {
      id: row.id,
      companyId: row.companyId,
      employeeId: row.employeeId,
      date: row.workDate.toISOString(),
      workedMinutes: row.workedMinutes,
      breakMinutes: row.breakMinutes,
      lateMinutes: row.lateMinutes,
      overtimeMinutes: row.overtimeMinutes,
      status: row.status,
      ruleVersion: row.ruleVersion,
      anomalyFlags: this.normalizeAnomalyFlags(row.anomalyFlags),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      employee: toEmployeeSummary(row.employee) ?? undefined,
    };
  }

  private normalizeAnomalyFlags(value: Prisma.JsonValue | null): string[] | null {
    if (!value) return null;
    if (Array.isArray(value)) {
      const flags = value.map(String).filter(Boolean);
      return flags.length ? flags : null;
    }
    if (typeof value === 'object' && value !== null && 'flags' in value) {
      const raw = (value as { flags?: unknown }).flags;
      if (Array.isArray(raw)) {
        const flags = raw.map(String).filter(Boolean);
        return flags.length ? flags : null;
      }
    }
    return null;
  }
}
