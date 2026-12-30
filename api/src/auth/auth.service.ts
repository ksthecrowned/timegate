import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmployeeStatus,
  KioskStatus,
  Prisma,
  TimeGateAttendanceEventSource,
  TimeGateAttendanceEventStatus,
  TimeGateAttendanceEventType,
  TimeGateAttendanceAuthMethod,
  TimeGateSubscriptionSource,
  TimeGateSubscriptionStatus,
  TimeGateUserRole,
} from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { passwordVersion } from '../common/utils/password-version.util';
import { CLOCK_SKEW_MS } from '../attendance/kiosk-qr-punch.service';
import { PrismaService } from '../prisma/prisma.service';
import { FaceEmbeddingService } from '../face/face-embedding.service';
import {
  resolveFaceMatchMargin,
  resolveFaceVerifyThreshold,
  selectFaceMatch,
  UNSAFE_FACE_VERIFY_THRESHOLD,
} from '../face/face-match.util';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { requireCompanyId } from '../common/utils/company-scope.util';
import { CloudflareR2Service } from '../storage/cloudflare-r2.service';
import { generateDocId } from '../common/utils/doc-id.util';
import { refuseDuplicateKioskName } from '../common/utils/kiosk-name.util';
import { DEFAULT_TIMESHEET_POLICY } from '../common/utils/timesheet-policy.util';
import { TrustedDevicesService } from '../trusted-devices/trusted-devices.service';
import { EmployeeIdentifyDto, EmployeeLoginDto } from './dto/employee-auth.dto';
import { LoginDto } from './dto/login.dto';
import { CompanyLoginDto } from './dto/company-login.dto';
import { MobileProvisionDto } from './dto/mobile-provision.dto';
import { MobileVerifyPinDto } from './dto/mobile-verify-pin.dto';
import { MobileVerifyNfcDto } from './dto/mobile-verify-nfc.dto';
import { ActivateSubscriptionDto } from './dto/activate-subscription.dto';
import { SignupDto } from './dto/signup.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateOrganizationAdminDto } from './dto/create-organization-admin.dto';
import { CreateActivationKeyDto } from './dto/create-activation-key.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateMeDto } from './dto/update-me.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { VerifyResetCodeDto } from './dto/verify-reset-code.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { KioskPinLockService } from './kiosk-pin-lock.service';
import { LoginLockService } from './login-lock.service';
import { MailService } from './mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SubscriptionQuotaService } from '../saas/subscription-quota.service';
import { parseCapabilitiesJson } from '../saas/capabilities.constants';
import { CompanyCapabilitiesService } from '../saas/company-capabilities.service';
import { SubscriptionStateService } from '../saas/subscription-state.service';
import { AttendanceEventStatusService } from '../attendance/attendance-event-status.service';
import { AttendancePunchRecorderService } from '../attendance/attendance-punch-recorder.service';
import { PunchAttemptLogService } from '../attendance/punch-attempt-log.service';
import { resolveAttendancePunch } from '../attendance/attendance-punch-resolver';
import {
  buildDayPunchStateFromEvents,
  PunchWindowService,
} from '../attendance/punch-window.service';
import {
  dateKeyInTimeZone,
  dateToMinutesInTimeZone,
  minutesSinceOrigin,
  dayBoundsForDateKeyInTimeZone,
  resolveOrgTimeZone,
} from '../common/utils/punch-time.util';
import {
  buildKioskQrChallengePayload,
  generateKioskQrChallengeSecret,
} from '../common/utils/kiosk-qr-challenge.util';
import { isWithinBranchRadius } from '../common/utils/geo.util';
import { isArchivedLocationPunch, isExpiredAssignmentPunch, isWrongSitePunch } from '../common/utils/wrong-site.util';
import { resolveOnboardingPreset, timeOfDay } from './onboarding-presets';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import {
  generateRefreshTokenRaw,
  hashRefreshToken,
  parseDurationToMs,
} from './refresh-token.util';

import type { UploadedFile } from '../common/upload/uploaded-file';
/** Durée pendant laquelle un jeton tout juste remplacé reste accepté. */
const REFRESH_GRACE_MS = 2 * 60_000;

type MobileTokenPayload = {
  typ: 'mobile_device';
  kioskId: string;
  branchId: string | null;
};

type MatchCandidate = {
  employeeId: string;
  firstName: string;
  lastName: string;
  similarity: number;
};

type AttendanceDecision =
  | { kind: 'CHECK_IN'; message: string }
  | { kind: 'CHECK_OUT'; message: string }
  | { kind: 'NONE'; message: string };

type AttendanceFeedback = {
  message: string;
  /** Faux si la personne est reconnue mais que rien n'a été enregistré. */
  recorded?: boolean;
  eventStatus?: string | null;
  reviewReason?: { code: string; label: string } | null;
  location?: {
    id: string;
    name: string;
    type: string;
    clientLabel: string | null;
  } | null;
};

