import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeeStatus, Prisma, TimeGateUserRole } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import * as bcrypt from 'bcrypt';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { CloudflareR2Service } from '../storage/cloudflare-r2.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { BulkImportResultDto, BulkEmployeeRowDto } from './dto/bulk-create-employees.dto';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { EmployeeQueryDto } from './dto/employee-query.dto';
import { EmployeeContractQueryDto } from './dto/employee-contract-query.dto';
import { CreateEmployeeContractDto } from './dto/create-employee-contract.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { SetKioskPinDto } from './dto/set-kiosk-pin.dto';
import { SetNfcBadgeDto } from './dto/set-nfc-badge.dto';
import { UpdateEmployeeContractDto } from './dto/update-employee-contract.dto';

import { SubscriptionQuotaService } from '../saas/subscription-quota.service';
import { PayGroupsService } from '../pay-groups/pay-groups.service';
import { CompensationGridService } from '../compensation-grid/compensation-grid.service';
import { EmployeeCompensationService } from '../employee-compensation/employee-compensation.service';
import { fromDecimal, roundMoney } from '../common/utils/money.util';

import type { UploadedFile } from '../common/upload/uploaded-file';
@Injectable()
export class EmployeesService {
  constructor(
    private prisma: PrismaService,
    private readonly managerScope: ManagerScopeService,
    private readonly storage: CloudflareR2Service,
    private readonly subscriptionQuota: SubscriptionQuotaService,
    private readonly payGroups: PayGroupsService,
    private readonly compensationGrid: CompensationGridService,
    private readonly employeeCompensation: EmployeeCompensationService,
  ) {}

  async create(dto: CreateEmployeeDto, user: JwtUser) {
    return this.createOne(dto, user);
  }

  async bulkCreate(employees: BulkEmployeeRowDto[], user: JwtUser) {
    const created: BulkImportResultDto['employees'] = [];
    const errors: BulkImportResultDto['errors'] = [];
    const seenEmails = new Set<string>();

    for (let index = 0; index < employees.length; index++) {
      const row = index + 1;
      const dto = employees[index];

      if (dto.email) {
        const emailKey = dto.email.trim().toLowerCase();
        if (seenEmails.has(emailKey)) {
          errors.push({ row, message: 'E-mail déjà utilisé plus haut dans le fichier' });
          continue;
        }
        seenEmails.add(emailKey);
      }

      try {
        const employee = await this.createOne(dto as CreateEmployeeDto, user);
        created.push({
          row,
          id: employee.id,
          firstName: employee.firstName,
          lastName: employee.lastName,
        });
      } catch (error) {
        errors.push({
          row,
          message: this.extractErrorMessage(error),
        });
      }
    }

    return {
      created: created.length,
      failed: errors.length,
      employees: created,
      errors,
    } satisfies BulkImportResultDto;
  }

