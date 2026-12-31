import { ForbiddenException, Injectable } from '@nestjs/common';
import { TimeGateClientMissionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionStateService } from './subscription-state.service';
import { CompanyCapabilitiesService } from './company-capabilities.service';

/** La borne virtuelle d'une mission clôturée ne sert plus : elle libère sa place dans l'offre. */
const COUNTED_KIOSK = {
  clientMission: { isNot: { status: TimeGateClientMissionStatus.CLOSED } },
};

@Injectable()
export class SubscriptionQuotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptionState: SubscriptionStateService,
    private readonly capabilities: CompanyCapabilitiesService,
  ) {}

  async getUsage(companyId: string) {
    const resolved = await this.subscriptionState.resolveForCompany(companyId);
    const [employeeCount, kioskCount, locationCount, effectiveCapabilities] =
      await Promise.all([
        this.prisma.employee.count({ where: { companyId } }),
        this.prisma.timeGateKiosk.count({ where: { companyId, ...COUNTED_KIOSK } }),
        this.prisma.timeGateLocation.count({ where: { companyId, isActive: true } }),
        this.capabilities.listEffective(companyId),
      ]);

    return {
      employees: employeeCount,
      kiosks: kioskCount,
      locations: locationCount,
      maxEmployees: resolved?.subscription.maxEmployees ?? 0,
      maxKiosks: resolved?.subscription.maxKiosks ?? 0,
      maxLocations: resolved?.subscription.maxLocations ?? 1,
      capabilities: effectiveCapabilities,
    };
  }

  async assertCanAddEmployee(companyId: string, additional = 1) {
    const resolved = await this.subscriptionState.resolveForCompany(companyId);
    if (!resolved?.isOperational) {
      throw new ForbiddenException(
        'Abonnement inactif. Activez votre abonnement pour ajouter des employés.',
      );
    }

    const count = await this.prisma.employee.count({ where: { companyId } });
    if (count + additional > resolved.subscription.maxEmployees) {
      throw new ForbiddenException(
        `Nombre d’employés maximum atteint (${resolved.subscription.maxEmployees}). Passez à une offre supérieure ou activez une clé.`,
      );
    }
  }

  async assertCanAddKiosk(
    companyId: string,
    additional = 1,
    opts?: { branchId?: string; locationId?: string },
  ) {
    const resolved = await this.subscriptionState.resolveForCompany(companyId);
    if (!resolved?.isOperational) {
      throw new ForbiddenException(
        'Abonnement inactif. Activez votre abonnement pour ajouter des bornes.',
      );
    }

    const count = await this.prisma.timeGateKiosk.count({ where: { companyId, ...COUNTED_KIOSK } });
    if (count + additional > resolved.subscription.maxKiosks) {
      throw new ForbiddenException(
        `Nombre de bornes maximum atteint (${resolved.subscription.maxKiosks}). Passez à une offre supérieure ou activez une clé.`,
      );
    }

    if (opts?.locationId || opts?.branchId) {
      const onSite = await this.prisma.timeGateKiosk.count({
        where: {
          companyId,
          ...COUNTED_KIOSK,
          ...(opts.locationId
            ? { locationId: opts.locationId }
            : { branchId: opts.branchId }),
        },
      });
      if (onSite + additional > 1) {
        await this.capabilities.assertCapability(companyId, 'multi_kiosks');
      }
    }
  }

  async assertCanAddLocation(companyId: string, additional = 1) {
    const resolved = await this.subscriptionState.resolveForCompany(companyId);
    if (!resolved?.isOperational) {
      throw new ForbiddenException(
        'Abonnement inactif. Activez votre abonnement pour ajouter des sites.',
      );
    }

    const count = await this.prisma.timeGateLocation.count({
      where: { companyId, isActive: true },
    });
    const next = count + additional;
    if (next > 1) {
      await this.capabilities.assertCapability(companyId, 'multi_locations');
    }
    const maxLocations = resolved.subscription.maxLocations ?? 1;
    if (next > maxLocations) {
      throw new ForbiddenException(
        `Nombre de sites maximum atteint (${maxLocations}). Passez à une offre supérieure ou activez une clé.`,
      );
    }
  }
}
