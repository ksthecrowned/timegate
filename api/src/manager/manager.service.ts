import { BadRequestException, Injectable } from '@nestjs/common';
import { pickAssignment } from '../common/utils/assignment-precedence.util';
import {
  EmployeeStatus,
  LeaveApplicationStatus,
  Prisma,
  TimeGateAttendanceEventStatus,
  TimeGateAttendanceEventType,
  TimeGatePunchClaimStatus,
  TimeGatePunchClaimType,
  TimeGateShiftSwapStatus,
  TimeGateTimesheetDayStatus,
  TimeGateUserRole,
} from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { AttendanceService } from '../attendance/attendance.service';
import { PunchWindowService } from '../attendance/punch-window.service';
import { ReviewAttendanceEventDto } from '../attendance/dto/review-attendance-event.dto';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { isEmployeeHoliday } from '../common/utils/holiday-calendar.util';
import { expiredLeaveWhere, pendingLeaveWhere } from '../common/utils/pending-leave.util';
import { toEmployeeSummary } from '../common/utils/employee-summary.util';
import {
  dateKeyInTimeZone,
  dateToMinutesInTimeZone,
  dayBoundsForDateKeyInTimeZone,
  isOvernightShift,
  resolveOrgTimeZone,
} from '../common/utils/punch-time.util';
import { HolidayCalendarService } from '../holidays/holiday-calendar.service';
import { WorkCalendarService } from '../holidays/work-calendar.service';
import { employeeTimeZone, employeeTimeZoneSelect } from '../common/utils/employee-time-zone.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  ManagerInboxQueryDto,
  ManagerInboxType,
  ManagerTeamTodayQueryDto,
} from './dto/manager-query.dto';
import { claimTypeLabel } from '../common/utils/labels.util';
import { ManagerScopeService } from './manager-scope.service';

export type TeamMemberStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'LATE'
  | 'ON_BREAK'
  | 'ON_LEAVE'
  | 'REVIEW_REQUIRED'
  | 'OFF'
  | 'EXPECTED';

type DayEvent = {
  type: TimeGateAttendanceEventType;
  status: TimeGateAttendanceEventStatus;
  occurredAt: Date;
};

function toDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function employeeDisplayName(employee: {
  firstName: string | null;
  lastName: string | null;
  employeeName: string | null;
}): string {
  const name = `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim();
  return name || employee.employeeName || 'Employé';
}

function parseAnomalyFlags(value: Prisma.JsonValue | null): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === 'object' && value !== null && 'flags' in value) {
    const raw = (value as { flags?: unknown }).flags;
    if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  }
  return [];
}

function isOnBreak(events: DayEvent[]): boolean {
  const accepted = events
    .filter((e) => e.status === TimeGateAttendanceEventStatus.ACCEPTED)
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  let onBreak = false;
  for (const event of accepted) {
    if (event.type === TimeGateAttendanceEventType.BREAK_START) onBreak = true;
    if (event.type === TimeGateAttendanceEventType.BREAK_END) onBreak = false;
  }
  return onBreak;
}

function hasCheckIn(events: DayEvent[]): boolean {
  return events.some(
    (e) =>
      e.type === TimeGateAttendanceEventType.CHECK_IN &&
      (e.status === TimeGateAttendanceEventStatus.ACCEPTED ||
        e.status === TimeGateAttendanceEventStatus.REVIEW_REQUIRED),
  );
}

@Injectable()
export class ManagerService {
  constructor(
    private prisma: PrismaService,
    private holidayCalendar: HolidayCalendarService,
    private attendance: AttendanceService,
    private punchWindows: PunchWindowService,
    private managerScope: ManagerScopeService,
    private workCalendar: WorkCalendarService,
  ) {}

  async teamToday(query: ManagerTeamTodayQueryDto, user: JwtUser) {
    const companyId = this.requireCompanyId(user);
    const scope = await this.managerScope.resolve(user);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { timeZone: true },
    });
    const companyTimeZone = resolveOrgTimeZone(company?.timeZone);
    const now = new Date();
    const todayIso = dateKeyInTimeZone(now, companyTimeZone);
    const workDateIso = query.date ?? todayIso;
    const workDate = toDateOnly(workDateIso);
    const branchId = query.resolvedBranchId();

    const scopeEmployee = this.managerScope.employeeWhere(scope);

    const employees = await this.prisma.employee.findMany({
      where: {
        companyId,
        status: EmployeeStatus.ACTIVE,
        ...(branchId ? { branchId } : {}),
        ...(scopeEmployee ?? {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeName: true,
        branchId: true,
        homeLocationId: true,
        holidayListId: true,
        branch: {
          select: { id: true, branchName: true, ...employeeTimeZoneSelect.branch.select },
        },
        department: { select: { id: true, departmentName: true } },
        homeLocation: employeeTimeZoneSelect.homeLocation,
        company: employeeTimeZoneSelect.company,
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });

    // La même journée ne commence pas au même instant sur tous les sites.
    const clockByZone = new Map(
      [...new Set(employees.map((e) => employeeTimeZone(e)))].map((timeZone) => [
        timeZone,
        {
          ...dayBoundsForDateKeyInTimeZone(workDateIso, timeZone),
          today: dateKeyInTimeZone(now, timeZone),
          nowMin: dateToMinutesInTimeZone(now, timeZone),
        },
      ]),
    );

    const employeeIds = employees.map((e) => e.id);
    const holidayIndex = await this.holidayCalendar.buildIndexForEmployees(
      employees.map((e) => ({
        id: e.id,
        companyId,
        holidayListId: e.holidayListId,
      })),
      workDate,
      workDate,
    );

    const [leaves, events, timesheets] = await Promise.all([
      this.prisma.leaveApplication.findMany({
        where: {
          companyId,
          employeeId: { in: employeeIds },
          status: LeaveApplicationStatus.APPROVED,
          fromDate: { lte: workDate },
          toDate: { gte: workDate },
        },
        select: { employeeId: true },
      }),
      this.prisma.timeGateAttendanceEvent.findMany({
        where: {
          companyId,
          employeeId: { in: employeeIds },
          // Couvre tous les fuseaux ; chacun est ensuite ramené à sa journée locale.
          occurredAt: {
            gte: new Date(workDate.getTime() - 86_400_000),
            lte: new Date(workDate.getTime() + 2 * 86_400_000),
          },
        },
        select: {
          employeeId: true,
          type: true,
          status: true,
          occurredAt: true,
        },
        orderBy: { occurredAt: 'asc' },
      }),
      this.prisma.timeGateTimesheetDay.findMany({
        where: {
          companyId,
          employeeId: { in: employeeIds },
          workDate,
        },
        select: {
          employeeId: true,
          status: true,
          lateMinutes: true,
          workedMinutes: true,
          workDate: true,
          updatedAt: true,
          anomalyFlags: true,
        },
      }),
    ]);

    const leaveIds = leaves.map((l) => l.employeeId);
    // Un jour de repos pendant un congé reste un jour de repos.
    const isDayOff = await this.workCalendar.dayOffChecker(leaveIds, workDate, workDate);
    const onLeaveIds = new Set(leaveIds.filter((id) => !isDayOff(id, workDate)));
    const eventsByEmployee = new Map<string, DayEvent[]>();
    for (const event of events) {
      if (!event.employeeId) continue;
      const bucket = eventsByEmployee.get(event.employeeId) ?? [];
      bucket.push({
        type: event.type,
        status: event.status,
        occurredAt: event.occurredAt,
      });
      eventsByEmployee.set(event.employeeId, bucket);
    }

    const timesheetByEmployee = new Map(timesheets.map((t) => [t.employeeId, t]));

    const summary = {
      total: employees.length,
      present: 0,
      absent: 0,
      late: 0,
      onBreak: 0,
      onLeave: 0,
      reviewRequired: 0,
      off: 0,
      expected: 0,
    };

    const members = await Promise.all(
      employees.map(async (employee) => {
      const timeZone = employeeTimeZone(employee);
      const clock = clockByZone.get(timeZone)!;
      const isFuture = workDateIso > clock.today;
      const isToday = workDateIso === clock.today;
      const employeeEvents = (eventsByEmployee.get(employee.id) ?? []).filter(
        (e) => e.occurredAt >= clock.start && e.occurredAt <= clock.end,
      );
      const timesheet = timesheetByEmployee.get(employee.id);
      const pendingReviewEvents = employeeEvents.filter(
        (e) => e.status === TimeGateAttendanceEventStatus.REVIEW_REQUIRED,
      ).length;
      const timesheetReview =
        timesheet?.status === TimeGateTimesheetDayStatus.REVIEW_REQUIRED;
      const scheduled = await this.punchWindows.resolveForEmployee(employee.id, workDate);

      let status: TeamMemberStatus;
      if (onLeaveIds.has(employee.id)) {
        status = 'ON_LEAVE';
      } else if (isEmployeeHoliday(holidayIndex, employee.id, workDate) || !scheduled) {
        status = 'OFF';
      } else if (pendingReviewEvents > 0 || timesheetReview) {
        status = 'REVIEW_REQUIRED';
      } else if (isOnBreak(employeeEvents)) {
        status = 'ON_BREAK';
      } else if (hasCheckIn(employeeEvents)) {
        // Arrival lateness stays on lateMinutes chip — do not sticky-badge LATE all day.
        status = 'PRESENT';
      } else if (isFuture) {
        // Future workday: not yet worked — never mark as absent
        status = 'EXPECTED';
      } else if (
        isToday &&
        scheduled &&
        clock.nowMin < scheduled.shiftStartMin
      ) {
        // Today, shift has not started yet — expected, not absent
        status = 'EXPECTED';
      } else if (isToday && scheduled) {
        if (isOvernightShift(scheduled.shiftStartMin, scheduled.shiftEndMin)) {
          // Start calendar day after shift start (evening): stay LATE until midnight.
          // Morning after end is a different calendar day / "before tonight's start" → EXPECTED above.
          status = 'LATE';
        } else {
          const absentAfterMin =
            scheduled.breakStartMin != null &&
            scheduled.breakStartMin > scheduled.shiftStartMin
              ? scheduled.breakStartMin
              : scheduled.shiftEndMin;
          if (clock.nowMin < absentAfterMin) {
            status = 'LATE';
          } else {
            status = 'ABSENT';
          }
        }
      } else {
        status = 'ABSENT';
      }

      summary[
        {
          ON_LEAVE: 'onLeave',
          OFF: 'off',
          REVIEW_REQUIRED: 'reviewRequired',
          ON_BREAK: 'onBreak',
          LATE: 'late',
          PRESENT: 'present',
          ABSENT: 'absent',
          EXPECTED: 'expected',
        }[status] as keyof typeof summary
      ] += 1;

      const lastEvent = employeeEvents.at(-1);

      return {
        employeeId: employee.id,
        employeeName: employeeDisplayName(employee),
        employee: toEmployeeSummary(employee),
        homeLocationId: employee.homeLocationId ?? null,
        branch: employee.branch
          ? { id: employee.branch.id, name: employee.branch.branchName }
          : null,
        department: employee.department?.departmentName ?? null,
        status,
        lateMinutes: timesheet?.lateMinutes ?? 0,
        workedMinutes: timesheet?.workedMinutes ?? 0,
        pendingReviewEvents,
        lastEventAt: lastEvent?.occurredAt.toISOString() ?? null,
        lastEventType: lastEvent?.type ?? null,
        timeZone,
      };
    }),
    );

    return {
      date: workDateIso,
      branchId: branchId ?? null,
      scope: {
        scoped: scope.scoped,
        locationIds: scope.locationIds,
      },
      summary,
      members,
    };
  }

  /**
   * Centre de contrôle : présence du jour + répartition par lieu + file anomalies.
   * Réutilise teamToday (pas un vanity dashboard).
   */
  async controlCenter(user: JwtUser) {
    const companyId = this.requireCompanyId(user);
    const scope = await this.managerScope.resolve(user);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { timeZone: true },
    });
    const companyTimeZone = resolveOrgTimeZone(company?.timeZone);
    const now = new Date();
    const todayIso = dateKeyInTimeZone(now, companyTimeZone);
    const workDate = toDateOnly(todayIso);

    const team = await this.teamToday(new ManagerTeamTodayQueryDto(), user);
    const scopeEmployee = this.managerScope.employeeWhere(scope);
    const locationWhere =
      scope.scoped && scope.locationIds
        ? { companyId, isActive: true, id: { in: scope.locationIds } }
        : { companyId, isActive: true };

    const [locations, assignments, openEvents, openClaims, openTimesheets] =
      await Promise.all([
        this.prisma.timeGateLocation.findMany({
          where: locationWhere,
          select: {
            id: true,
            name: true,
            type: true,
            clientLabel: true,
            branchId: true,
            timeZone: true,
            branch: { select: { timeZone: true } },
          },
          orderBy: { name: 'asc' },
        }),
        this.prisma.shiftAssignment.findMany({
          where: {
            companyId,
            employeeId: { in: team.members.map((m) => m.employeeId) },
            OR: [
              { startDate: null, endDate: null },
              { startDate: null, endDate: { gte: workDate } },
              { endDate: null, startDate: { lte: workDate } },
              { startDate: { lte: workDate }, endDate: { gte: workDate } },
            ],
          },
          select: {
            employeeId: true,
            id: true,
            locationId: true,
            startDate: true,
            endDate: true,
            createdAt: true,
          },
        }),
        this.prisma.timeGateAttendanceEvent.count({
          where: {
            companyId,
            status: TimeGateAttendanceEventStatus.REVIEW_REQUIRED,
            ...(scopeEmployee ? { employee: scopeEmployee } : {}),
          },
        }),
        this.prisma.timeGatePunchClaim.count({
          where: {
            companyId,
            status: TimeGatePunchClaimStatus.OPEN,
            ...(scopeEmployee ? { employee: scopeEmployee } : {}),
          },
        }),
        this.prisma.timeGateTimesheetDay.count({
          where: {
            companyId,
            status: TimeGateTimesheetDayStatus.REVIEW_REQUIRED,
            ...(scopeEmployee ? { employee: scopeEmployee } : {}),
          },
        }),
      ]);

    const locationByEmployee = new Map<string, string | null>();
    for (const employeeId of new Set(assignments.map((row) => row.employeeId))) {
      const own = assignments.filter((row) => row.employeeId === employeeId);
      locationByEmployee.set(employeeId, pickAssignment(own, workDate)?.locationId ?? null);
    }

    const locationStats = new Map<
      string | null,
      {
        locationId: string | null;
        name: string;
        type: string | null;
        clientLabel: string | null;
        timeZone: string;
        present: number;
        onBreak: number;
        late: number;
        absent: number;
        reviewRequired: number;
        expected: number;
        other: number;
        total: number;
      }
    >();

    const ensureBucket = (locationId: string | null) => {
      const existing = locationStats.get(locationId);
      if (existing) return existing;
      const loc = locationId
        ? locations.find((l) => l.id === locationId)
        : null;
      const bucket = {
        locationId,
        name: loc?.name ?? 'Sans site',
        type: loc?.type ?? null,
        clientLabel: loc?.clientLabel ?? null,
        timeZone: employeeTimeZone({ homeLocation: loc, company }),
        present: 0,
        onBreak: 0,
        late: 0,
        absent: 0,
        reviewRequired: 0,
        expected: 0,
        other: 0,
        total: 0,
      };
      locationStats.set(locationId, bucket);
      return bucket;
    };

    // Lieu du jour : affectation, sinon lieu habituel, sinon la branche de l'employé.
    // Un lieu archivé ne compte pas : on passe au suivant.
    const activeIds = new Set(locations.map((l) => l.id));
    const locationByBranch = new Map(
      locations.filter((l) => l.branchId).map((l) => [l.branchId as string, l.id]),
    );
    const locationOf = (member: (typeof team.members)[number]): string | null =>
      [
        locationByEmployee.get(member.employeeId),
        member.homeLocationId,
        member.branch ? locationByBranch.get(member.branch.id) : null,
      ].find((id): id is string => Boolean(id) && activeIds.has(id as string)) ?? null;

    for (const loc of locations) {
      ensureBucket(loc.id);
    }
    ensureBucket(null);

    for (const member of team.members) {
      const locationId = locationOf(member);
      const bucket = ensureBucket(locationId);
      bucket.total += 1;
      switch (member.status) {
        case 'PRESENT':
          bucket.present += 1;
          break;
        case 'ON_BREAK':
          bucket.onBreak += 1;
          break;
        case 'LATE':
          bucket.late += 1;
          break;
        case 'ABSENT':
          bucket.absent += 1;
          break;
        case 'REVIEW_REQUIRED':
          bucket.reviewRequired += 1;
          break;
        case 'EXPECTED':
          bucket.expected += 1;
          break;
        default:
          bucket.other += 1;
          break;
      }
    }

    const sites = [...locationStats.values()]
      .filter((s) => s.total > 0 || s.locationId !== null)
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'fr'));

    const anomalyOpen =
      openEvents + openClaims + openTimesheets;

    const attentionMembers = team.members
      .filter(
        (m) =>
          m.status === 'ABSENT' ||
          m.status === 'LATE' ||
          m.status === 'REVIEW_REQUIRED',
      )
      .slice(0, 20)
      .map((m) => ({
        employeeId: m.employeeId,
        employeeName: m.employeeName,
        status: m.status,
        locationId: locationOf(m),
        pendingReviewEvents: m.pendingReviewEvents,
        lastEventAt: m.lastEventAt,
      }));

    return {
      date: todayIso,
      asOf: now.toISOString(),
      scope: {
        scoped: scope.scoped,
        locationIds: scope.locationIds,
      },
      presence: team.summary,
      sites,
      anomalies: {
        open: anomalyOpen,
        attendanceEvents: openEvents,
        punchClaims: openClaims,
        timesheetDays: openTimesheets,
      },
      attention: attentionMembers,
      links: {
        team: '/',
        inbox: '/manager/inbox',
        anomalies: '/manager/inbox',
      },
    };
  }

  async inbox(query: ManagerInboxQueryDto, user: JwtUser) {
    const companyId = this.requireCompanyId(user);
    const scope = await this.managerScope.resolve(user);
    const branchId = query.resolvedBranchId();
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(Math.max(1, query.limit ?? 20), 100);
    const typeFilter = query.type as ManagerInboxType | undefined;

    const scopeEmployee = this.managerScope.employeeWhere(scope);
    const employeeFilter: Prisma.EmployeeWhereInput | undefined =
      branchId || scopeEmployee
        ? {
            ...(branchId ? { branchId } : {}),
            ...(scopeEmployee ?? {}),
          }
        : undefined;

    const employeeSelect = {
      id: true,
      firstName: true,
      lastName: true,
      employeeName: true,
      faceEnrollmentPhoto: true,
    } as const;

    const eventWhere = {
      companyId,
      status: TimeGateAttendanceEventStatus.REVIEW_REQUIRED,
      ...(employeeFilter ? { employee: employeeFilter } : {}),
    };
    const timesheetWhere = {
      companyId,
      status: TimeGateTimesheetDayStatus.REVIEW_REQUIRED,
      ...(employeeFilter ? { employee: employeeFilter } : {}),
    };
    const leaveFields = this.prisma.leaveApplication.fields;
    const leaveScope = { companyId, ...(employeeFilter ? { employee: employeeFilter } : {}) };
    const leaveWhere = { ...leaveScope, ...pendingLeaveWhere(leaveFields) };
    const swapWhere = {
      companyId,
      status: TimeGateShiftSwapStatus.PENDING,
      // Sans l'accord du collègue, le responsable n'a encore rien à décider.
      targetAcceptedAt: { not: null },
      ...(employeeFilter ? { requester: employeeFilter } : {}),
    };
    const claimWhere = {
      companyId,
      status: TimeGatePunchClaimStatus.OPEN,
      ...(employeeFilter ? { employee: employeeFilter } : {}),
    };

    const [eventCount, timesheetCount, leaveCount, swapCount, claimCount, expiredLeaveCount] =
      await Promise.all([
        this.prisma.timeGateAttendanceEvent.count({ where: eventWhere }),
        this.prisma.timeGateTimesheetDay.count({ where: timesheetWhere }),
        this.prisma.leaveApplication.count({ where: leaveWhere }),
        this.prisma.timeGateShiftSwapRequest.count({ where: swapWhere }),
        this.prisma.timeGatePunchClaim.count({ where: claimWhere }),
        this.prisma.leaveApplication.count({ where: { ...leaveScope, ...expiredLeaveWhere(leaveFields) } }),
      ]);

    const counts = {
      attendanceEvents: eventCount,
      timesheetDays: timesheetCount,
      leaves: leaveCount,
      shiftSwaps: swapCount,
      punchClaims: claimCount,
      /** Sans réponse et période terminée : signalées, mais hors du total à traiter. */
      expiredLeaves: expiredLeaveCount,
      total: eventCount + timesheetCount + leaveCount + swapCount + claimCount,
    };

    const totalForType: Record<ManagerInboxType, number> = {
      ATTENDANCE_EVENT: eventCount,
      TIMESHEET_DAY: timesheetCount,
      LEAVE: leaveCount,
      SHIFT_SWAP: swapCount,
      PUNCH_CLAIM: claimCount,
    };
    const total = typeFilter ? totalForType[typeFilter] : counts.total;
    const totalPages = Math.ceil(total / limit) || 0;
    const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);
    const skip = (safePage - 1) * limit;

    /** Onglet typé = skip/take SQL. Onglet Tout = fenêtre fusionnée plafonnée. */
    const allWindowTake = Math.min(safePage * limit, 500);
    const typed = (t: ManagerInboxType) => typeFilter === t;
    const want = (t: ManagerInboxType) => !typeFilter || typed(t);
    const takeFor = (t: ManagerInboxType) => (typed(t) ? limit : allWindowTake);
    const skipFor = (t: ManagerInboxType) => (typed(t) ? skip : 0);

    const [
      pendingEvents,
      pendingTimesheets,
      pendingLeaves,
      pendingSwaps,
      pendingClaims,
    ] = await Promise.all([
      want('ATTENDANCE_EVENT')
        ? this.prisma.timeGateAttendanceEvent.findMany({
            where: eventWhere,
            orderBy: { occurredAt: 'desc' },
            skip: skipFor('ATTENDANCE_EVENT'),
            take: takeFor('ATTENDANCE_EVENT'),
            include: { employee: { select: employeeSelect } },
          })
        : Promise.resolve([]),
      want('TIMESHEET_DAY')
        ? this.prisma.timeGateTimesheetDay.findMany({
            where: timesheetWhere,
            orderBy: { workDate: 'desc' },
            skip: skipFor('TIMESHEET_DAY'),
            take: takeFor('TIMESHEET_DAY'),
            include: { employee: { select: employeeSelect } },
          })
        : Promise.resolve([]),
      want('LEAVE')
        ? this.prisma.leaveApplication.findMany({
            where: leaveWhere,
            // Dans l'onglet Congés, le départ le plus proche d'abord.
            orderBy: typed('LEAVE') ? [{ fromDate: 'asc' }, { createdAt: 'asc' }] : { createdAt: 'desc' },
            skip: skipFor('LEAVE'),
            take: takeFor('LEAVE'),
            include: {
              employee: { select: employeeSelect },
              leaveType: { select: { id: true, leaveTypeName: true } },
            },
          })
        : Promise.resolve([]),
      want('SHIFT_SWAP')
        ? this.prisma.timeGateShiftSwapRequest.findMany({
            where: swapWhere,
            orderBy: { createdAt: 'desc' },
            skip: skipFor('SHIFT_SWAP'),
            take: takeFor('SHIFT_SWAP'),
            include: {
              requester: { select: employeeSelect },
              target: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  employeeName: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      want('PUNCH_CLAIM')
        ? this.prisma.timeGatePunchClaim.findMany({
            where: claimWhere,
            orderBy: { createdAt: 'desc' },
            skip: skipFor('PUNCH_CLAIM'),
            take: takeFor('PUNCH_CLAIM'),
            include: { employee: { select: employeeSelect } },
          })
        : Promise.resolve([]),
    ]);

    let items = [
      ...pendingEvents.map((event) => ({
        id: event.id,
        type: 'ATTENDANCE_EVENT' as const,
        title: 'Pointage à valider',
        subtitle: `${this.eventTypeLabel(event.type)} — ${employeeDisplayName(event.employee!)}`,
        employee: toEmployeeSummary(event.employee),
        createdAt: event.occurredAt.toISOString(),
        href: `/attendance/events/${event.id}`,
        meta: {
          eventType: event.type,
          status: event.status,
        },
      })),
      ...pendingTimesheets.map((row) => {
        const flags = parseAnomalyFlags(row.anomalyFlags);
        const unclosed = flags.includes('UNCLOSED_CHECKIN');
        return {
          id: row.id,
          type: 'TIMESHEET_DAY' as const,
          title: unclosed ? 'Départ oublié' : 'Journée à valider',
          subtitle: `${employeeDisplayName(row.employee!)} — ${row.workDate.toISOString().slice(0, 10)}`,
          employee: toEmployeeSummary(row.employee),
          // Le jour concerné : un recalcul ne doit pas faire remonter une vieille journée.
          createdAt: row.workDate.toISOString(),
          href: `/timesheets/${row.id}`,
          meta: {
            workDate: row.workDate.toISOString().slice(0, 10),
            workedMinutes: row.workedMinutes,
            lateMinutes: row.lateMinutes,
            breakMinutes: row.breakMinutes,
            overtimeMinutes: row.overtimeMinutes,
            anomalyFlags: flags,
            unclosed,
          },
        };
      }),
      ...pendingLeaves.map((leave) => ({
        id: leave.id,
        type: 'LEAVE' as const,
        title: 'Demande de congé',
        subtitle: `${employeeDisplayName(leave.employee!)} — ${leave.leaveType?.leaveTypeName ?? 'Congé'}`,
        employee: toEmployeeSummary(leave.employee),
        createdAt: leave.createdAt.toISOString(),
        href: `/leaves/${leave.id}`,
        meta: {
          fromDate: leave.fromDate?.toISOString().slice(0, 10) ?? null,
          toDate: leave.toDate?.toISOString().slice(0, 10) ?? null,
          reason: leave.reason,
          hasDocument: Boolean(leave.supportDocumentUrl),
        },
      })),
      ...pendingSwaps.map((swap) => ({
        id: swap.id,
        type: 'SHIFT_SWAP' as const,
        title: 'Échange de poste',
        subtitle: `${employeeDisplayName(swap.requester)} → ${swap.target ? employeeDisplayName(swap.target) : 'ouvert'}`,
        employee: toEmployeeSummary(swap.requester),
        createdAt: swap.createdAt.toISOString(),
        href: '/shift-swaps',
        meta: {
          swapDate: swap.swapDate.toISOString().slice(0, 10),
          reason: swap.reason,
        },
      })),
      ...pendingClaims.map((claim) => ({
        id: claim.id,
        type: 'PUNCH_CLAIM' as const,
        title: 'Réclamation de pointage',
        subtitle: `${employeeDisplayName(claim.employee!)} — ${claimTypeLabel(claim.type)}`,
        employee: toEmployeeSummary(claim.employee),
        createdAt: claim.createdAt.toISOString(),
        href: `/punch-claims/${claim.id}`,
        meta: {
          workDate: claim.workDate.toISOString().slice(0, 10),
          claimType: claim.type,
          reason: claim.reason,
        },
      })),
    ];

    // Un onglet typé garde l'ordre de sa requête.
    if (!typeFilter) {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      items = items.slice(skip, skip + limit);
    }

    return {
      counts,
      items,
      meta: { page: safePage, limit, total, totalPages },
    };
  }

  async bulkReviewEvents(dto: { eventIds: string[] } & ReviewAttendanceEventDto, user: JwtUser) {
    const results: Awaited<ReturnType<AttendanceService['reviewEvent']>>[] = [];
    const errors: Array<{ id: string; message: string }> = [];

    for (const id of dto.eventIds) {
      try {
        results.push(
          await this.attendance.reviewEvent(
            id,
            { status: dto.status, reason: dto.reason },
            user,
          ),
        );
      } catch (err) {
        errors.push({
          id,
          message: err instanceof Error ? err.message : 'Review failed',
        });
      }
    }

    if (results.length === 0 && errors.length > 0) {
      throw new BadRequestException(errors[0]?.message ?? 'Bulk review failed');
    }

    return {
      reviewed: results.length,
      failed: errors.length,
      data: results,
      errors,
    };
  }

  private eventTypeLabel(type: TimeGateAttendanceEventType): string {
    switch (type) {
      case TimeGateAttendanceEventType.CHECK_IN:
        return 'Arrivée';
      case TimeGateAttendanceEventType.CHECK_OUT:
        return 'Départ';
      case TimeGateAttendanceEventType.BREAK_START:
        return 'Début pause';
      case TimeGateAttendanceEventType.BREAK_END:
        return 'Reprise pause';
      default:
        return type;
    }
  }

  private requireCompanyId(user: JwtUser): string {
    if (user.role === PLATFORM_ADMIN || !user.companyId) {
      throw new BadRequestException('Organisation requise');
    }
    return user.companyId;
  }
}
