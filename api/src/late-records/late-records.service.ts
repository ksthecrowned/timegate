import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { SyncRecordsDto } from '../common/dto/sync-records.dto';
import { generateDocId } from '../common/utils/doc-id.util';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
import { CreateLateRecordDto } from './dto/create-late-record.dto';
import { UpdateLateRecordDto } from './dto/update-late-record.dto';
import { CloudflareR2Service } from '../storage/cloudflare-r2.service';

import type { UploadedFile } from '../common/upload/uploaded-file';
type LateRow = Prisma.TimeGateLateRecordGetPayload<{
  include: {
    employee: { select: typeof employeeSummarySelect };
  };
}>;

@Injectable()
export class LateRecordsService {
  constructor(
    private prisma: PrismaService,
    private managerScope: ManagerScopeService,
    private storage: CloudflareR2Service,
  ) {}

  async create(dto: CreateLateRecordDto, user: JwtUser) {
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

    const recordAt = new Date(dto.date);
    const recordDate = this.toDateOnly(dto.date);

    try {
      const created = await this.prisma.timeGateLateRecord.create({
        data: {
          id: generateDocId('LATE'),
          companyId: employee.companyId,
          employeeId: dto.employeeId,
          recordDate,
          recordAt,
          latenessMinutes: dto.latenessMinutes,
          justified: dto.justified ?? false,
          reason: dto.reason?.trim() || null,
          justificationFileUrl: dto.justificationFileUrl?.trim() || null,
        },
        include: {
          employee: { select: employeeSummarySelect },
        },
      });
      const justified = dto.justified ?? false;
      await this.syncTimesheetLateMinutes(
        created.employeeId,
        created.recordDate,
        justified ? 0 : created.latenessMinutes,
      );
      return this.toApiShape(created);
    } catch (e) {
      if (this.isUniqueViolation(e)) {
        throw new ConflictException('Un retard existe déjà pour cet employé à cette date');
      }
      throw e;
    }
  }

