import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EmployeeStatus } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { JwtUser } from '../common/decorators/current-user.decorator';
import {
  dateKeyAddDays,
  dateKeyInTimeZone,
  dayBoundsForDateKeyInTimeZone,
  resolveOrgTimeZone,
} from '../common/utils/punch-time.util';
import { PrismaService } from '../prisma/prisma.service';
import { TimesheetsService } from './timesheets.service';

/** Le calcul tourne au nom du système : l'entreprise est toujours passée explicitement. */
const SYSTEM_USER = { sub: 'system', role: PLATFORM_ADMIN } as unknown as JwtUser;
const HOUR_MS = 3_600_000;
const CATCH_UP_DAYS = 7;

/**
 * Tient les feuilles de temps à jour sans que personne n'ait à cliquer sur « Recalculer » :
 * dans les minutes qui suivent un passage, puis une dernière fois quand la journée est finie.
 */
@Injectable()
export class TimesheetAutoCalcService {
  private readonly logger = new Logger(TimesheetAutoCalcService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly timesheets: TimesheetsService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async refreshAfterPunches(now = new Date()) {
    await this.exclusive(async () => {
      // Marge au-delà des 5 minutes : un passage enregistré pendant le tour précédent n'est pas perdu.
      const events = await this.prisma.timeGateAttendanceEvent.findMany({
        where: { updatedAt: { gte: new Date(now.getTime() - 8 * 60_000) }, employeeId: { not: null } },
        select: { companyId: true, employeeId: true, occurredAt: true },
      });
      const spans = new Map<string, { companyId: string; employeeId: string; from: number; to: number }>();
      for (const event of events) {
        const at = event.occurredAt.getTime();
        const span = spans.get(event.employeeId!);
        if (span) {
          span.from = Math.min(span.from, at);
          span.to = Math.max(span.to, at);
        } else {
          spans.set(event.employeeId!, {
            companyId: event.companyId,
            employeeId: event.employeeId!,
            from: at,
            to: at,
          });
        }
      }
      for (const span of spans.values()) {
        // Un jour de part et d'autre : fuseaux et postes de nuit.
        await this.calculate({
          companyId: span.companyId,
          employeeId: span.employeeId,
          from: new Date(span.from - 24 * HOUR_MS).toISOString().slice(0, 10),
          to: new Date(span.to + 24 * HOUR_MS).toISOString().slice(0, 10),
        });
      }
    });
  }

  /** Clôt les journées finies, et rattrape celles manquées si le serveur était arrêté. */
  @Cron(CronExpression.EVERY_HOUR)
  async closeFinishedDays(now = new Date()) {
    await this.exclusive(async () => {
      const companies = await this.prisma.company.findMany({
        where: { employees: { some: { status: EmployeeStatus.ACTIVE } } },
        select: { id: true, timeZone: true },
      });
      for (const company of companies) {
        const timeZone = resolveOrgTimeZone(company.timeZone);
        const today = dateKeyInTimeZone(now, timeZone);
        const active = { companyId: company.id, status: EmployeeStatus.ACTIVE };
        for (let back = CATCH_UP_DAYS; back >= 1; back--) {
          const day = dateKeyAddDays(today, -back);
          const dayEnd = dayBoundsForDateKeyInTimeZone(day, timeZone).end;
          if (now.getTime() < dayEnd.getTime() + HOUR_MS) continue;
          // Un employé créé après coup n'a rien à rattraper.
          const present = { ...active, createdAt: { lt: dayEnd } };
          const employees = await this.prisma.employee.count({ where: present });
          const closed = await this.prisma.timeGateTimesheetDay.count({
            where: {
              companyId: company.id,
              employee: present,
              workDate: new Date(`${day}T00:00:00.000Z`),
              updatedAt: { gt: dayEnd },
            },
          });
          if (closed < employees) await this.calculate({ companyId: company.id, from: day, to: day });
        }
      }
    });
  }

  private async calculate(dto: { companyId: string; employeeId?: string; from: string; to: string }) {
    try {
      await this.timesheets.recalculate(dto, SYSTEM_USER);
    } catch (error) {
      this.logger.error(
        `Calcul impossible (${dto.companyId}, ${dto.employeeId ?? 'tous'}, ${dto.from} → ${dto.to})`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async exclusive(job: () => Promise<void>) {
    if (this.running) return;
    this.running = true;
    try {
      await job();
    } finally {
      this.running = false;
    }
  }
}
