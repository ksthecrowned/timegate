import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttendanceStatus, Prisma, TimeGateUserRole } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { SyncRecordsDto } from '../common/dto/sync-records.dto';
import { generateDocId } from '../common/utils/doc-id.util';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
import { CreateAbsenceDto } from './dto/create-absence.dto';
import { UpdateAbsenceDto } from './dto/update-absence.dto';
import { PunchWindowService } from '../attendance/punch-window.service';

type AbsenceRow = Prisma.TimeGateAbsenceRecordGetPayload<{
  include: {
    employee: { select: typeof employeeSummarySelect };
  };
}>;

@Injectable()
export class AbsencesService {
  constructor(
    private prisma: PrismaService,
    private managerScope: ManagerScopeService,
    private punchWindows: PunchWindowService,
  ) {}

  async create(dto: CreateAbsenceDto, user: JwtUser) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      select: { id: true, companyId: true },
    });
    if (!employee) throw new NotFoundException('Employé introuvable');
    if (!employee.companyId) {
      throw new BadRequestException('Cet employé n’est lié à aucune organisation');
    }
    this.assertCompanyAccess(user, employee.companyId);
    await this.managerScope.assertEmployee(user, employee.id);

    const recordDate = this.toDateOnly(dto.date);
    const windows = await this.punchWindows.resolveForEmployee(dto.employeeId, recordDate);
    if (!windows) {
      throw new BadRequestException(
        "Impossible de créer une absence : ce jour n'est pas prévu dans le planning de l'employé (affectation, horaire ou défaut entreprise).",
      );
    }

    try {
      const created = await this.prisma.timeGateAbsenceRecord.create({
        data: {
          id: generateDocId('ABS'),
          companyId: employee.companyId,
          employeeId: dto.employeeId,
          recordDate,
          justified: dto.justified ?? false,
          reason: dto.reason?.trim() || null,
          justificationFileUrl: dto.justificationFileUrl?.trim() || null,
        },
        include: {
          employee: { select: employeeSummarySelect },
        },
      });
      return this.toApiShape(created);
    } catch (e) {
      if (this.isUniqueViolation(e)) {
        throw new ConflictException('Une absence existe déjà pour cet employé à cette date');
      }
      throw e;
    }
  }

  async findAll(query: PaginationQueryDto, companyId?: string, user?: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const scopedEmployee = await this.managerScope.employeeFilter(user);

    const where: Prisma.TimeGateAbsenceRecordWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(scopedEmployee ? { employee: scopedEmployee } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.from || query.to
        ? {
            recordDate: {
              ...(query.from ? { gte: this.toDateOnly(query.from) } : {}),
              ...(query.to ? { lte: this.toDateOnly(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.timeGateAbsenceRecord.findMany({
        where,
        orderBy: { recordDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          employee: { select: employeeSummarySelect },
        },
      }),
      this.prisma.timeGateAbsenceRecord.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toApiShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user: JwtUser) {
    const row = await this.prisma.timeGateAbsenceRecord.findUnique({
      where: { id },
      include: {
        employee: { select: employeeSummarySelect },
      },
    });
    if (!row) throw new NotFoundException('Absence introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);
    return this.toApiShape(row);
  }

  async update(id: string, dto: UpdateAbsenceDto, user: JwtUser) {
    const existing = await this.prisma.timeGateAbsenceRecord.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Absence introuvable');
    this.assertCompanyAccess(user, existing.companyId);
    await this.managerScope.assertEmployee(user, existing.employeeId);

    let nextEmployeeId = existing.employeeId;
    let nextCompanyId = existing.companyId;
    if (dto.employeeId && dto.employeeId !== existing.employeeId) {
      const employee = await this.prisma.employee.findUnique({
        where: { id: dto.employeeId },
        select: { id: true, companyId: true },
      });
      if (!employee?.companyId) throw new NotFoundException('Employé introuvable');
      this.assertCompanyAccess(user, employee.companyId);
      await this.managerScope.assertEmployee(user, employee.id);
      if (employee.companyId !== existing.companyId) {
        throw new ForbiddenException('Accès refusé pour cette organisation');
      }
      nextEmployeeId = employee.id;
      nextCompanyId = employee.companyId;
    }

    const updated = await this.prisma.timeGateAbsenceRecord.update({
      where: { id },
      data: {
        ...(dto.employeeId
          ? { employeeId: nextEmployeeId, companyId: nextCompanyId }
          : {}),
        ...(dto.date ? { recordDate: this.toDateOnly(dto.date) } : {}),
        ...(typeof dto.justified === 'boolean' ? { justified: dto.justified } : {}),
        ...(dto.reason !== undefined ? { reason: dto.reason?.trim() || null } : {}),
        ...(dto.justificationFileUrl !== undefined
          ? { justificationFileUrl: dto.justificationFileUrl?.trim() || null }
          : {}),
      },
      include: {
        employee: { select: employeeSummarySelect },
      },
    });

    return this.toApiShape(updated);
  }

  async remove(id: string, user: JwtUser) {
    const existing = await this.prisma.timeGateAbsenceRecord.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Absence introuvable');
    this.assertCompanyAccess(user, existing.companyId);
    await this.managerScope.assertEmployee(user, existing.employeeId);
    await this.prisma.timeGateAbsenceRecord.delete({ where: { id } });
    return { id, deleted: true };
  }

  /** Sync absence records from daily attendance (status ABSENT). */
  async syncFromAttendance(dto: SyncRecordsDto, user: JwtUser) {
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
    const attendances = await this.prisma.attendance.findMany({
      where: {
        companyId,
        status: AttendanceStatus.ABSENT,
        attendanceDate: { gte: from, lte: to },
        ...(dto.employeeId ? { employeeId: dto.employeeId } : {}),
        employee: { ...(branchId ? { branchId } : {}), ...(scopedEmployee ? { AND: [scopedEmployee] } : {}) },
      },
      select: {
        id: true,
        employeeId: true,
        companyId: true,
        attendanceDate: true,
      },
    });

    let created = 0;
    let updated = 0;

    for (const row of attendances) {
      const existing = await this.prisma.timeGateAbsenceRecord.findUnique({
        where: {
          employeeId_recordDate: {
            employeeId: row.employeeId,
            recordDate: row.attendanceDate,
          },
        },
      });

      if (existing) {
        await this.prisma.timeGateAbsenceRecord.update({
          where: { id: existing.id },
          data: { attendanceId: row.id },
        });
        updated += 1;
      } else {
        await this.prisma.timeGateAbsenceRecord.create({
          data: {
            id: generateDocId('ABS'),
            companyId: row.companyId!,
            employeeId: row.employeeId,
            recordDate: row.attendanceDate,
            attendanceId: row.id,
            justified: false,
          },
        });
        created += 1;
      }
    }

    return { processed: attendances.length, created, updated, source: 'attendance' };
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

  private isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
    );
  }

  private toDateOnly(value: string | Date): Date {
    const d = value instanceof Date ? value : new Date(value);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  private toApiShape(row: AbsenceRow) {
    return {
      id: row.id,
      employeeId: row.employeeId,
      companyId: row.companyId,
      date: row.recordDate.toISOString(),
      justified: row.justified,
      reason: row.reason,
      justificationFileUrl: row.justificationFileUrl,
      createdAt: row.createdAt.toISOString(),
      employee: toEmployeeSummary(row.employee) ?? undefined,
    };
  }
}