  private async createOne(dto: CreateEmployeeDto, user: JwtUser) {
    const branchId = dto.branchId;
    if (!branchId) {
      throw new BadRequestException('Site requis');
    }

    const branch = await this.ensureBranch(branchId);
    this.assertCompanyAccess(user, branch.companyId);
    await this.subscriptionQuota.assertCanAddEmployee(branch.companyId);
    if (dto.defaultShiftId) {
      await this.ensureShiftType(dto.defaultShiftId, branch.companyId, branchId);
    }
    if (dto.departmentId) {
      await this.ensureDepartment(dto.departmentId, branch.companyId);
    }
    if (dto.designationId) {
      await this.ensureDesignation(dto.designationId, branch.companyId);
    }
    if (dto.employmentTypeId) {
      await this.ensureEmploymentType(dto.employmentTypeId, branch.companyId);
    }
    if (dto.holidayListId) {
      await this.ensureHolidayList(dto.holidayListId, branch.companyId);
    }
    const employeeName = `${dto.firstName} ${dto.lastName}`.trim();
    const email = dto.email?.trim().toLowerCase() || undefined;

    if (email) {
      const exists = await this.prisma.employee.findFirst({
        where: { personalEmail: { equals: email, mode: 'insensitive' }, companyId: branch.companyId },
      });
      if (exists) {
        throw new ConflictException('Un employé utilise déjà cet e-mail');
      }
    }

    let payGroupId = dto.payGroupId?.trim() || null;
    if (payGroupId) {
      await this.ensurePayGroup(payGroupId, branch.companyId);
    } else {
      const defaultGroup = await this.payGroups.ensureDefaultForCompany(branch.companyId);
      payGroupId = defaultGroup.id;
    }

    const homeLocation = await this.prisma.timeGateLocation.findUnique({
      where: { branchId },
      select: { id: true },
    });

    const created = await this.prisma.employee.create({
      data: {
        id: generateDocId('EMP'),
        employeeName,
        firstName: dto.firstName,
        lastName: dto.lastName,
        personalEmail: email,
        dateOfBirth: dto.birthDate ? new Date(dto.birthDate) : undefined,
        gender: dto.gender,
        nationality: dto.nationality,
        maritalStatus: dto.maritalStatus,
        addressLine1: dto.addressLine1,
        addressLine2: dto.addressLine2,
        cityId: dto.cityId,
        countryId: dto.countryId,
        province: dto.province,
        postalCode: dto.postalCode,
        emergencyContactName: dto.emergencyContactName,
        emergencyContactPhone: dto.emergencyContactPhone,
        nationalIdNumber: dto.nationalIdNumber,
        passportNumber: dto.passportNumber,
        cellNumber: dto.phone ?? dto.whatsappPhone,
        dateOfJoining: dto.hireDate ? new Date(dto.hireDate) : undefined,
        companyId: branch.companyId,
        branchId,
        homeLocationId: homeLocation?.id ?? null,
        defaultShiftId: dto.defaultShiftId,
        departmentId: dto.departmentId,
        designationId: dto.designationId,
        employmentTypeId: dto.employmentTypeId,
        holidayListId: dto.holidayListId,
        payGroupId,
        payDueDayOverride: dto.payDueDayOverride,
        status: dto.isActive === false ? EmployeeStatus.INACTIVE : EmployeeStatus.ACTIVE,
        faceEmbedding: dto.faceEmbedding as Prisma.InputJsonValue | undefined,
      },
      include: this.employeeIncludes(),
    });

    return this.toLegacyEmployeeShape(created);
  }

  private extractErrorMessage(error: unknown): string {
    if (error instanceof BadRequestException || error instanceof ConflictException || error instanceof NotFoundException) {
      const response = error.getResponse();
      if (typeof response === 'string') return response;
      if (typeof response === 'object' && response && 'message' in response) {
        const message = (response as { message?: string | string[] }).message;
        return Array.isArray(message) ? message.join(', ') : String(message);
      }
    }
    if (error instanceof Error) return error.message;
    return 'Erreur inattendue';
  }

