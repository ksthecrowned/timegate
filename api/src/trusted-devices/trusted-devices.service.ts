import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  TimeGateDevicePlatform,
  TimeGateTrustedDeviceStatus,
  TimeGateUserRole,
} from '@prisma/client';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { requireCompanyId } from '../common/utils/company-scope.util';
import { ManagerScopeService } from '../manager/manager-scope.service';
import { NotificationsService } from '../notifications/notifications.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { PrismaService } from '../prisma/prisma.service';

export type DeviceTrustLevel = 'TRUSTED' | 'PENDING';

export type RegisterDeviceParams = {
  userId: string;
  deviceInstallId: string;
  platform: TimeGateDevicePlatform;
  deviceLabel?: string;
};

@Injectable()
export class TrustedDevicesService {
  private readonly logger = new Logger(TrustedDevicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly managerScope: ManagerScopeService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Employés que cet utilisateur gère : un responsable ne décide que pour ses sites. */
  private async managedEmployees(user: JwtUser): Promise<Prisma.EmployeeWhereInput> {
    const scope = await this.managerScope.employeeFilter(user);
    return { AND: [{ companyId: requireCompanyId(user) }, ...(scope ? [scope] : [])] };
  }

  async registerOnLogin(params: RegisterDeviceParams): Promise<{
    status: TimeGateTrustedDeviceStatus;
    trust: DeviceTrustLevel;
  }> {
    const installId = params.deviceInstallId.trim();
    const existing = await this.prisma.timeGateTrustedDevice.findUnique({
      where: {
        userId_deviceInstallId: { userId: params.userId, deviceInstallId: installId },
      },
    });

    if (existing) {
      if (existing.status === TimeGateTrustedDeviceStatus.REVOKED) {
        throw new ForbiddenException({
          message: 'Cet appareil a été révoqué. Contactez votre administrateur.',
          code: 'DEVICE_REVOKED',
        });
      }
      await this.prisma.timeGateTrustedDevice.update({
        where: { id: existing.id },
        data: {
          lastSeenAt: new Date(),
          platform: params.platform,
          ...(params.deviceLabel ? { deviceLabel: params.deviceLabel } : {}),
        },
      });
      return {
        status: existing.status,
        trust: this.toTrustLevel(existing.status),
      };
    }

    const otherTrustedOnDevice = await this.prisma.timeGateTrustedDevice.count({
      where: {
        deviceInstallId: installId,
        status: TimeGateTrustedDeviceStatus.TRUSTED,
        userId: { not: params.userId },
      },
    });

    let status: TimeGateTrustedDeviceStatus;
    if (otherTrustedOnDevice > 0) {
      status = TimeGateTrustedDeviceStatus.PENDING;
    } else {
      const userTrustedCount = await this.prisma.timeGateTrustedDevice.count({
        where: {
          userId: params.userId,
          status: TimeGateTrustedDeviceStatus.TRUSTED,
        },
      });
      status =
        userTrustedCount === 0
          ? TimeGateTrustedDeviceStatus.TRUSTED
          : TimeGateTrustedDeviceStatus.PENDING;
    }

    const now = new Date();
    const device = await this.prisma.timeGateTrustedDevice.create({
      data: {
        id: generateDocId('TDV'),
        userId: params.userId,
        deviceInstallId: installId,
        platform: params.platform,
        deviceLabel: params.deviceLabel,
        status,
        trustedAt: status === TimeGateTrustedDeviceStatus.TRUSTED ? now : null,
        lastSeenAt: now,
      },
    });

    if (status === TimeGateTrustedDeviceStatus.PENDING) {
      // Une alerte ratée ne doit pas empêcher l'employé de se connecter.
      await this.alertPending(device, otherTrustedOnDevice > 0).catch((err: unknown) =>
        this.logger.warn(`Alerte téléphone ${device.id} non envoyée : ${err instanceof Error ? err.message : err}`),
      );
    }

    return { status, trust: this.toTrustLevel(status) };
  }

  private deviceName(device: { deviceLabel: string | null; platform: TimeGateDevicePlatform }): string {
    return device.deviceLabel ?? { IOS: 'iPhone', ANDROID: 'Android', WEB: 'navigateur web' }[device.platform];
  }

  private async alertPending(
    device: { id: string; userId: string; deviceLabel: string | null; platform: TimeGateDevicePlatform },
    shared: boolean,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId: device.userId },
      select: { id: true, employeeName: true, companyId: true, branchId: true },
    });
    if (!employee) return;
    await this.notifications.notifyDeviceApprovalPending({
      companyId: employee.companyId,
      branchId: employee.branchId,
      employeeId: employee.id,
      employeeName: employee.employeeName,
      deviceId: device.id,
      deviceName: this.deviceName(device),
      shared,
    });
  }

  /**
   * Live trust from DB (not JWT). Used by /employee/me so the app can drop the
   * PENDING banner after RH approval without forcing a re-login.
   */
  async resolveTrustLevel(user: JwtUser): Promise<DeviceTrustLevel | null> {
    if (!user.deviceInstallId) return user.deviceTrust ?? null;
    const row = await this.prisma.timeGateTrustedDevice.findUnique({
      where: {
        userId_deviceInstallId: {
          userId: user.sub,
          deviceInstallId: user.deviceInstallId,
        },
      },
      select: { status: true },
    });
    if (!row) return user.deviceTrust ?? null;
    return this.toTrustLevel(row.status);
  }

  async assertTrusted(user: JwtUser): Promise<void> {
    if (user.role !== TimeGateUserRole.EMPLOYEE) return;
    if (!user.deviceInstallId) {
      throw new ForbiddenException({
        message: 'Appareil non identifié. Reconnectez-vous depuis l’application employé.',
        code: 'DEVICE_NOT_TRUSTED',
      });
    }
    const row = await this.prisma.timeGateTrustedDevice.findUnique({
      where: {
        userId_deviceInstallId: {
          userId: user.sub,
          deviceInstallId: user.deviceInstallId,
        },
      },
      select: { status: true },
    });
    if (!row || row.status !== TimeGateTrustedDeviceStatus.TRUSTED) {
      throw new ForbiddenException({
        message:
          'Appareil en attente de validation. Les actions de pointage sont indisponibles.',
        code: 'DEVICE_NOT_TRUSTED',
      });
    }
  }

  async listForEmployee(employeeId: string, user: JwtUser) {
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, ...(await this.managedEmployees(user)) },
      select: { userId: true },
    });
    if (!employee?.userId) return { data: [] };
    return { data: await this.listForUser(employee.userId) };
  }

  async listPending(user: JwtUser) {
    const managed = await this.managedEmployees(user);
    const rows = await this.prisma.timeGateTrustedDevice.findMany({
      where: {
        status: TimeGateTrustedDeviceStatus.PENDING,
        user: {
          timeGateRole: TimeGateUserRole.EMPLOYEE,
          employee: managed,
        },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            email: true,
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeName: true,
                branch: { select: { branchName: true } },
                designation: { select: { designationName: true } },
              },
            },
          },
        },
      },
    });

    const installIds = [...new Set(rows.map((r) => r.deviceInstallId))];
    const sharedCounts = await Promise.all(
      installIds.map(async (installId) => ({
        installId,
        count: await this.prisma.timeGateTrustedDevice.count({
          where: { deviceInstallId: installId },
        }),
      })),
    );
    const sharedMap = new Map(sharedCounts.map((s) => [s.installId, s.count > 1]));

    const [trusted, sharedRows] = await Promise.all([
      this.prisma.timeGateTrustedDevice.findMany({
        where: {
          status: TimeGateTrustedDeviceStatus.TRUSTED,
          userId: { in: rows.map((r) => r.userId) },
        },
        orderBy: { lastSeenAt: 'desc' },
      }),
      // Noms limités aux employés que cet utilisateur gère : le téléphone peut servir ailleurs.
      this.prisma.timeGateTrustedDevice.findMany({
        where: { deviceInstallId: { in: installIds }, user: { employee: managed } },
        select: {
          userId: true,
          deviceInstallId: true,
          user: { select: { employee: { select: { id: true, employeeName: true } } } },
        },
      }),
    ]);

    return {
      data: rows.map((row) => ({
        ...this.toApiShape(row, sharedMap.get(row.deviceInstallId) ?? false),
        site: row.user.employee?.branch?.branchName ?? null,
        jobTitle: row.user.employee?.designation?.designationName ?? null,
        currentDevices: trusted
          .filter((d) => d.userId === row.userId)
          .map((d) => ({
            id: d.id,
            platform: d.platform,
            deviceLabel: d.deviceLabel,
            lastSeenAt: d.lastSeenAt.toISOString(),
          })),
        sharedWith: sharedRows.flatMap((d) =>
          d.deviceInstallId === row.deviceInstallId && d.userId !== row.userId && d.user.employee
            ? [{ id: d.user.employee.id, name: d.user.employee.employeeName }]
            : [],
        ),
      })),
    };
  }

  async updateStatus(
    employeeId: string,
    deviceId: string,
    user: JwtUser,
    status: 'TRUSTED' | 'REVOKED',
  ) {
    const row = await this.prisma.timeGateTrustedDevice.findFirst({
      where: {
        id: deviceId,
        user: {
          timeGateRole: TimeGateUserRole.EMPLOYEE,
          employee: { id: employeeId, ...(await this.managedEmployees(user)) },
        },
      },
    });
    if (!row) throw new NotFoundException('Appareil introuvable');

    const nextStatus =
      status === 'TRUSTED'
        ? TimeGateTrustedDeviceStatus.TRUSTED
        : TimeGateTrustedDeviceStatus.REVOKED;

    // Même décision déjà prise (double clic, deux responsables) : l'employé n'est prévenu qu'une fois.
    const changed = await this.prisma.timeGateTrustedDevice.updateMany({
      where: { id: row.id, status: { not: nextStatus } },
      data: {
        status: nextStatus,
        ...(nextStatus === TimeGateTrustedDeviceStatus.TRUSTED ? { trustedAt: new Date() } : {}),
      },
    });
    const updated = await this.prisma.timeGateTrustedDevice.findUniqueOrThrow({ where: { id: row.id } });

    // La décision est enregistrée : une alerte ratée ne doit pas la faire passer pour un échec.
    await Promise.all([
      this.notifications.closeDeviceApproval(row.id),
      changed.count > 0
        ? this.notifications.notifyDeviceDecision({
            companyId: requireCompanyId(user),
            userId: row.userId,
            deviceId: row.id,
            deviceName: this.deviceName(row),
            decision:
              nextStatus === TimeGateTrustedDeviceStatus.TRUSTED
                ? 'approved'
                : row.status === TimeGateTrustedDeviceStatus.PENDING
                  ? 'refused'
                  : 'blocked',
          })
        : null,
    ]).catch((err: unknown) =>
      this.logger.warn(`Alerte téléphone ${row.id} non envoyée : ${err instanceof Error ? err.message : err}`),
    );

    const shared = await this.isSharedDevice(updated.deviceInstallId);
    return this.toApiShape(updated, shared);
  }

  async ensurePortalUser(employeeId: string, actor: JwtUser) {
    const companyId = requireCompanyId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, ...(await this.managedEmployees(actor)) },
      select: {
        id: true,
        personalEmail: true,
        employeeName: true,
        firstName: true,
        userId: true,
      },
    });
    if (!employee) throw new NotFoundException('Employé introuvable');
    if (employee.userId) {
      const user = await this.ensureEmployeePortalRole(employee.userId);
      return {
        userId: user.id,
        email: user.email,
        hasPassword: user.passwordHash != null,
        created: false,
      };
    }

    const email = employee.personalEmail?.trim().toLowerCase();
    if (!email) {
      throw new ForbiddenException("L'employé doit avoir un e-mail personnel.");
    }

    const existing = await this.prisma.user.findFirst({
      where: { email, companyId },
    });
    if (existing) {
      const user = await this.ensureEmployeePortalRole(existing.id);
      const owner = await this.prisma.employee.findUnique({
        where: { userId: user.id },
        select: { employeeName: true },
      });
      if (owner) {
        throw new ConflictException(`Cet e-mail est déjà celui du compte de ${owner.employeeName}.`);
      }
      await this.prisma.employee.update({
        where: { id: employee.id },
        data: { userId: user.id },
      });
      return {
        userId: user.id,
        email: user.email,
        hasPassword: user.passwordHash != null,
        created: false,
      };
    }

    const user = await this.prisma.user.create({
      data: {
        id: generateDocId('USR'),
        email,
        passwordHash: null,
        timeGateRole: TimeGateUserRole.EMPLOYEE,
        companyId,
        firstName: employee.firstName ?? undefined,
      },
      select: { id: true, email: true },
    });

    await this.prisma.employee.update({
      where: { id: employee.id },
      data: { userId: user.id },
    });

    return {
      userId: user.id,
      email: user.email,
      hasPassword: false,
      created: true,
    };
  }

  /**
   * Portal login (`/auth/employee/*`) only accepts `timeGateRole=EMPLOYEE`.
   * Linking an ADMIN/MANAGER email without flipping the role yields CHECK_EMAIL
   * in the mobile app while the dashboard still shows « Compte lié ».
   */
  private async ensureEmployeePortalRole(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        timeGateRole: true,
      },
    });
    if (!user) {
      throw new NotFoundException('Compte utilisateur introuvable');
    }
    if (
      user.timeGateRole === TimeGateUserRole.ADMIN ||
      user.timeGateRole === TimeGateUserRole.MANAGER
    ) {
      throw new ForbiddenException(
        `L’e-mail ${user.email} est déjà celui d’un ${user.timeGateRole === TimeGateUserRole.ADMIN ? 'administrateur' : 'responsable'}. Utilisez un autre e-mail pour l’application employé.`,
      );
    }
    if (user.timeGateRole !== TimeGateUserRole.EMPLOYEE) {
      return this.prisma.user.update({
        where: { id: user.id },
        data: { timeGateRole: TimeGateUserRole.EMPLOYEE },
        select: { id: true, email: true, passwordHash: true },
      });
    }
    return {
      id: user.id,
      email: user.email,
      passwordHash: user.passwordHash,
    };
  }

  private async listForUser(userId: string) {
    const rows = await this.prisma.timeGateTrustedDevice.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
    });
    return Promise.all(
      rows.map(async (row) => this.toApiShape(row, await this.isSharedDevice(row.deviceInstallId))),
    );
  }

  private async isSharedDevice(deviceInstallId: string) {
    const count = await this.prisma.timeGateTrustedDevice.count({
      where: { deviceInstallId },
    });
    return count > 1;
  }

  private toTrustLevel(status: TimeGateTrustedDeviceStatus): DeviceTrustLevel {
    return status === TimeGateTrustedDeviceStatus.TRUSTED ? 'TRUSTED' : 'PENDING';
  }

  private toApiShape(
    row: {
      id: string;
      deviceInstallId: string;
      platform: TimeGateDevicePlatform;
      deviceLabel: string | null;
      status: TimeGateTrustedDeviceStatus;
      trustedAt: Date | null;
      lastSeenAt: Date;
      createdAt: Date;
      user?: {
        email: string;
        employee: {
          id: string;
          firstName: string | null;
          lastName: string | null;
          employeeName: string;
        } | null;
      };
    },
    shared: boolean,
  ) {
    const emp = row.user?.employee;
    return {
      id: row.id,
      deviceInstallId: row.deviceInstallId,
      platform: row.platform,
      deviceLabel: row.deviceLabel,
      status: row.status,
      trustedAt: row.trustedAt?.toISOString() ?? null,
      lastSeenAt: row.lastSeenAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      sharedDevice: shared,
      employee: emp
        ? {
            id: emp.id,
            name:
              `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim() || emp.employeeName,
            email: row.user?.email ?? null,
          }
        : null,
    };
  }
}
