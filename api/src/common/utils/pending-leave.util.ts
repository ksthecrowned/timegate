import { LeaveApplicationStatus, Prisma } from '@prisma/client';

type LeaveFields = Prisma.LeaveApplicationDelegate['fields'];
type LeaveDates = { status: LeaveApplicationStatus; toDate: Date | null; createdAt: Date };

const startOfDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * Demande restée sans réponse alors que sa période est terminée : elle n'attend plus de décision.
 * Une demande déposée le dernier jour ou après (arrêt maladie, régularisation) attend toujours la sienne.
 */
export function isExpiredLeave(leave: LeaveDates, now = new Date()): boolean {
  return (
    leave.status === LeaveApplicationStatus.OPEN &&
    leave.toDate != null &&
    leave.toDate < startOfDay(now) &&
    leave.createdAt < leave.toDate
  );
}

/** Même règle, côté base : les demandes qui attendent encore une décision. */
export function pendingLeaveWhere(fields: LeaveFields, now = new Date()) {
  return {
    status: LeaveApplicationStatus.OPEN,
    OR: [{ toDate: null }, { toDate: { gte: startOfDay(now) } }, { createdAt: { gte: fields.toDate } }],
  } satisfies Prisma.LeaveApplicationWhereInput;
}

export function expiredLeaveWhere(fields: LeaveFields, now = new Date()) {
  return {
    status: LeaveApplicationStatus.OPEN,
    toDate: { lt: startOfDay(now) },
    createdAt: { lt: fields.toDate },
  } satisfies Prisma.LeaveApplicationWhereInput;
}
