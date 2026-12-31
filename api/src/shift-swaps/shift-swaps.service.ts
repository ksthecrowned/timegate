import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DocStatus, LeaveApplicationStatus, Prisma, TimeGateShiftSwapStatus } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { generateDocId } from '../common/utils/doc-id.util';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
import { dateKeyInTimeZone } from '../common/utils/punch-time.util';
import { PunchWindowService } from '../attendance/punch-window.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateShiftSwapDto } from './dto/create-shift-swap.dto';
import { ReviewShiftSwapDto } from './dto/review-shift-swap.dto';
import { ShiftSwapQueryDto } from './dto/shift-swap-query.dto';

type AssignmentRow = {
  id: string;
  employeeId: string;
  shiftTypeId: string;
  shiftLocationId: string | null;
  locationId: string | null;
  companyId: string | null;
  startDate: Date | null;
  endDate: Date | null;
  docStatus: DocStatus;
};
type SwapRow = {
  requesterEmployeeId: string;
  targetEmployeeId: string | null;
  swapDate: Date;
  companyId: string;
};
type PlannedShift = NonNullable<Awaited<ReturnType<PunchWindowService['plannedShiftOn']>>['planned']>;

@Injectable()
export class ShiftSwapsService {
  private readonly logger = new Logger(ShiftSwapsService.name);

  constructor(
    private prisma: PrismaService,
    private managerScope: ManagerScopeService,
    private punchWindows: PunchWindowService,
    private notifications: NotificationsService,
  ) {}

  async create(dto: CreateShiftSwapDto, user: JwtUser) {
    const companyId = this.requireCompanyId(user);
    const requester = await this.prisma.employee.findUnique({
      where: { id: dto.requesterEmployeeId },
      select: { id: true, companyId: true },
    });
    if (!requester || requester.companyId !== companyId) {
      throw new NotFoundException('Employé introuvable');
    }
    await this.managerScope.assertEmployee(user, requester.id);

    if (dto.targetEmployeeId) {
      const target = await this.prisma.employee.findUnique({
        where: { id: dto.targetEmployeeId },
        select: { companyId: true },
      });
      if (!target || target.companyId !== companyId) {
        throw new NotFoundException('Collègue introuvable');
      }
      if (dto.targetEmployeeId === requester.id) {
        throw new BadRequestException('Choisissez deux employés différents');
      }
    }

    if (dto.shiftAssignmentId) {
      const assignment = await this.prisma.shiftAssignment.findUnique({
        where: { id: dto.shiftAssignmentId },
        select: { companyId: true, employeeId: true },
      });
      if (!assignment || assignment.companyId !== companyId) {
        throw new NotFoundException('Affectation introuvable');
      }
      if (assignment.employeeId !== requester.id) {
        throw new BadRequestException('Cette affectation n’est pas celle du demandeur');
      }
    }

    const byEmployee = user.role === 'EMPLOYEE';
    // Un responsable qui arrange l'échange ne le fait qu'entre ses propres employés.
    if (!byEmployee) await this.managerScope.assertEmployee(user, dto.targetEmployeeId);
    const swapDate = this.toDateOnly(dto.swapDate);
    const { mine } = await this.planSwap({
      requesterEmployeeId: requester.id,
      targetEmployeeId: dto.targetEmployeeId,
      swapDate,
      companyId,
    });
    const already = await this.prisma.timeGateShiftSwapRequest.count({
      where: { requesterEmployeeId: requester.id, swapDate, status: TimeGateShiftSwapStatus.PENDING },
    });
    if (already > 0) throw new ConflictException('Un échange est déjà demandé pour ce jour');

    const created = await this.prisma.timeGateShiftSwapRequest.create({
      data: {
        id: generateDocId('SSWP'),
        companyId,
        requesterEmployeeId: requester.id,
        targetEmployeeId: dto.targetEmployeeId ?? null,
        shiftAssignmentId: dto.shiftAssignmentId ?? mine.planned!.assignment?.id ?? null,
        swapDate,
        // Saisi par le responsable : il a déjà l'accord des deux personnes.
        targetAcceptedAt: byEmployee ? null : new Date(),
        reason: dto.reason?.trim() || null,
        status: TimeGateShiftSwapStatus.PENDING,
      },
      include: this.defaultInclude(),
    });
    if (byEmployee) await this.notify(created.id, 'requested');
    return this.toApiShape(created);
  }