type VerifyMobileResult = {
  success: boolean;
  confidence: number | null;
  message: string;
  recorded: boolean;
  offlineSync: boolean;
  capturedAt: string | null;
  employee: { id: string; firstName: string; lastName: string } | null;
  log: { id: string; success: boolean; confidence: number | null; imageUrl: string | null; createdAt: Date };
  eventStatus?: string | null;
  reviewReason?: { code: string; label: string } | null;
  location?: {
    id: string;
    name: string;
    type: string;
    clientLabel: string | null;
  } | null;
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly verifyInFlight = new Map<string, Promise<VerifyMobileResult>>();
  private readonly verifyIdempotencyCache = new Map<
    string,
    { expiresAt: number; response: VerifyMobileResult }
  >();

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private face: FaceEmbeddingService,
    private readonly storage: CloudflareR2Service,
    private readonly eventStatus: AttendanceEventStatusService,
    private readonly punchRecorder: AttendancePunchRecorderService,
    private readonly punchAttemptLog: PunchAttemptLogService,
    private readonly pinLock: KioskPinLockService,
    private readonly loginLock: LoginLockService,
    private readonly punchWindows: PunchWindowService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly subscriptionState: SubscriptionStateService,
    private readonly subscriptionQuota: SubscriptionQuotaService,
    private readonly capabilities: CompanyCapabilitiesService,
    private readonly trustedDevices: TrustedDevicesService,
  ) {}

  async signup(dto: SignupDto) {
    const settings = await this.subscriptionState.getPlatformSettings();
    const email = dto.adminEmail.trim().toLowerCase();
    const existingUser = await this.prisma.user.findFirst({ where: { email } });
    if (existingUser) {
      throw new ConflictException('Un compte existe déjà avec cet e-mail');
    }

    const sku = await this.resolveUniqueSignupSku(dto.organizationName, dto.sku);
    const passwordHash = await bcrypt.hash(dto.adminPassword, 10);

    const created = await this.prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          id: generateDocId('CO'),
          name: dto.organizationName.trim(),
          sku,
          organizationSize: dto.organizationSize,
          email: email,
          industrySector: dto.industrySector ?? null,
          expectedSiteCount: dto.expectedSiteCount ?? null,
          workforceModel: dto.workforceModel ?? null,
          schedulePattern: dto.schedulePattern ?? null,
          countryCode: dto.countryCode?.trim().toUpperCase() || null,
          referralSource: dto.referralSource ?? null,
        },
      });

      const subscription = await this.provisionCompany(tx, company.id, settings, dto);

      const user = await tx.user.create({
        data: {
          id: generateDocId('USR'),
          email,
          passwordHash,
          firstName: dto.adminFirstName.trim(),
          lastName: dto.adminLastName.trim(),
          jobTitle: dto.contactRole,
          timeGateRole: TimeGateUserRole.ADMIN,
          companyId: company.id,
        },
      });

      return { company, user, subscription };
    });

    const tokens = await this.issueAuthTokens({
      id: created.user.id,
      email: created.user.email,
      role: created.user.timeGateRole!,
      companyId: created.company.id,
      kind: 'user',
    });

    return {
      ...tokens,
      organization: {
        id: created.company.id,
        name: created.company.name,
        sku: created.company.sku,
      },
      subscription: {
        status: created.subscription.status,
        plan: created.subscription.plan,
        maxEmployees: created.subscription.maxEmployees,
        maxKiosks: created.subscription.maxKiosks,
        trialEndsAt: created.subscription.trialEndsAt,
        expiresAt: created.subscription.expiresAt,
      },
    };
  }

  /** Ce qu'il faut à toute nouvelle entreprise pour travailler : site, réglages, horaires et essai. */
  private async provisionCompany(
    tx: Prisma.TransactionClient,
    companyId: string,
    settings: Awaited<ReturnType<SubscriptionStateService['getPlatformSettings']>>,
    profile: Pick<SignupDto, 'industrySector' | 'schedulePattern'> = {},
    source: TimeGateSubscriptionSource = TimeGateSubscriptionSource.SELF_SIGNUP,
  ) {
    const trialEndsAt = new Date(Date.now() + settings.trialDays * 24 * 60 * 60 * 1000);

    const branch = await tx.branch.create({
      data: {
        id: generateDocId('BR'),
        branchName: 'Siège',
        companyId: companyId,
        isHeadOffice: true,
        isActive: true,
      },
    });

    await tx.timeGateLocation.create({
      data: {
        id: generateDocId('LOC'),
        companyId: companyId,
        name: 'Siège',
        type: 'BRANCH_SITE',
        branchId: branch.id,
        isActive: true,
      },
    });

    await tx.timeGateSystemSettings.create({
      data: {
        id: generateDocId('CFG'),
        companyId: companyId,
      },
    });

    await tx.payGroup.create({
      data: {
        id: generateDocId('PGRP'),
        companyId: companyId,
        name: 'Paie mensuelle',
        payDayOfMonth: 25,
        isDefault: true,
      },
    });

    // One-shot onboarding presets (départements + horaires) — never a permanent sector mode
    const preset = resolveOnboardingPreset({
      industrySector: profile.industrySector,
      schedulePattern: profile.schedulePattern,
    });
    for (const dept of preset.departments) {
      await tx.department.create({
        data: {
          id: generateDocId('DEPT'),
          companyId: companyId,
          departmentName: dept.name,
          code: dept.code,
        },
      });
    }
    let defaultShiftTypeId: string | null = null;
    for (const shift of preset.shifts) {
      const createdShift = await tx.shiftType.create({
        data: {
          id: generateDocId('SHIFT'),
          companyId: companyId,
          branchId: branch.id,
          shiftName: shift.name,
          startTime: timeOfDay(shift.start),
          endTime: timeOfDay(shift.end),
          lateGraceMinutes: DEFAULT_TIMESHEET_POLICY.lateGraceMinutes,
        },
      });
      if (!defaultShiftTypeId) defaultShiftTypeId = createdShift.id;
      await tx.shiftTypeWeekDay.createMany({
        data: shift.weekdays.map((day, idx) => ({
          id: generateDocId('SWD'),
          shiftTypeId: createdShift.id,
          day,
          startTime: shift.start,
          endTime: shift.end,
          idx,
        })),
      });
    }
    if (defaultShiftTypeId) {
      await tx.timeGateSystemSettings.update({
        where: { companyId: companyId },
        data: { defaultShiftTypeId },
      });
    }

    return tx.timeGateSubscription.create({
      data: {
        id: generateDocId('SUB'),
        companyId: companyId,
        plan: 'TRIAL',
        maxEmployees: settings.trialMaxEmployees,
        maxKiosks: settings.trialMaxKiosks,
        maxLocations: settings.trialMaxLocations ?? 1,
        capabilities: ['anomaly_workflow', 'client_missions'],
        status: TimeGateSubscriptionStatus.TRIAL,
        source,
        trialEndsAt,
        expiresAt: trialEndsAt,
      },
    });
  }

  async login(dto: LoginDto) {
    const account = await this.validateCredentials(dto);
    return this.issueAuthTokens(account);
  }

  /** Dashboard : e-mail et mot de passe, sans code entreprise. */
  async companyLogin(dto: CompanyLoginDto) {
    return this.issueAuthTokens(await this.validateCompanyCredentials(dto));
  }

  /** Rotate refresh token and issue a new access JWT. */
  async refresh(dto: RefreshTokenDto) {
    const tokenHash = hashRefreshToken(dto.refresh_token.trim());
    const now = new Date();
    const newRaw = generateRefreshTokenRaw();
    const newHash = hashRefreshToken(newRaw);
    const newId = generateDocId();
    const expiresAt = new Date(now.getTime() + this.getRefreshTokenTtlMs());

    const rotated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.timeGateRefreshToken.findUnique({
        where: { tokenHash },
      });
      if (!existing) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      if (existing.expiresAt.getTime() <= now.getTime()) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const claimed = await tx.timeGateRefreshToken.updateMany({
        where: { id: existing.id, revokedAt: null, replacedById: null },
        data: { revokedAt: now, replacedById: newId },
      });
      if (claimed.count !== 1) {
        const current = await tx.timeGateRefreshToken.findUniqueOrThrow({ where: { id: existing.id } });
        // Déconnexion volontaire.
        if (!current.replacedById) throw new UnauthorizedException('Invalid refresh token');
        const replacement = await tx.timeGateRefreshToken.findUnique({ where: { id: current.replacedById } });
        const justNow = now.getTime() - (current.revokedAt?.getTime() ?? 0) < REFRESH_GRACE_MS;
        // Deux onglets au même instant, ou nouveau jeton jamais arrivé : la session continue.
        if (!justNow && (!replacement || replacement.revokedAt)) return null;
        await tx.timeGateRefreshToken.update({ where: { id: existing.id }, data: { replacedById: newId } });
      }

      await tx.timeGateRefreshToken.create({
        data: {
          id: newId,
          tokenHash: newHash,
          kind: existing.kind,
          subjectId: existing.subjectId,
          companyId: existing.companyId,
          expiresAt,
        },
      });

      return existing;
    });
    if (!rotated) {
      // Ancien jeton rejoué alors que la suite a déjà servi : copie probable. Hors transaction, sinon annulé.
      const stolen = await this.prisma.timeGateRefreshToken.findUniqueOrThrow({ where: { tokenHash } });
      await this.revokeAllRefreshTokens(stolen.subjectId, stolen.kind as 'admin' | 'user');
      throw new UnauthorizedException('Invalid refresh token');
    }

    const account = await this.resolveRefreshSubject(rotated.kind, rotated.subjectId);
    const access_token = await this.signToken(
      account.id,
      account.email,
      account.role,
      account.companyId,
      { kind: account.kind },
    );

    return {
      access_token,
      refresh_token: newRaw,
      expires_in: this.getAccessTokenExpiresInSeconds(),
    };
  }

  /** Best-effort revoke (logout). Missing / already-revoked tokens are ignored. */
  async revokeRefreshToken(raw: string | undefined | null): Promise<{ ok: true }> {
    const token = raw?.trim();
    if (!token) {
      return { ok: true };
    }
    const tokenHash = hashRefreshToken(token);
    await this.prisma.timeGateRefreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  private async revokeAllRefreshTokens(subjectId: string, kind: 'admin' | 'user') {
    await this.prisma.timeGateRefreshToken.updateMany({
      where: { subjectId, kind, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Step 0: branch login flow for employee app (email only). */
  async employeeIdentify(dto: EmployeeIdentifyDto) {
    const email = dto.email.trim().toLowerCase();
    let user = await this.prisma.user.findFirst({
      where: { email, timeGateRole: TimeGateUserRole.EMPLOYEE },
      select: { id: true, passwordHash: true },
    });

    // Fallback: RH may show personalEmail as « compte lié » while User.email
    // differs, or the linked User lost EMPLOYEE role — resolve via fiche employé.
    if (!user) {
      const employee = await this.prisma.employee.findFirst({
        where: {
          personalEmail: email,
          status: EmployeeStatus.ACTIVE,
          userId: { not: null },
        },
        select: {
          user: {
            select: { id: true, passwordHash: true, timeGateRole: true },
          },
        },
      });
      const linked = employee?.user;
      if (linked?.timeGateRole === TimeGateUserRole.EMPLOYEE) {
        user = { id: linked.id, passwordHash: linked.passwordHash };
      } else if (
        linked &&
        linked.timeGateRole !== TimeGateUserRole.ADMIN &&
        linked.timeGateRole !== TimeGateUserRole.MANAGER
      ) {
        const repaired = await this.prisma.user.update({
          where: { id: linked.id },
          data: { timeGateRole: TimeGateUserRole.EMPLOYEE },
          select: { id: true, passwordHash: true },
        });
        user = repaired;
      }
    }

    if (!user) {
      return { nextStep: 'CHECK_EMAIL' as const };
    }
    return {
      nextStep: user.passwordHash ? ('PASSWORD' as const) : ('OTP_SETUP' as const),
    };
  }

  /** Login for mobile/dashboard employee self-service (User linked to Employee). */
  async employeeLogin(dto: EmployeeLoginDto) {
    const user = await this.validateEmployeeCredentials(dto);
    if (user.timeGateRole !== TimeGateUserRole.EMPLOYEE) {
      throw new UnauthorizedException('Ce compte n’est pas un compte employé');
    }
    const employee = await this.prisma.employee.findUnique({
      where: { userId: user.id },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeName: true,
        status: true,
        branchId: true,
        companyId: true,
      },
    });
    if (!employee || employee.status !== EmployeeStatus.ACTIVE) {
      throw new UnauthorizedException('Aucun profil employé actif n’est lié à ce compte');
    }

    const { trust } = await this.trustedDevices.registerOnLogin({
      userId: user.id,
      deviceInstallId: dto.deviceInstallId,
      platform: dto.platform,
      deviceLabel: dto.deviceLabel,
    });

    const branch = employee.branchId
      ? await this.prisma.branch.findUnique({
          where: { id: employee.branchId },
          select: { id: true, branchName: true },
        })
      : null;

    const deviceTrustMessage =
      trust === 'PENDING'
        ? 'Appareil en attente de validation. Pointage indisponible.'
        : null;

    return {
      access_token: await this.signEmployeeToken(user, dto.deviceInstallId.trim(), trust),
      deviceTrust: trust,
      deviceTrustMessage,
      employee: {
        id: employee.id,
        firstName: employee.firstName ?? employee.employeeName,
        lastName: employee.lastName ?? '',
        branchId: employee.branchId,
        branchName: branch?.branchName ?? null,
      },
    };
  }

  async mobileBootstrap(dto: CompanyLoginDto) {
    const account = await this.validateCompanyCredentials(dto);

    const branches = await this.prisma.branch.findMany({
      where: { companyId: account.companyId },
      select: { id: true, branchName: true, address: true, timeZone: true },
      orderBy: { branchName: 'asc' },
    });

    return {
      operator_token: await this.signToken(
        account.id,
        account.email,
        account.role,
        account.companyId,
        { kind: 'user' },
      ),
      operator: { id: account.id, email: account.email, role: account.role },
      branches: branches.map((b) => ({
        id: b.id,
        name: b.branchName,
        address: b.address,
        timezone: b.timeZone,
      })),
    };
  }

  async activateSubscription(user: JwtUser, dto: ActivateSubscriptionDto) {
    const keyHash = createHash('sha256').update(dto.activationKey.trim()).digest('hex');
    const now = new Date();
    const activation = await this.prisma.timeGateActivationKey.findUnique({
      where: { keyHash },
      include: {
        company: { select: { id: true, sku: true, name: true } },
        planRef: { select: { maxLocations: true, capabilities: true } },
      },
    });
    if (!activation) {
      throw new NotFoundException('Clé d’activation introuvable');
    }
    if (activation.revokedAt) {
      throw new ForbiddenException('Clé d’activation révoquée');
    }
    if (activation.usedAt) {
      throw new ConflictException('Clé d’activation déjà utilisée');
    }
    if (activation.expiresAt <= now) {
      throw new ForbiddenException('Clé d’activation expirée');
    }
    if (user.role !== PLATFORM_ADMIN && activation.companyId !== user.companyId) {
      throw new ForbiddenException('Cette clé appartient à une autre organisation');
    }

    const existingSubscription = await this.prisma.timeGateSubscription.findFirst({
      where: { companyId: activation.companyId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    // Les droits suivent l'offre payée ; sans offre au catalogue, l'abonnement garde les siens.
    const rights = activation.planRef
      ? {
          maxLocations: activation.planRef.maxLocations,
          capabilities: parseCapabilitiesJson(activation.planRef.capabilities),
        }
      : {};

    const [subscription] = await this.prisma.$transaction([
      existingSubscription
        ? this.prisma.timeGateSubscription.update({
            where: { id: existingSubscription.id },
            data: {
              plan: activation.plan,
              planId: activation.planId,
              maxEmployees: activation.maxEmployees,
              maxKiosks: activation.maxKiosks,
              ...rights,
              expiresAt: activation.expiresAt,
              status: TimeGateSubscriptionStatus.ACTIVE,
              source: TimeGateSubscriptionSource.ACTIVATION_KEY,
              trialEndsAt: null,
              graceEndsAt: null,
            },
          })
        : this.prisma.timeGateSubscription.create({
            data: {
              id: generateDocId('SUB'),
              companyId: activation.companyId,
              plan: activation.plan,
              planId: activation.planId,
              maxEmployees: activation.maxEmployees,
              maxKiosks: activation.maxKiosks,
              ...rights,
              expiresAt: activation.expiresAt,
              status: TimeGateSubscriptionStatus.ACTIVE,
              source: TimeGateSubscriptionSource.ACTIVATION_KEY,
            },
          }),
      this.prisma.timeGateActivationKey.update({
        where: { id: activation.id },
        data: { usedAt: now },
      }),
    ]);

    return {
      activated: true,
      company: {
        id: activation.company.id,
        sku: activation.company.sku,
        name: activation.company.name,
      },
      subscription: {
        plan: subscription.plan,
        maxEmployees: subscription.maxEmployees,
        maxKiosks: subscription.maxKiosks,
        expiresAt: subscription.expiresAt,
      },
    };
  }

  async listOrganizations() {
    const companies = await this.prisma.company.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        timeGateSubscriptions: {
          select: { id: true, plan: true, maxEmployees: true, maxKiosks: true, expiresAt: true },
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
        users: {
          select: { id: true, email: true, timeGateRole: true, createdAt: true },
          where: { timeGateRole: { in: [TimeGateUserRole.ADMIN, TimeGateUserRole.MANAGER] } },
          orderBy: { createdAt: 'desc' },
        },
        timeGateActivationKeys: {
          select: {
            id: true,
            plan: true,
            maxEmployees: true,
            maxKiosks: true,
            expiresAt: true,
            usedAt: true,
            revokedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    const now = new Date();
    return companies.map((c) => ({
      id: c.id,
      name: c.name,
      sku: c.sku,
      suspendedAt: c.suspendedAt,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      subscriptions: c.timeGateSubscriptions.map((s) => ({
        ...s,
        maxDevices: s.maxKiosks,
      })),
      users: c.users.map((u) => ({ ...u, role: u.timeGateRole })),
      activationKeys: c.timeGateActivationKeys.map((k) => this.mapActivationKey(k, now)),
    }));
  }

  async getOrganization(organizationId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: organizationId },
      include: {
        timeGateSubscriptions: {
          select: { id: true, plan: true, maxEmployees: true, maxKiosks: true, expiresAt: true },
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
        users: {
          select: { id: true, email: true, timeGateRole: true, createdAt: true },
          where: { timeGateRole: { in: [TimeGateUserRole.ADMIN, TimeGateUserRole.MANAGER] } },
          orderBy: { createdAt: 'desc' },
        },
        timeGateActivationKeys: {
          select: {
            id: true,
            plan: true,
            maxEmployees: true,
            maxKiosks: true,
            expiresAt: true,
            usedAt: true,
            revokedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!company) {
      throw new NotFoundException('Organisation introuvable');
    }
    const now = new Date();
    return {
      id: company.id,
      name: company.name,
      sku: company.sku,
      suspendedAt: company.suspendedAt,
      createdAt: company.createdAt,
      updatedAt: company.updatedAt,
      subscriptions: company.timeGateSubscriptions.map((s) => ({
        ...s,
        maxDevices: s.maxKiosks,
      })),
      users: company.users.map((u) => ({ ...u, role: u.timeGateRole })),
      activationKeys: company.timeGateActivationKeys.map((k) => this.mapActivationKey(k, now)),
    };
  }

  async listActivationKeys() {
    const now = new Date();
    const keys = await this.prisma.timeGateActivationKey.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        companyId: true,
        plan: true,
        maxEmployees: true,
        maxKiosks: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
        createdAt: true,
        company: { select: { id: true, name: true, sku: true } },
      },
    });

    return keys.map((k) => ({
      ...this.mapActivationKey(k, now),
      companyId: k.companyId,
      company: k.company,
    }));
  }

  async revokeActivationKey(keyId: string) {
    const { count } = await this.prisma.timeGateActivationKey.updateMany({
      where: { id: keyId, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!count) {
      throw new BadRequestException('Cette clé est introuvable, déjà utilisée ou déjà révoquée');
    }
    return { id: keyId, revoked: true };
  }

  private mapActivationKey(
    key: {
      id: string;
      plan: string;
      maxEmployees: number;
      maxKiosks: number;
      expiresAt: Date;
      usedAt: Date | null;
      revokedAt: Date | null;
      createdAt: Date;
    },
    now: Date,
  ) {
    let status: 'AVAILABLE' | 'USED' | 'REVOKED' | 'EXPIRED' = 'AVAILABLE';
    if (key.revokedAt) {
      status = 'REVOKED';
    } else if (key.usedAt) {
      status = 'USED';
    } else if (key.expiresAt <= now) {
      status = 'EXPIRED';
    }

    return {
      id: key.id,
      plan: key.plan,
      maxEmployees: key.maxEmployees,
      maxKiosks: key.maxKiosks,
      maxDevices: key.maxKiosks,
      expiresAt: key.expiresAt,
      usedAt: key.usedAt,
      revokedAt: key.revokedAt,
      createdAt: key.createdAt,
      status,
    };
  }

  async listUsers(user: JwtUser) {
    if (!user.companyId) {
      throw new BadRequestException('Organisation requise');
    }
    const users = await this.prisma.user.findMany({
      where: {
        companyId: user.companyId,
        timeGateRole: {
          in: [TimeGateUserRole.ADMIN, TimeGateUserRole.MANAGER, TimeGateUserRole.EMPLOYEE],
        },
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        timeGateRole: true,
        enabled: true,
        createdAt: true,
        updatedAt: true,
        employee: {
          select: {
            id: true,
            employeeName: true,
            status: true,
            branch: { select: { branchName: true } },
          },
        },
        managedLocations: {
          select: {
            location: {
              select: { id: true, name: true, type: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return users.map((u) => ({
      ...u,
      role: u.timeGateRole,
      managedLocations: u.managedLocations.map((row) => row.location),
      employee: u.employee
        ? {
            id: u.employee.id,
            name: u.employee.employeeName,
            status: u.employee.status,
            site: u.employee.branch?.branchName ?? null,
          }
        : null,
    }));
  }

  async getManagedLocations(actor: JwtUser, userId: string) {
    const target = await this.requireOrgUser(actor, userId);
    const rows = await this.prisma.timeGateUserLocation.findMany({
      where: { userId: target.id },
      select: {
        location: { select: { id: true, name: true, type: true, clientLabel: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      userId: target.id,
      role: target.timeGateRole,
      locations: rows.map((r) => r.location),
    };
  }

  async setManagedLocations(actor: JwtUser, userId: string, locationIds: string[]) {
    const target = await this.requireOrgUser(actor, userId);
    if (target.timeGateRole !== TimeGateUserRole.MANAGER) {
      throw new BadRequestException('Seuls les responsables peuvent avoir un périmètre de sites');
    }
    if (!actor.companyId) {
      throw new BadRequestException('Organisation requise');
    }
    await this.capabilities.assertCapability(actor.companyId, 'scoped_managers');
    const locations = await this.replaceManagedLocations(
      target.id,
      actor.companyId,
      locationIds,
    );
    return { userId: target.id, locations };
  }

  /** Retire ou rétablit l'accès d'un administrateur ou d'un responsable. Ses décisions passées restent. */
  async setUserAccess(actor: JwtUser, userId: string, enabled: boolean) {
    const target = await this.requireOrgUser(actor, userId);
    if (target.id === actor.sub) {
      throw new BadRequestException('Vous ne pouvez pas modifier votre propre accès');
    }
    if (target.timeGateRole === TimeGateUserRole.EMPLOYEE) {
      throw new BadRequestException('L’accès d’un employé se gère depuis sa fiche');
    }
    await this.prisma.$transaction(async (tx) => {
      // Un à la fois par entreprise : deux administrateurs ne peuvent pas se retirer l'un l'autre.
      await tx.$queryRaw`SELECT "id" FROM "tabCompany" WHERE "id" = ${target.companyId} FOR UPDATE`;
      const allowed = await tx.user.count({
        where: { id: actor.sub, enabled: true, timeGateRole: TimeGateUserRole.ADMIN },
      });
      if (!allowed) throw new ForbiddenException('Votre accès a été retiré');

      const changed = await tx.user.updateMany({
        where: { id: target.id, enabled: !enabled },
        data: { enabled },
      });
      if (!changed.count) return;
      if (!enabled) {
        await tx.timeGateRefreshToken.updateMany({
          where: { subjectId: target.id, kind: 'user', revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await tx.timeGateAuditLog.create({
        data: {
          id: generateDocId('AUD'),
          userId: actor.sub,
          companyId: target.companyId!,
          action: enabled ? 'USER_ACCESS_RESTORED' : 'USER_ACCESS_REMOVED',
          entity: 'User',
          entityId: target.id,
          metadata: { email: target.email },
        },
      });
    });
    return { id: target.id, enabled };
  }

  private async requireOrgUser(actor: JwtUser, userId: string) {
    if (actor.kind !== 'user' || actor.role !== TimeGateUserRole.ADMIN) {
      throw new ForbiddenException('Seul un administrateur peut gérer les utilisateurs');
    }
    if (!actor.companyId) {
      throw new BadRequestException('Organisation requise');
    }
    const target = await this.prisma.user.findFirst({
      where: { id: userId, companyId: actor.companyId },
      select: { id: true, email: true, timeGateRole: true, companyId: true },
    });
    if (!target) throw new NotFoundException('Utilisateur introuvable');
    return target;
  }

  private async replaceManagedLocations(
    userId: string,
    companyId: string,
    locationIds: string[],
  ) {
    const uniqueIds = [...new Set(locationIds.map((id) => id.trim()).filter(Boolean))];
    if (uniqueIds.length > 0) {
      const locations = await this.prisma.timeGateLocation.findMany({
        where: { id: { in: uniqueIds }, companyId },
        select: { id: true, name: true, type: true, branchId: true },
      });
      if (locations.length !== uniqueIds.length) {
        throw new BadRequestException('Un ou plusieurs sites sont invalides');
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.timeGateUserLocation.deleteMany({ where: { userId } });
        await tx.timeGateUserLocation.createMany({
          data: locations.map((loc) => ({
            id: generateDocId('USLOC'),
            userId,
            locationId: loc.id,
          })),
        });
        // Keep legacy branch scope in sync for BRANCH_SITE locations
        const branchIds = [
          ...new Set(locations.map((l) => l.branchId).filter((id): id is string => Boolean(id))),
        ];
        await tx.timeGateUserBranch.deleteMany({ where: { userId } });
        if (branchIds.length > 0) {
          await tx.timeGateUserBranch.createMany({
            data: branchIds.map((branchId) => ({
              id: generateDocId('USBR'),
              userId,
              branchId,
            })),
          });
        }
      });

      return locations.map((l) => ({ id: l.id, name: l.name, type: l.type }));
    }

    await this.prisma.$transaction([
      this.prisma.timeGateUserLocation.deleteMany({ where: { userId } }),
      this.prisma.timeGateUserBranch.deleteMany({ where: { userId } }),
    ]);
    return [];
  }

  async createOrganization(dto: CreateOrganizationDto) {
    const settings = await this.subscriptionState.getPlatformSettings();
    const name = dto.name.trim();
    const sku = await this.resolveUniqueSignupSku(name, dto.sku);
    return this.prisma.$transaction(async (tx) => {
      const company = await tx.company.create({ data: { id: generateDocId('CO'), name, sku } });
      await this.provisionCompany(tx, company.id, settings, {}, TimeGateSubscriptionSource.MANUAL);
      return company;
    });
  }

  async createOrganizationAdmin(organizationId: string, dto: CreateOrganizationAdminDto) {
    const company = await this.prisma.company.findUnique({ where: { id: organizationId } });
    if (!company) {
      throw new NotFoundException('Organisation introuvable');
    }
    const existing = await this.prisma.user.findFirst({
      where: { email: dto.email.trim().toLowerCase(), companyId: organizationId },
    });
    if (existing) {
      throw new ConflictException('Un administrateur utilise déjà cet e-mail');
    }
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        id: generateDocId('USR'),
        email: dto.email.trim().toLowerCase(),
        passwordHash,
        timeGateRole: TimeGateUserRole.ADMIN,
        companyId: organizationId,
      },
      select: { id: true, email: true, timeGateRole: true, companyId: true, createdAt: true },
    });
    return { ...user, role: user.timeGateRole };
  }

  async createActivationKey(organizationId: string, dto: CreateActivationKeyDto) {
    const company = await this.prisma.company.findUnique({ where: { id: organizationId } });
    if (!company) {
      throw new NotFoundException('Organisation introuvable');
    }
    if (!dto.planId && !dto.plan?.trim()) {
      throw new BadRequestException('Offre requise');
    }

    let planCode = dto.plan?.trim().toUpperCase() ?? 'CUSTOM';
    let maxEmployees = dto.maxEmployees ?? 10;
    let maxKiosks = dto.maxDevices ?? 1;
    let planId: string | null = dto.planId ?? null;
    let expiresAt = dto.expiresAt
      ? new Date(dto.expiresAt)
      : new Date(Date.now() + 1000 * 60 * 60 * 24 * 365);

    if (dto.planId) {
      const catalogPlan = await this.prisma.timeGateSubscriptionPlan.findUnique({
        where: { id: dto.planId },
      });
      if (!catalogPlan) {
        throw new BadRequestException('Offre introuvable');
      }
      planCode = catalogPlan.code;
      planId = catalogPlan.id;
      if (dto.maxEmployees === undefined) maxEmployees = catalogPlan.maxEmployees;
      if (dto.maxDevices === undefined) maxKiosks = catalogPlan.maxKiosks;
      if (!dto.expiresAt && catalogPlan.durationDays) {
        expiresAt = new Date(Date.now() + catalogPlan.durationDays * 24 * 60 * 60 * 1000);
      }
    }

    const plainKey = `TMGT-${randomBytes(8).toString('hex').toUpperCase()}`;
    const keyHash = createHash('sha256').update(plainKey).digest('hex');

    const created = await this.prisma.timeGateActivationKey.create({
      data: {
        id: generateDocId('KEY'),
        companyId: organizationId,
        keyHash,
        plan: planCode,
        planId,
        maxEmployees,
        maxKiosks,
        expiresAt,
      },
      select: {
        id: true,
        companyId: true,
        plan: true,
        maxEmployees: true,
        maxKiosks: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return {
      ...created,
      maxKiosks: created.maxKiosks,
      activationKey: plainKey,
    };
  }

  async getMe(user: JwtUser) {
    if (user.kind === 'admin' || user.role === PLATFORM_ADMIN) {
      const admin = await this.prisma.admin.findUnique({
        where: { id: user.sub },
        select: { id: true, email: true, firstName: true, lastName: true },
      });
      if (!admin) throw new UnauthorizedException();
      return {
        id: admin.id,
        email: admin.email,
        firstName: admin.firstName,
        lastName: admin.lastName,
        kind: 'admin' as const,
        role: PLATFORM_ADMIN,
        companyId: null,
        employeeId: null,
      };
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.sub },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        timeGateRole: true,
        companyId: true,
        employee: { select: { id: true } },
      },
    });
    if (!dbUser) {
      throw new UnauthorizedException();
    }
    return {
      id: dbUser.id,
      email: dbUser.email,
      firstName: dbUser.firstName,
      lastName: dbUser.lastName,
      kind: 'user' as const,
      role: dbUser.timeGateRole,
      companyId: dbUser.companyId,
      employeeId: dbUser.employee?.id ?? null,
    };
  }

  async updateMe(user: JwtUser, dto: UpdateMeDto) {
    if (user.kind === 'admin' || user.role === PLATFORM_ADMIN) {
      const data: { firstName?: string | null; lastName?: string | null } = {};
      if (dto.firstName !== undefined) data.firstName = dto.firstName.trim() || null;
      if (dto.lastName !== undefined) data.lastName = dto.lastName.trim() || null;
      const updated = await this.prisma.admin.update({
        where: { id: user.sub },
        data,
        select: { id: true, email: true, firstName: true, lastName: true },
      });
      return {
        id: updated.id,
        email: updated.email,
        firstName: updated.firstName,
        lastName: updated.lastName,
        kind: 'admin' as const,
        role: PLATFORM_ADMIN,
        companyId: null,
        employeeId: null,
      };
    }
    if (user.role === TimeGateUserRole.EMPLOYEE) {
      throw new ForbiddenException('Profil employé en lecture seule');
    }
    const data: { firstName?: string | null; lastName?: string | null } = {};
    if (dto.firstName !== undefined) {
      data.firstName = dto.firstName.trim() || null;
    }
    if (dto.lastName !== undefined) {
      data.lastName = dto.lastName.trim() || null;
    }
    const updated = await this.prisma.user.update({
      where: { id: user.sub },
      data,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        timeGateRole: true,
        companyId: true,
        employee: { select: { id: true } },
      },
    });
    return {
      id: updated.id,
      email: updated.email,
      firstName: updated.firstName,
      lastName: updated.lastName,
      kind: 'user' as const,
      role: updated.timeGateRole,
      companyId: updated.companyId,
      employeeId: updated.employee?.id ?? null,
    };
  }

  // --- Password reset flow (forgot / verify / reset) ---

  private hashOtp(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }

  private safeEqualHex(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    try {
      return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
    } catch {
      return false;
    }
  }

  /** Step 1: send a 6-digit OTP to the user's email.
   *  Returns the same shape regardless of email existence to prevent enumeration. */
  async requestPasswordReset(dto: ForgotPasswordDto): Promise<{ ok: true }> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({ where: { email }, orderBy: { createdAt: 'asc' } });
    if (!user) {
      // Silently succeed to avoid user enumeration.
      return { ok: true as const };
    }

    // Throttle: don't send a new code if one was issued < 60s ago.
    const recent = await this.prisma.passwordResetToken.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (recent && Date.now() - recent.createdAt.getTime() < 60_000) {
      return { ok: true as const };
    }

    const code = String(randomInt(100000, 1_000_000));
    const codeHash = this.hashOtp(code);
    const codeExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const tokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await this.prisma.passwordResetToken.create({
      data: {
        id: generateDocId('PRT'),
        userId: user.id,
        codeHash,
        // resetTokenHash is filled when the user verifies the code.
        resetTokenHash: this.hashOtp(`pending-${randomBytes(8).toString('hex')}`),
        codeExpiresAt,
        tokenExpiresAt,
      },
    });

    try {
      await this.mail.sendOtpEmail({ to: email, code, expiresInMinutes: 10 });
    } catch (err) {
      this.logger.error(`Failed to send OTP email to ${email}: ${(err as Error).message}`);
    }
    return { ok: true as const };
  }

  /** Step 2: verify the 6-digit code and return a one-time reset token. */
  async verifyResetCode(
    dto: VerifyResetCodeDto,
  ): Promise<{ ok: true; resetToken: string; expiresIn: number }> {
    const email = dto.email.trim().toLowerCase();
    await this.loginLock.reserve('code', email);
    const user = await this.prisma.user.findFirst({ where: { email }, orderBy: { createdAt: 'asc' } });
    if (!user) {
      throw new BadRequestException('Code invalide ou expiré');
    }

    const row = await this.prisma.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        usedAt: null,
        codeExpiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!row || row.attempts >= 5) {
      throw new BadRequestException('Code invalide ou expiré');
    }

    const candidate = this.hashOtp(dto.code);
    const matches = this.safeEqualHex(candidate, row.codeHash);

    if (!matches) {
      await this.prisma.passwordResetToken.update({
        where: { id: row.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Code invalide ou expiré');
    }

    // Issue a long-lived opaque reset token (30 min).
    const resetToken = randomBytes(32).toString('base64url');
    await this.prisma.passwordResetToken.update({
      where: { id: row.id },
      data: {
        resetTokenHash: this.hashOtp(resetToken),
        tokenExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
        attempts: 0,
      },
    });

    await this.loginLock.clear('code', email);
    return { ok: true as const, resetToken, expiresIn: 1800 };
  }

  /** Step 3: exchange the reset token for a new password. */
  async resetPassword(dto: ResetPasswordDto): Promise<{ ok: true }> {
    const tokenHash = this.hashOtp(dto.resetToken);
    const row = await this.prisma.passwordResetToken.findFirst({
      where: {
        resetTokenHash: tokenHash,
        usedAt: null,
        tokenExpiresAt: { gt: new Date() },
      },
    });
    if (!row) {
      throw new BadRequestException('Lien de réinitialisation invalide ou expiré');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    const user = await this.prisma.user.findUnique({
      where: { id: row.userId },
      select: { id: true, email: true, companyId: true },
    });
    if (!user) {
      throw new BadRequestException('Lien de réinitialisation invalide ou expiré');
    }

    // Le code prouve l'accès à la boîte mail, pas à une entreprise : tous les comptes de cet e-mail changent.
    const accounts = await this.prisma.user.findMany({
      where: { email: user.email },
      select: { id: true, companyId: true },
    });

    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.timeGateRefreshToken.updateMany({
        where: { subjectId: { in: accounts.map((a) => a.id) }, kind: 'user', revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      ...accounts.map((a) =>
        this.prisma.user.update({ where: { id: a.id }, data: { passwordHash } }),
      ),
      ...accounts.flatMap((a) =>
        a.companyId
          ? [
              this.prisma.timeGateAuditLog.create({
                data: {
                  id: generateDocId('AUD'),
                  userId: a.id,
                  companyId: a.companyId,
                  action: 'PASSWORD_RESET',
                  entity: 'User',
                  entityId: a.id,
                },
              }),
            ]
          : [],
      ),
    ]);

    await this.loginLock.clear('user', user.email);

    try {
      await this.mail.sendPasswordChangedEmail({ to: user.email });
    } catch (err) {
      this.logger.error(
        `Failed to send password-changed email to ${user.email}: ${(err as Error).message}`,
      );
    }
    return { ok: true as const };
  }

  async changePassword(user: JwtUser, dto: ChangePasswordDto) {
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Le nouveau mot de passe doit être différent');
    }

    if (user.kind === 'admin' || user.role === PLATFORM_ADMIN) {
      const admin = await this.prisma.admin.findUnique({
        where: { id: user.sub },
        select: { id: true, passwordHash: true },
      });
      if (!admin?.passwordHash) {
        throw new BadRequestException('Mot de passe actuel incorrect');
      }
      const okAdmin = await bcrypt.compare(dto.currentPassword, admin.passwordHash);
      if (!okAdmin) {
        throw new BadRequestException('Mot de passe actuel incorrect');
      }
      await this.prisma.admin.update({
        where: { id: admin.id },
        data: { passwordHash: await bcrypt.hash(dto.newPassword, 10) },
      });
      await this.revokeAllRefreshTokens(admin.id, 'admin');
      return { ok: true as const };
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.sub },
      select: { id: true, passwordHash: true, companyId: true },
    });
    if (!dbUser?.passwordHash) {
      throw new BadRequestException('Mot de passe actuel incorrect');
    }
    const ok = await bcrypt.compare(dto.currentPassword, dbUser.passwordHash);
    if (!ok) {
      throw new BadRequestException('Mot de passe actuel incorrect');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: dbUser.id },
      data: { passwordHash },
    });
    await this.revokeAllRefreshTokens(dbUser.id, 'user');
    const auditCompanyId = dbUser.companyId;
    if (auditCompanyId) {
      await this.prisma.timeGateAuditLog.create({
        data: {
          id: generateDocId('AUD'),
          userId: dbUser.id,
          companyId: auditCompanyId,
          action: 'PASSWORD_CHANGED',
          entity: 'User',
          entityId: dbUser.id,
        },
      });
    }
    if (user.role !== TimeGateUserRole.EMPLOYEE) return { ok: true as const };
    // Les autres appareils sont déconnectés ; celui-ci reçoit une nouvelle session.
    return {
      ok: true as const,
      access_token: await this.signEmployeeToken(
        { id: dbUser.id, email: user.email, companyId: dbUser.companyId, passwordHash },
        user.deviceInstallId ?? undefined,
        user.deviceTrust,
      ),
    };
  }

  async getSubscriptionStatus(user: JwtUser) {
    if (user.role === PLATFORM_ADMIN) {
      return {
        active: true,
        readOnly: false,
        blocked: false,
        status: TimeGateSubscriptionStatus.ACTIVE,
        role: user.role,
        subscription: null,
      };
    }
    if (!user.companyId) {
      return {
        active: false,
        readOnly: false,
        blocked: true,
        status: null,
        role: user.role,
        subscription: null,
      };
    }

    const resolved = await this.subscriptionState.resolveForCompany(user.companyId);
    if (!resolved) {
      return {
        active: false,
        readOnly: false,
        blocked: true,
        status: null,
        role: user.role,
        subscription: null,
      };
    }

    const usage = await this.subscriptionQuota.getUsage(user.companyId);
    const { subscription, effectiveStatus } = resolved;

    const graceEndsAt =
      subscription.graceEndsAt ??
      (effectiveStatus === TimeGateSubscriptionStatus.GRACE_READ_ONLY &&
      subscription.expiresAt
        ? new Date(
            subscription.expiresAt.getTime() +
              (await this.subscriptionState.getPlatformSettings()).gracePeriodDays *
                24 *
                60 *
                60 *
                1000,
          )
        : null);

    return {
      active: resolved.isOperational,
      readOnly: resolved.isReadOnly,
      blocked: resolved.isBlocked,
      status: effectiveStatus,
      role: user.role,
      subscription: {
        id: subscription.id,
        plan: subscription.plan,
        planId: subscription.planId,
        maxEmployees: subscription.maxEmployees,
        maxKiosks: subscription.maxKiosks,
        maxDevices: subscription.maxKiosks,
        status: effectiveStatus,
        storedStatus: subscription.status,
        source: subscription.source,
        trialEndsAt: subscription.trialEndsAt,
        graceEndsAt,
        expiresAt: subscription.expiresAt,
        daysUntilExpiry: resolved.daysUntilExpiry,
        daysUntilGraceEnd: resolved.daysUntilGraceEnd,
        usage,
      },
    };
  }

  private async resolveUniqueSignupSku(organizationName: string, requested?: string) {
    const base = this.normalizeSignupSku(requested ?? organizationName);
    let candidate = base;
    let attempt = 0;
    while (attempt < 20) {
      const exists = await this.prisma.company.findFirst({ where: { sku: candidate } });
      if (!exists) return candidate;
      attempt += 1;
      candidate = `${base.slice(0, 14)}-${randomBytes(2).toString('hex').toUpperCase()}`;
    }
    throw new ConflictException('Impossible de générer un code organisation unique');
  }

  private normalizeSignupSku(raw: string): string {
    const normalized = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toUpperCase();
    return (normalized || 'ORG').slice(0, 20);
  }

  private getAccessTokenExpiresInSeconds(): number {
    return Math.floor(
      parseDurationToMs(this.config.get<string>('JWT_EXPIRES_IN'), 8 * 3_600_000) / 1000,
    );
  }

  private getRefreshTokenTtlMs(): number {
    return parseDurationToMs(
      this.config.get<string>('JWT_REFRESH_EXPIRES_IN'),
      30 * 86_400_000,
    );
  }

  private async issueRefreshToken(params: {
    kind: 'admin' | 'user';
    subjectId: string;
    companyId: string | null;
  }): Promise<string> {
    const raw = generateRefreshTokenRaw();
    const tokenHash = hashRefreshToken(raw);
    await this.prisma.timeGateRefreshToken.create({
      data: {
        id: generateDocId(),
        tokenHash,
        kind: params.kind,
        subjectId: params.subjectId,
        companyId: params.companyId,
        expiresAt: new Date(Date.now() + this.getRefreshTokenTtlMs()),
      },
    });
    return raw;
  }

  private async issueAuthTokens(account: {
    id: string;
    email: string;
    role: TimeGateUserRole | typeof PLATFORM_ADMIN;
    companyId: string | null;
    kind: 'admin' | 'user';
  }) {
    const access_token = await this.signToken(
      account.id,
      account.email,
      account.role,
      account.companyId,
      { kind: account.kind },
    );
    const refresh_token = await this.issueRefreshToken({
      kind: account.kind,
      subjectId: account.id,
      companyId: account.companyId,
    });
    return {
      access_token,
      refresh_token,
      expires_in: this.getAccessTokenExpiresInSeconds(),
    };
  }

  private async resolveRefreshSubject(kind: string, subjectId: string) {
    if (kind === 'admin') {
      const admin = await this.prisma.admin.findUnique({ where: { id: subjectId } });
      if (!admin || !admin.enabled) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      return {
        kind: 'admin' as const,
        id: admin.id,
        email: admin.email,
        role: PLATFORM_ADMIN,
        companyId: null as string | null,
      };
    }

    const user = await this.prisma.user.findUnique({ where: { id: subjectId } });
    if (!user || !user.enabled || !user.timeGateRole || !user.passwordHash) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    return {
      kind: 'user' as const,
      id: user.id,
      email: user.email,
      role: user.timeGateRole,
      companyId: user.companyId,
    };
  }

  /** L'app employé n'a pas de renouvellement : une session de 8 h obligerait à se reconnecter chaque jour. */
  private signEmployeeToken(
    user: { id: string; email: string; companyId: string | null; passwordHash: string | null },
    deviceInstallId?: string,
    deviceTrust?: 'TRUSTED' | 'PENDING',
  ) {
    return this.jwt.signAsync(
      {
        sub: user.id,
        email: user.email,
        role: TimeGateUserRole.EMPLOYEE,
        kind: 'user',
        companyId: user.companyId,
        pv: passwordVersion(user.passwordHash),
        ...(deviceInstallId ? { deviceInstallId } : {}),
        ...(deviceTrust ? { deviceTrust } : {}),
      },
      { expiresIn: (this.config.get<string>('EMPLOYEE_JWT_EXPIRES_IN') ?? '30d') as '30d' },
    );
  }

  private signToken(
    userId: string,
    email: string,
    role: TimeGateUserRole | typeof PLATFORM_ADMIN,
    companyId: string | null,
    extras?: {
      deviceInstallId?: string;
      deviceTrust?: 'TRUSTED' | 'PENDING';
      kind?: 'admin' | 'user';
    },
  ) {
    const kind = extras?.kind ?? (role === PLATFORM_ADMIN ? 'admin' : 'user');
    return this.jwt.signAsync({
      sub: userId,
      email,
      role,
      kind,
      companyId,
      ...(extras?.deviceInstallId ? { deviceInstallId: extras.deviceInstallId } : {}),
      ...(extras?.deviceTrust ? { deviceTrust: extras.deviceTrust } : {}),
    });
  }

  private async validateEmployeeCredentials(dto: { email: string; password: string }) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    await this.loginLock.reserve('user', normalizedEmail);
    const users = await this.prisma.user.findMany({
      where: { email: normalizedEmail, timeGateRole: TimeGateUserRole.EMPLOYEE, enabled: true },
      orderBy: { createdAt: 'asc' },
    });
    // Même e-mail chez deux employeurs : le mot de passe désigne le bon compte.
    for (const user of users) {
      if (user.passwordHash && (await bcrypt.compare(dto.password, user.passwordHash))) {
        await this.loginLock.succeed(normalizedEmail, [user.id]);
        return user;
      }
    }
    if (users.length && users.every((user) => !user.passwordHash)) {
      throw new UnauthorizedException(
        'Mot de passe non configuré. Utilisez la procédure d’activation par e-mail.',
      );
    }
    throw new UnauthorizedException('Identifiants incorrects');
  }

  /**
   * Comptes admin et responsable, jamais la console. Le mot de passe désigne l'entreprise ;
   * s'il en ouvre plusieurs, on renvoie leurs noms (409) et l'app rappelle avec `companyId`.
   */
  private async validateCompanyCredentials(dto: CompanyLoginDto) {
    const email = dto.email.trim().toLowerCase();
    const sku = dto.sku?.trim().toUpperCase();
    await this.loginLock.reserve('user', email);
    const users = await this.prisma.user.findMany({
      where: {
        email,
        enabled: true,
        companyId: dto.companyId?.trim() || undefined,
        company: sku ? { sku } : undefined,
      },
      include: { company: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const matches: typeof users = [];
    for (const user of users) {
      if (user.passwordHash && (await bcrypt.compare(dto.password, user.passwordHash))) {
        matches.push(user);
      }
    }
    if (!matches.length) {
      throw new UnauthorizedException('Identifiants incorrects');
    }
    await this.loginLock.succeed(email, matches.map((user) => user.id));
    const accounts = matches.flatMap((user) =>
      user.company &&
      (user.timeGateRole === TimeGateUserRole.ADMIN || user.timeGateRole === TimeGateUserRole.MANAGER)
        ? [{ ...user, company: user.company, timeGateRole: user.timeGateRole }]
        : [],
    );
    if (!accounts.length) {
      throw new UnauthorizedException('Réservé aux administrateurs et aux responsables');
    }
    if (accounts.length > 1) {
      throw new ConflictException({
        message: 'Choisissez l’entreprise',
        companies: accounts.map(({ company }) => ({ id: company.id, name: company.name ?? company.id })),
      });
    }
    const [user] = accounts;
    return {
      kind: 'user' as const,
      id: user.id,
      email: user.email,
      role: user.timeGateRole,
      companyId: user.company.id,
    };
  }

  private async validateCredentials(dto: LoginDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const sku = dto.sku?.trim();

    // Tenant login (dashboard / mobile bootstrap): SKU selects the organization User.
    // Never short-circuit to platform Admin when a SKU is present — same email may exist in both tables.
    if (sku) {
      await this.loginLock.reserve('user', normalizedEmail);
      const company = await this.prisma.company.findFirst({
        where: { sku: sku.toUpperCase() },
        select: { id: true },
      });
      if (!company) {
        throw new UnauthorizedException('Code organisation invalide');
      }

      const user = await this.prisma.user.findFirst({
        where: { email: normalizedEmail, companyId: company.id },
      });
      if (!user || !user.enabled || !user.timeGateRole) {
        throw new UnauthorizedException('Identifiants incorrects');
      }
      if (!user.passwordHash) {
        throw new UnauthorizedException('Identifiants incorrects');
      }
      const ok = await bcrypt.compare(dto.password, user.passwordHash);
      if (!ok) {
        throw new UnauthorizedException('Identifiants incorrects');
      }
      await this.loginLock.succeed(normalizedEmail, [user.id]);
      return {
        kind: 'user' as const,
        id: user.id,
        email: user.email,
        role: user.timeGateRole,
        companyId: user.companyId,
      };
    }

    // Platform login (console): no SKU — Admin entity only.
    await this.loginLock.reserve('admin', normalizedEmail);
    const admin = await this.prisma.admin.findUnique({
      where: { email: normalizedEmail },
    });
    if (!admin || !admin.enabled || !admin.passwordHash) {
      throw new UnauthorizedException('Identifiants incorrects');
    }
    const ok = await bcrypt.compare(dto.password, admin.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Identifiants incorrects');
    }
    await this.loginLock.clear('admin', normalizedEmail);
    return {
      kind: 'admin' as const,
      id: admin.id,
      email: admin.email,
      role: PLATFORM_ADMIN,
      companyId: null as string | null,
    };
  }

  async provisionMobile(user: JwtUser, dto: MobileProvisionDto) {
    const companyId = requireCompanyId(user);
    const branchId = dto.branchId;
    const kiosk = dto.kioskId
      ? await this.prisma.timeGateKiosk.findUnique({ where: { id: dto.kioskId } })
      : await this.createProvisionedKiosk(companyId, branchId ?? null, dto.deviceName);

    if (!kiosk) {
      throw new NotFoundException('Borne introuvable');
    }
    if (kiosk.companyId !== companyId) {
      throw new ForbiddenException('Cette borne appartient à une autre organisation');
    }

    const lifetime_token = await this.jwt.signAsync(
      {
        typ: 'mobile_device',
        kioskId: kiosk.id,
        branchId: kiosk.branchId,
      } satisfies MobileTokenPayload,
      { expiresIn: this.config.get<string>('MOBILE_LIFETIME_TOKEN_EXPIRES_IN') ?? '100y' },
    );

    const deviceTokenHash = createHash('sha256').update(lifetime_token).digest('hex');
    const existingSecret = kiosk.qrChallengeSecret;
    const qrChallengeSecret = existingSecret ?? generateKioskQrChallengeSecret();
    const updatedKiosk = await this.prisma.timeGateKiosk.update({
      where: { id: kiosk.id },
      data: {
        deviceToken: deviceTokenHash,
        // Provision = explicit device bind; re-activate if a prior location
        // archive left the kiosk off (restore does not auto-reactivate kiosks).
        isActive: true,
        status: KioskStatus.ONLINE,
        lastSeenAt: new Date(),
        ...(!existingSecret ? { qrChallengeSecret } : {}),
      },
      select: {
        id: true,
        kioskName: true,
        branchId: true,
        faceEnabled: true,
        nfcEnabled: true,
        qrEnabled: true,
        companyId: true,
        qrChallengeSecret: true,
      },
    });

    const pinSettings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId: updatedKiosk.companyId },
      select: {
        pinFailureThreshold: true,
        pinFailureCooldownSeconds: true,
        allowOfflineSync: true,
        offlineSyncMaxAgeMinutes: true,
      },
    });

    return {
      lifetime_token,
      kiosk: {
        id: updatedKiosk.id,
        name: updatedKiosk.kioskName,
        branchId: updatedKiosk.branchId,
      },
      features: await this.buildKioskFeatures(updatedKiosk, pinSettings),
      // Returned on every provision so the device can (re)store offline signing material.
      qrChallengeSecret: updatedKiosk.qrChallengeSecret ?? qrChallengeSecret,
    };
  }

  async createQrChallenge(token: string) {
    const payload = await this.verifyMobileToken(token);
    const kiosk = await this.prisma.timeGateKiosk.findUnique({
      where: { id: payload.kioskId },
      select: {
        id: true,
        qrEnabled: true,
        qrChallengeSecret: true,
        isActive: true,
      },
    });
    if (!kiosk) throw new NotFoundException('Borne introuvable');
    if (!kiosk.isActive || !kiosk.qrEnabled) {
      throw new ForbiddenException('Pointage QR désactivé sur cette borne');
    }
    if (!kiosk.qrChallengeSecret) {
      throw new BadRequestException('Secret QR manquant — re-provisionnez la borne');
    }

    const built = buildKioskQrChallengePayload(kiosk.id, kiosk.qrChallengeSecret);
    const id = generateDocId('QRC');
    const payloadHash = createHash('sha256').update(built.payload).digest('hex');
    await this.prisma.timeGateQrChallenge.create({
      data: {
        id,
        kioskId: kiosk.id,
        nonce: built.nonce,
        slot: built.slot,
        payloadHash,
        expiresAt: built.expiresAt,
      },
    });
    await this.prisma.timeGateKiosk.update({
      where: { id: kiosk.id },
      data: { lastSeenAt: new Date(), status: KioskStatus.ONLINE },
    });
    return {
      id,
      payload: built.payload,
      expiresAt: built.expiresAt,
      nonce: built.nonce,
    };
  }

  async getQrChallengeResult(token: string, challengeId: string) {
    const payload = await this.verifyMobileToken(token);
    const row = await this.prisma.timeGateQrChallenge.findFirst({
      where: { id: challengeId, kioskId: payload.kioskId },
      select: {
        id: true,
        expiresAt: true,
        redeemedAt: true,
        resultJson: true,
      },
    });
    if (!row) throw new NotFoundException('Code introuvable');
    if (row.redeemedAt) {
      return {
        status: 'REDEEMED' as const,
        result: row.resultJson ?? null,
      };
    }
    if (row.expiresAt.getTime() <= Date.now()) {
      return { status: 'EXPIRED' as const, result: null };
    }
    return { status: 'PENDING' as const, result: null };
  }

  async getMobileConfig(token: string) {
    const payload = await this.verifyMobileToken(token);
    const kiosk = await this.prisma.timeGateKiosk.findUnique({
      where: { id: payload.kioskId },
      select: {
        id: true,
        faceEnabled: true,
        nfcEnabled: true,
        qrEnabled: true,
        companyId: true,
        status: true,
        lastSeenAt: true,
      },
    });
    if (!kiosk) throw new NotFoundException('Borne introuvable');

    const pinSettings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId: kiosk.companyId },
      select: {
        pinFailureThreshold: true,
        pinFailureCooldownSeconds: true,
        allowOfflineSync: true,
        offlineSyncMaxAgeMinutes: true,
      },
    });

    return {
      kioskId: kiosk.id,
      status: kiosk.status,
      lastSeenAt: kiosk.lastSeenAt,
      features: await this.buildKioskFeatures(kiosk, pinSettings),
    };
  }

  private async buildKioskFeatures(
    kiosk: { companyId: string; faceEnabled: boolean; nfcEnabled: boolean; qrEnabled: boolean },
    pinSettings:
      | {
          pinFailureThreshold: number;
          pinFailureCooldownSeconds: number;
          allowOfflineSync: boolean;
          offlineSyncMaxAgeMinutes: number;
        }
      | null,
  ) {
    const withPin = await this.prisma.employee.count({
      where: { companyId: kiosk.companyId, status: EmployeeStatus.ACTIVE, kioskPinHash: { not: null } },
    });
    return {
      pinEnabled: withPin > 0,
      faceEnabled: kiosk.faceEnabled,
      nfcEnabled: kiosk.nfcEnabled,
      qrEnabled: kiosk.qrEnabled,
      pinFailureThreshold: pinSettings?.pinFailureThreshold ?? 3,
      pinFailureCooldownSeconds: pinSettings?.pinFailureCooldownSeconds ?? 30,
      allowOfflineSync: pinSettings?.allowOfflineSync ?? true,
      offlineSyncMaxAgeMinutes: pinSettings?.offlineSyncMaxAgeMinutes ?? 720,
    };
  }

  async verifyMobilePhoto(
    token: string,
    file: UploadedFile,
    options?: {
      offlineSync?: boolean;
      capturedAt?: Date;
      idempotencyKey?: string;
      requestId?: string;
      latitude?: number;
      longitude?: number;
    },
  ): Promise<VerifyMobileResult> {
    return this.once(token, options?.idempotencyKey, () => this.verifyMobilePhotoOnce(token, file, options));
  }

  private async verifyMobilePhotoOnce(
    token: string,
    file: UploadedFile,
    options?: {
      offlineSync?: boolean;
      capturedAt?: Date;
      idempotencyKey?: string;
      requestId?: string;
      latitude?: number;
      longitude?: number;
    },
  ): Promise<VerifyMobileResult> {
    const verifyId = randomBytes(4).toString('hex');
    const startedAt = Date.now();
    const reqTag = options?.requestId ? ` reqId=${options.requestId}` : '';

    try {
      const payload = await this.verifyMobileToken(token);
      this.compactVerifyIdempotencyCache();
      const idempotencyKey = options?.idempotencyKey?.trim();
      const idempotencyCacheKey = idempotencyKey ? `${payload.kioskId}:${idempotencyKey}` : null;
      if (idempotencyCacheKey) {
        const cached = this.verifyIdempotencyCache.get(idempotencyCacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          return cached.response;
        }
      }

      if (!file?.buffer?.length) {
        throw new BadRequestException('Fichier vide');
      }

      const kiosk = await this.prisma.timeGateKiosk.findUnique({
        where: { id: payload.kioskId },
        select: {
          id: true,
          companyId: true,
          branchId: true,
          shiftLocationId: true,
          isActive: true,
          kioskName: true,
        },
      });
      if (!kiosk) {
        throw new NotFoundException('Borne introuvable');
      }
      if (!kiosk.isActive) {
        throw new ForbiddenException('Borne désactivée');
      }
      await this.assertOfflineSyncPolicy(kiosk.companyId, options?.offlineSync, options?.capturedAt);

      await this.prisma.timeGateKiosk.update({
        where: { id: kiosk.id },
        data: { lastSeenAt: new Date(), status: KioskStatus.ONLINE },
      });

      const threshold = resolveFaceVerifyThreshold(this.config.get('FACE_VERIFY_THRESHOLD'));
      const margin = resolveFaceMatchMargin(this.config.get('FACE_MATCH_MARGIN'));
      if (threshold < UNSAFE_FACE_VERIFY_THRESHOLD) {
        this.logger.warn(
          `[verify:${verifyId}] FACE_VERIFY_THRESHOLD=${threshold} est trop bas : des personnes différentes peuvent être confondues`,
        );
      }
      const probe = await this.face.embedFromBuffer(file.buffer);

      // Pool tenant entier : reconnaissance cross-site → REVIEW_REQUIRED dans applyAttendanceFromVerification.
      const employees = await this.prisma.employee.findMany({
        where: {
          status: EmployeeStatus.ACTIVE,
          companyId: kiosk.companyId,
          faceEmbedding: { not: Prisma.DbNull },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          employeeName: true,
          faceEmbedding: true,
        },
      });
      if (!employees.length) {
        throw new BadRequestException('Aucun visage n’est enregistré pour cette organisation');
      }

      const candidates: MatchCandidate[] = [];
      for (const employee of employees) {
        const enrolled = this.toVector(employee.faceEmbedding);
        if (!enrolled) continue;
        const similarity = this.face.cosineSimilarity(probe, enrolled);
        const firstName = employee.firstName ?? employee.employeeName;
        const lastName = employee.lastName ?? '';
        candidates.push({ employeeId: employee.id, firstName, lastName, similarity });
      }
      const match = selectFaceMatch(candidates, { threshold, margin });
      const matched = match.kind === 'MATCH' ? match.best : null;
      if (!matched) {
        this.logger.log(
          `[verify:${verifyId}] ${match.kind} best=${match.best?.similarity.toFixed(3) ?? 'n/a'} threshold=${threshold} margin=${margin}`,
        );
      }

      const success = Boolean(matched);
      const confidence = matched?.similarity ?? null;
      let imageUrl: string | null = null;
      try {
        imageUrl = await this.storage.uploadRecognitionImage({
          organizationId: kiosk.companyId,
          deviceId: kiosk.id,
          contentType: file.mimetype,
          buffer: file.buffer,
        });
      } catch (uploadError) {
        this.logger.error(
          `[verify:${verifyId}] image upload failed: ${
            uploadError instanceof Error ? uploadError.message : String(uploadError)
          }`,
        );
      }

      const log = await this.prisma.faceRecognitionLog.create({
        data: {
          id: generateDocId('FRL'),
          kioskId: kiosk.id,
          branchId: kiosk.branchId,
          companyId: kiosk.companyId,
          employeeId: matched?.employeeId ?? null,
          employeeName: matched ? `${matched.firstName} ${matched.lastName}`.trim() : null,
          success,
          confidence: confidence ?? undefined,
          photo: imageUrl ?? undefined,
          isOfflineSync: Boolean(options?.offlineSync),
          capturedAt: options?.capturedAt,
          idempotencyKey: idempotencyKey ?? undefined,
        },
        select: { id: true, success: true, confidence: true, photo: true, createdAt: true },
      });

      if (options?.offlineSync) {
        await this.prisma.timeGateAuditLog.create({
          data: {
            id: generateDocId('AUD'),
            userId: null,
            companyId: kiosk.companyId,
            action: 'OFFLINE_SYNC_VERIFY',
            entity: 'FaceRecognitionLog',
            entityId: log.id,
          },
        });
      }

      if (!matched) {
        await this.punchAttemptLog.logAttempt({
          companyId: kiosk.companyId,
          branchId: kiosk.branchId,
          kioskId: kiosk.id,
          source: options?.offlineSync
            ? TimeGateAttendanceEventSource.KIOSK_OFFLINE_SYNC
            : TimeGateAttendanceEventSource.KIOSK_ONLINE,
          authMethod: TimeGateAttendanceAuthMethod.FACE,
          outcome: 'REJECTED',
          message: 'Visage non reconnu',
          occurredAt: options?.capturedAt ?? new Date(),
          meta: { faceRecognitionLogId: log.id },
        });
        // La borne a dit « enregistré » à la personne, repartie depuis : quelqu'un doit le savoir.
        if (options?.offlineSync) {
          await this.notifications
            .notifyOfflineFaceUnmatched({
              companyId: kiosk.companyId,
              branchId: kiosk.branchId,
              kioskId: kiosk.id,
              kioskName: kiosk.kioskName,
              occurredAt: options.capturedAt ?? new Date(),
              logId: log.id,
            })
            .catch((err: unknown) => this.logger.warn(`Offline mismatch notification failed: ${String(err)}`));
        }
      }

      let attendanceFeedback: AttendanceFeedback | null = null;
      let birthdayMessage: string | null = null;
      if (success && matched) {
        attendanceFeedback = await this.applyAttendanceFromVerification({
          employeeId: matched.employeeId,
          kioskId: kiosk.id,
          branchId: kiosk.branchId,
          companyId: kiosk.companyId,
          confidence: confidence ?? 1,
          verificationRef: log.id,
          source: options?.offlineSync
            ? TimeGateAttendanceEventSource.KIOSK_OFFLINE_SYNC
            : TimeGateAttendanceEventSource.KIOSK_ONLINE,
          occurredAt: options?.capturedAt ?? new Date(),
          authMethod: TimeGateAttendanceAuthMethod.FACE,
          latitude: options?.latitude,
          longitude: options?.longitude,
        });
        birthdayMessage = await this.buildBirthdayMessage(matched.employeeId);
      }

      const welcomeMessage = success
        ? `Bienvenue ${matched!.firstName} ${matched!.lastName}`
        : match.kind === 'AMBIGUOUS'
          ? 'Visage trop proche de celui d’un collègue. Réessayez de face, ou utilisez le PIN ou le QR'
          : 'Identité non reconnue';
      const message = [welcomeMessage, attendanceFeedback?.message, birthdayMessage]
        .filter(Boolean)
        .join(' | ');

      const response: VerifyMobileResult = {
        success,
        confidence,
        message,
        recorded: attendanceFeedback?.recorded ?? false,
        offlineSync: Boolean(options?.offlineSync),
        capturedAt: options?.capturedAt?.toISOString() ?? null,
        employee: success
          ? {
              id: matched!.employeeId,
              firstName: matched!.firstName,
              lastName: matched!.lastName,
            }
          : null,
        log: {
          id: log.id,
          success: log.success,
          confidence: log.confidence ? Number(log.confidence) : null,
          imageUrl: log.photo,
          createdAt: log.createdAt,
        },
        eventStatus: attendanceFeedback?.eventStatus ?? null,
        reviewReason: attendanceFeedback?.reviewReason ?? null,
        location: attendanceFeedback?.location ?? null,
      };

      if (idempotencyCacheKey) {
        this.verifyIdempotencyCache.set(idempotencyCacheKey, {
          response,
          expiresAt: Date.now() + 10 * 60 * 1000,
        });
      }
      return response;
    } catch (error) {
      this.logger.error(
        `[verify:${verifyId}] failed after ${Date.now() - startedAt}ms: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw error;
    }
  }

  /** Écran PIN de la borne : retrouver son nom. Seuls les employés qui ont un PIN apparaissent. */
  async searchPinEmployees(token: string, search: string) {
    const { kioskId } = await this.verifyMobileToken(token);
    const words = this.plainName(search).split(' ').filter(Boolean);
    if (words.join('').length < 2) return { employees: [] };
    const kiosk = await this.prisma.timeGateKiosk.findUnique({
      where: { id: kioskId },
      select: { companyId: true, isActive: true },
    });
    if (!kiosk?.isActive) throw new ForbiddenException('Borne désactivée');
    const rows = await this.prisma.employee.findMany({
      where: { companyId: kiosk.companyId, status: EmployeeStatus.ACTIVE, kioskPinHash: { not: null } },
      select: { id: true, employeeName: true },
      orderBy: { employeeName: 'asc' },
    });
    // Chaque mot tapé doit commencer un des mots du nom : « ke ma » trouve Kevin Mabiala.
    const employees = rows
      .filter((row) => {
        const parts = this.plainName(row.employeeName).split(' ');
        return words.every((word) => parts.some((part) => part.startsWith(word)));
      })
      .slice(0, 8)
      .map((row) => ({ id: row.id, name: row.employeeName }));
    return { employees };
  }

  private plainName(text: string): string {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  async verifyMobilePin(
    token: string,
    dto: MobileVerifyPinDto,
    options?: { idempotencyKey?: string; requestId?: string; offlineSync?: boolean; capturedAt?: Date },
  ) {
    if (options?.offlineSync) {
      throw new BadRequestException('Le pointage par PIN nécessite une connexion');
    }
    const payload = await this.verifyMobileToken(token);
    this.compactVerifyIdempotencyCache();
    const idempotencyKey = options?.idempotencyKey?.trim();
    const idempotencyCacheKey = idempotencyKey ? `${payload.kioskId}:pin:${idempotencyKey}` : null;
    if (idempotencyCacheKey) {
      const cached = this.verifyIdempotencyCache.get(idempotencyCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.response;
      }
    }

    const kiosk = await this.prisma.timeGateKiosk.findUnique({
      where: { id: payload.kioskId },
      select: { id: true, companyId: true, branchId: true, isActive: true },
    });
    if (!kiosk) throw new NotFoundException('Borne introuvable');
    if (!kiosk.isActive) {
      throw new ForbiddenException('Borne désactivée');
    }

    await this.prisma.timeGateKiosk.update({
      where: { id: kiosk.id },
      data: { lastSeenAt: new Date(), status: KioskStatus.ONLINE },
    });

    const employee = await this.prisma.employee.findFirst({
      where: {
        id: dto.employeeId,
        status: EmployeeStatus.ACTIVE,
        companyId: kiosk.companyId,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeName: true,
        kioskPinHash: true,
      },
    });
    if (!employee?.kioskPinHash) {
      throw new BadRequestException('Aucun PIN n’est défini pour cet employé');
    }

    await this.pinLock.reserveAttempt(employee.id, kiosk.companyId);
    const pinOk = await bcrypt.compare(dto.pin, employee.kioskPinHash);
    if (!pinOk) {
      // Pas de 401 : la borne le comprend comme « token révoqué » et efface sa configuration.
      throw new BadRequestException('PIN incorrect');
    }
    await this.pinLock.clear(employee.id);

    const firstName = employee.firstName ?? employee.employeeName;
    const lastName = employee.lastName ?? '';
    const log = await this.prisma.faceRecognitionLog.create({
      data: {
        id: generateDocId('FRL'),
        kioskId: kiosk.id,
        branchId: kiosk.branchId,
        companyId: kiosk.companyId,
        employeeId: employee.id,
        employeeName: `${firstName} ${lastName}`.trim(),
        success: true,
        confidence: 1,
        isOfflineSync: Boolean(options?.offlineSync),
        capturedAt: options?.capturedAt,
        idempotencyKey: idempotencyKey ?? undefined,
      },
      select: { id: true, success: true, confidence: true, photo: true, createdAt: true },
    });

    const attendanceFeedback = await this.applyAttendanceFromVerification({
      employeeId: employee.id,
      kioskId: kiosk.id,
      branchId: kiosk.branchId,
      companyId: kiosk.companyId,
      confidence: 1,
      verificationRef: log.id,
      source: options?.offlineSync
        ? TimeGateAttendanceEventSource.KIOSK_OFFLINE_SYNC
        : TimeGateAttendanceEventSource.KIOSK_ONLINE,
      occurredAt: options?.capturedAt ?? new Date(),
      authMethod: TimeGateAttendanceAuthMethod.PIN,
      latitude: dto.latitude,
      longitude: dto.longitude,
    });
    const birthdayMessage = await this.buildBirthdayMessage(employee.id);
    const message = [
      `Bienvenue ${firstName} ${lastName}`.trim(),
      attendanceFeedback.message,
      birthdayMessage,
    ]
      .filter(Boolean)
      .join(' | ');

    const response: VerifyMobileResult = {
      success: true,
      confidence: 1,
      message,
      recorded: attendanceFeedback.recorded ?? false,
      offlineSync: Boolean(options?.offlineSync),
      capturedAt: options?.capturedAt?.toISOString() ?? null,
      employee: { id: employee.id, firstName, lastName },
      log: {
        id: log.id,
        success: log.success,
        confidence: log.confidence ? Number(log.confidence) : 1,
        imageUrl: log.photo,
        createdAt: log.createdAt,
      },
      eventStatus: attendanceFeedback.eventStatus ?? null,
      reviewReason: attendanceFeedback.reviewReason ?? null,
      location: attendanceFeedback.location ?? null,
    };

    if (idempotencyCacheKey) {
      this.verifyIdempotencyCache.set(idempotencyCacheKey, {
        response,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
    }
    return response;
  }

  async verifyMobileNfc(
    token: string,
    dto: MobileVerifyNfcDto,
    options?: { idempotencyKey?: string; requestId?: string; offlineSync?: boolean; capturedAt?: Date },
  ): Promise<VerifyMobileResult> {
    return this.once(token, options?.idempotencyKey, () => this.verifyMobileNfcOnce(token, dto, options));
  }

  private async verifyMobileNfcOnce(
    token: string,
    dto: MobileVerifyNfcDto,
    options?: { idempotencyKey?: string; requestId?: string; offlineSync?: boolean; capturedAt?: Date },
  ): Promise<VerifyMobileResult> {
    const badgeUid = this.normalizeNfcBadgeUid(dto.badgeUid);
    if (badgeUid.length < 4) {
      throw new BadRequestException('Identifiant de badge invalide');
    }

    const payload = await this.verifyMobileToken(token);
    this.compactVerifyIdempotencyCache();
    const idempotencyKey = options?.idempotencyKey?.trim();
    const idempotencyCacheKey = idempotencyKey ? `${payload.kioskId}:nfc:${idempotencyKey}` : null;
    if (idempotencyCacheKey) {
      const cached = this.verifyIdempotencyCache.get(idempotencyCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.response;
      }
    }

    const kiosk = await this.prisma.timeGateKiosk.findUnique({
      where: { id: payload.kioskId },
      select: { id: true, companyId: true, branchId: true, nfcEnabled: true, isActive: true },
    });
    if (!kiosk) throw new NotFoundException('Borne introuvable');
    if (!kiosk.isActive) {
      throw new ForbiddenException('Borne désactivée');
    }
    if (!kiosk.nfcEnabled) {
      throw new ForbiddenException('Pointage NFC désactivé sur cette borne');
    }

    await this.prisma.timeGateKiosk.update({
      where: { id: kiosk.id },
      data: { lastSeenAt: new Date(), status: KioskStatus.ONLINE },
    });

    const employee = await this.prisma.employee.findFirst({
      where: {
        status: EmployeeStatus.ACTIVE,
        companyId: kiosk.companyId,
        nfcBadgeUid: badgeUid,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeName: true,
      },
    });
    if (!employee) {
      // Pas de 401 : la borne le comprend comme « token révoqué » et efface sa configuration.
      // Le numéro affiché est celui à recopier sur la fiche de l'employé.
      throw new BadRequestException(`Badge inconnu : ${badgeUid}. À enregistrer sur la fiche de l’employé.`);
    }

    return this.finalizeCredentialVerification({
      kiosk,
      employee,
      authMethod: TimeGateAttendanceAuthMethod.NFC,
      logMessage: `NFC:${badgeUid}`,
      idempotencyKey,
      idempotencyCacheKey,
      offlineSync: options?.offlineSync,
      capturedAt: options?.capturedAt,
      latitude: dto.latitude,
      longitude: dto.longitude,
    });
  }

  private normalizeNfcBadgeUid(raw: string): string {
    return raw.replace(/[\s:-]/g, '').toUpperCase();
  }

  private async finalizeCredentialVerification(params: {
    kiosk: { id: string; companyId: string; branchId: string };
    employee: { id: string; firstName: string | null; lastName: string | null; employeeName: string };
    authMethod: TimeGateAttendanceAuthMethod;
    logMessage: string;
    idempotencyKey?: string;
    idempotencyCacheKey: string | null;
    offlineSync?: boolean;
    capturedAt?: Date;
    latitude?: number;
    longitude?: number;
  }): Promise<VerifyMobileResult> {
    await this.assertOfflineSyncPolicy(params.kiosk.companyId, params.offlineSync, params.capturedAt);
    const firstName = params.employee.firstName ?? params.employee.employeeName;
    const lastName = params.employee.lastName ?? '';
    const log = await this.prisma.faceRecognitionLog.create({
      data: {
        id: generateDocId('FRL'),
        kioskId: params.kiosk.id,
        branchId: params.kiosk.branchId,
        companyId: params.kiosk.companyId,
        employeeId: params.employee.id,
        employeeName: `${firstName} ${lastName}`.trim(),
        success: true,
        confidence: 1,
        message: params.logMessage,
        isOfflineSync: Boolean(params.offlineSync),
        capturedAt: params.capturedAt,
        idempotencyKey: params.idempotencyKey ?? undefined,
      },
      select: { id: true, success: true, confidence: true, photo: true, createdAt: true },
    });

    const attendanceFeedback = await this.applyAttendanceFromVerification({
      employeeId: params.employee.id,
      kioskId: params.kiosk.id,
      branchId: params.kiosk.branchId,
      companyId: params.kiosk.companyId,
      confidence: 1,
      verificationRef: log.id,
      source: params.offlineSync
        ? TimeGateAttendanceEventSource.KIOSK_OFFLINE_SYNC
        : TimeGateAttendanceEventSource.KIOSK_ONLINE,
      occurredAt: params.capturedAt ?? new Date(),
      authMethod: params.authMethod,
      latitude: params.latitude,
      longitude: params.longitude,
    });
    const birthdayMessage = await this.buildBirthdayMessage(params.employee.id);
    const message = [
      `Bienvenue ${firstName} ${lastName}`.trim(),
      attendanceFeedback.message,
      birthdayMessage,
    ]
      .filter(Boolean)
      .join(' | ');

    const response: VerifyMobileResult = {
      success: true,
      confidence: 1,
      message,
      recorded: attendanceFeedback.recorded ?? false,
      offlineSync: Boolean(params.offlineSync),
      capturedAt: params.capturedAt?.toISOString() ?? null,
      employee: { id: params.employee.id, firstName, lastName },
      log: {
        id: log.id,
        success: log.success,
        confidence: log.confidence ? Number(log.confidence) : 1,
        imageUrl: log.photo,
        createdAt: log.createdAt,
      },
      eventStatus: attendanceFeedback.eventStatus ?? null,
      reviewReason: attendanceFeedback.reviewReason ?? null,
      location: attendanceFeedback.location ?? null,
    };

    if (params.idempotencyCacheKey) {
      this.verifyIdempotencyCache.set(params.idempotencyCacheKey, {
        response,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
    }
    return response;
  }

  /** Même passage renvoyé pendant que le premier envoi est encore traité (réseau lent) : une seule exécution. */
  private once(
    token: string,
    key: string | undefined,
    run: () => Promise<VerifyMobileResult>,
  ): Promise<VerifyMobileResult> {
    if (!key?.trim()) return run();
    const id = `${token}:${key.trim()}`;
    const running = this.verifyInFlight.get(id);
    if (running) return running;
    const started = run().finally(() => this.verifyInFlight.delete(id));
    this.verifyInFlight.set(id, started);
    return started;
  }

  private compactVerifyIdempotencyCache() {
    const now = Date.now();
    for (const [key, value] of this.verifyIdempotencyCache.entries()) {
      if (value.expiresAt <= now) {
        this.verifyIdempotencyCache.delete(key);
      }
    }
  }

  private async assertOfflineSyncPolicy(
    companyId: string,
    offlineSync?: boolean,
    capturedAt?: Date,
  ) {
    if (!offlineSync) return;
    const settings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId },
      select: { allowOfflineSync: true, offlineSyncMaxAgeMinutes: true },
    });
    if (settings?.allowOfflineSync === false) {
      throw new BadRequestException('L’envoi des pointages hors ligne est désactivé pour cette organisation');
    }
    if (!capturedAt || Number.isNaN(capturedAt.getTime())) {
      throw new BadRequestException('Heure du pointage hors ligne manquante');
    }
    const maxAgeMinutes = settings?.offlineSyncMaxAgeMinutes ?? 720;
    const ageMs = Date.now() - capturedAt.getTime();
    if (ageMs < -CLOCK_SKEW_MS) {
      throw new BadRequestException('L’heure de la borne est en avance. Réglez-la sur automatique.');
    }
    if (ageMs > maxAgeMinutes * 60_000) {
      throw new BadRequestException('Pointage hors ligne trop ancien pour être envoyé');
    }
  }

  private async applyAttendanceFromVerification(params: {
    employeeId: string;
    kioskId: string;
    branchId: string;
    companyId: string;
    confidence: number;
    verificationRef?: string;
    source?: TimeGateAttendanceEventSource;
    occurredAt?: Date;
    authMethod?: TimeGateAttendanceAuthMethod;
    latitude?: number;
    longitude?: number;
  }): Promise<AttendanceFeedback> {
    const employee = await this.prisma.employee.findUnique({
      where: { id: params.employeeId },
      select: {
        id: true,
        employeeName: true,
        firstName: true,
        lastName: true,
        status: true,
        branchId: true,
        homeLocationId: true,
      },
    });
    if (!employee || employee.status !== EmployeeStatus.ACTIVE) {
      return { message: 'Employé introuvable ou inactif. Pointage non enregistré.' };
    }
    if (!employee.branchId && !employee.homeLocationId) {
      return { message: 'Aucun site d’affectation. Pointage non enregistré.' };
    }
    if (
      params.latitude != null &&
      params.longitude != null &&
      Number.isFinite(params.latitude) &&
      Number.isFinite(params.longitude)
    ) {
      const geoTarget = employee.homeLocationId
        ? await this.prisma.timeGateLocation.findUnique({
            where: { id: employee.homeLocationId },
            select: {
              id: true,
              name: true,
              latitude: true,
              longitude: true,
              checkinRadius: true,
            },
          })
        : employee.branchId
          ? await this.prisma.branch.findUnique({
              where: { id: employee.branchId },
              select: {
                id: true,
                branchName: true,
                latitude: true,
                longitude: true,
                checkinRadius: true,
              },
            }).then((b) =>
              b
                ? {
                    id: b.id,
                    name: b.branchName,
                    latitude: b.latitude,
                    longitude: b.longitude,
                    checkinRadius: b.checkinRadius,
                  }
                : null,
            )
          : null;
      if (geoTarget?.latitude != null && geoTarget.longitude != null) {
        const inRange = isWithinBranchRadius(
          params.latitude,
          params.longitude,
          Number(geoTarget.latitude),
          Number(geoTarget.longitude),
          geoTarget.checkinRadius,
        );
        if (!inRange) {
          const msg = `Vous êtes hors du périmètre du site (${geoTarget.name}). Pointage refusé.`;
          await this.punchAttemptLog.logAttempt({
            companyId: params.companyId,
            employeeId: params.employeeId,
            branchId: params.branchId,
            kioskId: params.kioskId,
            source: params.source,
            authMethod: params.authMethod,
            outcome: 'REJECTED',
            message: msg,
            occurredAt: params.occurredAt ?? new Date(),
          });
          return { message: msg };
        }
      }
    }

    const occurredAt = params.occurredAt ?? new Date();
    const timeZone = await this.punchWindows.timeZoneForEmployee(params.employeeId);
    const punchCtx = await this.punchWindows.resolvePunchContext(
      params.employeeId,
      occurredAt,
      timeZone,
    );
    const windows = punchCtx.windows;
    if (!windows) {
      return this.applyLegacyAttendanceFromVerification(
        params,
        occurredAt,
        employee.branchId ?? params.branchId,
      );
    }

    const todaysEvents = await this.prisma.timeGateAttendanceEvent.findMany({
      where: {
        employeeId: params.employeeId,
        // Un passage encore à valider compte : sinon le départ du soir serait refusé.
        status: {
          in: [
            TimeGateAttendanceEventStatus.ACCEPTED,
            TimeGateAttendanceEventStatus.REVIEW_REQUIRED,
          ],
        },
        occurredAt: { gte: punchCtx.bounds.start, lte: punchCtx.bounds.end },
      },
      orderBy: { occurredAt: 'asc' },
      select: { type: true, occurredAt: true },
    });

    const state = buildDayPunchStateFromEvents(todaysEvents, timeZone);
    const resolution = resolveAttendancePunch(punchCtx.atMin, windows, state);

    if (resolution.action === 'REJECTED') {
      await this.punchAttemptLog.logAttempt({
        companyId: params.companyId,
        employeeId: params.employeeId,
        branchId: params.branchId,
        kioskId: params.kioskId,
        source: params.source,
        authMethod: params.authMethod,
        outcome: 'REJECTED',
        message: resolution.message,
        occurredAt,
      });
      if (this.isOutsideWindowAttemptMessage(resolution.message)) {
        const employeeName =
          `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
          employee.employeeName;
        await this.notifications.notifyOutsideWindowAttempt({
          companyId: params.companyId,
          branchId: params.branchId,
          employeeId: params.employeeId,
          employeeName,
          occurredAt,
          reason: resolution.message,
        });
      }
      return { message: resolution.message };
    }

    if (resolution.action === 'NONE') {
      return { message: resolution.message };
    }

    const wrongSite = await isWrongSitePunch(this.prisma, {
      employeeId: employee.id,
      employeeHomeLocationId: employee.homeLocationId,
      employeeBranchId: employee.branchId,
      kioskBranchId: params.branchId,
      kioskId: params.kioskId,
      occurredAt,
      timeZone,
    });
    const locationArchived =
      !wrongSite &&
      (await isArchivedLocationPunch(this.prisma, {
        kioskBranchId: params.branchId,
        kioskId: params.kioskId,
      }));
    const assignmentExpired =
      !wrongSite &&
      !locationArchived &&
      (await isExpiredAssignmentPunch(this.prisma, {
        employeeId: employee.id,
        kioskBranchId: params.branchId,
        kioskId: params.kioskId,
        occurredAt,
        timeZone,
      }));
    const messages: string[] = [];

    if (
      resolution.action === 'CHECK_OUT' &&
      resolution.inferBreakEnd &&
      windows.breakEndMin != null
    ) {
      const sinceBreakEnd = minutesSinceOrigin(
        dateToMinutesInTimeZone(occurredAt, timeZone),
        windows.breakEndMin,
      );
      const breakEndAt = new Date(occurredAt.getTime() - sinceBreakEnd * 60_000);
      breakEndAt.setUTCSeconds(0, 0);
      const breakResult = await this.punchRecorder.recordEvent({
        ...params,
        occurredAt: breakEndAt,
        eventType: TimeGateAttendanceEventType.BREAK_END,
        employeeBranchId: employee.branchId ?? params.branchId,
        wrongSite,
        locationArchived,
        assignmentExpired,
        idempotencySuffix: 'break_end_inferred',
      });
      messages.push(breakResult.message);
    }

    const mainResult = await this.punchRecorder.recordEvent({
      ...params,
      occurredAt,
      eventType:
        resolution.action === 'CHECK_IN'
          ? TimeGateAttendanceEventType.CHECK_IN
          : resolution.action === 'BREAK_END'
            ? TimeGateAttendanceEventType.BREAK_END
            : TimeGateAttendanceEventType.CHECK_OUT,
      employeeBranchId: employee.branchId ?? params.branchId,
      wrongSite,
      locationArchived,
      assignmentExpired,
      lateAbsent: resolution.action === 'CHECK_IN' ? resolution.lateAbsent : undefined,
      idempotencySuffix: resolution.action.toLowerCase(),
    });
    messages.push(mainResult.message);

    return {
      message: messages.filter(Boolean).join(' '),
      recorded: true,
      eventStatus: mainResult.status,
      reviewReason:
        mainResult.reviewReasonCode && mainResult.reviewReasonLabel
          ? { code: mainResult.reviewReasonCode, label: mainResult.reviewReasonLabel }
          : null,
      location: mainResult.location,
    };
  }

  private isOutsideWindowAttemptMessage(message: string): boolean {
    const m = message.toLowerCase();
    return (
      m.includes('hors fenêtre') ||
      m.includes('hors fenetre') ||
      m.includes('trop tôt') ||
      m.includes('trop tot') ||
      m.includes('départ anticipé') ||
      m.includes('depart anticipe')
    );
  }

  private async recordPunchEvent(params: {
    employeeId: string;
    kioskId: string;
    branchId: string;
    companyId: string;
    confidence: number;
    verificationRef?: string;
    source?: TimeGateAttendanceEventSource;
    occurredAt: Date;
    eventType: TimeGateAttendanceEventType;
    employeeBranchId: string;
    wrongSite: boolean;
    lateAbsent?: boolean;
    idempotencySuffix: string;
    authMethod?: TimeGateAttendanceAuthMethod;
  }): Promise<string> {
    const result = await this.punchRecorder.recordEvent({
      ...params,
      wrongSite: params.wrongSite,
    });
    return result.message;
  }

  private async applyLegacyAttendanceFromVerification(
    params: {
      employeeId: string;
      kioskId: string;
      branchId: string;
      companyId: string;
      confidence: number;
      verificationRef?: string;
      source?: TimeGateAttendanceEventSource;
      authMethod?: TimeGateAttendanceAuthMethod;
    },
    occurredAt: Date,
    employeeBranchId: string,
  ): Promise<AttendanceFeedback> {
    const timeZone = await this.punchWindows.timeZoneForEmployee(params.employeeId);
    const dayKey = dateKeyInTimeZone(occurredAt, timeZone);
    const bounds = dayBoundsForDateKeyInTimeZone(dayKey, timeZone);

    const todaysEvents = await this.prisma.timeGateAttendanceEvent.findMany({
      where: {
        employeeId: params.employeeId,
        status: { not: TimeGateAttendanceEventStatus.REJECTED },
        occurredAt: { gte: bounds.start, lte: bounds.end },
      },
      select: { type: true },
    });
    const hasCheckIn = todaysEvents.some((e) => e.type === TimeGateAttendanceEventType.CHECK_IN);
    const hasCheckOut = todaysEvents.some((e) => e.type === TimeGateAttendanceEventType.CHECK_OUT);

    const decision = this.decideAttendance({ hasCheckIn, hasCheckOut });
    if (decision.kind === 'NONE') {
      return { message: decision.message, recorded: false };
    }

    const eventType =
      decision.kind === 'CHECK_IN'
        ? TimeGateAttendanceEventType.CHECK_IN
        : TimeGateAttendanceEventType.CHECK_OUT;

    const message = await this.recordPunchEvent({
      ...params,
      occurredAt,
      eventType,
      employeeBranchId,
      wrongSite: employeeBranchId !== params.branchId,
      idempotencySuffix: decision.kind.toLowerCase(),
    });
    return { message, recorded: true };
  }

  private decideAttendance(params: { hasCheckIn: boolean; hasCheckOut: boolean }): AttendanceDecision {
    if (params.hasCheckOut) {
      return { kind: 'NONE', message: "Départ déjà enregistré pour aujourd’hui." };
    }
    if (params.hasCheckIn) {
      return { kind: 'CHECK_OUT', message: 'Départ enregistré.' };
    }
    return { kind: 'CHECK_IN', message: 'Arrivée enregistrée.' };
  }

  private async buildBirthdayMessage(employeeId: string): Promise<string | null> {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { firstName: true, employeeName: true, dateOfBirth: true, cellNumber: true },
    });
    if (!employee?.dateOfBirth) return null;
    const today = new Date();
    if (
      employee.dateOfBirth.getDate() === today.getDate() &&
      employee.dateOfBirth.getMonth() === today.getMonth()
    ) {
      const name = employee.firstName ?? employee.employeeName;
      if (employee.cellNumber) {
        this.logger.log(
          `[birthday] WhatsApp enqueue simulated for employee=${employeeId} to=${employee.cellNumber}`,
        );
      }
      return `Joyeux anniversaire ${name} !`;
    }
    return null;
  }

  async heartbeatMobile(token: string) {
    const payload = await this.verifyMobileToken(token);
    const kiosk = await this.prisma.timeGateKiosk.update({
      where: { id: payload.kioskId },
      data: { lastSeenAt: new Date(), status: KioskStatus.ONLINE },
      select: { id: true, status: true, lastSeenAt: true },
    });
    return {
      ok: true,
      device: {
        id: kiosk.id,
        status: kiosk.status,
        lastSeenAt: kiosk.lastSeenAt,
      },
    };
  }

  /** Validates lifetime token for SSE / realtime channels. */
  async resolveMobileDevice(
    token: string,
  ): Promise<{ kioskId: string; branchId: string | null }> {
    const payload = await this.verifyMobileToken(token);
    return { kioskId: payload.kioskId, branchId: payload.branchId };
  }

  /** Un 401 efface la configuration de la borne : jamais pour une panne passagère de la base. */
  private async verifyMobileToken(token: string): Promise<MobileTokenPayload> {
    const payload = await this.jwt.verifyAsync<MobileTokenPayload>(token).catch(() => null);
    if (payload?.typ !== 'mobile_device' || !payload.kioskId) {
      throw new UnauthorizedException('Accès de la borne invalide');
    }

    const kiosk = await this.prisma.timeGateKiosk.findUnique({
      where: { id: payload.kioskId },
      select: { deviceToken: true, isActive: true },
    });
    if (!kiosk?.isActive) {
      throw new UnauthorizedException('Borne inactive ou introuvable');
    }
    if (!kiosk.deviceToken) {
      throw new UnauthorizedException('Accès de la borne réinitialisé. Installez-la de nouveau.');
    }
    if (kiosk.deviceToken !== createHash('sha256').update(token).digest('hex')) {
      throw new UnauthorizedException(
        'Cette borne est liée à un autre appareil. Réinitialisez ses accès depuis le tableau de bord.',
      );
    }
    return payload;
  }

  private async createProvisionedKiosk(
    companyId: string,
    branchId: string | null,
    deviceName: string | undefined,
  ) {
    if (!branchId) {
      throw new BadRequestException('Choisissez un site pour créer la borne.');
    }
    const name = deviceName?.trim() || `Kiosk-${Date.now().toString().slice(-6)}`;
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) {
      throw new NotFoundException('Site introuvable');
    }
    if (branch.companyId !== companyId) {
      throw new ForbiddenException('Ce site appartient à une autre organisation');
    }

    const branchLocation = await this.prisma.timeGateLocation.findUnique({
      where: { branchId },
      select: { id: true },
    });

    const existingCount = await this.prisma.timeGateKiosk.count({ where: { branchId } });
    if (existingCount === 0) {
      return this.prisma.timeGateKiosk.create({
        data: {
          id: generateDocId('KSK'),
          kioskName: name,
          branchId,
          companyId: branch.companyId,
          locationId: branchLocation?.id ?? null,
          status: KioskStatus.ONLINE,
          lastSeenAt: new Date(),
        },
      }).catch(refuseDuplicateKioskName);
    }

    // Reuse first kiosk on branch when re-provisioning without multi_kiosks intent.
    // Explicit multi-kiosk creation goes through POST /kiosks (dashboard).
    const existing = await this.prisma.timeGateKiosk.findFirst({
      where: { branchId },
      orderBy: { createdAt: 'asc' },
    });
    return existing!;
  }

  private toVector(value: unknown): number[] | null {
    if (!Array.isArray(value)) return null;
    const vector = value.filter((v): v is number => typeof v === 'number');
    return vector.length ? vector : null;
  }
}
