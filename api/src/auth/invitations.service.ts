import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, TimeGateUserInvitation, TimeGateUserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { AuditTrailService } from '../audit/audit-trail.service';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { requireCompanyId } from '../common/utils/company-scope.util';
import { generateDocId } from '../common/utils/doc-id.util';
import { PrismaService } from '../prisma/prisma.service';
import { CompanyCapabilitiesService } from '../saas/company-capabilities.service';
import { AcceptInvitationDto, InviteUserDto } from './dto/invitation.dto';
import { MailService } from './mail.service';

const VALID_DAYS = 7;
/** Le lien ne sert que pour cette invitation : jamais pour changer le mot de passe d'un compte existant. */
const INVALID_LINK = 'Cette invitation n’est plus valable. Demandez-en une nouvelle à votre administrateur.';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const isDuplicate = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly capabilities: CompanyCapabilitiesService,
    private readonly audit: AuditTrailService,
  ) {}

  async list(actor: JwtUser) {
    const companyId = requireCompanyId(actor);
    const rows = await this.prisma.timeGateUserInvitation.findMany({
      where: { companyId },
      orderBy: { sentAt: 'desc' },
    });
    const locations = await this.prisma.timeGateLocation.findMany({
      where: { companyId, id: { in: rows.flatMap((row) => row.locationIds) } },
      select: { id: true, name: true },
    });
    return rows.map((row) => ({
      ...this.toApiShape(row),
      locations: locations.filter((location) => row.locationIds.includes(location.id)),
    }));
  }

  async invite(actor: JwtUser, dto: InviteUserDto) {
    const companyId = requireCompanyId(actor);
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findFirst({
      where: { email, companyId },
      select: { timeGateRole: true, enabled: true },
    });
    if (existing) {
      throw new ConflictException(
        existing.timeGateRole === TimeGateUserRole.EMPLOYEE
          ? 'Cet e-mail est celui d’un compte employé. Utilisez une autre adresse pour l’accès au tableau de bord.'
          : existing.enabled
            ? 'Cette personne a déjà un compte'
            : 'L’accès de cette personne a été retiré. Rétablissez-le depuis sa page.',
      );
    }

    const locationIds = dto.role === 'MANAGER' ? [...new Set(dto.locationIds ?? [])] : [];
    if (locationIds.length > 0) {
      await this.capabilities.assertCapability(companyId, 'scoped_managers');
      const found = await this.prisma.timeGateLocation.count({ where: { id: { in: locationIds }, companyId } });
      if (found !== locationIds.length) {
        throw new BadRequestException('Un ou plusieurs sites sont invalides');
      }
    }

    const { token, ...link } = this.newLink();
    const row = await this.prisma.timeGateUserInvitation
      .create({ data: { id: generateDocId('INV'), companyId, email, role: dto.role, locationIds, ...link } })
      .catch((err: unknown) => {
        if (isDuplicate(err)) {
          throw new ConflictException('Une invitation est déjà en attente pour cet e-mail. Vous pouvez la renvoyer.');
        }
        throw err;
      });
    await this.record('USER_INVITED', actor.sub, row);
    return this.deliver(row, token);
  }

  /** Nouveau lien, nouvelle échéance : l'ancien lien ne marche plus. */
  async resend(actor: JwtUser, id: string) {
    const current = await this.findOwn(actor, id);
    if (Date.now() - current.sentAt.getTime() < 60_000) {
      throw new HttpException('Attendez une minute avant de renvoyer cette invitation', HttpStatus.TOO_MANY_REQUESTS);
    }
    const { token, ...link } = this.newLink();
    const row = await this.prisma.timeGateUserInvitation.update({ where: { id: current.id }, data: link });
    return this.deliver(row, token);
  }

  async cancel(actor: JwtUser, id: string) {
    const row = await this.findOwn(actor, id);
    await this.prisma.timeGateUserInvitation.deleteMany({ where: { id: row.id } });
    await this.record('USER_INVITATION_CANCELLED', actor.sub, row);
    return { ok: true as const };
  }

  async lookup(token: string) {
    const row = await this.findByToken(token);
    return { email: row.email, role: row.role, companyName: row.company.name ?? 'TimeGate' };
  }

  async accept(dto: AcceptInvitationDto) {
    const row = await this.findByToken(dto.token);
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const locations = await this.prisma.timeGateLocation.findMany({
      where: { id: { in: row.locationIds }, companyId: row.companyId },
      select: { id: true, branchId: true },
    });
    const branchIds = [...new Set(locations.flatMap((location) => location.branchId ?? []))];

    const user = await this.prisma
      .$transaction(async (tx) => {
        // Lien à usage unique, même ouvert deux fois au même instant ou renvoyé entre-temps.
        const claimed = await tx.timeGateUserInvitation.deleteMany({
          where: { id: row.id, tokenHash: row.tokenHash },
        });
        if (claimed.count !== 1) throw new BadRequestException(INVALID_LINK);
        return tx.user.create({
          data: {
            id: generateDocId('USR'),
            email: row.email,
            firstName: dto.firstName?.trim() || null,
            lastName: dto.lastName?.trim() || null,
            passwordHash,
            timeGateRole: row.role,
            companyId: row.companyId,
            managedLocations: {
              create: locations.map(({ id }) => ({ id: generateDocId('USLOC'), locationId: id })),
            },
            branches: { create: branchIds.map((branchId) => ({ id: generateDocId('USBR'), branchId })) },
          },
          select: { id: true, email: true },
        });
      })
      .catch((err: unknown) => {
        if (isDuplicate(err)) throw new ConflictException('Un compte existe déjà avec cet e-mail');
        throw err;
      });
    await this.record('USER_INVITATION_ACCEPTED', user.id, row);
    return { ok: true as const, email: user.email };
  }

  private newLink() {
    const token = randomBytes(32).toString('base64url');
    const sentAt = new Date();
    return {
      token,
      tokenHash: hash(token),
      sentAt,
      expiresAt: new Date(sentAt.getTime() + VALID_DAYS * 86_400_000),
    };
  }

  /** Le jeton revient à l'administrateur : il peut transmettre le lien lui-même si l'e-mail n'arrive pas. */
  private async deliver(row: TimeGateUserInvitation, token: string) {
    const base = this.config.get<string>('DASHBOARD_URL')?.replace(/\/$/, '');
    let emailed = false;
    if (base) {
      const company = await this.prisma.company.findUnique({
        where: { id: row.companyId },
        select: { name: true },
      });
      try {
        emailed = await this.mail.sendInvitation({
          to: row.email,
          companyName: company?.name ?? 'Votre entreprise',
          roleLabel: row.role === TimeGateUserRole.ADMIN ? 'administrateur' : 'responsable',
          url: `${base}/invitation#${token}`,
          validDays: VALID_DAYS,
        });
      } catch (err) {
        this.logger.error(`Invitation ${row.id} non envoyée : ${(err as Error).message}`);
      }
    } else {
      this.logger.warn('DASHBOARD_URL absente : invitation créée sans e-mail');
    }
    return { ...this.toApiShape(row), token, emailed };
  }

  private async findOwn(actor: JwtUser, id: string) {
    const row = await this.prisma.timeGateUserInvitation.findFirst({
      where: { id, companyId: requireCompanyId(actor) },
    });
    if (!row) throw new NotFoundException('Invitation introuvable');
    return row;
  }

  private async findByToken(token: string) {
    const row = await this.prisma.timeGateUserInvitation.findFirst({
      where: { tokenHash: hash(token), expiresAt: { gt: new Date() } },
      include: { company: { select: { name: true } } },
    });
    if (!row) throw new BadRequestException(INVALID_LINK);
    return row;
  }

  private record(action: string, userId: string, row: TimeGateUserInvitation) {
    return this.audit.record({
      action,
      userId,
      companyId: row.companyId,
      entity: 'User',
      entityId: row.id,
      extra: { email: row.email, role: row.role },
    });
  }

  private toApiShape(row: TimeGateUserInvitation) {
    return {
      id: row.id,
      email: row.email,
      role: row.role,
      sentAt: row.sentAt,
      expiresAt: row.expiresAt,
      expired: row.expiresAt.getTime() <= Date.now(),
    };
  }
}
