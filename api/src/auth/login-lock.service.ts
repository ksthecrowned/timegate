import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

const LIMIT = 10;

/** `user` : dashboard, borne et app employé. `admin` : console. `code` : mot de passe oublié. */
type Scope = 'user' | 'admin' | 'code';
const WINDOW_MINUTES: Record<Scope, number> = { user: 15, admin: 15, code: 60 };

@Injectable()
export class LoginLockService {
  constructor(private readonly prisma: PrismaService) {}

  // L'e-mail tapé n'est pas gardé en clair.
  private key(scope: Scope, email: string): string {
    return `${scope}:${createHash('sha256').update(email).digest('hex')}`;
  }

  /**
   * Compte l'essai AVANT de vérifier, en une seule requête atomique. Même réponse pour un e-mail
   * inconnu. Le compteur repart à zéro après une pause sans essai accepté.
   */
  async reserve(scope: Scope, email: string): Promise<void> {
    const minutes = WINDOW_MINUTES[scope];
    const reserved = await this.prisma.$queryRaw<unknown[]>`
      INSERT INTO "timegate_login_lock" AS l ("id", "attempts", "last_attempt_at")
      VALUES (${this.key(scope, email)}, 1, now())
      ON CONFLICT ("id") DO UPDATE SET
        "attempts" = CASE
          WHEN l."last_attempt_at" <= now() - ${minutes}::int * interval '1 minute' THEN 1
          ELSE l."attempts" + 1
        END,
        "last_attempt_at" = now()
      WHERE l."attempts" < ${LIMIT}::int
        OR l."last_attempt_at" <= now() - ${minutes}::int * interval '1 minute'
      RETURNING 1
    `;
    if (reserved.length === 0) {
      throw new HttpException(
        scope === 'user'
          ? 'Trop d’essais. Attendez 15 minutes ou réinitialisez votre mot de passe'
          : `Trop d’essais. Attendez ${minutes === 60 ? 'une heure' : `${minutes} minutes`}`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async clear(scope: Scope, email: string): Promise<void> {
    await this.prisma.timeGateLoginLock.deleteMany({ where: { id: this.key(scope, email) } });
  }

  /**
   * Bon mot de passe. Si un autre compte du même e-mail n'a pas été ouvert, on rend seulement
   * l'essai : sinon, créer un compte à cet e-mail ailleurs suffirait à remettre le compteur à zéro.
   */
  async succeed(email: string, openedUserIds: string[]): Promise<void> {
    const others = await this.prisma.user.count({
      where: { email, id: { notIn: openedUserIds }, passwordHash: { not: null } },
    });
    if (!others) return this.clear('user', email);
    await this.prisma.timeGateLoginLock.updateMany({
      where: { id: this.key('user', email), attempts: { gt: 0 } },
      data: { attempts: { decrement: 1 } },
    });
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purge(): Promise<void> {
    await this.prisma.timeGateLoginLock.deleteMany({
      where: { lastAttemptAt: { lt: new Date(Date.now() - 86_400_000) } },
    });
  }
}
