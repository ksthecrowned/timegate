import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Plafond du blocage : au-delà, l'admin peut redéfinir le PIN pour débloquer. */
const MAX_LOCK_SECONDS = 3600;

@Injectable()
export class KioskPinLockService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Compte l'essai AVANT de comparer le PIN, en une seule requête atomique :
   * des essais simultanés ne peuvent donc pas dépasser la limite.
   * La durée du blocage double à chaque nouvelle série d'échecs.
   */
  async reserveAttempt(employeeId: string, companyId: string): Promise<void> {
    const settings = await this.prisma.timeGateSystemSettings.findUnique({
      where: { companyId },
      select: { pinFailureThreshold: true, pinFailureCooldownSeconds: true },
    });
    const limit = Math.max(1, settings?.pinFailureThreshold ?? 3);
    const cooldown = Math.max(1, settings?.pinFailureCooldownSeconds ?? 30);

    const reserved = await this.prisma.$queryRaw<unknown[]>`
      INSERT INTO "timegate_kiosk_pin_lock" AS l ("employee", "failed_attempts", "locked_until")
      VALUES (
        ${employeeId},
        1,
        CASE WHEN ${limit}::int = 1
          THEN now() + LEAST(${cooldown}::int, ${MAX_LOCK_SECONDS}::int) * interval '1 second'
        END
      )
      ON CONFLICT ("employee") DO UPDATE SET
        "failed_attempts" = l."failed_attempts" + 1,
        "locked_until" = CASE WHEN (l."failed_attempts" + 1) % ${limit}::int = 0
          THEN now() + LEAST(
            ${cooldown}::int * power(2, LEAST((l."failed_attempts" + 1) / ${limit}::int - 1, 12)),
            ${MAX_LOCK_SECONDS}::int
          ) * interval '1 second'
        END
      WHERE l."locked_until" IS NULL OR l."locked_until" <= now()
      RETURNING 1
    `;
    if (reserved.length === 0) {
      throw new HttpException(
        'Trop de tentatives PIN. Patientez avant de réessayer.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async clear(employeeId: string): Promise<void> {
    await this.prisma.timeGateKioskPinLock.deleteMany({ where: { employeeId } });
  }
}