  async findAll(query: ShiftSwapQueryDto, user: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const companyId = this.resolveCompanyFilter(user);

    const scope = await this.managerScope.employeeFilter(user);
    const where: Prisma.TimeGateShiftSwapRequestWhereInput = {
      // Un échange entre deux sites concerne les deux responsables.
      ...(scope ? { AND: [{ OR: [{ requester: scope }, { target: scope }] }] } : {}),
      ...(companyId ? { companyId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(user.role === 'EMPLOYEE'
        ? {
            OR: [
              { requesterEmployeeId: user.employeeId ?? '' },
              { targetEmployeeId: user.employeeId ?? '' },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.timeGateShiftSwapRequest.findMany({
        where,
        include: this.defaultInclude(),
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.timeGateShiftSwapRequest.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toApiShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async review(id: string, dto: ReviewShiftSwapDto, user: JwtUser) {
    const row = await this.prisma.timeGateShiftSwapRequest.findUnique({
      where: { id },
      include: this.defaultInclude(),
    });
    if (!row) throw new NotFoundException('Demande d’échange introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.requesterEmployeeId);
    if (row.status !== TimeGateShiftSwapStatus.PENDING) {
      throw new BadRequestException('Cette demande a déjà été traitée');
    }

    const approved = dto.status === TimeGateShiftSwapStatus.APPROVED;
    if (approved && !row.targetAcceptedAt) {
      throw new BadRequestException('Le collègue n’a pas encore accepté cet échange');
    }
    const plan = approved ? await this.planSwap(row) : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const reviewedAt = new Date();
      // Atomic claim: only one concurrent review wins.
      const claimed = await tx.timeGateShiftSwapRequest.updateMany({
        where: { id, status: TimeGateShiftSwapStatus.PENDING },
        data: {
          status: dto.status,
          reviewedByUserId: user.sub,
          reviewedAt,
          reviewNote: dto.reviewNote?.trim() || null,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException('Cette demande a déjà été traitée');
      }

      if (plan) await this.applyApprovedSwap(tx, row, plan);

      return tx.timeGateShiftSwapRequest.findUniqueOrThrow({
        where: { id },
        include: this.defaultInclude(),
      });
    });
    await this.notify(id, approved ? 'approved' : 'rejected');
    return this.toApiShape(updated);
  }

  /** Réponse du collègue, depuis son application. */
  async respond(id: string, accept: boolean, user: JwtUser) {
    const row = await this.findPendingFor(id, { targetEmployeeId: user.employeeId ?? '' });
    if (row.targetAcceptedAt) throw new BadRequestException('Vous avez déjà accepté cet échange');
    if (accept) await this.planSwap(row);
    const now = new Date();
    const claimed = await this.prisma.timeGateShiftSwapRequest.updateMany({
      where: { id, status: TimeGateShiftSwapStatus.PENDING, targetAcceptedAt: null },
      data: accept
        ? { targetAcceptedAt: now }
        : {
            status: TimeGateShiftSwapStatus.REJECTED,
            reviewedByUserId: user.sub,
            reviewedAt: now,
            reviewNote: 'Refusé par le collègue',
          },
    });
    if (claimed.count === 0) throw new ConflictException('Cette demande a déjà été traitée');
    await this.notify(id, accept ? 'pending' : 'declined');
    return this.toApiShape(await this.load(id));
  }

  /** Le demandeur renonce, tant que rien n'est décidé. */
  async cancel(id: string, user: JwtUser) {
    await this.findPendingFor(id, { requesterEmployeeId: user.employeeId ?? '' });
    const claimed = await this.prisma.timeGateShiftSwapRequest.updateMany({
      where: { id, status: TimeGateShiftSwapStatus.PENDING },
      data: { status: TimeGateShiftSwapStatus.CANCELLED },
    });
    if (claimed.count === 0) throw new ConflictException('Cette demande a déjà été traitée');
    return this.toApiShape(await this.load(id));
  }

  private load(id: string) {
    return this.prisma.timeGateShiftSwapRequest.findUniqueOrThrow({
      where: { id },
      include: this.defaultInclude(),
    });
  }

  private async findPendingFor(id: string, owner: Prisma.TimeGateShiftSwapRequestWhereInput) {
    const row = await this.prisma.timeGateShiftSwapRequest.findFirst({ where: { AND: [{ id }, owner] } });
    if (!row) throw new NotFoundException('Demande d’échange introuvable');
    if (row.status !== TimeGateShiftSwapStatus.PENDING) {
      throw new BadRequestException('Cette demande a déjà été traitée');
    }
    return row;
  }

  /** Une alerte manquée ne doit pas annuler la décision. */
  private async notify(id: string, step: 'requested' | 'pending' | 'declined' | 'approved' | 'rejected') {
    try {
      const row = await this.prisma.timeGateShiftSwapRequest.findUniqueOrThrow({
        where: { id },
        include: {
          requester: { select: { id: true, employeeName: true, branchId: true } },
          target: { select: { id: true, employeeName: true } },
        },
      });
      await this.notifications.notifyShiftSwap({
        companyId: row.companyId,
        branchId: row.requester.branchId,
        swapId: row.id,
        date: row.swapDate.toISOString().slice(0, 10).split('-').reverse().join('/'),
        requester: { id: row.requester.id, name: row.requester.employeeName },
        target: row.target ? { id: row.target.id, name: row.target.employeeName } : null,
        step,
      });
    } catch (err) {
      this.logger.warn(`Alerte d’échange ${id} non envoyée : ${err instanceof Error ? err.message : err}`);
    }
  }

  /**
   * Vérifie que l'échange est possible et dit qui prend quoi ce jour-là.
   * Le poste vient de l'affectation ou, à défaut, de l'horaire habituel.
   */
  private async planSwap(row: SwapRow) {
    if (!row.targetEmployeeId) {
      throw new BadRequestException('Choisissez un collègue pour cet échange');
    }
    const day = this.toUtcDateOnly(row.swapDate);
    const today = dateKeyInTimeZone(
      new Date(),
      await this.punchWindows.timeZoneForEmployee(row.requesterEmployeeId),
    );
    if (this.formatDateOnly(day) < today) {
      throw new BadRequestException('Cette date est déjà passée');
    }

    const onLeave = await this.prisma.leaveApplication.findFirst({
      where: {
        employeeId: { in: [row.requesterEmployeeId, row.targetEmployeeId] },
        status: LeaveApplicationStatus.APPROVED,
        fromDate: { lte: day },
        toDate: { gte: day },
      },
      select: { employee: { select: { employeeName: true } } },
    });
    if (onLeave) {
      throw new BadRequestException(`${onLeave.employee.employeeName} est en congé ce jour-là`);
    }

    const [mine, theirs] = await Promise.all([
      this.punchWindows.plannedShiftOn(row.requesterEmployeeId, day),
      this.punchWindows.plannedShiftOn(row.targetEmployeeId, day),
    ]);
    if (!mine.planned) {
      throw new BadRequestException('Le demandeur ne travaille pas ce jour-là');
    }
    if (!theirs.planned && mine.habitual) {
      // Le planning ne sait pas mettre une seule personne en repos : elle serait comptée absente.
      throw new BadRequestException(
        'Ce collègue ne travaille pas ce jour-là, et l’horaire habituel du demandeur resterait valable : il serait compté absent. Choisissez un collègue qui travaille ce jour-là, ou passez par un congé.',
      );
    }
    return { day, mine, theirs };
  }

  /** Échange d'un seul jour : les autres jours de chacun ne changent pas. */
  private async applyApprovedSwap(
    tx: Prisma.TransactionClient,
    row: SwapRow,
    { day, mine, theirs }: Awaited<ReturnType<ShiftSwapsService['planSwap']>>,
  ) {
    if (theirs.planned) {
      await this.giveDay(tx, row.requesterEmployeeId, row.companyId, day, theirs.planned);
    } else {
      for (const assignment of mine.assignments) await this.removeDay(tx, assignment, day);
    }
    await this.giveDay(tx, row.targetEmployeeId!, row.companyId, day, mine.planned!);
  }

  /** Une affectation d'un seul jour l'emporte sur toutes les autres (`pickAssignment`). */
  private async giveDay(
    tx: Prisma.TransactionClient,
    employeeId: string,
    companyId: string,
    day: Date,
    planned: PlannedShift,
  ) {
    await tx.shiftAssignment.deleteMany({ where: { employeeId, startDate: day, endDate: day } });
    await tx.shiftAssignment.create({
      data: {
        id: generateDocId('SASN'),
        employeeId,
        companyId,
        shiftTypeId: planned.shiftType.id,
        shiftLocationId: planned.assignment?.shiftLocationId ?? null,
        locationId: planned.assignment?.locationId ?? null,
        startDate: day,
        endDate: day,
        ...(planned.assignment ? { docStatus: planned.assignment.docStatus } : {}),
      },
    });
  }

  /** Retire un jour d'une affectation, en la coupant en deux s'il est au milieu. */
  private async removeDay(tx: Prisma.TransactionClient, assignment: AssignmentRow, day: Date) {
    const key = this.formatDateOnly(day);
    const hasBefore = !assignment.startDate || this.formatDateOnly(assignment.startDate) < key;
    const hasAfter = !assignment.endDate || this.formatDateOnly(assignment.endDate) > key;
    const { id } = assignment;
    if (!hasBefore && !hasAfter) {
      await tx.shiftAssignment.delete({ where: { id } });
    } else if (!hasBefore) {
      await tx.shiftAssignment.update({ where: { id }, data: { startDate: this.addDays(day, 1) } });
    } else {
      await tx.shiftAssignment.update({ where: { id }, data: { endDate: this.addDays(day, -1) } });
      if (hasAfter) {
        await tx.shiftAssignment.create({
          data: {
            id: generateDocId('SASN'),
            employeeId: assignment.employeeId,
            shiftTypeId: assignment.shiftTypeId,
            shiftLocationId: assignment.shiftLocationId,
            locationId: assignment.locationId,
            companyId: assignment.companyId,
            startDate: this.addDays(day, 1),
            endDate: assignment.endDate,
            docStatus: assignment.docStatus,
          },
        });
      }
    }
  }

  private addDays(date: Date, days: number): Date {
    const d = this.toUtcDateOnly(date);
    d.setUTCDate(d.getUTCDate() + days);
    return d;
  }

  private toUtcDateOnly(value: Date): Date {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }

  private formatDateOnly(value: Date): string {
    return value.toISOString().slice(0, 10);
  }

  private defaultInclude() {
    return {
      requester: { select: employeeSummarySelect },
      target: { select: employeeSummarySelect },
      shiftAssignment: {
        select: {
          id: true,
          shiftType: { select: { id: true, shiftName: true } },
        },
      },
    } satisfies Prisma.TimeGateShiftSwapRequestInclude;
  }

  private toApiShape(
    row: Prisma.TimeGateShiftSwapRequestGetPayload<{
      include: ReturnType<ShiftSwapsService['defaultInclude']>;
    }>,
  ) {
    return {
      id: row.id,
      companyId: row.companyId,
      swapDate: row.swapDate.toISOString().slice(0, 10),
      reason: row.reason,
      status: row.status,
      reviewNote: row.reviewNote,
      targetAcceptedAt: row.targetAcceptedAt,
      reviewedAt: row.reviewedAt,
      requester: toEmployeeSummary(row.requester),
      target: row.target ? toEmployeeSummary(row.target) : null,
      shiftAssignment: row.shiftAssignment
        ? {
            id: row.shiftAssignment.id,
            shiftTypeName: row.shiftAssignment.shiftType.shiftName,
          }
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toDateOnly(value: string): Date {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }

  private requireCompanyId(user: JwtUser): string {
    if (!user.companyId) throw new BadRequestException('Organisation requise');
    return user.companyId;
  }

  private resolveCompanyFilter(user: JwtUser): string | null {
    if (user.role === PLATFORM_ADMIN) return null;
    return user.companyId ?? null;
  }

  private assertCompanyAccess(user: JwtUser, companyId: string) {
    if (user.role === PLATFORM_ADMIN) return;
    if (!user.companyId || user.companyId !== companyId) {
      throw new ForbiddenException('Accès refusé pour cette organisation');
    }
  }
}
