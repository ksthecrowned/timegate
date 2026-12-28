import { employeeApi } from './api';
import { getMeCached } from './meCache';
import { toMyPlanning } from './planning';
import type { PlanningDay } from './types';

export async function getMyPlanning(range: { from: string; to: string }): Promise<PlanningDay[]> {
  const [me, calendar] = await Promise.all([getMeCached(), employeeApi.getPlanningCalendar(range)]);
  return toMyPlanning(calendar.days ?? [], me.id);
}
