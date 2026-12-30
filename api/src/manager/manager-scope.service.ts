import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TimeGateUserRole } from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { CompanyCapabilitiesService } from '../saas/company-capabilities.service';

export type ManagerLocationScope = {
  /** True when MANAGER + capability scoped_managers — filter applies. */
  scoped: boolean;
  locationIds: string[] | null;
  branchIds: string[] | null;
};

@Injectable()
export class ManagerScopeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly capabilities: CompanyCapabilitiesService,
  ) {}

  async resolve(user: JwtUser): Promise<ManagerLocationScope> {
    if (
      user.role === PLATFORM_ADMIN ||
      user.role === TimeGateUserRole.ADMIN ||
      !user.companyId
    ) {
      return { scoped: false, locationIds: null, branchIds: null };
    }
    if (user.role !== TimeGateUserRole.MANAGER) {
      return { scoped: false, locationIds: null, branchIds: null };
    }

    const enabled = await this.capabilities.hasCapability(
      user.companyId,
      'scoped_managers',
    );
    if (!enabled) {
      return { scoped: false, locationIds: null, branchIds: null };
    }

    const rows = await this.prisma.timeGateUserLocation.findMany({
      where: { userId: user.sub },
      select: {
        locationId: true,
        location: { select: { branchId: true } },
      },
    });

    const locationIds = rows.map((r) => r.locationId);
    const branchIds = [
      ...new Set(
        rows
          .map((r) => r.location.branchId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    return { scoped: true, locationIds, branchIds };
  }

  /** Filtre à poser sur toute liste d'employés ou de données d'employés ; `undefined` = pas de limite. */
  async employeeFilter(user?: JwtUser): Promise<Prisma.EmployeeWhereInput | undefined> {
    return user ? this.employeeWhere(await this.resolve(user)) : undefined;
  }

  /** Sites d'entreprise visibles ; `undefined` = pas de limite. */
  async branchFilter(user?: JwtUser): Promise<Prisma.BranchWhereInput | undefined> {
    const scope = user ? await this.resolve(user) : null;
    return scope?.scoped ? { id: { in: scope.branchIds ?? [] } } : undefined;
  }

  /** Lieux de pointage visibles, sites client compris. */
  async locationFilter(user?: JwtUser): Promise<Prisma.TimeGateLocationWhereInput | undefined> {
    const scope = user ? await this.resolve(user) : null;
    return scope?.scoped ? { id: { in: scope.locationIds ?? [] } } : undefined;
  }

  async kioskFilter(user?: JwtUser): Promise<Prisma.TimeGateKioskWhereInput | undefined> {
    const scope = user ? await this.resolve(user) : null;
    if (!scope?.scoped) return undefined;
    return {
      OR: [{ branchId: { in: scope.branchIds ?? [] } }, { locationId: { in: scope.locationIds ?? [] } }],
    };
  }

  /** Refuse l'accès direct à un employé que ce responsable ne gère pas. */
  async assertEmployee(user: JwtUser, employeeId: string): Promise<void> {
    const scope = await this.employeeFilter(user);
    if (!scope) return;
    const found = await this.prisma.employee.count({ where: { AND: [{ id: employeeId }, scope] } });
    if (found === 0) throw new NotFoundException('Employé introuvable');
  }

  /** Prisma filter for Employee — empty scope → impossible match. */
  employeeWhere(scope: ManagerLocationScope): Prisma.EmployeeWhereInput | undefined {
    if (!scope.scoped) return undefined;
    const locationIds = scope.locationIds ?? [];
    const branchIds = scope.branchIds ?? [];
    if (locationIds.length === 0) {
      return { id: { in: [] } };
    }
    const or: Prisma.EmployeeWhereInput[] = [
      { homeLocationId: { in: locationIds } },
      {
        shiftAssignments: {
          some: { locationId: { in: locationIds } },
        },
      },
    ];
    if (branchIds.length > 0) {
      or.push({ branchId: { in: branchIds } });
    }
    return { OR: or };
  }

  /** Keep only location stats / sites the manager owns. */
  filterLocationIds(scope: ManagerLocationScope, locationId: string | null): boolean {
    if (!scope.scoped) return true;
    if (locationId == null) return false;
    return (scope.locationIds ?? []).includes(locationId);
  }
}
