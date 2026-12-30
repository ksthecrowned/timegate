import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
import {
  assignmentLevel,
  assignmentsConflict,
  compareAssignments,
  dateKey,
  isNestedIn,
  samePeriod,
  type AssignmentPeriod,
} from '../common/utils/assignment-precedence.util';
import { AuditTrailService } from '../audit/audit-trail.service';
import { CreateShiftAssignmentDto } from './dto/create-shift-assignment.dto';
import { CloseShiftAssignmentDto } from './dto/close-shift-assignment.dto';
import { ShiftAssignmentQueryDto } from './dto/shift-assignment-query.dto';
import { UpdateShiftAssignmentDto } from './dto/update-shift-assignment.dto';

type ExistingAssignment = Prisma.ShiftAssignmentGetPayload<{
  include: { shiftType: { select: { shiftName: true } } };
}>;

@Injectable()
export class ShiftAssignmentsService {
  constructor(
    private prisma: PrismaService,
    private auditTrail: AuditTrailService,
    private managerScope: ManagerScopeService,
  ) {}

  async create(dto: CreateShiftAssignmentDto, user: JwtUser) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      select: { id: true, companyId: true, homeLocationId: true, branchId: true },
    });
    if (!employee) throw new NotFoundException('Employé introuvable');
    this.assertCompanyAccess(user, employee.companyId);
    await this.managerScope.assertEmployee(user, employee.id);

    const shiftType = await this.prisma.shiftType.findUnique({ where: { id: dto.shiftTypeId } });
    if (!shiftType) throw new NotFoundException('Horaire introuvable');
    this.assertCompanyAccess(user, shiftType.companyId);

    if (dto.shiftLocationId) {
      await this.ensureShiftLocationForCompany(dto.shiftLocationId, employee.companyId);
    }

    let locationId = dto.locationId ?? employee.homeLocationId ?? null;
    if (!locationId && employee.branchId) {
      const loc = await this.prisma.timeGateLocation.findUnique({
        where: { branchId: employee.branchId },
        select: { id: true },
      });
      locationId = loc?.id ?? null;
    }
    if (dto.locationId) {
      const loc = await this.prisma.timeGateLocation.findUnique({
        where: { id: dto.locationId },
        select: { id: true, companyId: true },
      });
      if (!loc || loc.companyId !== employee.companyId) {
        throw new NotFoundException('Site introuvable');
      }
    }

    const startDate = dto.startDate ? this.toDateOnly(dto.startDate) : null;
    const endDate = dto.endDate ? this.toDateOnly(dto.endDate) : null;
    if (startDate && endDate && startDate > endDate) {
      throw new BadRequestException('La date de début doit précéder la date de fin');
    }

    if (dto.replaceOverlaps && (!startDate || !endDate)) {
      throw new BadRequestException('Indiquez une date de début et une date de fin');
    }

    const { row, replaced } = await this.prisma.$transaction(async (tx) => {
      const existing = await this.lockEmployeeAssignments(tx, employee.id);
      const replaced: string[] = [];
      if (dto.replaceOverlaps) {
        const same = await this.makeRoom(tx, existing, { startDate, endDate }, replaced);
        if (same) {
          const row = await tx.shiftAssignment.update({
            where: { id: same.id },
            data: {
              shiftTypeId: shiftType.id,
              ...(dto.locationId ? { locationId: dto.locationId } : {}),
              ...(dto.shiftLocationId ? { shiftLocationId: dto.shiftLocationId } : {}),
            },
            include: this.defaultInclude(),
          });
          replaced.push(this.describe(same));
          return { row, replaced };
        }
      } else {
        this.assertNoConflict(existing, { startDate, endDate });
      }
      const row = await tx.shiftAssignment.create({
        data: {
          id: generateDocId('SASN'),
          employeeId: employee.id,
          shiftTypeId: shiftType.id,
          locationId,
          shiftLocationId: dto.shiftLocationId ?? null,
          companyId: employee.companyId,
          startDate,
          endDate,
        },
        include: this.defaultInclude(),
      });
      return { row, replaced };
    });

    if (replaced.length > 0) {
      await this.auditTrail.record({
        userId: user.sub,
        companyId: employee.companyId,
        action: 'SHIFT_ASSIGNMENT_REPLACE',
        entity: 'ShiftAssignment',
        entityId: row.id,
        reason: 'Horaire changé depuis le planning',
        before: { assignments: replaced },
        after: { shiftTypeId: shiftType.id, startDate: dto.startDate, endDate: dto.endDate },
        extra: { employeeId: employee.id },
      });
    }
    return this.toApiShape(row);
  }

  async findAll(query: ShiftAssignmentQueryDto, user: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const scope = await this.managerScope.employeeFilter(user);
    const where: Prisma.ShiftAssignmentWhereInput = {
      ...(scope ? { AND: [{ employee: scope }] } : {}),
      ...(user.role === PLATFORM_ADMIN ? {} : { companyId: user.companyId }),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.shiftTypeId ? { shiftTypeId: query.shiftTypeId } : {}),
      ...(query.shiftLocationId ? { shiftLocationId: query.shiftLocationId } : {}),
      ...(query.resolvedBranchId()
        ? { employee: { branchId: query.resolvedBranchId() } }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.shiftAssignment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: this.defaultInclude(),
      }),
      this.prisma.shiftAssignment.count({ where }),
    ]);

    // Les doublons se cherchent parmi toutes les affectations des employés de la page.
    const all = await this.prisma.shiftAssignment.findMany({
      where: { employeeId: { in: [...new Set(items.map((row) => row.employeeId))] } },
      select: { id: true, employeeId: true, startDate: true, endDate: true },
    });
    const byEmployee = new Map<string, typeof all>();
    for (const row of all) byEmployee.set(row.employeeId, [...(byEmployee.get(row.employeeId) ?? []), row]);

    return {
      data: items.map((row) => ({
        ...this.toApiShape(row),
        conflictsWith: (byEmployee.get(row.employeeId) ?? [])
          .filter((other) => other.id !== row.id && assignmentsConflict(row, other))
          .map((other) => other.id),
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user: JwtUser) {
    const row = await this.prisma.shiftAssignment.findUnique({
      where: { id },
      include: this.defaultInclude(),
    });
    if (!row) throw new NotFoundException('Affectation introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);
    return this.toApiShape(row);
  }

  async update(id: string, dto: UpdateShiftAssignmentDto, user: JwtUser) {
    const current = await this.prisma.shiftAssignment.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Affectation introuvable');
    this.assertCompanyAccess(user, current.companyId);
    await this.managerScope.assertEmployee(user, current.employeeId);

    if (dto.employeeId) {
      const employee = await this.prisma.employee.findUnique({
        where: { id: dto.employeeId },
        select: { id: true, companyId: true },
      });
      if (!employee) throw new NotFoundException('Employé introuvable');
      this.assertCompanyAccess(user, employee.companyId);
      await this.managerScope.assertEmployee(user, employee.id);
    }
    if (dto.shiftTypeId) {
      const shiftType = await this.prisma.shiftType.findUnique({ where: { id: dto.shiftTypeId } });
      if (!shiftType) throw new NotFoundException('Horaire introuvable');
      this.assertCompanyAccess(user, shiftType.companyId);
    }
    if (dto.shiftLocationId) {
      await this.ensureShiftLocationForCompany(dto.shiftLocationId, current.companyId);
    }

    const startDate =
      dto.startDate !== undefined
        ? dto.startDate
          ? this.toDateOnly(dto.startDate)
          : null
        : undefined;
    const endDate =
      dto.endDate !== undefined ? (dto.endDate ? this.toDateOnly(dto.endDate) : null) : undefined;
    const nextStart = startDate !== undefined ? startDate : current.startDate;
    const nextEnd = endDate !== undefined ? endDate : current.endDate;
    if (nextStart && nextEnd && nextStart > nextEnd) {
      throw new BadRequestException('La date de début doit précéder la date de fin');
    }

    const employeeId = dto.employeeId ?? current.employeeId;
    const moved =
      employeeId !== current.employeeId || !samePeriod(current, { startDate: nextStart, endDate: nextEnd });

    const updated = await this.prisma.$transaction(async (tx) => {
      // Un doublon déjà en place reste modifiable : seul un changement de dates ou d'employé est contrôlé.
      if (moved) {
        const others = (await this.lockEmployeeAssignments(tx, employeeId)).filter((row) => row.id !== id);
        this.assertNoConflict(others, { startDate: nextStart, endDate: nextEnd });
      }
      return tx.shiftAssignment.update({
        where: { id },
        data: {
          ...(dto.employeeId !== undefined ? { employeeId: dto.employeeId } : {}),
          ...(dto.shiftTypeId !== undefined ? { shiftTypeId: dto.shiftTypeId } : {}),
          ...(dto.shiftLocationId !== undefined ? { shiftLocationId: dto.shiftLocationId } : {}),
          ...(dto.locationId !== undefined ? { locationId: dto.locationId || null } : {}),
          ...(startDate !== undefined ? { startDate } : {}),
          ...(endDate !== undefined ? { endDate } : {}),
        },
        include: this.defaultInclude(),
      });
    });
    return this.toApiShape(updated);
  }

  async remove(id: string, user: JwtUser) {
    await this.findOne(id, user);
    await this.prisma.shiftAssignment.delete({ where: { id } });
    return { id, deleted: true };
  }

  /**
   * Clôture une affectation (endDate) sans supprimer l’employé.
   * Optionnellement soft-end du contrat courant (fin de mission / mis à disposition).
   */
  async close(id: string, dto: CloseShiftAssignmentDto, user: JwtUser) {
    const current = await this.prisma.shiftAssignment.findUnique({
      where: { id },
      include: this.defaultInclude(),
    });
    if (!current) throw new NotFoundException('Affectation introuvable');
    this.assertCompanyAccess(user, current.companyId);
    await this.managerScope.assertEmployee(user, current.employeeId);
    if (!current.companyId) {
      throw new BadRequestException('Affectation sans société');
    }
    const companyId = current.companyId;

    const endDate = dto.endDate
      ? this.toDateOnly(dto.endDate)
      : this.toDateOnly(new Date().toISOString().slice(0, 10));

    if (current.startDate && current.startDate > endDate) {
      throw new BadRequestException('La date de fin doit suivre la date de début');
    }

    const before = {
      endDate: current.endDate ? current.endDate.toISOString().slice(0, 10) : null,
    };

    const updated = await this.prisma.shiftAssignment.update({
      where: { id },
      data: { endDate },
      include: this.defaultInclude(),
    });

    let contractEnded: { id: string; expiresAt: string | null } | null = null;
    if (dto.endCurrentContract) {
      const contract = await this.prisma.timeGateEmployeeContract.findFirst({
        where: {
          employeeId: current.employeeId,
          companyId,
          isCurrent: true,
        },
        orderBy: { signedAt: 'desc' },
      });
      if (contract) {
        const ended = await this.prisma.timeGateEmployeeContract.update({
          where: { id: contract.id },
          data: {
            isCurrent: false,
            expiresAt: endDate,
            ...(dto.reason
              ? {
                  notes: [contract.notes, `Clôturé: ${dto.reason.trim()}`]
                    .filter(Boolean)
                    .join(' — ')
                    .slice(0, 2000),
                }
              : {}),
          },
        });
        contractEnded = {
          id: ended.id,
          expiresAt: ended.expiresAt ? ended.expiresAt.toISOString().slice(0, 10) : null,
        };
        await this.auditTrail.record({
          userId: user.sub,
          companyId,
          action: 'CONTRACT_SOFT_END',
          entity: 'TimeGateEmployeeContract',
          entityId: ended.id,
          reason: dto.reason ?? 'Fin de mission / clôture affectation',
          before: { isCurrent: true, expiresAt: contract.expiresAt },
          after: { isCurrent: false, expiresAt: ended.expiresAt },
          extra: { shiftAssignmentId: id, employeeId: current.employeeId },
        });
      }
    }

    await this.auditTrail.record({
      userId: user.sub,
      companyId,
      action: 'SHIFT_ASSIGNMENT_CLOSE',
      entity: 'ShiftAssignment',
      entityId: id,
      reason: dto.reason ?? 'Clôture d’affectation',
      before,
      after: { endDate: endDate.toISOString().slice(0, 10) },
      extra: {
        employeeId: current.employeeId,
        contractEndedId: contractEnded?.id ?? null,
      },
    });

    return {
      ...this.toApiShape(updated),
      closed: true,
      contractEnded,
    };
  }

  /** Affectations de l'employé, protégées d'une création simultanée jusqu'à la fin de la transaction. */
  private async lockEmployeeAssignments(tx: Prisma.TransactionClient, employeeId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`shift-assignment:${employeeId}`}))`;
    return tx.shiftAssignment.findMany({
      where: { employeeId },
      include: { shiftType: { select: { shiftName: true } } },
    });
  }

  private assertNoConflict(existing: ExistingAssignment[], period: AssignmentPeriod) {
    const conflict = existing.filter((row) => assignmentsConflict(row, period)).sort(compareAssignments)[0];
    if (!conflict) return;
    throw new ConflictException(
      `Cet employé a déjà une affectation sur ces dates : ${this.describe(conflict)}. Modifiez-la, clôturez-la ou choisissez d’autres dates.`,
    );
  }

  /**
   * Libère la période choisie au planning. Rend l'affectation aux mêmes dates, à modifier sur place.
   * Les exceptions posées plus loin dans la période sont gardées.
   */
  private async makeRoom(
    tx: Prisma.TransactionClient,
    existing: ExistingAssignment[],
    period: AssignmentPeriod,
    replaced: string[],
  ): Promise<ExistingAssignment | null> {
    const from = period.startDate!;
    const to = period.endDate!;
    for (const row of existing) {
      if (samePeriod(row, period)) continue;
      // Plus courte et commençant le jour choisi : elle l'emporterait sur le nouvel horaire.
      if (row.startDate && dateKey(row.startDate) === dateKey(from) && isNestedIn(row, period)) {
        await tx.shiftAssignment.delete({ where: { id: row.id } });
        replaced.push(this.describe(row));
        continue;
      }
      if (!assignmentsConflict(row, period)) continue;
      const kept =
        row.startDate! < from
          ? { startDate: row.startDate, endDate: this.addDays(from, -1) }
          : { startDate: this.addDays(to, 1), endDate: row.endDate };
      // Réduite à un jour qui a déjà son propre changement : elle ne servirait plus.
      const useless =
        assignmentLevel(kept) === 0 && existing.some((other) => other.id !== row.id && samePeriod(other, kept));
      if (useless) await tx.shiftAssignment.delete({ where: { id: row.id } });
      else await tx.shiftAssignment.update({ where: { id: row.id }, data: kept });
      replaced.push(this.describe(row));
    }
    return existing.filter((row) => samePeriod(row, period)).sort(compareAssignments)[0] ?? null;
  }

  private describe(row: ExistingAssignment): string {
    const day = (date: Date) => dateKey(date).split('-').reverse().join('/');
    const { startDate, endDate } = row;
    const period =
      startDate && endDate
        ? assignmentLevel(row) === 0
          ? `le ${day(startDate)}`
          : `du ${day(startDate)} au ${day(endDate)}`
        : startDate
          ? `depuis le ${day(startDate)}, sans date de fin`
          : endDate
            ? `jusqu’au ${day(endDate)}`
            : 'sans date';
    return `« ${row.shiftType.shiftName} », ${period}`;
  }

  private addDays(date: Date, days: number): Date {
    return new Date(date.getTime() + days * 86_400_000);
  }

  private defaultInclude() {
    return {
      employee: { select: employeeSummarySelect },
      shiftType: { select: { id: true, shiftName: true, branchId: true } },
      shiftLocation: { select: { id: true, locationName: true } },
      location: { select: { id: true, name: true, type: true } },
    } as const;
  }

  private async ensureShiftLocation(id: string) {
    const row = await this.prisma.shiftLocation.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Zone introuvable');
    return row;
  }

  private async ensureShiftLocationForCompany(id: string, companyId: string | null) {
    const row = await this.ensureShiftLocation(id);
    if (!companyId) {
      throw new NotFoundException('Zone introuvable');
    }
    if (!row.branchId) {
      throw new BadRequestException('Cette zone n’est rattachée à aucun site');
    }
    const branch = await this.prisma.branch.findUnique({
      where: { id: row.branchId },
      select: { companyId: true },
    });
    if (!branch || branch.companyId !== companyId) {
      throw new NotFoundException('Zone introuvable');
    }
    return row;
  }

  private toDateOnly(value: string): Date {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Date invalide');
    }
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  }

  private assertCompanyAccess(user: JwtUser, companyId: string | null) {
    if (user.role === PLATFORM_ADMIN) return;
    if (!companyId || !user.companyId || user.companyId !== companyId) {
      throw new NotFoundException('Affectation introuvable');
    }
  }

  private toApiShape(
    row: Prisma.ShiftAssignmentGetPayload<{ include: ReturnType<ShiftAssignmentsService['defaultInclude']> }>,
  ) {
    return {
      id: row.id,
      employeeId: row.employeeId,
      shiftTypeId: row.shiftTypeId,
      shiftLocationId: row.shiftLocationId,
      locationId: row.locationId,
      companyId: row.companyId,
      startDate: row.startDate ? row.startDate.toISOString() : null,
      endDate: row.endDate ? row.endDate.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      employee: toEmployeeSummary(row.employee) ?? undefined,
      shiftType: row.shiftType
        ? { id: row.shiftType.id, name: row.shiftType.shiftName, branchId: row.shiftType.branchId }
        : undefined,
      shiftLocation: row.shiftLocation
        ? { id: row.shiftLocation.id, name: row.shiftLocation.locationName }
        : undefined,
      location: row.location
        ? { id: row.location.id, name: row.location.name, type: row.location.type }
        : undefined,
    };
  }
}
