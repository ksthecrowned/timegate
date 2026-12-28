import { roundMoney } from '../common/utils/money.util';

/** Majorations de l'entreprise, en %. `null` = pas réglé : l'heure est payée au taux normal. */
export type ExtraHoursRules = {
  monthlyHours: number;
  overtimeFirstHours: number | null;
  overtimeFirstPercent: number | null;
  overtimeNextPercent: number | null;
  nightPercent: number | null;
  restDayPercent: number | null;
  holidayPercent: number | null;
};

export type ExtraHoursDay = {
  /** YYYY-MM-DD */
  dateKey: string;
  kind: 'WORK' | 'REST' | 'HOLIDAY';
  workedMinutes: number;
  overtimeMinutes: number;
  nightMinutes: number;
};

export function missingRates(rules: ExtraHoursRules): string[] {
  return [
    ...(rules.overtimeFirstHours && rules.overtimeFirstPercent == null ? ['overtimeFirst'] : []),
    ...(rules.overtimeNextPercent == null ? ['overtimeNext'] : []),
    ...(rules.nightPercent == null ? ['night'] : []),
    ...(rules.restDayPercent == null ? ['restDay'] : []),
    ...(rules.holidayPercent == null ? ['holiday'] : []),
  ];
}

/** Lundi de la semaine d'une date (les paliers se remplissent du lundi au dimanche). */
export function mondayOf(dateKey: string): string {
  const day = new Date(`${dateKey}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/**
 * Ce qui s'ajoute au salaire du mois.
 * `days` doit commencer au lundi de la première semaine : les jours d'avant `fromKey`
 * remplissent les paliers sans être payés une seconde fois.
 */
export function computeExtraHours(
  days: ExtraHoursDay[],
  rules: ExtraHoursRules,
  hourlyRate: number,
  fromKey: string,
) {
  const minutes = { overtimeFirst: 0, overtimeNext: 0, night: 0, restDay: 0, holiday: 0 };
  const firstTier = (rules.overtimeFirstHours ?? 0) * 60;
  const usedByWeek = new Map<string, number>();

  for (const day of [...days].sort((a, b) => a.dateKey.localeCompare(b.dateKey))) {
    const counts = day.dateKey >= fromKey;
    if (counts) minutes.night += Math.min(day.nightMinutes, day.workedMinutes);

    // Repos ou férié : le salaire du mois ne couvre pas ces heures, elles sont payées en entier.
    if (day.kind !== 'WORK') {
      if (counts) minutes[day.kind === 'HOLIDAY' ? 'holiday' : 'restDay'] += day.workedMinutes;
      continue;
    }
    const week = mondayOf(day.dateKey);
    const used = usedByWeek.get(week) ?? 0;
    usedByWeek.set(week, used + day.overtimeMinutes);
    if (!counts) continue;
    const first = Math.min(day.overtimeMinutes, Math.max(0, firstTier - used));
    minutes.overtimeFirst += first;
    minutes.overtimeNext += day.overtimeMinutes - first;
  }

  const pay = (min: number, factor: number) => (min / 60) * hourlyRate * factor;
  const plus = (percent: number | null) => (percent ?? 0) / 100;
  const amounts = {
    overtimeFirst: roundMoney(pay(minutes.overtimeFirst, 1 + plus(rules.overtimeFirstPercent))),
    overtimeNext: roundMoney(pay(minutes.overtimeNext, 1 + plus(rules.overtimeNextPercent))),
    // L'heure de nuit est déjà payée par ailleurs : seule la majoration s'ajoute.
    night: roundMoney(pay(minutes.night, plus(rules.nightPercent))),
    restDay: roundMoney(pay(minutes.restDay, 1 + plus(rules.restDayPercent))),
    holiday: roundMoney(pay(minutes.holiday, 1 + plus(rules.holidayPercent))),
  };
  return {
    minutes,
    amounts,
    total: roundMoney(Object.values(amounts).reduce((sum, value) => sum + value, 0)),
  };
}
