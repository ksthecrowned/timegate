import { describe, expect, mock, test } from 'bun:test';
import { AttendanceDaysService } from './attendance-days.service';
import { AttendanceService } from './attendance.service';

const user = { sub: 'U1', role: 'MANAGER', companyId: 'CMP-1' } as any;
const scope = { OR: [{ branchId: { in: ['BR-1'] } }] };
const managerScope = { employeeFilter: mock(async () => scope) } as any;
const withBranch = (query: object) => ({ resolvedBranchId: () => undefined, ...query }) as any;

function daysService(minutes: Array<number | null>, count = minutes.length) {
  const date = new Date('2026-12-01T00:00:00.000Z');
  const rows = minutes.map((_, i) => ({
    id: `D${i}`,
    employeeId: `E${i}`,
    attendanceDate: date,
    createdAt: date,
    updatedAt: date,
    status: 'PRESENT',
    checkins: [],
  }));
  const findMany = mock(async (args: any) => {
    const ids = args.where?.id?.in;
    if (ids) return rows.filter((row) => ids.includes(row.id));
    return count > rows.length ? Array.from({ length: args.take }, () => rows[0]) : rows;
  });
  const prisma = {
    attendance: { findMany, count: mock(async () => count) },
    employee: { findMany: mock(async () => rows.map((row) => ({ id: row.employeeId }))) },
    timeGateAttendanceEvent: { findMany: mock(async () => []) },
    timeGateTimesheetDay: {
      findMany: mock(async () =>
        minutes.flatMap((value, i) =>
          value === null
            ? []
            : [{ id: `T${i}`, employeeId: `E${i}`, workDate: date, workedMinutes: value, status: 'CLOSED' }],
        ),
      ),
    },
  } as any;
  return { findMany, service: new AttendanceDaysService(prisma, managerScope, {} as any, {} as any, {} as any) };
}

describe('GET /attendance/days', () => {
  test('trie toute la période par heures avant de découper la page, valeurs absentes à la fin', async () => {
    const { service } = daysService([300, null, 480, 60, 420]);
    const page = async (n: number, order: 'asc' | 'desc') =>
      (await service.findAll(withBranch({ page: n, limit: 2, sort: 'workedMinutes', order }), user)).data.map(
        (row) => row.id,
      );
    expect(await page(1, 'desc')).toEqual(['D2', 'D4']);
    expect(await page(2, 'desc')).toEqual(['D0', 'D3']);
    expect(await page(3, 'desc')).toEqual(['D1']);
    expect(await page(1, 'asc')).toEqual(['D3', 'D0']);
    expect(await page(3, 'asc')).toEqual(['D1']);
  });

  test('refuse un tri calculé sur trop de journées', async () => {
    const { service } = daysService([300], 50_000);
    expect(service.findAll(withBranch({ sort: 'lateMinutes' }), user)).rejects.toThrow('réduisez la période');
  });

  test('la recherche garde le périmètre du responsable', async () => {
    const { service, findMany } = daysService([300]);
    await service.findAll(withBranch({ search: ' marie  dupont ' }), user);
    const { where } = findMany.mock.calls[0][0];
    expect(where.companyId).toBe('CMP-1');
    expect(where.employee).toEqual(scope);
    expect(where.AND).toHaveLength(2);
  });
});

describe('GET /attendance/events', () => {
  test('filtre côté base et garde le périmètre du responsable', async () => {
    const findMany = mock(async (_args: any) => []);
    const prisma = { timeGateAttendanceEvent: { findMany, count: mock(async () => 41) } } as any;
    const service = Object.assign(Object.create(AttendanceService.prototype), { prisma, managerScope });
    const res = await service.findEvents(
      withBranch({ page: 3, limit: 20, search: 'accueil', type: 'CHECK_IN', source: 'MANUAL', kioskId: 'K1', order: 'asc' }),
      user,
    );
    const args = findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({
      companyId: 'CMP-1',
      employee: scope,
      type: 'CHECK_IN',
      source: 'MANUAL',
      kioskId: 'K1',
    });
    expect(args.where.AND).toHaveLength(1);
    expect(args.skip).toBe(40);
    expect(args.orderBy).toEqual([{ occurredAt: 'asc' }, { id: 'asc' }]);
    expect(res.meta).toEqual({ page: 3, limit: 20, total: 41, totalPages: 3 });
  });
});