  async findAll(query: PaginationQueryDto, companyId?: string, user?: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const scopedEmployee = await this.managerScope.employeeFilter(user);

    const where: Prisma.TimeGateLateRecordWhereInput = {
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
      this.prisma.timeGateLateRecord.findMany({
        where,
        orderBy: { recordAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          employee: { select: employeeSummarySelect },
        },
      }),
      this.prisma.timeGateLateRecord.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toApiShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user: JwtUser) {
    const row = await this.prisma.timeGateLateRecord.findUnique({
      where: { id },
      include: {
        employee: { select: employeeSummarySelect },
      },
    });
    if (!row) throw new NotFoundException('Retard introuvable');
    this.assertCompanyAccess(user, row.companyId);
    await this.managerScope.assertEmployee(user, row.employeeId);
    return this.toApiShape(row);
  }

  async update(id: string, dto: UpdateLateRecordDto, user: JwtUser) {
    const existing = await this.prisma.timeGateLateRecord.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Retard introuvable');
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

    const updated = await this.prisma.timeGateLateRecord.update({
      where: { id },
      data: {
        ...(dto.employeeId
          ? { employeeId: nextEmployeeId, companyId: nextCompanyId }
          : {}),
        ...(dto.date
          ? {
              recordAt: new Date(dto.date),
              recordDate: this.toDateOnly(dto.date),
            }
          : {}),
        ...(dto.latenessMinutes !== undefined
          ? { latenessMinutes: dto.latenessMinutes }
          : {}),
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

    const justifiedChanged =
      typeof dto.justified === 'boolean' && dto.justified !== existing.justified;
    const minutesChanged =
      dto.latenessMinutes !== undefined && dto.latenessMinutes !== existing.latenessMinutes;
    const dateChanged = Boolean(dto.date);
    if (justifiedChanged || minutesChanged || dateChanged) {
      await this.syncTimesheetLateMinutes(
        updated.employeeId,
        updated.recordDate,
        updated.justified ? 0 : updated.latenessMinutes,
      );
      // If the work date moved, clear late minutes on the previous timesheet day.
      if (
        dateChanged &&
        existing.recordDate.toISOString().slice(0, 10) !==
          updated.recordDate.toISOString().slice(0, 10)
      ) {
        await this.syncTimesheetLateMinutes(existing.employeeId, existing.recordDate, 0);
      }
    }

    return this.toApiShape(updated);
  }

  async remove(id: string, user: JwtUser) {
    const existing = await this.prisma.timeGateLateRecord.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Retard introuvable');
    this.assertCompanyAccess(user, existing.companyId);
    await this.managerScope.assertEmployee(user, existing.employeeId);
    await this.prisma.timeGateLateRecord.delete({ where: { id } });
    return { id, deleted: true };
  }

  async uploadJustification(
    file: UploadedFile | undefined,
    user: JwtUser,
    employeeId: string,
  ) {
    if (!employeeId?.trim()) {
      throw new BadRequestException('Employé requis');
    }
    if (!file?.buffer?.length) {
      throw new BadRequestException('Fichier justificatif requis');
    }
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, companyId: true },
    });
    if (!employee?.companyId) throw new NotFoundException('Employé introuvable');
    this.assertCompanyAccess(user, employee.companyId);
    await this.managerScope.assertEmployee(user, employee.id);

    const url = await this.storage.uploadLateJustification({
      organizationId: employee.companyId,
      employeeId: employee.id,
      contentType: file.mimetype,
      buffer: file.buffer,
    });
    if (!url) {
      throw new BadRequestException('Stockage indisponible — réessayez plus tard');
    }
    return { url };
  }

  /** Sync late records from computed timesheet days (lateMinutes > 0). */
  async syncFromTimesheets(dto: SyncRecordsDto, user: JwtUser) {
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
    const days = await this.prisma.timeGateTimesheetDay.findMany({
      where: {
        companyId,
        workDate: { gte: from, lte: to },
        lateMinutes: { gt: 0 },
        ...(dto.employeeId ? { employeeId: dto.employeeId } : {}),
        employee: { ...(branchId ? { branchId } : {}), ...(scopedEmployee ? { AND: [scopedEmployee] } : {}) },
      },
      select: {
        id: true,
        employeeId: true,
        companyId: true,
        workDate: true,
        lateMinutes: true,
      },
    });

    let created = 0;
    let updated = 0;

    for (const day of days) {
      const recordAt = new Date(
        Date.UTC(
          day.workDate.getUTCFullYear(),
          day.workDate.getUTCMonth(),
          day.workDate.getUTCDate(),
          9,
          0,
          0,
        ),
      );

      const existing = await this.prisma.timeGateLateRecord.findUnique({
        where: {
          employeeId_recordDate: {
            employeeId: day.employeeId,
            recordDate: day.workDate,
          },
        },
      });

      if (existing) {
        if (existing.justified) {
          // Justification owns payroll: keep stored minutes, clear timesheet penalty.
          await this.syncTimesheetLateMinutes(day.employeeId, day.workDate, 0);
        } else {
          await this.prisma.timeGateLateRecord.update({
            where: { id: existing.id },
            data: {
              latenessMinutes: day.lateMinutes,
              timesheetDayId: day.id,
              recordAt,
            },
          });
        }
        updated += 1;
      } else {
        await this.prisma.timeGateLateRecord.create({
          data: {
            id: generateDocId('LATE'),
            companyId: day.companyId,
            employeeId: day.employeeId,
            recordDate: day.workDate,
            recordAt,
            latenessMinutes: day.lateMinutes,
            timesheetDayId: day.id,
            justified: false,
          },
        });
        created += 1;
      }
    }

    return { processed: days.length, created, updated, source: 'timesheets' };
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

  /** Keep timesheet late minutes in sync with justification for payroll. */
  private async syncTimesheetLateMinutes(
    employeeId: string,
    workDate: Date,
    lateMinutes: number,
  ) {
    await this.prisma.timeGateTimesheetDay.updateMany({
      where: { employeeId, workDate },
      data: { lateMinutes: Math.max(0, lateMinutes) },
    });
  }

  private toApiShape(row: LateRow) {
    return {
      id: row.id,
      employeeId: row.employeeId,
      companyId: row.companyId,
      attendanceId: row.attendanceId,
      date: row.recordAt.toISOString(),
      latenessMinutes: row.latenessMinutes,
      justified: row.justified,
      reason: row.reason,
      justificationFileUrl: row.justificationFileUrl,
      createdAt: row.createdAt.toISOString(),
      employee: toEmployeeSummary(row.employee) ?? undefined,
    };
  }
}
