import { TimeGatePunchClaimType } from '@prisma/client';

const CLAIM_TYPES: Partial<Record<TimeGatePunchClaimType, string>> = {
  EARLY_DEPARTURE: 'Départ anticipé',
  MISSED_CHECKOUT: 'Départ oublié',
  BREAK_NOT_TAKEN: 'Pause non prise',
};

/** Mêmes mots que `dashboard/lib/timegate/timesheets.ts`. */
const ANOMALY_FLAGS: Record<string, string> = {
  UNCLOSED_CHECKIN: 'Sortie manquante',
  CHECKOUT_INFERRED: 'Sortie estimée',
  UNCLOSED_BREAK: 'Pause non clôturée',
  BREAK_OVERRUN: 'Pause dépassée',
  INSUFFICIENT_REST: 'Repos insuffisant',
  OVERTIME_THRESHOLD: 'Heures supp. élevées',
  HOLIDAY: 'Jour férié',
};

export const claimTypeLabel = (type: TimeGatePunchClaimType) => CLAIM_TYPES[type] ?? 'Autre';
export const anomalyFlagLabel = (flag: string) => ANOMALY_FLAGS[flag] ?? flag;
