import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttendanceStatus,
  EmployeeStatus,
  LeaveApplicationStatus,
  Prisma,
  TimeGateAttendanceEventStatus,
  TimeGateUserRole,
} from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { generateDocId } from '../common/utils/doc-id.util';
import {
  employeeSummarySelect,
  employeeSummaryWithBranchSelect,
  toEmployeeSummary,
} from '../common/utils/employee-summary.util';
import { employeeNameContains, searchWords } from '../common/utils/employee-search.util';
import { AttendanceDaySort, FindAttendanceDaysQueryDto } from './dto/find-attendance-days-query.dto';
import { ExportAttendanceDaysQueryDto } from './dto/export-attendance-days-query.dto';
import { RecalculateAttendanceDaysDto } from './dto/recalculate-attendance-days.dto';
import { UpdateAttendanceDayDto } from './dto/update-attendance-day.dto';
import { HolidayCalendarService } from '../holidays/holiday-calendar.service';
import { WorkCalendarService } from '../holidays/work-calendar.service';
import { isEmployeeHoliday } from '../common/utils/holiday-calendar.util';
import {
  dateKeyAddDays,
  dateKeyInTimeZone,
  dateToMinutesInTimeZone,
  isOvernightShift,
  resolveOrgTimeZone,
  resolvePunchWorkDateKey,
  workDateUtcFromOccurredAt,
} from '../common/utils/punch-time.util';
import { employeeTimeZone, employeeTimeZoneSelect } from '../common/utils/employee-time-zone.util';
import { buildAttendanceDaysPdf, type AttendancePdfRow } from './attendance-pdf.util';

const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  PRESENT: 'Présent',
  WORK_FROM_HOME: 'Présent',
  ABSENT: 'Absent',
  HALF_DAY: 'Demi-journée',
  ON_LEAVE: 'En congé',
  ON_HOLIDAY: 'Jour férié',
};

const DAY_MS = 86_400_000;

const minutesLabel = (total: number) =>
  `${Math.floor(total / 60)}h${String(total % 60).padStart(2, '0')}`;
import { createHash } from 'crypto';
import { PunchWindowService } from './punch-window.service';

type DayDetails = {
  arrival: string | null;
  departure: string | null;
  timesheetId: string | null;
  timesheetStatus: string | null;
  workedMinutes: number | null;
  breakMinutes: number | null;
  lateMinutes: number | null;
  overtimeMinutes: number | null;
};

/** Au-delà, trier par une colonne calculée demanderait de relire trop de journées. */
const MAX_COMPUTED_SORT_ROWS = 20_000;

@Injectable()
export class AttendanceDaysService {
  constructor(
    private prisma: PrismaService,
    private managerScope: ManagerScopeService,
    private holidayCalendar: HolidayCalendarService,
    private punchWindows: PunchWindowService,
    private workCalendar: WorkCalendarService,
  ) {}

  async findAll(query: FindAttendanceDaysQueryDto, user?: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const companyId = this.resolveCompanyFilter(user);
    const branchId = query.resolvedBranchId();

    if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
      throw new BadRequestException('Période invalide : la date de début doit précéder la date de fin');
    }

    const scopedEmployee = await this.managerScope.employeeFilter(user);
    const where: Prisma.AttendanceWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(branchId || scopedEmployee
        ? { employee: { ...(branchId ? { branchId } : {}), ...(scopedEmployee ?? {}) } }
        : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      // L'ancien statut télétravail s'affiche « Présent » : le filtre doit le retrouver.
      ...(query.status
        ? {
            status:
              query.status === AttendanceStatus.PRESENT
                ? { in: [AttendanceStatus.PRESENT, AttendanceStatus.WORK_FROM_HOME] }
                : query.status,
          }
        : {}),
      // Dans AND : la recherche s'ajoute au périmètre du responsable, elle ne le remplace pas.
      AND: searchWords(query.search).map((word) => ({
        OR: [
          { employee: employeeNameContains(word) },
          { employee: { branch: { branchName: { contains: word, mode: 'insensitive' } } } },
          { shift: { shiftName: { contains: word, mode: 'insensitive' } } },
        ],
      })),
      ...(query.date ? { attendanceDate: this.toDateOnly(query.date) } : {}),
      ...(query.from || query.to
        ? {
            attendanceDate: {
              ...(query.from ? { gte: this.toDateOnly(query.from) } : {}),
              ...(query.to ? { lte: this.toDateOnly(query.to) } : {}),
            },
          }
        : {}),
    };

