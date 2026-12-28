import { dateToMinutesInTimeZone, parseHHmmToMinutes } from './punch-time.util';

const DAY = 24 * 60;

function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

/** Minutes d'un intervalle local [start, start + length[ qui tombent dans la plage de nuit. */
function nightOverlap(start: number, length: number, nightStart: number, nightEnd: number): number {
  const nightLength = (nightEnd - nightStart + DAY) % DAY;
  let total = 0;
  for (let shift = -DAY; shift <= 2 * DAY; shift += DAY) {
    total += overlap(start, start + length, nightStart + shift, nightStart + shift + nightLength);
  }
  return total;
}

/**
 * Minutes travaillées de nuit, à l'heure du site.
 * La pause déduite (à son créneau prévu) est retirée si elle tombe la nuit.
 */
export function computeNightMinutes(params: {
  periods: { start: Date; end: Date }[];
  breakStartMin: number | null;
  breakMinutes: number;
  timeZone: string;
  nightStart: string;
  nightEnd: string;
}): number {
  const nightStart = parseHHmmToMinutes(params.nightStart);
  const nightEnd = parseHHmmToMinutes(params.nightEnd);
  let total = 0;
  for (const { start, end } of params.periods) {
    const from = dateToMinutesInTimeZone(start, params.timeZone);
    total += nightOverlap(from, Math.round((end.getTime() - start.getTime()) / 60_000), nightStart, nightEnd);
  }
  if (total > 0 && params.breakMinutes > 0 && params.breakStartMin != null) {
    total -= nightOverlap(params.breakStartMin, params.breakMinutes, nightStart, nightEnd);
  }
  return Math.max(0, total);
}
