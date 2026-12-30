import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LeaveCountMode, Prisma, TimeGateUserRole } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { PrismaService } from '../prisma/prisma.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { LeaveBalancesService } from '../leaves/leave-balances.service';
import { CreateLeaveTypeDto } from './dto/create-leave-type.dto';
import { UpdateLeaveTypeDto } from './dto/update-leave-type.dto';

@Injectable()
export class LeaveTypesService {
  constructor(
    private prisma: PrismaService,
    private leaveBalances: LeaveBalancesService,
  ) {}

  async create(dto: CreateLeaveTypeDto, companyId: string) {
    const name = dto.name.trim();
    const existing = await this.prisma.leaveType.findFirst({
      where: { companyId, leaveTypeName: name },
    });
    if (existing) {
      throw new ConflictException('Un type de congé porte déjà ce nom');
    }

    const created = await this.prisma.leaveType.create({
      data: {
        id: generateDocId('LTYP'),
        leaveTypeName: name,
        companyId,
        isLwp: dto.isLwp ?? false,
        isCarryForward: dto.isCarryForward ?? false,
        maxDaysPerYear: dto.maxDaysPerYear ?? null,
        countMode: dto.countMode ?? LeaveCountMode.WORKING_DAYS,
      },
    });
    return this.toApiShape(created);
  }

  async findAll(query: PaginationQueryDto, companyId?: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.LeaveTypeWhereInput = {
      ...(companyId ? { companyId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.leaveType.findMany({
        where,
        orderBy: { leaveTypeName: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.leaveType.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toApiShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user?: JwtUser) {
    const row = await this.prisma.leaveType.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Type de congé introuvable');
    if (user && row.companyId) this.assertCompanyAccess(user, row.companyId);
    return this.toApiShape(row);
  }

  async update(id: string, dto: UpdateLeaveTypeDto, user: JwtUser) {
    const current = await this.prisma.leaveType.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Type de congé introuvable');
    if (!current.companyId) throw new NotFoundException('Organisation introuvable');
    this.assertCompanyAccess(user, current.companyId);

    if (dto.name && dto.name.trim() !== current.leaveTypeName) {
      const clash = await this.prisma.leaveType.findFirst({
        where: { companyId: current.companyId, leaveTypeName: dto.name.trim() },
      });
      if (clash) throw new ConflictException('Un type de congé porte déjà ce nom');
    }

    // Les congés déjà acceptés suivent le nouveau décompte, dans la même transaction.
    const recount =
      dto.countMode && dto.countMode !== current.countMode
        ? (await this.leaveBalances.countModeChange(id, dto.countMode)).updates
        : [];

    const updateType = this.prisma.leaveType.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { leaveTypeName: dto.name.trim() } : {}),
        ...(dto.isLwp !== undefined ? { isLwp: dto.isLwp } : {}),
        ...(dto.isCarryForward !== undefined ? { isCarryForward: dto.isCarryForward } : {}),
        ...(dto.maxDaysPerYear !== undefined ? { maxDaysPerYear: dto.maxDaysPerYear } : {}),
        ...(dto.countMode !== undefined ? { countMode: dto.countMode } : {}),
      },
    });
    const [updated] = await this.prisma.$transaction([
      updateType,
      ...recount.map((leave) =>
        this.prisma.leaveApplication.update({
          where: { id: leave.id },
          data: { deductedDays: leave.deductedDays },
        }),
      ),
    ]);
    return this.toApiShape(updated);
  }

  /** Effet d'un changement de décompte sur les soldes, sans rien enregistrer. */
  async previewCountMode(id: string, countMode: LeaveCountMode, user: JwtUser) {
    await this.findOne(id, user);
    return (await this.leaveBalances.countModeChange(id, countMode)).summary;
  }

  async remove(id: string, user: JwtUser) {
    await this.findOne(id, user);
    await this.prisma.leaveType.delete({ where: { id } });
    return { id, deleted: true };
  }

  private assertCompanyAccess(user: JwtUser, companyId: string) {
    if (user.role === PLATFORM_ADMIN) return;
    if (!user.companyId || user.companyId !== companyId) {
      throw new ForbiddenException('Accès refusé pour cette organisation');
    }
  }

  private toApiShape(row: {
    id: string;
    leaveTypeName: string;
    companyId: string | null;
    isLwp: boolean;
    isCarryForward: boolean;
    maxDaysPerYear: number | null;
    countMode: LeaveCountMode;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: row.id,
      name: row.leaveTypeName,
      leaveTypeName: row.leaveTypeName,
      companyId: row.companyId,
      isLwp: row.isLwp,
      isCarryForward: row.isCarryForward,
      maxDaysPerYear: row.maxDaysPerYear,
      countMode: row.countMode,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