    const order = query.order ?? 'desc';
    const pageIds =
      query.sort && query.sort !== 'date'
        ? await this.sortedPageIds(where, query.sort, order, page, limit)
        : null;

    const pageArgs: Pick<Prisma.AttendanceFindManyArgs, 'where' | 'orderBy' | 'skip' | 'take'> = pageIds
      ? { where: { id: { in: pageIds } } }
      : {
          where,
          orderBy: [{ attendanceDate: order }, { employeeId: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        };

    const [rows, total] = await Promise.all([
      this.prisma.attendance.findMany({
        ...pageArgs,
        include: {
          employee: {
            select: employeeSummaryWithBranchSelect,
          },
          leaveType: { select: { id: true, leaveTypeName: true } },
          shift: { select: { id: true, shiftName: true, startTime: true, endTime: true } },
          checkins: { select: { logType: true, time: true }, orderBy: { time: 'asc' } },
        },
      }),
      this.prisma.attendance.count({ where }),
    ]);
    const items = pageIds
      ? [...rows].sort((a, b) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id))
      : rows;
    const details = await this.loadDayDetails(items);

    return {
      data: items.map(({ checkins: _, ...row }) => ({
        ...this.toDayShape(row),
        ...details.get(row.id)!,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Identifiants d'une page triée par une valeur calculée (arrivée, heures, retard…), qui n'existe pas
   * dans la table des présences. Les journées sans valeur vont toujours à la fin.
   */
  private async sortedPageIds(
    where: Prisma.AttendanceWhereInput,
    sort: Exclude<AttendanceDaySort, 'date'>,
    order: 'asc' | 'desc',
    page: number,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.attendance.findMany({
      where,
      orderBy: [{ attendanceDate: 'desc' }, { employeeId: 'asc' }],
      take: MAX_COMPUTED_SORT_ROWS + 1,
      select: {
        id: true,
        employeeId: true,
        attendanceDate: true,
        checkins: { select: { logType: true, time: true }, orderBy: { time: 'asc' } },
      },
    });
    if (rows.length > MAX_COMPUTED_SORT_ROWS) {
      throw new BadRequestException('Trop de journées à trier : réduisez la période ou choisissez un site');
    }
    const details = await this.loadDayDetails(rows);
    const valueOf = (id: string) => details.get(id)?.[sort] ?? null;
    return rows
      .map((row) => ({ id: row.id, value: valueOf(row.id) }))
      .sort((a, b) => {
        if (a.value === b.value) return 0;
        if (a.value === null) return 1;
        if (b.value === null) return -1;
        const ascending = a.value < b.value ? -1 : 1;
        return order === 'asc' ? ascending : -ascending;
      })
      .slice((page - 1) * limit, page * limit)
      .map((row) => row.id);
  }

  async exportDays(query: ExportAttendanceDaysQueryDto, user?: JwtUser) {
    const items = await this.fetchExportRows(query, user);
    const format = query.format ?? 'csv';

    if (format === 'pdf') {
      const companyId = this.resolveCompanyFilter(user);
      const company = companyId
        ? await this.prisma.company.findUnique({
            where: { id: companyId },
            select: { name: true, timeZone: true },
          })
        : null;
      const pdfRows = await this.toRegisterRows(items);
      const generatedAtIso = new Date().toISOString();
      const legalDigestSha256 = createHash('sha256')
        .update(
          JSON.stringify({
            from: query.from,
            to: query.to,
            generatedAtIso,
            generatedBy: user?.email ?? 'system',
            rows: pdfRows,
          }),
        )
        .digest('hex');
      const pdfBuffer = await buildAttendanceDaysPdf(pdfRows, {
        from: query.from!,
        to: query.to!,
        companyName: company?.name,
        timeZone: resolveOrgTimeZone(company?.timeZone),
        generatedAtIso,
        generatedByEmail: user?.email ?? null,
        legalDigestSha256,
        rowCount: pdfRows.length,
      });
      const stamp = generatedAtIso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
      if (companyId) {
        await this.prisma.timeGateAuditLog.create({
          data: {
            id: generateDocId('AUD'),
            userId: user?.sub ?? null,
            companyId,
            action: 'ATTENDANCE_DAYS_EXPORT_PDF_LEGAL',
            entity: 'Attendance',
            entityId: `${query.from}_${query.to}`,
          },
        });
      }
      return {
        filename: `registre-presence-${query.from}_${query.to}-${stamp}.pdf`,
        contentBase64: pdfBuffer.toString('base64'),
        mimeType: 'application/pdf',
        stampedAt: generatedAtIso,
        digestSha256: legalDigestSha256,
      };
    }

    return this.toCsvResponse(
      await this.toRegisterRows(items),
      query,
    );
  }

  async exportCsv(query: ExportAttendanceDaysQueryDto, user?: JwtUser) {
    return this.exportDays(query, user);
  }

  private async fetchExportRows(query: ExportAttendanceDaysQueryDto, user?: JwtUser) {
    if (!query.from || !query.to) {
      throw new BadRequestException('Période requise');
    }
    if (new Date(query.from) > new Date(query.to)) {
      throw new BadRequestException('Période invalide : la date de début doit précéder la date de fin');
    }

    const companyId = this.resolveCompanyFilter(user);
    const branchId = query.resolvedBranchId();

    const scopedEmployee = await this.managerScope.employeeFilter(user);
    const where: Prisma.AttendanceWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(branchId || scopedEmployee
        ? { employee: { ...(branchId ? { branchId } : {}), ...(scopedEmployee ?? {}) } }
        : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.date ? { attendanceDate: this.toDateOnly(query.date) } : {}),
      attendanceDate: {
        gte: this.toDateOnly(query.from),
        lte: this.toDateOnly(query.to),
      },
    };

    return this.prisma.attendance.findMany({
      where,
      orderBy: [{ attendanceDate: 'asc' }, { employeeId: 'asc' }],
      include: {
        employee: {
          select: {
            ...employeeSummaryWithBranchSelect,
            branch: { select: { branchName: true } },
          },
        },
        leaveType: { select: { leaveTypeName: true } },
        shift: { select: { shiftName: true } },
        checkins: { select: { logType: true, time: true }, orderBy: { time: 'asc' } },
      },
    });
  }

  /** Arrivée et départ (heure du site de l'employé), et feuille de temps, de chaque journée. */
  private async loadDayDetails(
    items: Array<{
      id: string;
      employeeId: string;
      attendanceDate: Date;
      checkins: Array<{ logType: string; time: Date }>;
    }>,
  ): Promise<Map<string, DayDetails>> {
    if (items.length === 0) return new Map();
    const employeeIds = [...new Set(items.map((row) => row.employeeId))];
    const dates = items.map((row) => row.attendanceDate.getTime());
    const first = new Date(Math.min(...dates));
    const last = new Date(Math.max(...dates));
    const [employees, events, timesheets] = await Promise.all([
      this.prisma.employee.findMany({
        where: { id: { in: employeeIds } },
        select: { id: true, ...employeeTimeZoneSelect },
      }),
      this.prisma.timeGateAttendanceEvent.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: TimeGateAttendanceEventStatus.ACCEPTED,
          type: { in: ['CHECK_IN', 'CHECK_OUT'] },
          occurredAt: { gte: new Date(first.getTime() - DAY_MS), lt: new Date(last.getTime() + 2 * DAY_MS) },
        },
        select: { employeeId: true, type: true, occurredAt: true },
        orderBy: { occurredAt: 'asc' },
      }),
      this.prisma.timeGateTimesheetDay.findMany({
        where: { employeeId: { in: employeeIds }, workDate: { gte: first, lte: last } },
        select: {
          id: true,
          employeeId: true,
          workDate: true,
          workedMinutes: true,
          breakMinutes: true,
          lateMinutes: true,
          overtimeMinutes: true,
          status: true,
        },
      }),
    ]);
    // Chaque ligne se lit à l'heure du site de l'employé.
    const zones = new Map(employees.map((e) => [e.id, employeeTimeZone(e)]));
    const clocks = new Map(
      [...new Set(zones.values())].map((timeZone) => [
        timeZone,
        new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' }),
      ]),
    );
    const time = (employeeId: string, date?: Date) =>
      date ? clocks.get(zones.get(employeeId)!)!.format(date) : null;
    const key = (employeeId: string | null, date: string) => `${employeeId}|${date}`;

    const eventsByDay = new Map<string, typeof events>();
    for (const event of events) {
      const zone = zones.get(event.employeeId ?? '');
      if (!zone) continue;
      const k = key(event.employeeId, dateKeyInTimeZone(event.occurredAt, zone));
      eventsByDay.set(k, [...(eventsByDay.get(k) ?? []), event]);
    }
    const sheetByDay = new Map(
      timesheets.map((sheet) => [key(sheet.employeeId, sheet.workDate.toISOString().slice(0, 10)), sheet]),
    );

    return new Map(
      items.map((row) => {
        const k = key(row.employeeId, row.attendanceDate.toISOString().slice(0, 10));
        // Les passages déjà rattachés à la journée couvrent aussi les postes de nuit.
        const linked = row.checkins.map((c) => ({ entry: c.logType === 'IN', at: c.time }));
        const dayEvents = (eventsByDay.get(k) ?? []).map((e) => ({
          entry: e.type === 'CHECK_IN',
          at: e.occurredAt,
        }));
        const punches = [true, false].flatMap((entry) => {
          const own = linked.filter((p) => p.entry === entry);
          return own.length ? own : dayEvents.filter((p) => p.entry === entry);
        });
        const sheet = sheetByDay.get(k);
        return [
          row.id,
          {
            arrival: time(row.employeeId, punches.find((p) => p.entry)?.at),
            departure: time(row.employeeId, punches.filter((p) => !p.entry).at(-1)?.at),
            timesheetId: sheet?.id ?? null,
            timesheetStatus: sheet?.status ?? null,
            workedMinutes: sheet?.workedMinutes ?? null,
            breakMinutes: sheet?.breakMinutes ?? null,
            lateMinutes: sheet?.lateMinutes ?? null,
            overtimeMinutes: sheet?.overtimeMinutes ?? null,
          },
        ];
      }),
    );
  }

  private async toRegisterRows(
    items: Awaited<ReturnType<AttendanceDaysService['fetchExportRows']>>,
  ): Promise<AttendancePdfRow[]> {
    const details = await this.loadDayDetails(items);
    return items.map((row) => {
      const day = details.get(row.id)!;
      return {
        date: row.attendanceDate.toISOString().slice(0, 10).split('-').reverse().join('/'),
        employeeName: [row.employee?.firstName, row.employee?.lastName].filter(Boolean).join(' '),
        branch: row.employee?.branch?.branchName ?? '',
        status: ATTENDANCE_STATUS_LABELS[row.status] ?? row.status,
        arrival: day.arrival ?? '',
        departure: day.departure ?? '',
        worked: day.workedMinutes ? minutesLabel(day.workedMinutes) : '',
        late: day.lateMinutes ? minutesLabel(day.lateMinutes) : '',
        shift: row.shift?.shiftName ?? '',
        leaveType: row.leaveType?.leaveTypeName ?? '',
      };
    });
  }

  private toCsvResponse(rows: AttendancePdfRow[], query: ExportAttendanceDaysQueryDto) {
    const header = [
      'Date', 'Employé', 'Site', 'Statut', 'Arrivée', 'Départ', 'Heures', 'Retard', 'Horaire', 'Congé',
    ];
    const lines = rows.map((r) => [
      r.date, r.employeeName, r.branch, r.status, r.arrival, r.departure, r.worked, r.late, r.shift, r.leaveType,
    ]);
    // Point-virgule et marque UTF-8 : le fichier s'ouvre directement dans Excel en français.
    const csv = [header, ...lines]
      .map((cells) =>
        cells.map((c) => `"${(/^[=@]/.test(c) ? `'${c}` : c).replace(/"/g, '""')}"`).join(';'),
      )
      .join('\r\n');
    return {
      filename: `registre-presence-${query.from}_${query.to}.csv`,
      csv: `\uFEFF${csv}\r\n`,
    };
  }

  async findOne(id: string, user?: JwtUser) {
    const row = await this.prisma.attendance.findUnique({
      where: { id },
      include: {
        employee: {
          select: {
            ...employeeSummaryWithBranchSelect,
            companyId: true,
          },
        },
        leaveType: { select: { id: true, leaveTypeName: true } },
        shift: { select: { id: true, shiftName: true, startTime: true, endTime: true } },
        checkins: { orderBy: { time: 'asc' } },
      },
    });
    if (!row) {
      throw new NotFoundException('Journée introuvable');
    }
    if (user) {
      this.assertCompanyAccess(user, row.companyId ?? row.employee.companyId);
      await this.managerScope.assertEmployee(user, row.employeeId);
    }
    return this.toDayShape(row);
  }

  async update(id: string, dto: UpdateAttendanceDayDto, user: JwtUser) {
    const existing = await this.prisma.attendance.findUnique({
      where: { id },
      include: { employee: { select: { companyId: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Journée introuvable');
    }
    const companyId = existing.companyId ?? existing.employee.companyId;
    this.assertCompanyAccess(user, companyId);
    await this.managerScope.assertEmployee(user, existing.employeeId);

    if (dto.status === AttendanceStatus.WORK_FROM_HOME) {
      throw new BadRequestException(
        'Le statut Télétravail n’est plus disponible. Utilisez Présent ou un congé.',
      );
    }

    if (dto.leaveTypeId) {
      const leaveType = await this.prisma.leaveType.findUnique({ where: { id: dto.leaveTypeId } });
      if (!leaveType) throw new NotFoundException('Type de congé introuvable');
      if (leaveType.companyId && leaveType.companyId !== companyId) {
        throw new NotFoundException('Type de congé introuvable');
      }
    }
    if (dto.shiftId) {
      const shift = await this.prisma.shiftType.findUnique({ where: { id: dto.shiftId } });
      if (!shift) throw new NotFoundException('Horaire introuvable');
      if (shift.companyId && shift.companyId !== companyId) {
        throw new NotFoundException('Horaire introuvable');
      }
    }

    const updated = await this.prisma.attendance.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.leaveTypeId !== undefined ? { leaveTypeId: dto.leaveTypeId } : {}),
        ...(dto.shiftId !== undefined ? { shiftId: dto.shiftId } : {}),
      },
      include: {
        employee: {
          select: employeeSummaryWithBranchSelect,
        },
        leaveType: { select: { id: true, leaveTypeName: true } },
        shift: { select: { id: true, shiftName: true, startTime: true, endTime: true } },
      },
    });

    return this.toDayShape(updated);
  }

  /** Recompute daily attendance for one employee after leave approval or change. */
  async syncEmployeeLeaveDays(
    employeeId: string,
    fromDate: Date,
    toDate: Date,
    companyId: string,
  ) {
    const from = this.startOfUtcDay(fromDate);
    const to = this.startOfUtcDay(toDate);
    const user: JwtUser = {
      sub: 'system',
      email: 'system@timegate.local',
      kind: 'user',
      role: TimeGateUserRole.ADMIN,
      companyId,
    };
    return this.recalculate(
      {
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        employeeId,
        companyId,
      },
      user,
    );
  }

  async recalculate(dto: RecalculateAttendanceDaysDto, user: JwtUser) {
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
        ...(companyId ? { companyId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(dto.employeeId ? { id: dto.employeeId } : {}),
        ...(scopedEmployee ? { AND: [scopedEmployee] } : {}),
        status: EmployeeStatus.ACTIVE,
      },
      select: {
        id: true,
        companyId: true,
        branchId: true,
        employeeName: true,
        firstName: true,
        lastName: true,
        defaultShiftId: true,
        holidayListId: true,
        ...employeeTimeZoneSelect,
      },
    });

    if (!employees.length) {
      return { processed: 0, created: 0, updated: 0, employees: 0 };
    }

    const employeeIds = employees.map((e) => e.id);
    const days = this.enumerateDates(from, to);
    const now = new Date();
    // Large pour couvrir tous les fuseaux et les sorties de nuit ; le tri se fait par date locale.
    const window = {
      gte: new Date(from.getTime() - DAY_MS),
      lte: new Date(to.getTime() + 3 * DAY_MS),
    };
    const holidayIndex = await this.holidayCalendar.buildIndexForEmployees(employees, from, to);

    const [leaves, checkins, acceptedEvents] = await Promise.all([
      this.prisma.leaveApplication.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: LeaveApplicationStatus.APPROVED,
          fromDate: { lte: to },
          toDate: { gte: from },
        },
        select: { employeeId: true, leaveTypeId: true, fromDate: true, toDate: true },
      }),
      this.prisma.employeeCheckin.findMany({
        where: {
          employeeId: { in: employeeIds },
          time: window,
        },
        select: { id: true, employeeId: true, time: true },
      }),
      this.prisma.timeGateAttendanceEvent.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: TimeGateAttendanceEventStatus.ACCEPTED,
          occurredAt: window,
        },
        select: { employeeId: true, occurredAt: true },
      }),
    ]);

    const isDayOff = await this.workCalendar.dayOffChecker(
      leaves.map((leave) => leave.employeeId),
      from,
      to,
    );

    let created = 0;
    let updated = 0;

    for (const employee of employees) {
      const employeeName =
        `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() || employee.employeeName;
      const timeZone = employeeTimeZone(employee);
      const todayStart = workDateUtcFromOccurredAt(now, timeZone);

      const windowsByKey = new Map<string, Awaited<ReturnType<PunchWindowService['resolveForEmployee']>>>();
      const windowsFor = async (dateKey: string) => {
        if (!windowsByKey.has(dateKey)) {
          windowsByKey.set(
            dateKey,
            await this.punchWindows.resolveForEmployee(employee.id, new Date(`${dateKey}T00:00:00.000Z`)),
          );
        }
        return windowsByKey.get(dateKey) ?? null;
      };
      // La sortie du matin d'un poste de nuit appartient à la veille.
      const workDateKeyOf = async (at: Date) => {
        const todayKey = dateKeyInTimeZone(at, timeZone);
        return resolvePunchWorkDateKey(
          todayKey,
          dateToMinutesInTimeZone(at, timeZone),
          await windowsFor(dateKeyAddDays(todayKey, -1)),
        );
      };
      const punchedDays = new Set<string>();
      const checkinIdsByDay = new Map<string, string[]>();
      for (const checkin of checkins.filter((c) => c.employeeId === employee.id)) {
        const dateKey = await workDateKeyOf(checkin.time);
        punchedDays.add(dateKey);
        checkinIdsByDay.set(dateKey, [...(checkinIdsByDay.get(dateKey) ?? []), checkin.id]);
      }
      for (const event of acceptedEvents.filter((e) => e.employeeId === employee.id)) {
        punchedDays.add(await workDateKeyOf(event.occurredAt));
      }

      for (const day of days) {
        const dayKey = day.toISOString().slice(0, 10);
        const windows = await windowsFor(dayKey);
        const status = this.resolveDayStatus({
          employeeId: employee.id,
          day,
          todayStart,
          leaves,
          hasPunch: punchedDays.has(dayKey),
          isDayOff: isDayOff(employee.id, day),
          isHoliday: isEmployeeHoliday(holidayIndex, employee.id, day),
          isScheduled: windows != null,
        });

        if (!status) {
          // Jour de repos noté « en congé » par un calcul plus ancien, ou congé annulé.
          await this.prisma.attendance.deleteMany({
            where: { employeeId: employee.id, attendanceDate: day, status: AttendanceStatus.ON_LEAVE },
          });
          continue;
        }

        const existing = await this.prisma.attendance.findUnique({
          where: {
            employeeId_attendanceDate: {
              employeeId: employee.id,
              attendanceDate: day,
            },
          },
        });

        const leaveTypeId =
          status === AttendanceStatus.ON_LEAVE
            ? leaves.find(
                (l) =>
                  l.employeeId === employee.id &&
                  l.fromDate &&
                  l.toDate &&
                  l.fromDate <= day &&
                  l.toDate >= day,
              )?.leaveTypeId ?? null
            : null;

        let attendanceId = existing?.id;
        if (existing) {
          await this.prisma.attendance.update({
            where: { id: existing.id },
            data: {
              status,
              employeeName,
              leaveTypeId,
              shiftId: employee.defaultShiftId,
            },
          });
          updated += 1;
        } else {
          attendanceId = generateDocId('ATT');
          await this.prisma.attendance.create({
            data: {
              id: attendanceId,
              employeeId: employee.id,
              employeeName,
              attendanceDate: day,
              status,
              companyId: employee.companyId,
              shiftId: employee.defaultShiftId,
              leaveTypeId,
            },
          });
          created += 1;
        }

        const checkinIds = checkinIdsByDay.get(dayKey);
        if (checkinIds) {
          await this.prisma.employeeCheckin.updateMany({
            where: { id: { in: checkinIds }, attendanceId: null },
            data: { attendanceId },
          });
        }

        // Congé / férié : pas de retenue paie (supprimer absence auto + late minutes).
        if (
          status === AttendanceStatus.ON_LEAVE ||
          status === AttendanceStatus.ON_HOLIDAY
        ) {
          await this.prisma.timeGateAbsenceRecord.deleteMany({
            where: { employeeId: employee.id, recordDate: day },
          });
          await this.prisma.timeGateTimesheetDay.updateMany({
            where: { employeeId: employee.id, workDate: day },
            data: { lateMinutes: 0 },
          });
        } else if (status === AttendanceStatus.PRESENT) {
          // Pointage ajouté après coup : l'absence posée d'office n'a plus lieu d'être.
          await this.prisma.timeGateAbsenceRecord.deleteMany({
            where: {
              employeeId: employee.id,
              recordDate: day,
              justified: false,
              reason: 'Absence automatique',
            },
          });
        } else if (status === AttendanceStatus.ABSENT && employee.companyId) {
          // Après annulation de congé, recréer l'absence non justifiée si absente.
          const existingAbsence = await this.prisma.timeGateAbsenceRecord.findUnique({
            where: {
              employeeId_recordDate: {
                employeeId: employee.id,
                recordDate: day,
              },
            },
          });
          if (!existingAbsence) {
            await this.prisma.timeGateAbsenceRecord.create({
              data: {
                id: generateDocId('ABS'),
                companyId: employee.companyId,
                employeeId: employee.id,
                recordDate: day,
                justified: false,
                reason: 'Absence automatique',
              },
            });
          }
        }
      }
    }

    return {
      processed: days.length * employees.length,
      created,
      updated,
      employees: employees.length,
      days: days.length,
    };
  }

  /** Mark or refresh daily attendance when a check-in occurs (kiosk / manual). */
  async markPresentFromCheckin(employeeId: string, at: Date) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        companyId: true,
        employeeName: true,
        firstName: true,
        lastName: true,
        defaultShiftId: true,
        status: true,
      },
    });
    if (!employee || employee.status !== EmployeeStatus.ACTIVE) return;

    const timeZone = await this.punchWindows.timeZoneForEmployee(employeeId);
    const { workDateKey, windows, bounds } = await this.punchWindows.resolvePunchContext(
      employeeId,
      at,
      timeZone,
    );
    const day = new Date(`${workDateKey}T00:00:00.000Z`);
    const overnight = Boolean(
      windows && isOvernightShift(windows.shiftStartMin, windows.shiftEndMin),
    );
    const employeeName =
      `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() || employee.employeeName;

    const onLeave = await this.prisma.leaveApplication.findFirst({
      where: {
        employeeId,
        status: LeaveApplicationStatus.APPROVED,
        fromDate: { lte: day },
        toDate: { gte: day },
      },
    });
    if (onLeave) return;

    const attendance = await this.prisma.attendance.upsert({
      where: {
        employeeId_attendanceDate: { employeeId, attendanceDate: day },
      },
      create: {
        id: generateDocId('ATT'),
        employeeId,
        employeeName,
        attendanceDate: day,
        status: AttendanceStatus.PRESENT,
        companyId: employee.companyId,
        shiftId: employee.defaultShiftId,
      },
      update: {
        status: AttendanceStatus.PRESENT,
        employeeName,
      },
    });

    await this.prisma.employeeCheckin.updateMany({
      where: {
        employeeId,
        attendanceId: null,
        // Poste de nuit : de midi à midi, pour ne prendre ni la sortie d'avant ni l'arrivée d'après.
        time: overnight
          ? {
              gte: new Date(bounds.start.getTime() + DAY_MS / 2),
              lte: new Date(bounds.start.getTime() + 1.5 * DAY_MS),
            }
          : { gte: bounds.start, lte: bounds.end },
      },
      data: { attendanceId: attendance.id },
    });
  }

  private resolveDayStatus(params: {
    employeeId: string;
    day: Date;
    todayStart: Date;
    leaves: Array<{
      employeeId: string;
      leaveTypeId: string;
      fromDate: Date | null;
      toDate: Date | null;
    }>;
    hasPunch: boolean;
    isDayOff: boolean;
    isHoliday: boolean;
    isScheduled: boolean;
  }): AttendanceStatus | null {
    const {
      employeeId,
      day,
      todayStart,
      leaves,
      hasPunch,
      isDayOff,
      isHoliday,
      isScheduled,
    } = params;

    const onLeave = leaves.some(
      (l) =>
        l.employeeId === employeeId &&
        l.fromDate &&
        l.toDate &&
        l.fromDate <= day &&
        l.toDate >= day,
    );
    // Repos et fériés gardent leur nature, même au milieu d'un congé.
    if (onLeave && !isDayOff) return AttendanceStatus.ON_LEAVE;

    if (hasPunch) {
      return AttendanceStatus.PRESENT;
    }

    if (isHoliday) {
      return AttendanceStatus.ON_HOLIDAY;
    }

    // Hors planning résolu (affectation / horaire employé / défaut entreprise) : pas d'absence.
    if (!isScheduled) {
      return null;
    }

    if (day >= todayStart) {
      return null;
    }

    return AttendanceStatus.ABSENT;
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

  private startOfUtcDay(value: Date): Date {
    const d = new Date(value);
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  private toDateOnly(iso: string): Date {
    const d = new Date(iso);
    return this.startOfUtcDay(d);
  }

  private resolveCompanyFilter(user?: JwtUser): string | undefined {
    if (!user) return undefined;
    if (user.role === PLATFORM_ADMIN) return undefined;
    return user.companyId ?? undefined;
  }

  private assertCompanyAccess(user: JwtUser, companyId: string | null) {
    if (user.role === PLATFORM_ADMIN) return;
    if (!companyId || user.companyId !== companyId) {
      throw new ForbiddenException('Accès refusé pour cette organisation');
    }
  }

  private toDayShape(row: {
    id: string;
    employeeId: string;
    employeeName: string | null;
    attendanceDate: Date;
    status: AttendanceStatus;
    companyId: string | null;
    shiftId: string | null;
    leaveTypeId: string | null;
    createdAt: Date;
    updatedAt: Date;
    employee?: {
      id: string;
      firstName: string | null;
      lastName: string | null;
      employeeName: string;
      faceEnrollmentPhoto?: string | null;
      branchId: string | null;
    } | null;
    leaveType?: { id: string; leaveTypeName: string } | null;
    shift?: { id: string; shiftName: string; startTime: Date | null; endTime: Date | null } | null;
    checkins?: Array<{ id: string; logType: string; time: Date }>;
  }) {
    return {
      id: row.id,
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      attendanceDate: row.attendanceDate.toISOString().slice(0, 10),
      date: row.attendanceDate.toISOString().slice(0, 10),
      status: row.status,
      companyId: row.companyId,
      shiftId: row.shiftId,
      leaveTypeId: row.leaveTypeId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      employee: toEmployeeSummary(row.employee, { includeBranchId: true }),
      leaveType: row.leaveType ?? null,
      shift: row.shift
        ? {
            id: row.shift.id,
            name: row.shift.shiftName,
            startTime: row.shift.startTime?.toISOString() ?? null,
            endTime: row.shift.endTime?.toISOString() ?? null,
          }
        : null,
      checkins: row.checkins?.map((c) => ({
        id: c.id,
        logType: c.logType,
        time: c.time.toISOString(),
      })),
    };
  }
}
