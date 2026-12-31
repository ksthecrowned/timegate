import { ConflictException, ForbiddenException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { KioskStatus, Prisma, TimeGateUserRole } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { refuseDuplicateKioskName } from '../common/utils/kiosk-name.util';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { CreateKioskDto } from './dto/create-kiosk.dto';
import { KioskQueryDto } from './dto/kiosk-query.dto';
import { KioskHeartbeatDto } from './dto/kiosk-heartbeat.dto';
import { UpdateKioskDto } from './dto/update-kiosk.dto';

import { SubscriptionQuotaService } from '../saas/subscription-quota.service';
import { KioskRealtimeService } from './kiosk-realtime.service';

@Injectable()
export class KiosksService {
  constructor(
    private prisma: PrismaService,
    private readonly subscriptionQuota: SubscriptionQuotaService,
    private readonly realtime: KioskRealtimeService,
    private readonly managerScope: ManagerScopeService,
  ) {}

  async create(dto: CreateKioskDto, user: JwtUser) {
    const branchId = dto.branchId;
    if (!branchId) {
      throw new NotFoundException('Site requis');
    }
    const branch = await this.ensureBranch(branchId);
    this.assertCompanyAccess(user, branch.companyId);

    const branchLocation = await this.prisma.timeGateLocation.findUnique({
      where: { branchId },
      select: { id: true },
    });

    await this.subscriptionQuota.assertCanAddKiosk(branch.companyId, 1, {
      branchId,
      locationId: branchLocation?.id ?? undefined,
    });
    const settings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId: branch.companyId },
      select: {
        defaultFaceEnabled: true,
        defaultNfcEnabled: true,
        defaultQrEnabled: true,
      },
    });
    const resolvedMethods = {
      faceEnabled: dto.faceEnabled ?? settings?.defaultFaceEnabled ?? true,
      nfcEnabled: dto.nfcEnabled ?? settings?.defaultNfcEnabled ?? false,
      qrEnabled: dto.qrEnabled ?? settings?.defaultQrEnabled ?? false,
    };
    this.assertAtLeastOneMethod(resolvedMethods);
    if (dto.shiftLocationId) {
      await this.ensureShiftLocationForCompany(dto.shiftLocationId, branch.companyId);
    }

    return this.prisma.timeGateKiosk.create({
      data: {
        id: generateDocId('KSK'),
        kioskName: dto.name.trim(),
        branchId,
        companyId: branch.companyId,
        locationId: branchLocation?.id ?? null,
        shiftLocationId: dto.shiftLocationId,
        status: KioskStatus.OFFLINE,
        faceEnabled: resolvedMethods.faceEnabled,
        nfcEnabled: resolvedMethods.nfcEnabled,
        qrEnabled: resolvedMethods.qrEnabled,
      },
      include: {
        branch: { select: { id: true, branchName: true } },
        location: { select: { id: true, name: true } },
      },
    }).catch(refuseDuplicateKioskName);
  }

  async findAll(query: KioskQueryDto, user?: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const branchId = query.resolvedBranchId();
    const scope = await this.managerScope.kioskFilter(user);
    const where = {
      ...(scope ? { AND: [scope] } : {}),
      ...(this.resolveCompanyFilter(user) ? { companyId: this.resolveCompanyFilter(user) } : {}),
      ...(branchId ? { branchId } : {}),
      ...(query.status ? { status: query.status } : {}),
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
      this.prisma.timeGateKiosk.findMany({
        where,
        orderBy: { kioskName: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          branch: { select: { id: true, branchName: true } },
          shiftLocation: { select: { id: true, locationName: true } },
        },
      }),
      this.prisma.timeGateKiosk.count({ where }),
    ]);
    return {
      data: items.map((k) => this.toApiShape(k)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user?: JwtUser) {
    const scope = await this.managerScope.kioskFilter(user);
    const kiosk = await this.prisma.timeGateKiosk.findFirst({
      where: { AND: [{ id }, scope ?? {}] },
      include: { branch: true, shiftLocation: { select: { id: true, locationName: true } } },
    });
    if (!kiosk) {
      throw new NotFoundException('Borne introuvable');
    }
    if (user) {
      this.assertCompanyAccess(user, kiosk.companyId);
    }
    return this.toApiShape(kiosk);
  }

  async update(id: string, dto: UpdateKioskDto, user: JwtUser) {
    await this.findOne(id, user);
    if (
      dto.faceEnabled !== undefined ||
      dto.nfcEnabled !== undefined ||
      dto.qrEnabled !== undefined
    ) {
      const current = await this.prisma.timeGateKiosk.findUnique({ where: { id } });
      if (current) {
        this.assertAtLeastOneMethod({
          faceEnabled: dto.faceEnabled ?? current.faceEnabled,
          nfcEnabled: dto.nfcEnabled ?? current.nfcEnabled,
          qrEnabled: dto.qrEnabled ?? current.qrEnabled,
        });
      }
    }
    let nextBranchId: string | undefined;
    let nextCompanyId: string | undefined;
    if (dto.branchId) {
      const branch = await this.ensureBranch(dto.branchId);
      this.assertCompanyAccess(user, branch.companyId);
      nextBranchId = branch.id;
      nextCompanyId = branch.companyId;
    }

    const effectiveCompanyId = nextCompanyId ?? (await this.prisma.timeGateKiosk.findUnique({
      where: { id },
      select: { companyId: true },
    }))?.companyId;
    if (dto.shiftLocationId) {
      await this.ensureShiftLocationForCompany(dto.shiftLocationId, effectiveCompanyId ?? null);
    }

    const updated = await this.prisma.timeGateKiosk.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { kioskName: dto.name.trim() } : {}),
        ...(nextBranchId !== undefined
          ? { branchId: nextBranchId, companyId: nextCompanyId }
          : {}),
        ...(dto.shiftLocationId !== undefined ? { shiftLocationId: dto.shiftLocationId } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.faceEnabled !== undefined ? { faceEnabled: dto.faceEnabled } : {}),
        ...(dto.nfcEnabled !== undefined ? { nfcEnabled: dto.nfcEnabled } : {}),
        ...(dto.qrEnabled !== undefined ? { qrEnabled: dto.qrEnabled } : {}),
      },
      include: { branch: { select: { id: true, branchName: true } } },
    }).catch(refuseDuplicateKioskName);
    if (dto.isActive === false) {
      this.realtime.emitAccessRevoked(id, 'deactivated');
    }
    return this.toApiShape(updated);
  }

  async heartbeat(id: string, dto: KioskHeartbeatDto, user: JwtUser) {
    await this.findOne(id, user);
    const updated = await this.prisma.timeGateKiosk.update({
      where: { id },
      data: {
        lastSeenAt: new Date(),
        ...(dto.status ? { status: dto.status } : { status: KioskStatus.ONLINE }),
      },
      include: { branch: { select: { id: true, branchName: true } } },
    });
    return this.toApiShape(updated);
  }

  async remove(id: string, user: JwtUser) {
    await this.findOne(id, user);
    // La base efface les pointages avec leur borne : on ne supprime que celle qui n'en a aucun.
    const { count } = await this.prisma.timeGateKiosk
      .deleteMany({ where: { id, timeGateAttendanceEvents: { none: {} } } })
      .catch((error) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
          return { count: 0 };
        }
        throw error;
      });
    if (count === 0) {
      throw new ConflictException(
        'Cette borne a déjà servi : la supprimer effacerait son historique. Désactivez-la plutôt.',
      );
    }
    // Après la suppression : si elle échoue, la tablette reste connectée.
    this.realtime.emitAccessRevoked(id, 'deleted');
    return { id, deleted: true };
  }

  /** Invalidate the device JWT binding so the tablet must be re-provisioned. */
  async resetAccess(id: string, user: JwtUser) {
    await this.findOne(id, user);
    const updated = await this.prisma.timeGateKiosk.update({
      where: { id },
      data: {
        deviceToken: null,
        status: KioskStatus.OFFLINE,
        lastSeenAt: null,
      },
      include: {
        branch: { select: { id: true, branchName: true } },
        shiftLocation: { select: { id: true, locationName: true } },
      },
    });
    this.realtime.emitAccessRevoked(id, 'reset');
    return this.toApiShape(updated);
  }

  private assertAtLeastOneMethod(flags: {
    faceEnabled?: boolean;
    nfcEnabled?: boolean;
    qrEnabled?: boolean;
  }) {
    const enabled =
      Boolean(flags.faceEnabled) || Boolean(flags.nfcEnabled) || Boolean(flags.qrEnabled);
    if (!enabled) {
      throw new BadRequestException(
        'Activez au moins une méthode : visage, NFC ou QR code.',
      );
    }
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

  private async ensureBranch(branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) {
      throw new NotFoundException('Site introuvable');
    }
    return branch;
  }

  private async ensureShiftLocationForCompany(id: string, companyId: string | null) {
    const row = await this.prisma.shiftLocation.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Zone introuvable');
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

  private toApiShape(kiosk: {
    id: string;
    kioskName: string;
    branchId: string;
    companyId: string;
    shiftLocationId?: string | null;
    status: KioskStatus;
    isActive: boolean;
    lastSeenAt: Date | null;
    faceEnabled: boolean;
    nfcEnabled: boolean;
    qrEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
    branch?: { id: string; branchName: string } | null;
    shiftLocation?: { id: string; locationName: string } | null;
  }) {
    return {
      id: kiosk.id,
      name: kiosk.kioskName,
      branchId: kiosk.branchId,
      companyId: kiosk.companyId,
      shiftLocationId: kiosk.shiftLocationId ?? null,
      status: kiosk.status,
      isActive: kiosk.isActive,
      lastSeenAt: kiosk.lastSeenAt,
      location: kiosk.shiftLocation?.locationName ?? null,
      faceEnabled: kiosk.faceEnabled,
      nfcEnabled: kiosk.nfcEnabled,
      qrEnabled: kiosk.qrEnabled,
      createdAt: kiosk.createdAt,
      updatedAt: kiosk.updatedAt,
      branch: kiosk.branch
        ? { id: kiosk.branch.id, name: kiosk.branch.branchName }
        : undefined,
      shiftLocation: kiosk.shiftLocation
        ? { id: kiosk.shiftLocation.id, name: kiosk.shiftLocation.locationName }
        : undefined,
    };
  }
}
