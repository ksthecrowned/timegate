import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CheckinLogType,
  Prisma,
  TimeGateAttendanceEventSource,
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
import {
  CreatePunchClaimDto,
  FindPunchClaimsQueryDto,
  ReviewPunchClaimDto,
} from './dto/punch-claim.dto';
import { AuditTrailService } from '../audit/audit-trail.service';
import { PunchWindowService } from '../attendance/punch-window.service';
import { AttendanceDaysService } from '../attendance/attendance-days.service';
import { TimesheetsService } from '../timesheets/timesheets.service';
import {
  dateToMinutesInTimeZone,
  isOvernightShift,
  punchEventBoundsForWorkDate,
  zonedDateTime,
} from '../common/utils/punch-time.util';

const formatMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

@Injectable()
export class PunchClaimsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditTrail: AuditTrailService,
    private readonly punchWindows: PunchWindowService,
    private readonly timesheets: TimesheetsService,
    private readonly attendanceDays: AttendanceDaysService,
    private readonly managerScope: ManagerScopeService,
  ) {}

  async findAll(query: FindPunchClaimsQueryDto, user: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const companyId = this.resolveCompanyFilter(user);

    const scope = await this.managerScope.employeeFilter(user);
    const where: Prisma.TimeGatePunchClaimWhereInput = {
      ...(scope ? { AND: [{ employee: scope }] } : {}),
      ...(companyId ? { companyId } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.status ? { status: query.status } : {}),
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
      this.prisma.timeGatePunchClaim.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          employee: { select: employeeSummarySelect },
          timesheetDay: { select: { id: true, status: true, workDate: true } },
        },
      }),
      this.prisma.timeGatePunchClaim.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toApiShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user: JwtUser) {
    const row = await this.prisma.timeGatePunchClaim.findUnique({
      where: { id },
      include: {
        employee: { select: employeeSummarySelect },
        timesheetDay: true,
        reviewedBy: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
    if (!row) throw new NotFoundException('Réclamation introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);
    if (user.role === TimeGateUserRole.EMPLOYEE && user.employeeId !== row.employeeId) {
      throw new ForbiddenException('Accès refusé');
    }
    const day = await this.loadDay(row);
    const clock = (at?: Date | null) =>
      at ? formatMinutes(dateToMinutesInTimeZone(at, day.timeZone)) : null;
    return {
      ...this.toApiShape(row),
      day: {
        timeZone: day.timeZone,
        shiftStart: day.windows ? formatMinutes(day.windows.shiftStartMin) : null,
        shiftEnd: day.windows ? formatMinutes(day.windows.shiftEndMin) : null,
        checkIn: clock(day.checkIn?.occurredAt),
        checkOut: clock(day.checkOut?.occurredAt),
      },
    };
  }

  async createForEmployee(user: JwtUser, dto: CreatePunchClaimDto) {
    const employeeId = user.employeeId;
    if (!employeeId) throw new ForbiddenException('Aucun profil employé n’est lié à ce compte');

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, companyId: true },
    });
    if (!employee?.companyId) throw new NotFoundException('Employé introuvable');

    const workDate = this.toDateOnly(dto.workDate);
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('Motif requis');

    const timesheetDay = await this.prisma.timeGateTimesheetDay.findUnique({
      where: {
        employeeId_workDate: { employeeId, workDate },
      },
    });

    const created = await this.prisma.timeGatePunchClaim.create({
      data: {
        id: generateDocId('PCL'),
        companyId: employee.companyId,
        employeeId,
        workDate,
        type: dto.type,
        reason,
        status: TimeGatePunchClaimStatus.OPEN,
        timesheetDayId: timesheetDay?.id ?? null,
      },
      include: {
        employee: { select: employeeSummarySelect },
        timesheetDay: { select: { id: true, status: true, workDate: true } },
      },
    });

    if (
      timesheetDay &&
      (dto.type === TimeGatePunchClaimType.MISSED_CHECKOUT ||
        dto.type === TimeGatePunchClaimType.EARLY_DEPARTURE)
    ) {
      await this.prisma.timeGateTimesheetDay.update({
        where: { id: timesheetDay.id },
        data: { status: TimeGateTimesheetDayStatus.REVIEW_REQUIRED },
      });
    }

    return this.toApiShape(created);
  }

  async review(id: string, dto: ReviewPunchClaimDto, user: JwtUser) {
    if (user.role === TimeGateUserRole.EMPLOYEE) {
      throw new ForbiddenException('Seul un responsable peut traiter une réclamation');
    }

    const row = await this.prisma.timeGatePunchClaim.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Réclamation introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);

    if (row.status !== TimeGatePunchClaimStatus.OPEN) {
      throw new BadRequestException('Cette réclamation a déjà été traitée');
    }

    if (dto.status === 'REJECTED' && !dto.reviewNote?.trim()) {
      throw new BadRequestException('Indiquez le motif du refus');
    }

    // Avant de clore la réclamation : si l'heure est refusée, elle reste ouverte.
    const correction = dto.status === 'APPROVED' ? await this.applyCorrection(row, dto, user) : null;

    const updated = await this.prisma.timeGatePunchClaim.update({
      where: { id },
      data: {
        status:
          dto.status === 'APPROVED'
            ? TimeGatePunchClaimStatus.APPROVED
            : TimeGatePunchClaimStatus.REJECTED,
        reviewedByUserId: user.sub,
        reviewedAt: new Date(),
        reviewNote: dto.reviewNote?.trim() || null,
      },
      include: {
        employee: { select: employeeSummarySelect },
        timesheetDay: { select: { id: true, status: true, workDate: true } },
        reviewedBy: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });

    if (dto.status === 'APPROVED') {
      const day = row.workDate.toISOString().slice(0, 10);
      const range = { from: day, to: day, employeeId: row.employeeId, companyId: row.companyId };
      await this.timesheets.recalculate(range, user);
      await this.attendanceDays.recalculate(range, user);
    }

    await this.auditTrail.record({
      userId: user.sub,
      companyId: row.companyId,
      action:
        dto.status === 'APPROVED' ? 'PUNCH_CLAIM_APPROVED' : 'PUNCH_CLAIM_REJECTED',
      entity: 'TimeGatePunchClaim',
      entityId: id,
      reason: dto.reviewNote?.trim() || null,
      before: { status: row.status },
      after: { status: updated.status },
      extra: { anomalyKind: 'PUNCH_CLAIM', claimType: row.type, ...(correction ? { correction } : {}) },
    });

    return this.toApiShape(updated);
  }

  /** La journée concernée telle que les calculs la voient : horaire, fuseau du site, passages acceptés. */
  private async loadDay(claim: { employeeId: string; workDate: Date }) {
    const dateKey = claim.workDate.toISOString().slice(0, 10);
    const timeZone = await this.punchWindows.timeZoneForEmployee(claim.employeeId);
    const windows = await this.punchWindows.resolveForEmployee(claim.employeeId, claim.workDate);
    const overnight = Boolean(
      windows && isOvernightShift(windows.shiftStartMin, windows.shiftEndMin),
    );
    const bounds = punchEventBoundsForWorkDate(dateKey, timeZone, overnight);
    const events = await this.prisma.timeGateAttendanceEvent.findMany({
      where: {
        employeeId: claim.employeeId,
        status: TimeGateAttendanceEventStatus.ACCEPTED,
        // Poste de nuit : de midi à midi, pour ne mordre ni sur la veille ni sur le soir suivant.
        occurredAt: overnight
          ? {
              gte: zonedDateTime(dateKey, 12 * 60, timeZone),
              lt: zonedDateTime(dateKey, 36 * 60, timeZone),
            }
          : { gte: bounds.start, lte: bounds.end },
      },
      orderBy: { occurredAt: 'asc' },
    });
    const checkIn = events.find((e) => e.type === TimeGateAttendanceEventType.CHECK_IN);
    const checkOut = events.filter((e) => e.type === TimeGateAttendanceEventType.CHECK_OUT).at(-1);

    return { dateKey, timeZone, windows, overnight, checkIn, checkOut };
  }

  /**
   * Enregistre le passage que le responsable reconnaît, comme s'il avait eu lieu :
   * toutes les règles (heures, retard, pause) s'appliquent ensuite normalement.
   */
  private async applyCorrection(
    claim: { id: string; companyId: string; employeeId: string; workDate: Date; type: TimeGatePunchClaimType },
    dto: ReviewPunchClaimDto,
    user: JwtUser,
  ) {
    if (claim.type === TimeGatePunchClaimType.BREAK_NOT_TAKEN) return null;

    const eventType =
      claim.type === TimeGatePunchClaimType.OTHER && dto.punchType
        ? TimeGateAttendanceEventType[dto.punchType]
        : TimeGateAttendanceEventType.CHECK_OUT;

    const { dateKey, timeZone, overnight, checkIn, checkOut } = await this.loadDay(claim);

    if (!dto.punchTime) {
      if (claim.type === TimeGatePunchClaimType.OTHER && !dto.punchType) return null;
      if (claim.type === TimeGatePunchClaimType.EARLY_DEPARTURE && checkOut) return null;
      throw new BadRequestException('Indiquez l’heure réelle du passage');
    }

    const [hours, minutes] = dto.punchTime.split(':').map(Number);
    let atMin = hours * 60 + minutes;
    if (overnight && atMin < 12 * 60) atMin += 24 * 60;
    const occurredAt = zonedDateTime(dateKey, atMin, timeZone);

    if (occurredAt > new Date()) {
      throw new BadRequestException('Cette heure n’est pas encore passée');
    }
    if (eventType === TimeGateAttendanceEventType.CHECK_OUT) {
      if (!checkIn) {
        throw new BadRequestException(
          'Aucune arrivée ce jour-là : corrigez les heures sur la feuille de temps',
        );
      }
      if (occurredAt <= checkIn.occurredAt) {
        throw new BadRequestException('Le départ doit être après l’arrivée');
      }
    } else if (checkOut && occurredAt >= checkOut.occurredAt) {
      throw new BadRequestException('L’arrivée doit être avant le départ');
    }

    const logType =
      eventType === TimeGateAttendanceEventType.CHECK_IN ? CheckinLogType.IN : CheckinLogType.OUT;
    const existing = eventType === TimeGateAttendanceEventType.CHECK_IN ? checkIn : checkOut;

    if (existing) {
      const previous = existing.occurredAt.toISOString();
      const meta =
        existing.meta && typeof existing.meta === 'object' && !Array.isArray(existing.meta)
          ? existing.meta
          : {};
      await this.prisma.$transaction([
        this.prisma.timeGateAttendanceEvent.update({
          where: { id: existing.id },
          data: {
            occurredAt,
            meta: { ...meta, correctedByClaimId: claim.id, previousOccurredAt: previous },
          },
        }),
        this.prisma.employeeCheckin.updateMany({
          where: { employeeId: claim.employeeId, time: existing.occurredAt, logType },
          data: { time: occurredAt },
        }),
      ]);
      return { type: eventType, occurredAt: occurredAt.toISOString(), previous };
    }

    const employee = await this.prisma.employee.findUniqueOrThrow({
      where: { id: claim.employeeId },
      select: { employeeName: true, firstName: true, lastName: true, branchId: true },
    });
    // Le passage se rattache à la borne du jour, sinon à celle de la branche.
    const reference = checkIn ?? checkOut;
    const kiosk =
      reference ??
      (await this.prisma.timeGateKiosk
        .findFirst({
          where: {
            companyId: claim.companyId,
            ...(employee.branchId ? { branchId: employee.branchId } : {}),
          },
          select: { id: true, branchId: true },
        })
        .then((k) => (k ? { kioskId: k.id, branchId: k.branchId } : null)));
    if (!kiosk) {
      throw new BadRequestException(
        'Aucune borne sur ce site : corrigez les heures sur la feuille de temps',
      );
    }

    const checkinId = generateDocId('CHK');
    await this.prisma.$transaction([
      this.prisma.employeeCheckin.create({
        data: {
          id: checkinId,
          employeeId: claim.employeeId,
          employeeName:
            `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() || employee.employeeName,
          logType,
          time: occurredAt,
          deviceId: kiosk.kioskId,
        },
      }),
      this.prisma.timeGateAttendanceEvent.create({
        data: {
          id: generateDocId('AEV'),
          companyId: claim.companyId,
          branchId: kiosk.branchId,
          kioskId: kiosk.kioskId,
          employeeId: claim.employeeId,
          source: TimeGateAttendanceEventSource.MANUAL,
          type: eventType,
          status: TimeGateAttendanceEventStatus.ACCEPTED,
          occurredAt,
          verificationRef: checkinId,
          idempotencyKey: `claim:${claim.id}`,
          meta: { claimId: claim.id, addedByUserId: user.sub },
        },
      }),
    ]);
    return { type: eventType, occurredAt: occurredAt.toISOString(), previous: null };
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

  private toApiShape(row: {
    id: string;
    companyId: string;
    employeeId: string;
    workDate: Date;
    type: TimeGatePunchClaimType;
    reason: string;
    status: TimeGatePunchClaimStatus;
    timesheetDayId: string | null;
    reviewedByUserId: string | null;
    reviewedAt: Date | null;
    reviewNote: string | null;
    createdAt: Date;
    updatedAt: Date;
    employee?: {
      id: string;
      employeeName: string;
      firstName: string | null;
      lastName: string | null;
      faceEnrollmentPhoto: string | null;
    } | null;
    timesheetDay?: { id: string; status: TimeGateTimesheetDayStatus; workDate: Date } | null;
    reviewedBy?: {
      id: string;
      email: string;
      firstName: string | null;
      lastName: string | null;
    } | null;
  }) {
    return {
      id: row.id,
      companyId: row.companyId,
      employeeId: row.employeeId,
      workDate: row.workDate.toISOString().slice(0, 10),
      type: row.type,
      reason: row.reason,
      status: row.status,
      timesheetDayId: row.timesheetDayId,
      timesheetDay:
        row.timesheetDay && typeof row.timesheetDay === 'object' && 'workDate' in row.timesheetDay
          ? {
              id: row.timesheetDay.id,
              status: row.timesheetDay.status,
              workDate: row.timesheetDay.workDate.toISOString().slice(0, 10),
            }
          : null,
      reviewedByUserId: row.reviewedByUserId,
      reviewedBy: row.reviewedBy
        ? {
            id: row.reviewedBy.id,
            email: row.reviewedBy.email,
            firstName: row.reviewedBy.firstName,
            lastName: row.reviewedBy.lastName,
          }
        : null,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewNote: row.reviewNote,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      employee: toEmployeeSummary(row.employee) ?? undefined,
    };
  }
}
