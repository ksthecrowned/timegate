import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { pickAssignment } from '../common/utils/assignment-precedence.util';
import { DocStatus, Prisma, TimeGateShiftSwapStatus } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { generateDocId } from '../common/utils/doc-id.util';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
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
  companyId: string | null;
  startDate: Date | null;
  endDate: Date | null;
  docStatus: DocStatus;
};

@Injectable()
export class ShiftSwapsService {
  constructor(
    private prisma: PrismaService,
    private managerScope: ManagerScopeService,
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

    const created = await this.prisma.timeGateShiftSwapRequest.create({
      data: {
        id: generateDocId('SSWP'),
        companyId,
        requesterEmployeeId: requester.id,
        targetEmployeeId: dto.targetEmployeeId ?? null,
        shiftAssignmentId: dto.shiftAssignmentId ?? null,
        swapDate: this.toDateOnly(dto.swapDate),
        reason: dto.reason?.trim() || null,
        status: TimeGateShiftSwapStatus.PENDING,
      },
      include: this.defaultInclude(),
    });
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

      if (dto.status === TimeGateShiftSwapStatus.APPROVED) {
        await this.applyApprovedSwap(tx, row);
      }

      return tx.timeGateShiftSwapRequest.findUniqueOrThrow({
        where: { id },
        include: this.defaultInclude(),
      });
    });
    return this.toApiShape(updated);
  }

  /**
   * One-day swap: carve `swapDate` out of covering assignments and exchange
   * only that calendar day. Recurring / multi-day assignments stay intact
   * for every other day.
   */
  private async applyApprovedSwap(
    tx: Prisma.TransactionClient,
    row: {
      requesterEmployeeId: string;
      targetEmployeeId: string | null;
      shiftAssignmentId: string | null;
      swapDate: Date;
      companyId: string;
    },
  ) {
    if (!row.targetEmployeeId) {
      throw new BadRequestException(
        'Un collègue cible est requis pour approuver cet échange de shift.',
      );
    }

    let requesterAssignment = row.shiftAssignmentId
      ? await tx.shiftAssignment.findUnique({ where: { id: row.shiftAssignmentId } })
      : null;

    if (!requesterAssignment) {
      requesterAssignment = await this.findEmployeeAssignmentOnDate(
        tx,
        row.requesterEmployeeId,
        row.companyId,
        row.swapDate,
      );
    }

    if (!requesterAssignment || requesterAssignment.companyId !== row.companyId) {
      throw new BadRequestException('Le demandeur n’a pas d’affectation à cette date');
    }
    if (requesterAssignment.employeeId !== row.requesterEmployeeId) {
      throw new BadRequestException('Cette affectation n’est pas celle du demandeur');
    }
    if (!this.coversDate(requesterAssignment.startDate, requesterAssignment.endDate, row.swapDate)) {
      throw new BadRequestException('L’affectation du demandeur ne couvre pas cette date');
    }

    const targetAssignment = await this.findEmployeeAssignmentOnDate(
      tx,
      row.targetEmployeeId,
      row.companyId,
      row.swapDate,
      requesterAssignment.id,
    );

    // Requester's shift for that day → target
    await this.reassignSingleDay(tx, requesterAssignment, row.swapDate, row.targetEmployeeId);

    // Target's shift for that day → requester (if they had one; otherwise requester is off)
    if (targetAssignment) {
      await this.reassignSingleDay(tx, targetAssignment, row.swapDate, row.requesterEmployeeId);
    }
  }

  /**
   * Give `newEmployeeId` the shift on `swapDate` only. Original employee keeps
   * the assignment on every other day (via date-range split when needed).
   */
  private async reassignSingleDay(
    tx: Prisma.TransactionClient,
    assignment: AssignmentRow,
    swapDate: Date,
    newEmployeeId: string,
  ) {
    const day = this.toUtcDateOnly(swapDate);
    const dayStr = this.formatDateOnly(day);
    const startStr = assignment.startDate ? this.formatDateOnly(assignment.startDate) : null;
    const endStr = assignment.endDate ? this.formatDateOnly(assignment.endDate) : null;

    // Already scoped to exactly this day → just change the employee.
    if (startStr === dayStr && endStr === dayStr) {
      await tx.shiftAssignment.update({
        where: { id: assignment.id },
        data: { employeeId: newEmployeeId },
      });
      return;
    }

    const dayBefore = this.addDays(day, -1);
    const dayAfter = this.addDays(day, 1);
    const hasBefore = startStr === null || startStr < dayStr;
    const hasAfter = endStr === null || endStr > dayStr;

    await tx.shiftAssignment.create({
      data: {
        id: generateDocId('SASN'),
        employeeId: newEmployeeId,
        shiftTypeId: assignment.shiftTypeId,
        shiftLocationId: assignment.shiftLocationId,
        companyId: assignment.companyId,
        startDate: day,
        endDate: day,
        docStatus: assignment.docStatus,
      },
    });

    if (hasBefore && hasAfter) {
      await tx.shiftAssignment.update({
        where: { id: assignment.id },
        data: { endDate: dayBefore },
      });
      await tx.shiftAssignment.create({
        data: {
          id: generateDocId('SASN'),
          employeeId: assignment.employeeId,
          shiftTypeId: assignment.shiftTypeId,
          shiftLocationId: assignment.shiftLocationId,
          companyId: assignment.companyId,
          startDate: dayAfter,
          endDate: assignment.endDate,
          docStatus: assignment.docStatus,
        },
      });
      return;
    }

    if (hasBefore && !hasAfter) {
      await tx.shiftAssignment.update({
        where: { id: assignment.id },
        data: { endDate: dayBefore },
      });
      return;
    }

    if (!hasBefore && hasAfter) {
      await tx.shiftAssignment.update({
        where: { id: assignment.id },
        data: { startDate: dayAfter },
      });
      return;
    }

    // Covers only this day but dates weren't both equal (shouldn't happen) — replace.
    await tx.shiftAssignment.delete({ where: { id: assignment.id } });
  }

  private async findEmployeeAssignmentOnDate(
    tx: Prisma.TransactionClient,
    employeeId: string,
    companyId: string,
    swapDate: Date,
    excludeId?: string,
  ) {
    const rows = await tx.shiftAssignment.findMany({
      where: {
        companyId,
        employeeId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    return pickAssignment(rows, swapDate);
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
