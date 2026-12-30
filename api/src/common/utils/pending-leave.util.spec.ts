import { expect, test } from 'bun:test';
import { isExpiredLeave } from './pending-leave.util';

const now = new Date('2026-12-30T10:00:00Z');
const leave = (toDate: string | null, createdAt: string, status = 'OPEN') =>
  isExpiredLeave({ status: status as never, toDate: toDate ? new Date(toDate) : null, createdAt: new Date(createdAt) }, now);

test('un congé de novembre sans réponse n’attend plus en décembre', () => {
  expect(leave('2026-11-20', '2026-10-01T08:00:00Z')).toBe(true);
});

test('en cours, à venir ou dernier jour : toujours en attente', () => {
  expect(leave('2026-12-30', '2026-12-01T08:00:00Z')).toBe(false);
  expect(leave('2027-01-05', '2026-12-01T08:00:00Z')).toBe(false);
  expect(leave(null, '2026-12-01T08:00:00Z')).toBe(false);
});

test('déposée le dernier jour ou après coup : la demande attend sa réponse', () => {
  expect(leave('2026-12-20', '2026-12-20T07:30:00Z')).toBe(false);
  expect(leave('2026-12-20', '2026-12-28T07:30:00Z')).toBe(false);
});

test('une demande déjà décidée n’expire pas', () => {
  expect(leave('2026-11-20', '2026-10-01T08:00:00Z', 'APPROVED')).toBe(false);
});