  async findAll(query: EmployeeQueryDto, user?: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const branchId = query.branchId;
    const companyId =
      user?.role === PLATFORM_ADMIN ? undefined : user?.companyId ?? undefined;
    const scopedEmployee = await this.managerScope.employeeFilter(user);
    const where: Prisma.EmployeeWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(scopedEmployee ? { AND: [scopedEmployee] } : {}),
      ...(branchId ? { branchId } : {}),
      ...(query.employeeId ? { id: query.employeeId } : {}),
      ...(typeof query.isActive === 'boolean'
        ? { status: query.isActive ? EmployeeStatus.ACTIVE : EmployeeStatus.INACTIVE }
        : {}),
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { employeeName: { contains: query.search, mode: 'insensitive' } },
              { personalEmail: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: this.employeeIncludes(),
      }),
      this.prisma.employee.count({ where }),
    ]);
    const data = items.map((item) => ({
      ...this.toLegacyEmployeeShape(item),
      hasFaceEmbedding: Array.isArray(item.faceEmbedding),
      hasKioskPin: Boolean(item.kioskPinHash),
      hasNfcBadge: Boolean(item.nfcBadgeUid),
      userId: item.userId,
    }));
    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string, user?: JwtUser) {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      include: {
        ...this.employeeIncludes(),
        user: { select: { id: true, email: true, passwordHash: true } },
      },
    });
    if (!employee) {
      throw new NotFoundException('Employé introuvable');
    }
    if (user) {
      this.assertCompanyAccess(user, employee.companyId);
      // Un responsable limité à ses sites ne voit pas (et ne donne pas de PIN à) un employé d'ailleurs.
      await this.managerScope.assertEmployee(user, id);
    }
    return {
      ...this.toLegacyEmployeeShape(employee),
      hasFaceEmbedding: Array.isArray(employee.faceEmbedding),
      hasKioskPin: Boolean(employee.kioskPinHash),
      hasNfcBadge: Boolean(employee.nfcBadgeUid),
      nfcBadgeUid: employee.nfcBadgeUid,
      userId: employee.userId,
      linkedUser: employee.user
        ? { id: employee.user.id, email: employee.user.email, hasPassword: Boolean(employee.user.passwordHash) }
        : null,
    };
  }

  /**
   * Rémunération mensuelle fixe (grille + indemnités) et résultat du mois civil précédent.
   */
  async getCompensationSummary(id: string, user: JwtUser) {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      select: {
        id: true,
        companyId: true,
        designationId: true,
        employmentTypeId: true,
        salaryCurrency: true,
      },
    });
    if (!employee) throw new NotFoundException('Employé introuvable');
    this.assertCompanyAccess(user, employee.companyId);
    await this.managerScope.assertEmployee(user, employee.id);

    const asOf = new Date();
    let baseSalary = 0;
    let baseSource: 'GRID' | 'NONE' = 'NONE';

    if (employee.designationId && employee.employmentTypeId) {
      const grid = await this.compensationGrid.findEffective(
        employee.companyId,
        employee.designationId,
        employee.employmentTypeId,
        asOf,
      );
      if (grid) {
        baseSalary = fromDecimal(grid.baseSalary);
        baseSource = 'GRID';
      }
    }

    const fixedItems = await this.employeeCompensation.findActiveForEmployee(
      employee.companyId,
      employee.id,
      asOf,
    );
    let fixedAllowances = 0;
    let fixedDeductions = 0;
    const allowances: { label: string; amount: number }[] = [];
    const deductions: { label: string; amount: number }[] = [];
    for (const item of fixedItems) {
      const amount = fromDecimal(item.amount);
      if (item.kind === 'ALLOWANCE') {
        fixedAllowances += amount;
        allowances.push({ label: item.label, amount });
      } else {
        fixedDeductions += amount;
        deductions.push({ label: item.label, amount });
      }
    }
    fixedAllowances = roundMoney(fixedAllowances);
    fixedDeductions = roundMoney(fixedDeductions);
    baseSalary = roundMoney(baseSalary);

    const fixedMonthly = roundMoney(baseSalary + fixedAllowances);
    const fixedMonthlyNet = roundMoney(fixedMonthly - fixedDeductions);

    const now = new Date();
    const lastMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const lastYear = lastMonthDate.getUTCFullYear();
    const lastMonth = lastMonthDate.getUTCMonth() + 1;

    const lastMonthLine = await this.prisma.timeGatePayrollLine.findFirst({
      where: {
        employeeId: id,
        companyId: employee.companyId,
        payrollRun: { year: lastYear, month: lastMonth },
      },
      include: {
        payrollRun: {
          select: { id: true, year: true, month: true, status: true },
        },
      },
    });

    return {
      currency: employee.salaryCurrency?.trim() || 'XAF',
      baseSalary,
      baseSource,
      fixedAllowances,
      fixedDeductions,
      fixedMonthly,
      fixedMonthlyNet,
      allowances,
      deductions,
      lastMonth: lastMonthLine
        ? {
            year: lastMonthLine.payrollRun.year,
            month: lastMonthLine.payrollRun.month,
            runId: lastMonthLine.payrollRun.id,
            runStatus: lastMonthLine.payrollRun.status,
            gross: fromDecimal(lastMonthLine.gross),
            net: fromDecimal(lastMonthLine.netSalary),
            paymentStatus: lastMonthLine.paymentStatus,
            paidAt: lastMonthLine.paidAt?.toISOString() ?? null,
          }
        : {
            year: lastYear,
            month: lastMonth,
            runId: null,
            runStatus: null,
            gross: null,
            net: null,
            paymentStatus: null,
            paidAt: null,
          },
    };
  }

  async setNfcBadge(id: string, dto: SetNfcBadgeDto, user: JwtUser) {
    const current = await this.findOne(id, user);
    const raw = dto.badgeUid?.trim();
    const normalized = raw ? raw.replace(/[\s:-]/g, '').toUpperCase() : null;
    if (normalized && normalized.length < 4) {
      throw new BadRequestException('Le badge doit contenir au moins 4 caractères');
    }
    if (normalized) {
      const conflict = await this.prisma.employee.findFirst({
        where: {
          companyId: current.companyId,
          nfcBadgeUid: normalized,
          NOT: { id },
        },
      });
      if (conflict) {
        throw new ConflictException('Ce badge est déjà attribué à un autre employé');
      }
    }
    await this.prisma.employee.update({
      where: { id },
      data: { nfcBadgeUid: normalized },
    });
    return { id, hasNfcBadge: Boolean(normalized), nfcBadgeUid: normalized };
  }

  async setKioskPin(id: string, dto: SetKioskPinDto, user: JwtUser) {
    await this.findOne(id, user);
    const pin = dto.pin?.trim();
    if (pin && !/^\d{4,6}$/.test(pin)) {
      throw new BadRequestException('Le PIN doit contenir de 4 à 6 chiffres');
    }
    const kioskPinHash = pin && pin.length >= 4 ? await bcrypt.hash(pin, 10) : null;
    await this.prisma.employee.update({
      where: { id },
      data: { kioskPinHash },
    });
    // Un nouveau PIN lève un éventuel blocage pour essais répétés.
    await this.prisma.timeGateKioskPinLock.deleteMany({ where: { employeeId: id } });
    return { id, hasKioskPin: Boolean(kioskPinHash) };
  }

  async update(id: string, dto: UpdateEmployeeDto, user: JwtUser) {
    const current = await this.findOne(id, user);
    const email = dto.email === undefined ? undefined : dto.email?.trim().toLowerCase() || null;
    if (email) {
      const conflict = await this.prisma.employee.findFirst({
        where: { personalEmail: { equals: email, mode: 'insensitive' }, companyId: current.companyId, NOT: { id } },
      });
      if (conflict) {
        throw new ConflictException('Un employé utilise déjà cet e-mail');
      }
    }
    // L'employé se connecte à l'app avec cet e-mail : le compte doit suivre la fiche.
    const renameLogin =
      email && current.linkedUser && current.linkedUser.email !== email ? current.linkedUser.id : null;
    if (renameLogin) {
      const taken = await this.prisma.user.findFirst({
        where: { email: email!, companyId: current.companyId, NOT: { id: renameLogin } },
      });
      if (taken) {
        throw new ConflictException('Un autre compte TimeGate utilise déjà cet e-mail');
      }
    }
    const branchId = dto.branchId;
    if (branchId) {
      const branch = await this.ensureBranch(branchId);
      this.assertCompanyAccess(user, branch.companyId);
    }
    if (dto.defaultShiftId) {
      await this.ensureShiftType(
        dto.defaultShiftId,
        current.companyId,
        branchId ?? current.branchId,
      );
    }
    const companyId = current.companyId;
    if (dto.departmentId) {
      await this.ensureDepartment(dto.departmentId, companyId);
    }
    if (dto.designationId) {
      await this.ensureDesignation(dto.designationId, companyId);
    }
    if (dto.employmentTypeId) {
      await this.ensureEmploymentType(dto.employmentTypeId, companyId);
    }
    if (dto.holidayListId) {
      await this.ensureHolidayList(dto.holidayListId, companyId);
    }

    let nextPayGroupId: string | undefined;
    if (dto.payGroupId !== undefined) {
      const requested = dto.payGroupId?.trim() || '';
      if (requested) {
        await this.ensurePayGroup(requested, companyId);
        nextPayGroupId = requested;
      } else {
        nextPayGroupId = (await this.payGroups.ensureDefaultForCompany(companyId)).id;
      }
    } else if (!current.payGroupId) {
      nextPayGroupId = (await this.payGroups.ensureDefaultForCompany(companyId)).id;
    }

    const updated = await this.prisma.employee.update({
      where: { id },
      data: {
        ...(dto.firstName !== undefined || dto.lastName !== undefined
          ? {
              firstName: dto.firstName ?? current.firstName,
              lastName: dto.lastName ?? current.lastName,
              employeeName: `${dto.firstName ?? current.firstName} ${dto.lastName ?? current.lastName}`.trim(),
            }
          : {}),
        ...(email !== undefined ? { personalEmail: email } : {}),
        ...(dto.birthDate !== undefined
          ? { dateOfBirth: dto.birthDate ? new Date(dto.birthDate) : null }
          : {}),
        ...(dto.phone !== undefined || dto.whatsappPhone !== undefined
          ? { cellNumber: dto.phone ?? dto.whatsappPhone ?? null }
          : {}),
        ...(dto.hireDate !== undefined
          ? { dateOfJoining: dto.hireDate ? new Date(dto.hireDate) : null }
          : {}),
        ...(dto.gender !== undefined ? { gender: dto.gender || null } : {}),
        ...(dto.nationality !== undefined ? { nationality: dto.nationality || null } : {}),
        ...(dto.maritalStatus !== undefined ? { maritalStatus: dto.maritalStatus || null } : {}),
        ...(dto.addressLine1 !== undefined ? { addressLine1: dto.addressLine1 || null } : {}),
        ...(dto.addressLine2 !== undefined ? { addressLine2: dto.addressLine2 || null } : {}),
        ...(dto.cityId !== undefined ? { cityId: dto.cityId || null } : {}),
        ...(dto.countryId !== undefined ? { countryId: dto.countryId || null } : {}),
        ...(dto.province !== undefined ? { province: dto.province || null } : {}),
        ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode || null } : {}),
        ...(dto.emergencyContactName !== undefined
          ? { emergencyContactName: dto.emergencyContactName || null }
          : {}),
        ...(dto.emergencyContactPhone !== undefined
          ? { emergencyContactPhone: dto.emergencyContactPhone || null }
          : {}),
        ...(dto.nationalIdNumber !== undefined
          ? { nationalIdNumber: dto.nationalIdNumber || null }
          : {}),
        ...(dto.passportNumber !== undefined ? { passportNumber: dto.passportNumber || null } : {}),
        ...(branchId !== undefined ? { branchId } : {}),
        ...(dto.defaultShiftId !== undefined ? { defaultShiftId: dto.defaultShiftId } : {}),
        ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
        ...(dto.designationId !== undefined ? { designationId: dto.designationId } : {}),
        ...(dto.employmentTypeId !== undefined
          ? { employmentTypeId: dto.employmentTypeId || null }
          : {}),
        ...(dto.holidayListId !== undefined ? { holidayListId: dto.holidayListId } : {}),
        ...(nextPayGroupId !== undefined ? { payGroupId: nextPayGroupId } : {}),
        ...(dto.payDueDayOverride !== undefined
          ? { payDueDayOverride: dto.payDueDayOverride }
          : {}),
        ...(dto.isActive !== undefined
          ? { status: dto.isActive ? EmployeeStatus.ACTIVE : EmployeeStatus.INACTIVE }
          : {}),
        ...(dto.faceEmbedding !== undefined
          ? { faceEmbedding: dto.faceEmbedding as Prisma.InputJsonValue }
          : {}),
      },
      include: this.employeeIncludes(),
    });
    if (renameLogin) {
      await this.prisma.user.update({ where: { id: renameLogin }, data: { email: email! } });
    }

    return this.toLegacyEmployeeShape(updated);
  }

  async remove(id: string, user: JwtUser) {
    await this.findOne(id, user);
    const photos = await this.photoUrls(id);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.timeGateShiftSwapRequest.deleteMany({
          where: { OR: [{ requesterEmployeeId: id }, { targetEmployeeId: id }] },
        });
        await tx.salaryStructureAssignment.deleteMany({ where: { employeeId: id } });
        await tx.timeGateEmployeeContract.deleteMany({ where: { employeeId: id } });
        await tx.faceRecognitionLog.deleteMany({ where: { employeeId: id } });
        await tx.employeeCheckin.deleteMany({ where: { employeeId: id } });
        await tx.attendance.deleteMany({ where: { employeeId: id } });
        await tx.leaveApplication.deleteMany({ where: { employeeId: id } });
        await tx.leaveAllocation.deleteMany({ where: { employeeId: id } });
        await tx.shiftAssignment.deleteMany({ where: { employeeId: id } });
        await tx.timesheet.deleteMany({ where: { employeeId: id } });
        await tx.salarySlip.deleteMany({ where: { employeeId: id } });
        await tx.employee.update({ where: { id }, data: { userId: null } });
        await tx.employee.delete({ where: { id } });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'Impossible de supprimer cet employé : des enregistrements liés existent encore.',
        );
      }
      throw error;
    }
    for (const url of photos) await this.storage.deleteByPublicUrl(url);
    return { id, deleted: true };
  }

  /** Photo de la fiche et photos prises à la borne : elles partent avec l'employé. */
  private async photoUrls(id: string): Promise<string[]> {
    const [employee, logs] = await Promise.all([
      this.prisma.employee.findUnique({ where: { id }, select: { faceEnrollmentPhoto: true } }),
      this.prisma.faceRecognitionLog.findMany({
        where: { employeeId: id, photo: { not: null } },
        select: { photo: true },
      }),
    ]);
    return [employee?.faceEnrollmentPhoto, ...logs.map((log) => log.photo)].filter(
      (url): url is string => Boolean(url),
    );
  }

  async findContracts(query: EmployeeContractQueryDto, user?: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const companyId =
      user?.role === PLATFORM_ADMIN ? undefined : user?.companyId ?? undefined;

    const today = new Date();
    const todayUtc = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    const expiringUntil = new Date(todayUtc);
    expiringUntil.setUTCDate(expiringUntil.getUTCDate() + 30);

    const statusWhere: Prisma.TimeGateEmployeeContractWhereInput =
      query.status === 'current'
        ? { isCurrent: true }
        : query.status === 'past'
          ? { isCurrent: false }
          : query.status === 'expired'
            ? { expiresAt: { lt: todayUtc } }
            : query.status === 'expiring'
              ? {
                  isCurrent: true,
                  expiresAt: { gte: todayUtc, lte: expiringUntil },
                }
              : {};

    const scopedEmployee = await this.managerScope.employeeFilter(user);
    const where: Prisma.TimeGateEmployeeContractWhereInput = {
      ...(scopedEmployee ? { employee: scopedEmployee } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(companyId ? { companyId } : {}),
      ...statusWhere,
    };

    const [items, total] = await Promise.all([
      this.prisma.timeGateEmployeeContract.findMany({
        where,
        orderBy: [{ isCurrent: 'desc' }, { expiresAt: 'asc' }, { signedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          employee: {
            select: { id: true, firstName: true, lastName: true, employeeName: true },
          },
        },
      }),
      this.prisma.timeGateEmployeeContract.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toLegacyContractShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createContract(
    employeeId: string,
    dto: CreateEmployeeContractDto,
    user: JwtUser,
    file?: UploadedFile,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, companyId: true },
    });
    if (!employee) {
      throw new NotFoundException('Employé introuvable');
    }
    this.assertCompanyAccess(user, employee.companyId);

    const signedAt = new Date(dto.signedAt);
    if (Number.isNaN(signedAt.getTime())) {
      throw new BadRequestException('Date de signature invalide');
    }
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      throw new BadRequestException('Date d’expiration invalide');
    }

    let contractFileUrl: string | null = null;
    if (file) {
      if (!file.buffer?.length) {
        throw new BadRequestException('Fichier de contrat invalide ou vide');
      }
      contractFileUrl = await this.storage.uploadEmployeeContract({
        organizationId: employee.companyId,
        employeeId: employee.id,
        contentType: file.mimetype,
        buffer: file.buffer,
      });
      if (!contractFileUrl) {
        throw new BadRequestException('Stockage indisponible — réessayez plus tard');
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.timeGateEmployeeContract.updateMany({
        where: { employeeId: employee.id, isCurrent: true },
        data: { isCurrent: false },
      });

      return tx.timeGateEmployeeContract.create({
        data: {
          id: generateDocId('CTR'),
          companyId: employee.companyId,
          employeeId: employee.id,
          signedAt,
          expiresAt,
          renewalsCount: dto.renewalsCount ?? 0,
          contractFileUrl,
          notes: dto.notes?.trim() || null,
          isCurrent: true,
        },
        include: {
          employee: {
            select: { id: true, firstName: true, lastName: true, employeeName: true },
          },
        },
      });
    });

    return this.toLegacyContractShape(created);
  }

  async updateContract(
    employeeId: string,
    contractId: string,
    dto: UpdateEmployeeContractDto,
    user: JwtUser,
    file?: UploadedFile,
  ) {
    const contract = await this.prisma.timeGateEmployeeContract.findFirst({
      where: { id: contractId, employeeId },
      include: { employee: { select: { companyId: true } } },
    });
    if (!contract) throw new NotFoundException('Contrat introuvable');
    this.assertCompanyAccess(user, contract.companyId);

    let contractFileUrl = contract.contractFileUrl;
    if (file) {
      if (!file.buffer?.length) {
        throw new BadRequestException('Fichier de contrat invalide ou vide');
      }
      const uploaded = await this.storage.uploadEmployeeContract({
        organizationId: contract.companyId,
        employeeId: contract.employeeId,
        contentType: file.mimetype,
        buffer: file.buffer,
      });
      if (!uploaded) {
        throw new BadRequestException('Stockage indisponible — réessayez plus tard');
      }
      contractFileUrl = uploaded;
    }

    const signedAt = dto.signedAt ? new Date(dto.signedAt) : undefined;
    if (signedAt && Number.isNaN(signedAt.getTime())) {
      throw new BadRequestException('Date de signature invalide');
    }
    const expiresAt =
      dto.expiresAt !== undefined ? (dto.expiresAt ? new Date(dto.expiresAt) : null) : undefined;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      throw new BadRequestException('Date d’expiration invalide');
    }

    const updated = await this.prisma.timeGateEmployeeContract.update({
      where: { id: contractId },
      data: {
        ...(signedAt !== undefined ? { signedAt } : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
        ...(dto.renewalsCount !== undefined ? { renewalsCount: dto.renewalsCount } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
        ...(contractFileUrl !== contract.contractFileUrl ? { contractFileUrl } : {}),
      },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeName: true },
        },
      },
    });

    return this.toLegacyContractShape(updated);
  }

  async removeContract(employeeId: string, contractId: string, user: JwtUser) {
    const contract = await this.prisma.timeGateEmployeeContract.findFirst({
      where: { id: contractId, employeeId },
    });
    if (!contract) throw new NotFoundException('Contrat introuvable');
    this.assertCompanyAccess(user, contract.companyId);
    await this.prisma.timeGateEmployeeContract.delete({ where: { id: contractId } });
    return { id: contractId, deleted: true };
  }

  /** Soft-end : isCurrent=false + expiresAt — ne supprime pas l’employé. */
  async endContract(
    employeeId: string,
    contractId: string,
    dto: { expiresAt?: string; reason?: string },
    user: JwtUser,
  ) {
    const contract = await this.prisma.timeGateEmployeeContract.findFirst({
      where: { id: contractId, employeeId },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeName: true },
        },
      },
    });
    if (!contract) throw new NotFoundException('Contrat introuvable');
    this.assertCompanyAccess(user, contract.companyId);
    await this.managerScope.assertEmployee(user, contract.employeeId);

    const expiresAt = dto.expiresAt
      ? new Date(dto.expiresAt)
      : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(expiresAt.getTime())) {
      throw new BadRequestException('Date d’expiration invalide');
    }

    const updated = await this.prisma.timeGateEmployeeContract.update({
      where: { id: contractId },
      data: {
        isCurrent: false,
        expiresAt,
        ...(dto.reason
          ? {
              notes: [contract.notes, `Clôturé: ${dto.reason.trim()}`]
                .filter(Boolean)
                .join(' — ')
                .slice(0, 2000),
            }
          : {}),
      },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, employeeName: true },
        },
      },
    });

    return this.toLegacyContractShape(updated);
  }

  private toLegacyContractShape(
    row: Prisma.TimeGateEmployeeContractGetPayload<{
      include: { employee: { select: { id: true; firstName: true; lastName: true; employeeName: true } } };
    }>,
  ) {
    return {
      id: row.id,
      employeeId: row.employeeId,
      companyId: row.companyId,
      signedAt: row.signedAt.toISOString(),
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      renewalsCount: row.renewalsCount,
      contractFileUrl: row.contractFileUrl,
      notes: row.notes,
      isCurrent: row.isCurrent,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      employee: row.employee
        ? {
            id: row.employee.id,
            firstName: row.employee.firstName ?? row.employee.employeeName,
            lastName: row.employee.lastName ?? '',
          }
        : undefined,
    };
  }

  private async ensureBranch(branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) {
      throw new NotFoundException('Site introuvable');
    }
    return branch;
  }

  private employeeIncludes() {
    return {
      branch: { select: { id: true, branchName: true, address: true } },
      defaultShift: { select: { id: true, shiftName: true, branchId: true } },
      department: { select: { id: true, departmentName: true } },
      designation: { select: { id: true, designationName: true } },
      employmentType: { select: { id: true, employeeTypeName: true } },
      holidayList: { select: { id: true, holidayListName: true } },
      city: { select: { id: true, name: true } },
      country: { select: { id: true, name: true, isoCode: true } },
    } as const;
  }

  private async ensureDepartment(departmentId: string, companyId: string) {
    const row = await this.prisma.department.findUnique({ where: { id: departmentId } });
    if (!row || row.companyId !== companyId) {
      throw new NotFoundException('Département introuvable');
    }
    return row;
  }

  private async ensureDesignation(designationId: string, companyId: string) {
    const row = await this.prisma.designation.findUnique({ where: { id: designationId } });
    if (!row || row.companyId !== companyId) {
      throw new NotFoundException('Poste introuvable');
    }
    return row;
  }

  private async ensureEmploymentType(employmentTypeId: string, companyId: string) {
    const row = await this.prisma.employmentType.findUnique({ where: { id: employmentTypeId } });
    if (!row || row.companyId !== companyId) {
      throw new NotFoundException('Type de contrat introuvable');
    }
    return row;
  }

  private async ensureHolidayList(holidayListId: string, companyId: string) {
    const row = await this.prisma.holidayList.findUnique({ where: { id: holidayListId } });
    if (!row || row.companyId !== companyId) {
      throw new NotFoundException('Liste de jours fériés introuvable');
    }
    return row;
  }

  private async ensurePayGroup(payGroupId: string, companyId: string) {
    const row = await this.prisma.payGroup.findUnique({ where: { id: payGroupId } });
    if (!row || row.companyId !== companyId) {
      throw new NotFoundException('Groupe de paie introuvable');
    }
    return row;
  }

  private async ensureShiftType(
    shiftTypeId: string,
    companyId: string | null,
    branchId: string | null,
  ) {
    const shift = await this.prisma.shiftType.findUnique({ where: { id: shiftTypeId } });
    if (!shift) {
      throw new NotFoundException('Horaire introuvable');
    }
    if (companyId && (!shift.companyId || shift.companyId !== companyId)) {
      throw new BadRequestException('Cet horaire appartient à une autre organisation');
    }
    if (branchId && shift.branchId && shift.branchId !== branchId) {
      throw new BadRequestException('Cet horaire appartient à un autre site');
    }
    return shift;
  }

  private assertCompanyAccess(user: JwtUser, companyId: string | null) {
    if (user.role === PLATFORM_ADMIN) return;
    if (!companyId || !user.companyId || user.companyId !== companyId) {
      throw new ForbiddenException('Accès refusé pour cette organisation');
    }
  }

  private toLegacyEmployeeShape(employee: {
    id: string;
    employeeName: string;
    firstName: string | null;
    lastName: string | null;
    personalEmail: string | null;
    dateOfBirth: Date | null;
    cellNumber: string | null;
    dateOfJoining: Date | null;
    gender: string | null;
    nationality: string | null;
    maritalStatus: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    cityId: string | null;
    countryId: string | null;
    province: string | null;
    postalCode: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    nationalIdNumber: string | null;
    passportNumber: string | null;
    companyId: string;
    branchId: string | null;
    defaultShiftId: string | null;
    departmentId: string | null;
    designationId: string | null;
    employmentTypeId: string | null;
    holidayListId: string | null;
    payGroupId: string | null;
    payDueDayOverride: number | null;
    status: EmployeeStatus;
    faceEmbedding: unknown;
    faceEnrollmentPhoto: string | null;
    faceEnrolledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    branch?: { id: string; branchName: string; address?: string | null } | null;
    defaultShift?: { id: string; shiftName: string; branchId: string | null } | null;
    department?: { id: string; departmentName: string } | null;
    designation?: { id: string; designationName: string } | null;
    employmentType?: { id: string; employeeTypeName: string } | null;
    holidayList?: { id: string; holidayListName: string } | null;
    city?: { id: string; name: string } | null;
    country?: { id: string; name: string; isoCode: string } | null;
  }) {
    return {
      id: employee.id,
      firstName: employee.firstName ?? employee.employeeName,
      lastName: employee.lastName ?? '',
      email: employee.personalEmail,
      birthDate: employee.dateOfBirth,
      gender: employee.gender,
      nationality: employee.nationality,
      maritalStatus: employee.maritalStatus,
      addressLine1: employee.addressLine1,
      addressLine2: employee.addressLine2,
      cityId: employee.cityId,
      countryId: employee.countryId,
      province: employee.province,
      postalCode: employee.postalCode,
      emergencyContactName: employee.emergencyContactName,
      emergencyContactPhone: employee.emergencyContactPhone,
      nationalIdNumber: employee.nationalIdNumber,
      passportNumber: employee.passportNumber,
      city: employee.city ? { id: employee.city.id, name: employee.city.name } : null,
      country: employee.country
        ? { id: employee.country.id, name: employee.country.name, isoCode: employee.country.isoCode }
        : null,
      phone: employee.cellNumber,
      whatsappPhone: employee.cellNumber,
      hireDate: employee.dateOfJoining,
      isActive: employee.status === EmployeeStatus.ACTIVE,
      status: employee.status,
      companyId: employee.companyId,
      branchId: employee.branchId,
      defaultShiftId: employee.defaultShiftId,
      departmentId: employee.departmentId,
      designationId: employee.designationId,
      employmentTypeId: employee.employmentTypeId,
      holidayListId: employee.holidayListId,
      payGroupId: employee.payGroupId,
      payDueDayOverride: employee.payDueDayOverride,
      department: employee.department?.departmentName ?? null,
      designation: employee.designation?.designationName ?? null,
      employmentType: employee.employmentType?.employeeTypeName ?? null,
      defaultShift: employee.defaultShift
        ? {
            id: employee.defaultShift.id,
            name: employee.defaultShift.shiftName,
            branchId: employee.defaultShift.branchId,
          }
        : null,
      photoUrl: employee.faceEnrollmentPhoto,
      faceEnrolledAt: employee.faceEnrolledAt,
      branch: employee.branch
        ? {
            id: employee.branch.id,
            name: employee.branch.branchName,
            address: employee.branch.address ?? null,
          }
        : null,
      holidayList: employee.holidayList
        ? {
            id: employee.holidayList.id,
            name: employee.holidayList.holidayListName,
          }
        : null,
      createdAt: employee.createdAt,
      updatedAt: employee.updatedAt,
    };
  }
}
