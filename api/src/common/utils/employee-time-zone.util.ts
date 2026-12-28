import type { Prisma } from '@prisma/client';
import { resolveOrgTimeZone } from './punch-time.util';

/** À joindre à tout `select` d'employé dont on lit ou compare les heures. */
export const employeeTimeZoneSelect = {
  homeLocation: { select: { timeZone: true, branch: { select: { timeZone: true } } } },
  branch: { select: { timeZone: true, punchLocation: { select: { timeZone: true } } } },
  company: { select: { timeZone: true } },
} satisfies Prisma.EmployeeSelect;

type Zoned = { timeZone: string | null } | null | undefined;

/**
 * Fuseau dans lequel se lisent les horaires et les passages d'un employé :
 * son lieu habituel, sinon sa branche, sinon l'entreprise.
 */
export function employeeTimeZone(
  employee:
    | {
        homeLocation?: (Zoned & { branch?: Zoned }) | null;
        branch?: (Zoned & { punchLocation?: Zoned }) | null;
        company?: Zoned;
      }
    | null
    | undefined,
): string {
  return resolveOrgTimeZone(
    [
      employee?.homeLocation?.timeZone,
      employee?.homeLocation?.branch?.timeZone,
      employee?.branch?.punchLocation?.timeZone,
      employee?.branch?.timeZone,
      employee?.company?.timeZone,
    ].find((zone) => zone?.trim()),
  );
}
