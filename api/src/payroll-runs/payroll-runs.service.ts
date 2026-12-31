import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EmployeeStatus,
  LeaveApplicationStatus,
  AttendanceStatus,
  EmploymentPayMode,
  CompensationItemKind,
  PayrollVariableSource,
  PayrollLinePaymentStatus,
  Prisma,
  SalaryAdvanceStatus,
  TimeGatePayrollRunStatus,
  TimeGateUserRole,
} from '@prisma/client';
import { PLATFORM_ADMIN } from '../common/constants/platform-admin';
import { PrismaService } from '../prisma/prisma.service';
import { JwtUser } from '../common/decorators/current-user.decorator';
import { generateDocId } from '../common/utils/doc-id.util';
import { employeeSummarySelect, toEmployeeSummary } from '../common/utils/employee-summary.util';
import { fromDecimal, roundMoney, toDecimal } from '../common/utils/money.util';
import { CompensationGridService } from '../compensation-grid/compensation-grid.service';
import { EmployeeCompensationService } from '../employee-compensation/employee-compensation.service';
import { CreatePayrollRunDto } from './dto/create-payroll-run.dto';
import { FindPayrollLinesQueryDto } from './dto/find-payroll-lines-query.dto';
import { FindPayrollRunsQueryDto } from './dto/find-payroll-runs-query.dto';
import { MarkLinesPaidDto } from './dto/mark-lines-paid.dto';
import { resolveEmployeePayDay, resolvePayDueDate } from './payroll-due-date.util';
import { computeProrataPay, sumPaidWorkDays, WORKING_DAYS_PER_MONTH_FALLBACK } from './payroll-prorata.util';
import { allocateAdvances } from './payroll-advances.util';
import { PayrollRunTotals, sumPayrollLineTotals } from './payroll-run-totals.util';
import {
  computeExtraHours,
  ExtraHoursDay,
  ExtraHoursRules,
  missingRates,
  mondayOf,
} from './payroll-extra-hours.util';
import { HolidayCalendarService } from '../holidays/holiday-calendar.service';
import { isEmployeeHoliday } from '../common/utils/holiday-calendar.util';
import { dateKeyInTimeZone, resolveOrgTimeZone } from '../common/utils/punch-time.util';
import { buildXlsx, XlsxCell } from '../common/utils/xlsx.util';
import { PunchWindowService } from '../attendance/punch-window.service';

const RULE_VERSION = 'v5';
const ADVANCE_LABEL = 'Avance sur salaire';

/** Ce que `generateLines` fige dans chaque ligne et que l'export relit. */
type LineExplain = {
  contractualBase?: number;
  scheduledWorkDays?: number;
  paidWorkDays?: number | null;
  workedMinutes?: number;
  lateMinutes?: number;
  unjustifiedAbsences?: number;
  justifiedAbsences?: number;
  leaveDays?: number;
  unpaidLeaveDays?: number;
  advancesTotal?: number;
  deferredAdvancesTotal?: number;
  extraHours?: ReturnType<typeof computeExtraHours>;
  rules?: ExtraHoursRules;
  missingRates?: string[];
};

type PayrollLineRow = Prisma.TimeGatePayrollLineGetPayload<{
  include: {
    employee: { select: typeof employeeSummarySelect };
  };
}>;

@Injectable()
export class PayrollRunsService {
  constructor(
    private prisma: PrismaService,
    private compensationGrid: CompensationGridService,
    private employeeCompensation: EmployeeCompensationService,
    private punchWindows: PunchWindowService,
    private holidayCalendar: HolidayCalendarService,
  ) {}

  async create(dto: CreatePayrollRunDto, user: JwtUser) {
    const companyId = this.requireCompanyId(user);

    try {
      const runId = await this.prisma.$transaction(
        async (tx) => {
          const run = await tx.timeGatePayrollRun.create({
            data: {
              id: generateDocId('PRUN'),
              companyId,
              year: dto.year,
              month: dto.month,
              status: TimeGatePayrollRunStatus.DRAFT,
              ruleVersion: RULE_VERSION,
            },
          });

          await this.generateLines(run.id, companyId, dto.year, dto.month, tx);
          return run.id;
        },
        { timeout: 60_000 },
      );

      return this.findOne(runId, user);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('La paie de cette période est déjà en préparation');
      }
      throw e;
    }
  }

  async findAll(query: FindPayrollRunsQueryDto, user: JwtUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const companyId = this.resolveCompanyFilter(user);

    const where: Prisma.TimeGatePayrollRunWhereInput = {
      ...(companyId ? { companyId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.year !== undefined ? { year: query.year } : {}),
      ...(query.month !== undefined ? { month: query.month } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.timeGatePayrollRun.findMany({
        where,
        orderBy: [{ year: 'desc' }, { month: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { lines: true } } },
      }),
      this.prisma.timeGatePayrollRun.count({ where }),
    ]);

    return {
      data: items.map((row) => this.toRunShape(row)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user: JwtUser) {
    const run = await this.prisma.timeGatePayrollRun.findUnique({
      where: { id },
      include: { _count: { select: { lines: true } } },
    });
    if (!run) throw new NotFoundException('Préparation de la paie introuvable');
    this.assertCompanyAccess(user, run.companyId);
    return this.toRunShape(run);
  }

  async findLines(id: string, user: JwtUser, query?: FindPayrollLinesQueryDto) {
    const run = await this.prisma.timeGatePayrollRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException('Préparation de la paie introuvable');
    this.assertCompanyAccess(user, run.companyId);

    const dueDateFilter: Prisma.DateTimeFilter | undefined =
      query?.dueFrom || query?.dueTo
        ? {
            ...(query?.dueFrom ? { gte: new Date(query.dueFrom) } : {}),
            ...(query?.dueTo ? { lte: new Date(query.dueTo) } : {}),
          }
        : undefined;

    const employeeFilter: Prisma.EmployeeWhereInput | undefined =
      query?.branchId || query?.payGroupId
        ? {
            ...(query?.branchId ? { branchId: query.branchId } : {}),
            ...(query?.payGroupId ? { payGroupId: query.payGroupId } : {}),
          }
        : undefined;

    const where: Prisma.TimeGatePayrollLineWhereInput = {
      payrollRunId: id,
      ...(query?.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(dueDateFilter ? { dueDate: dueDateFilter } : {}),
      ...(employeeFilter ? { employee: employeeFilter } : {}),
    };

    const page = query?.page ?? 1;
    const limit = query?.limit ?? 1000;

    const lines = await this.prisma.timeGatePayrollLine.findMany({
      where,
      orderBy: { employeeId: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        employee: { select: employeeSummarySelect },
      },
    });

    return lines.map((line) => this.toLineShape(line));
  }

  async paymentSummaryByBranch(id: string, user: JwtUser) {
    const run = await this.prisma.timeGatePayrollRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException('Préparation de la paie introuvable');
    this.assertCompanyAccess(user, run.companyId);

    const lines = await this.prisma.timeGatePayrollLine.findMany({
      where: { payrollRunId: id },
      select: {
        employeeId: true,
        paymentStatus: true,
        gross: true,
        netSalary: true,
        employee: {
          select: {
            branchId: true,
            branch: { select: { branchName: true } },
            ...employeeSummarySelect,
          },
        },
      },
    });

    type BranchBucket = {
      branchId: string | null;
      branchName: string | null;
      total: number;
      paid: number;
      unpaid: number;
      gross: number;
      net: number;
      unpaidEmployeeIds: string[];
      unpaidEmployees: { id: string; name: string }[];
    };

    const byBranch = new Map<string, BranchBucket>();

    for (const line of lines) {
      const branchId = line.employee?.branchId ?? null;
      const key = branchId ?? '__unassigned__';
      const bucket = byBranch.get(key) ?? {
        branchId,
        branchName: line.employee?.branch?.branchName ?? null,
        total: 0,
        paid: 0,
        unpaid: 0,
        gross: 0,
        net: 0,
        unpaidEmployeeIds: [],
        unpaidEmployees: [],
      };

      bucket.total += 1;
      bucket.gross = roundMoney(bucket.gross + fromDecimal(line.gross));
      bucket.net = roundMoney(bucket.net + fromDecimal(line.netSalary));
      if (line.paymentStatus === PayrollLinePaymentStatus.PAID) {
        bucket.paid += 1;
      } else {
        bucket.unpaid += 1;
        bucket.unpaidEmployeeIds.push(line.employeeId);
        const summary = toEmployeeSummary(line.employee);
        if (summary) {
          const name = `${summary.firstName} ${summary.lastName}`.trim() || summary.id;
          bucket.unpaidEmployees.push({ id: line.employeeId, name });
        }
      }

      byBranch.set(key, bucket);
    }

    return Array.from(byBranch.values()).sort((a, b) =>
      (a.branchName ?? '').localeCompare(b.branchName ?? ''),
    );
  }

  async lock(id: string, user: JwtUser) {
    const run = await this.getRunForMutation(id, user);
    if (run.status !== TimeGatePayrollRunStatus.DRAFT) {
      throw new BadRequestException('Seul un cycle en brouillon peut être verrouillé');
    }

    const lockedAt = new Date();
    const updated = await this.prisma.$transaction(
      async (tx) => {
        // Atomic claim: only one concurrent lock wins.
        const claimed = await tx.timeGatePayrollRun.updateMany({
          where: { id, status: TimeGatePayrollRunStatus.DRAFT },
          data: { status: TimeGatePayrollRunStatus.LOCKED, lockedAt },
        });
        if (claimed.count === 0) {
          throw new ConflictException('Ce cycle de paie est déjà verrouillé');
        }

        // Regenerate lines to incorporate variable items added after initial creation
        await tx.timeGatePayrollLine.deleteMany({ where: { payrollRunId: id } });
        await this.generateLines(id, run.companyId, run.year, run.month, tx);
        await this.assertNoNegativeLine(id, tx);

        return tx.timeGatePayrollRun.findUniqueOrThrow({
          where: { id },
          include: { _count: { select: { lines: true } } },
        });
      },
      { timeout: 60_000 },
    );

    return this.toRunShape(updated);
  }

  /** Un total négatif ne peut pas être payé : il se corrige en brouillon. */
  private async assertNoNegativeLine(payrollRunId: string, tx: Prisma.TransactionClient) {
    const negative = await tx.timeGatePayrollLine.findMany({
      where: { payrollRunId, netSalary: { lt: 0 } },
      select: { employee: { select: { employeeName: true } } },
    });
    if (!negative.length) return;
    const names = negative.slice(0, 5).map((line) => line.employee.employeeName).join(', ');
    const others = negative.length > 5 ? ` et ${negative.length - 5} autre(s)` : '';
    throw new BadRequestException(
      `Total négatif pour ${names}${others}. Réduisez les retenues du mois avant de verrouiller.`,
    );
  }

  /** Recompute lines with current attendance / leave / timesheet data. */
  async regenerate(id: string, user: JwtUser) {
    const run = await this.getRunForMutation(id, user);
    const unpaidOnly =
      run.status === TimeGatePayrollRunStatus.LOCKED &&
      run.linesCount > 0 &&
      run.paidCount === 0;
    if (run.status !== TimeGatePayrollRunStatus.DRAFT && !unpaidOnly) {
      throw new BadRequestException(
        'Seul un cycle sans ligne payée peut être recalculé',
      );
    }

    const updated = await this.prisma.$transaction(
      async (tx) => {
        await tx.timeGatePayrollRun.update({
          where: { id },
          data: { ruleVersion: RULE_VERSION },
        });
        await tx.timeGatePayrollLine.deleteMany({ where: { payrollRunId: id } });
        await this.generateLines(id, run.companyId, run.year, run.month, tx);
        if (unpaidOnly) await this.assertNoNegativeLine(id, tx);
        return tx.timeGatePayrollRun.findUniqueOrThrow({
          where: { id },
          include: { _count: { select: { lines: true } } },
        });
      },
      { timeout: 60_000 },
    );

    return this.toRunShape(updated);
  }

  /** Wrapper: pays every currently-unpaid line on the run, then re-derives run status. */
  async markPaid(id: string, user: JwtUser) {
    const run = await this.getRunForMutation(id, user);
    this.assertPayable(run.status);

    const unpaidLines = await this.prisma.timeGatePayrollLine.findMany({
      where: { payrollRunId: id, paymentStatus: { not: PayrollLinePaymentStatus.PAID } },
      select: { id: true },
    });

    if (!unpaidLines.length) {
      return this.findOne(id, user);
    }

    return this.markLinesPaid(id, user, { lineIds: unpaidLines.map((l) => l.id) });
  }

  async markLinesPaid(id: string, user: JwtUser, dto: MarkLinesPaidDto) {
    const run = await this.getRunForMutation(id, user);
    this.assertPayable(run.status);

    const uniqueLineIds = Array.from(new Set(dto.lineIds));

    const lines = await this.prisma.timeGatePayrollLine.findMany({
      where: { id: { in: uniqueLineIds } },
    });

    const foundIds = new Set(lines.map((l) => l.id));
    const missing = uniqueLineIds.filter((lineId) => !foundIds.has(lineId));
    if (missing.length) {
      throw new NotFoundException(`Payroll line(s) not found: ${missing.join(', ')}`);
    }

    const foreign = lines.filter((l) => l.payrollRunId !== id);
    if (foreign.length) {
      throw new BadRequestException('Ces lignes n’appartiennent pas à ce cycle de paie');
    }

    const paidAtDate = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const toPayIds = lines
      .filter((l) => l.paymentStatus !== PayrollLinePaymentStatus.PAID)
      .map((l) => l.id);

    // Wrapped so concurrent mark-paid calls on the same run can't race between the
    // line update and the denormalized run totals/status recompute below.
    const updated = await this.prisma.$transaction(async (tx) => {
      if (toPayIds.length) {
        await tx.timeGatePayrollLine.updateMany({
          where: { id: { in: toPayIds } },
          data: { paymentStatus: PayrollLinePaymentStatus.PAID, paidAt: paidAtDate },
        });
      }

      const allLines = await tx.timeGatePayrollLine.findMany({
        where: { payrollRunId: id },
      });
      const linesCount = allLines.length;
      const paidCount = allLines.filter(
        (l) => l.paymentStatus === PayrollLinePaymentStatus.PAID,
      ).length;

      let newStatus: TimeGatePayrollRunStatus;
      if (linesCount > 0 && paidCount === linesCount) {
        newStatus = TimeGatePayrollRunStatus.PAID;
      } else if (paidCount > 0) {
        newStatus = TimeGatePayrollRunStatus.PARTIALLY_PAID;
      } else {
        newStatus = TimeGatePayrollRunStatus.LOCKED;
      }

      return this.updateRunTotals(
        id,
        allLines,
        {
          status: newStatus,
          ...(newStatus === TimeGatePayrollRunStatus.PAID ? { paidAt: paidAtDate } : {}),
        },
        tx,
      );
    });

    return this.toRunShape(updated);
  }

  private assertPayable(status: TimeGatePayrollRunStatus) {
    if (status === TimeGatePayrollRunStatus.DRAFT) {
      throw new BadRequestException('Verrouillez le cycle de paie avant de le marquer payé');
    }
    if (status === TimeGatePayrollRunStatus.PAID) {
      throw new BadRequestException('Ce cycle de paie est déjà entièrement payé');
    }
  }

  /** Classeur pour le comptable : une ligne par employé, puis les réglages appliqués. */
  async exportXlsx(id: string, user: JwtUser) {
    const run = await this.getRunForMutation(id, user);
    const lines = await this.findLines(id, user);
    const employees = new Map(
      (
        await this.prisma.employee.findMany({
          where: { id: { in: lines.map((line) => line.employeeId) } },
          select: {
            id: true,
            branch: { select: { branchName: true } },
            designation: { select: { designationName: true } },
          },
        })
      ).map((employee) => [employee.id, employee]),
    );

    const hours = (minutes?: number) => (minutes == null ? null : roundMoney(minutes / 60));
    const columns: [string, number, (line: (typeof lines)[number], x: LineExplain) => XlsxCell][] = [
      ['Matricule', 18, (l) => l.employeeId],
      ['Nom', 26, (l) => `${l.employee?.firstName ?? ''} ${l.employee?.lastName ?? ''}`.trim()],
      ['Site', 20, (l) => employees.get(l.employeeId)?.branch?.branchName],
      ['Poste', 20, (l) => employees.get(l.employeeId)?.designation?.designationName],
      ['Jours prévus', 10, (_, x) => x.scheduledWorkDays],
      ['Jours payés', 10, (_, x) => x.paidWorkDays],
      ['Congés (jours)', 10, (_, x) => x.leaveDays],
      ['Dont congés sans solde (jours)', 12, (_, x) => x.unpaidLeaveDays],
      ['Absences justifiées (jours)', 12, (_, x) => x.justifiedAbsences],
      ['Absences non justifiées (jours)', 12, (_, x) => x.unjustifiedAbsences],
      ['Retards à retenir (min)', 11, (_, x) => x.lateMinutes],
      ['Heures travaillées', 11, (_, x) => hours(x.workedMinutes)],
      ['Heures sup, 1er palier', 11, (_, x) => hours(x.extraHours?.minutes.overtimeFirst)],
      ['Heures sup, au-delà', 11, (_, x) => hours(x.extraHours?.minutes.overtimeNext)],
      ['Heures de nuit', 11, (_, x) => hours(x.extraHours?.minutes.night)],
      ['Heures un jour de repos', 11, (_, x) => hours(x.extraHours?.minutes.restDay)],
      ['Heures un jour férié', 11, (_, x) => hours(x.extraHours?.minutes.holiday)],
      ['Salaire du contrat', 14, (_, x) => x.contractualBase],
      ['Salaire acquis', 14, (l) => l.baseSalary],
      ['Primes fixes', 13, (l) => l.fixedAllowancesTotal],
      ['Primes du mois', 13, (l) => l.variableAllowancesTotal],
      ['Heures sup et majorations', 14, (l) => l.overtimeAmount],
      ['Total brut', 14, (l) => l.gross],
      ['Retenue pour retards', 13, (l) => l.lateMinutesPenalty],
      ['Retenues fixes', 13, (l) => l.fixedDeductionsTotal],
      [
        'Retenues du mois, hors avances',
        14,
        (l, x) => roundMoney(l.variableDeductionsTotal - (x.advancesTotal ?? 0)),
      ],
      ['Avances', 13, (_, x) => x.advancesTotal],
      ['Avances reportées, non retenues', 14, (_, x) => x.deferredAdvancesTotal],
      ['Total avant cotisations et impôt', 16, (l) => l.netSalary],
    ];
    const explain = (line: (typeof lines)[number]) => (line.explainJson ?? {}) as LineExplain;

    const rules = lines.map((line) => explain(line).rules).find(Boolean);
    const percent = (value?: number | null) =>
      value == null ? 'non réglé : heures payées au taux normal' : `+${value} %`.replace('.', ',');
    const settings: XlsxCell[][] = [
      ['Réglage appliqué', 'Valeur'],
      ['Période', `${String(run.month).padStart(2, '0')}/${run.year}`],
      [
        'État',
        run.status === TimeGatePayrollRunStatus.DRAFT ? 'Brouillon, chiffres provisoires' : 'Verrouillé',
      ],
      ...(rules
        ? ([
            ['Heures par mois pour le taux horaire', rules.monthlyHours],
            [
              'Heures sup, 1er palier',
              rules.overtimeFirstHours
                ? `${rules.overtimeFirstHours} h par semaine, ${percent(rules.overtimeFirstPercent)}`
                : 'pas de premier palier',
            ],
            ['Heures sup, au-delà', percent(rules.overtimeNextPercent)],
            ['Nuit (s’ajoute au reste)', percent(rules.nightPercent)],
            ['Jours de repos', percent(rules.restDayPercent)],
            ['Jours fériés', percent(rules.holidayPercent)],
          ] as XlsxCell[][])
        : []),
      [
        'À faire par le comptable',
        'Cotisations sociales, impôt sur le salaire et bulletin de paie. Rien de tout cela n’est calculé ici.',
      ],
    ];

    return {
      filename: `preparation-paie-${run.year}-${String(run.month).padStart(2, '0')}.xlsx`,
      xlsx: buildXlsx([
        {
          name: 'Employés',
          widths: columns.map(([, width]) => width),
          rows: [
            columns.map(([label]) => label),
            ...lines.map((line) => columns.map(([, , value]) => value(line, explain(line)))),
          ],
        },
        { name: 'Réglages', widths: [38, 70], rows: settings },
      ]).toString('base64'),
    };
  }

  private async generateLines(
    payrollRunId: string,
    companyId: string,
    year: number,
    month: number,
    tx: Prisma.TransactionClient,
  ) {
    const { from, to } = this.monthBounds(year, month);

    const employees = await tx.employee.findMany({
      where: {
        companyId,
        AND: [
          { OR: [{ employmentTypeId: null }, { employmentType: { includeInPayroll: true } }] },
          {
            // Parti ou suspendu en cours de mois : les jours déjà faits restent dus.
            OR: [
              { status: EmployeeStatus.ACTIVE },
              {
                attendances: {
                  some: {
                    attendanceDate: { gte: from, lte: to },
                    status: { not: AttendanceStatus.ABSENT },
                  },
                },
              },
              {
                timeGateTimesheetDays: {
                  some: { workDate: { gte: from, lte: to }, workedMinutes: { gt: 0 } },
                },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        status: true,
        designationId: true,
        employmentTypeId: true,
        payDueDayOverride: true,
        holidayListId: true,
        payGroup: { select: { payDayOfMonth: true } },
        employmentType: {
          select: {
            includeInPayroll: true,
            payMode: true,
          },
        },
      },
    });

    if (!employees.length) {
      await this.updateRunTotals(payrollRunId, [], undefined, tx);
      return;
    }

    const employeeIds = employees.map((e) => e.id);
    const settings = await tx.timeGateSystemSettings.findUnique({ where: { companyId } });
    const rules: ExtraHoursRules = {
      monthlyHours: settings?.payrollMonthlyHours || 173.33,
      overtimeFirstHours: settings?.overtimeFirstHours ?? null,
      overtimeFirstPercent: settings?.overtimeFirstPercent ?? null,
      overtimeNextPercent: settings?.overtimeNextPercent ?? null,
      nightPercent: settings?.nightPercent ?? null,
      restDayPercent: settings?.restDayPercent ?? null,
      holidayPercent: settings?.holidayPercent ?? null,
    };
    // Les paliers d'heures sup courent sur la semaine, même à cheval sur deux mois.
    const fromKey = from.toISOString().slice(0, 10);
    const weekStart = new Date(`${mondayOf(fromKey)}T00:00:00.000Z`);
    const holidayIndex = await this.holidayCalendar.buildIndexForEmployees(
      employees.map((e) => ({ id: e.id, companyId, holidayListId: e.holidayListId })),
      weekStart,
      to,
    );

    // Reversible advance deductions for this DRAFT/regenerate cycle.
    const previouslyDeducted = await tx.salaryAdvance.findMany({
      where: {
        companyId,
        payrollRunId,
        status: SalaryAdvanceStatus.DEDUCTED,
      },
      select: { id: true, payrollVariableItemId: true },
    });
    if (previouslyDeducted.length) {
      const variableIds = previouslyDeducted
        .map((a) => a.payrollVariableItemId)
        .filter((id): id is string => Boolean(id));
      await tx.salaryAdvance.updateMany({
        where: { id: { in: previouslyDeducted.map((a) => a.id) } },
        data: {
          status: SalaryAdvanceStatus.DISBURSED,
          deductedAt: null,
          payrollRunId: null,
          payrollVariableItemId: null,
        },
      });
      if (variableIds.length) {
        await tx.payrollVariableItem.deleteMany({
          where: { id: { in: variableIds } },
        });
      }
    }
    await tx.payrollVariableItem.deleteMany({
      where: {
        payrollRunId,
        companyId,
        source: PayrollVariableSource.SALARY_ADVANCE,
      },
    });

    const disbursedAdvances = await tx.salaryAdvance.findMany({
      where: {
        companyId,
        employeeId: { in: employeeIds },
        status: SalaryAdvanceStatus.DISBURSED,
      },
      orderBy: { paidAt: 'asc' },
    });
    // Une avance versée après la fin du mois préparé attend la paie suivante.
    const company = await tx.company.findUnique({ where: { id: companyId }, select: { timeZone: true } });
    const timeZone = resolveOrgTimeZone(company?.timeZone);
    const toKey = to.toISOString().slice(0, 10);
    const advancesByEmployee = new Map<string, { id: string; amount: number; notes: string | null }[]>();
    for (const advance of disbursedAdvances) {
      if (advance.paidAt && dateKeyInTimeZone(advance.paidAt, timeZone) > toKey) continue;
      const list = advancesByEmployee.get(advance.employeeId) ?? [];
      list.push({ id: advance.id, amount: fromDecimal(advance.amount), notes: advance.notes });
      advancesByEmployee.set(advance.employeeId, list);
    }
    const retainedAdvances: { id: string; employeeId: string; amount: number; notes: string | null }[] = [];

    const [timesheets, absences, approvedLeaves, variableItems, attendances] =
      await Promise.all([
      tx.timeGateTimesheetDay.findMany({
        where: {
          companyId,
          employeeId: { in: employeeIds },
          workDate: { gte: weekStart, lte: to },
        },
        select: {
          employeeId: true,
          workDate: true,
          workedMinutes: true,
          nightMinutes: true,
          lateMinutes: true,
          overtimeMinutes: true,
        },
      }),
      tx.timeGateAbsenceRecord.findMany({
        where: {
          companyId,
          employeeId: { in: employeeIds },
          recordDate: { gte: from, lte: to },
        },
        select: { employeeId: true, recordDate: true, justified: true },
      }),
      tx.leaveApplication.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: LeaveApplicationStatus.APPROVED,
          fromDate: { lte: to },
          toDate: { gte: from },
        },
        select: {
          employeeId: true,
          fromDate: true,
          toDate: true,
          leaveType: { select: { isLwp: true } },
        },
      }),
      tx.payrollVariableItem.findMany({
        where: { payrollRunId, companyId },
      }),
      tx.attendance.findMany({
        where: {
          companyId,
          employeeId: { in: employeeIds },
          attendanceDate: { gte: from, lte: to },
        },
        select: {
          employeeId: true,
          attendanceDate: true,
          status: true,
        },
      }),
    ]);

    const leaveCoversDay = (employeeId: string, day: Date) =>
      approvedLeaves.some(
        (l) =>
          l.employeeId === employeeId &&
          l.fromDate != null &&
          l.toDate != null &&
          l.fromDate <= day &&
          l.toDate >= day,
      );

    const dateKey = (d: Date) => d.toISOString().slice(0, 10);

    const attendanceByEmployee = new Map<string, Map<string, AttendanceStatus>>();
    for (const row of attendances) {
      const byDate =
        attendanceByEmployee.get(row.employeeId) ?? new Map<string, AttendanceStatus>();
      byDate.set(dateKey(row.attendanceDate), row.status);
      attendanceByEmployee.set(row.employeeId, byDate);
    }

    const leaveDaysByEmployee = new Map<string, Set<string>>();
    const unpaidLeaveDaysByEmployee = new Map<string, Set<string>>();
    for (const leave of approvedLeaves) {
      if (!leave.fromDate || !leave.toDate) continue;
      const start = leave.fromDate < from ? from : leave.fromDate;
      const end = leave.toDate > to ? to : leave.toDate;
      const byEmployee = leave.leaveType.isLwp ? unpaidLeaveDaysByEmployee : leaveDaysByEmployee;
      const set = byEmployee.get(leave.employeeId) ?? new Set<string>();
      for (
        let cursor = new Date(
          Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()),
        );
        cursor.getTime() <= end.getTime();
        cursor = new Date(
          Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 1),
        )
      ) {
        set.add(dateKey(cursor));
      }
      byEmployee.set(leave.employeeId, set);
    }

    const timesheetsByEmployee = new Map<string, typeof timesheets>();
    for (const row of timesheets) {
      timesheetsByEmployee.set(row.employeeId, [
        ...(timesheetsByEmployee.get(row.employeeId) ?? []),
        row,
      ]);
    }

    const absenceCountByEmployee = new Map<string, { justified: number; unjustified: number }>();
    for (const row of absences) {
      // Congé approuvé : aucune retenue même si une absence auto trainait.
      if (leaveCoversDay(row.employeeId, row.recordDate)) continue;
      const count = absenceCountByEmployee.get(row.employeeId) ?? { justified: 0, unjustified: 0 };
      count[row.justified ? 'justified' : 'unjustified'] += 1;
      absenceCountByEmployee.set(row.employeeId, count);
    }

    const variableByEmployee = new Map<string, typeof variableItems>();
    for (const item of variableItems) {
      const list = variableByEmployee.get(item.employeeId) ?? [];
      list.push(item);
      variableByEmployee.set(item.employeeId, list);
    }

    const hourlyRate = (base: number) => (base > 0 ? base / rules.monthlyHours : 0);

    const lineData = await Promise.all(
      employees.map(async (employee) => {
        // 1. Contractual base from compensation grid only
        let contractualBase = 0;
        if (employee.designationId && employee.employmentTypeId) {
          const grid = await this.compensationGrid.findEffective(
            companyId,
            employee.designationId,
            employee.employmentTypeId,
            to,
          );
          if (grid) {
            contractualBase = fromDecimal(grid.baseSalary);
          }
        }

        // 2. Fixed employee allowances/deductions (full month amounts before prorata)
        const fixedItems = await this.employeeCompensation.findActiveForEmployee(
          companyId,
          employee.id,
          to,
        );
        let contractualFixedAllowances = 0;
        let contractualFixedDeductions = 0;
        for (const item of fixedItems) {
          const amt = fromDecimal(item.amount);
          if (item.kind === 'ALLOWANCE') contractualFixedAllowances += amt;
          else contractualFixedDeductions += amt;
        }
        contractualFixedAllowances = roundMoney(contractualFixedAllowances);
        contractualFixedDeductions = roundMoney(contractualFixedDeductions);

        // 3. Variable items for this run (not prorated — already period-specific)
        const manualVars = variableByEmployee.get(employee.id) ?? [];
        let variableAllowancesTotal = 0;
        let variableDeductionsTotal = 0;
        for (const v of manualVars) {
          const amt = fromDecimal(v.amount);
          if (v.kind === 'ALLOWANCE') variableAllowancesTotal += amt;
          else variableDeductionsTotal += amt;
        }
        variableAllowancesTotal = roundMoney(variableAllowancesTotal);

        // 4. Timesheet penalties / OT (hourly rate from contractual base)
        const sheets = timesheetsByEmployee.get(employee.id) ?? [];
        const monthSheets = sheets.filter((row) => row.workDate >= from);
        // Congé : pas de retenue retard ; les heures supp. éventuelles restent comptées.
        const lateMinutes = monthSheets
          .filter((row) => !leaveCoversDay(row.employeeId, row.workDate))
          .reduce((sum, row) => sum + row.lateMinutes, 0);
        const workedMinutes = monthSheets.reduce((sum, row) => sum + row.workedMinutes, 0);
        const absenceCount = absenceCountByEmployee.get(employee.id);
        const unjustifiedAbsences = absenceCount?.unjustified ?? 0;

        const plannedKeys = await this.punchWindows.listScheduledWorkDateKeys(
          employee.id,
          weekStart,
          to,
        );
        const plannedSet = new Set(plannedKeys);
        const scheduledKeys = plannedKeys.filter((key) => key >= fromKey);
        const scheduledSet = new Set(scheduledKeys);
        const scheduledWorkDays = scheduledKeys.length;

        const rawAttendance = attendanceByEmployee.get(employee.id) ?? new Map();
        const attendanceByDate = new Map<string, AttendanceStatus>();
        for (const [key, status] of rawAttendance) {
          if (scheduledSet.has(key)) attendanceByDate.set(key, status);
        }

        const leaveCoveredDateKeys = new Set<string>();
        for (const key of leaveDaysByEmployee.get(employee.id) ?? []) {
          // Employé parti : seuls les congés déjà inscrits dans ses présences comptent, pas ceux prévus après.
          if (employee.status !== EmployeeStatus.ACTIVE && !attendanceByDate.has(key)) continue;
          if (scheduledSet.has(key)) leaveCoveredDateKeys.add(key);
        }
        const unpaidLeaveDateKeys = new Set(
          [...(unpaidLeaveDaysByEmployee.get(employee.id) ?? [])].filter(
            (key) =>
              scheduledSet.has(key) &&
              !leaveCoveredDateKeys.has(key) &&
              (employee.status === EmployeeStatus.ACTIVE || attendanceByDate.has(key)),
          ),
        );

        const paidWorkDays = sumPaidWorkDays({
          attendanceByDate,
          leaveCoveredDateKeys,
          unpaidLeaveDateKeys,
        });

        const payMode = employee.employmentType?.payMode ?? EmploymentPayMode.MONTHLY;
        const useFlatPay = payMode === EmploymentPayMode.FLAT;

        const prorata = useFlatPay
          ? {
              workDaysDivisor:
                scheduledWorkDays > 0 ? scheduledWorkDays : WORKING_DAYS_PER_MONTH_FALLBACK,
              dailyRate:
                contractualBase > 0
                  ? roundMoney(
                      contractualBase /
                        (scheduledWorkDays > 0
                          ? scheduledWorkDays
                          : WORKING_DAYS_PER_MONTH_FALLBACK),
                    )
                  : 0,
              prorataRatio: 1,
              baseSalary: contractualBase,
              fixedAllowancesTotal: contractualFixedAllowances,
              fixedDeductionsTotal: contractualFixedDeductions,
            }
          : computeProrataPay({
              contractualBase,
              fixedAllowances: contractualFixedAllowances,
              fixedDeductions: contractualFixedDeductions,
              scheduledWorkDays,
              paidWorkDays,
            });

        const baseSalary = prorata.baseSalary;
        const fixedAllowancesTotal = prorata.fixedAllowancesTotal;
        const fixedDeductionsTotal = prorata.fixedDeductionsTotal;
        const { workDaysDivisor, dailyRate, prorataRatio } = prorata;

        const rate = hourlyRate(contractualBase);
        const extraHours = computeExtraHours(
          sheets.map((row): ExtraHoursDay => {
            const key = dateKey(row.workDate);
            return {
              dateKey: key,
              kind: isEmployeeHoliday(holidayIndex, employee.id, row.workDate)
                ? 'HOLIDAY'
                : // Sans aucun horaire connu, on ne peut pas parler de jour de repos.
                  plannedSet.size > 0 && !plannedSet.has(key)
                  ? 'REST'
                  : 'WORK',
              workedMinutes: row.workedMinutes,
              overtimeMinutes: row.overtimeMinutes,
              nightMinutes: row.nightMinutes,
            };
          }),
          rules,
          rate,
          fromKey,
        );
        const overtimeAmount = extraHours.total;
        const overtimeMinutes = extraHours.minutes.overtimeFirst + extraHours.minutes.overtimeNext;
        const lateMinutesPenalty = useFlatPay
          ? 0
          : roundMoney((lateMinutes / 60) * rate);
        // Absences are already reflected in paidWorkDays (prorata réel) — no second deduction.
        // FLAT (indemnité stage) : pas de retenue retard / absence.
        const absenceAmount = 0;
        const penaltyAmount = lateMinutesPenalty;

        // 5. Totals
        const bonusAmount = roundMoney(fixedAllowancesTotal + variableAllowancesTotal);
        const gross = roundMoney(baseSalary + bonusAmount + overtimeAmount);
        const { retained, deferred } = allocateAdvances(
          advancesByEmployee.get(employee.id) ?? [],
          roundMoney(gross - penaltyAmount - fixedDeductionsTotal - variableDeductionsTotal),
        );
        retainedAdvances.push(...retained.map((a) => ({ ...a, employeeId: employee.id })));
        const sumAmounts = (rows: { amount: number }[]) =>
          roundMoney(rows.reduce((sum, row) => sum + row.amount, 0));
        const advancesTotal = sumAmounts(retained);
        variableDeductionsTotal = roundMoney(variableDeductionsTotal + advancesTotal);
        const totalDeductions = roundMoney(fixedDeductionsTotal + variableDeductionsTotal);
        const netSalary = roundMoney(gross - penaltyAmount - totalDeductions);

        // 6. Pay due date from pay group / employee override
        const payDay = resolveEmployeePayDay(
          employee.payGroup?.payDayOfMonth,
          employee.payDueDayOverride,
        );
        const dueDate = payDay != null ? resolvePayDueDate(year, month, payDay) : null;

        return {
          id: generateDocId('PLINE'),
          payrollRunId,
          companyId,
          employeeId: employee.id,
          dueDate,
          paymentStatus: PayrollLinePaymentStatus.UNPAID,
          baseSalary: toDecimal(baseSalary),
          overtimeAmount: toDecimal(overtimeAmount),
          penaltyAmount: toDecimal(penaltyAmount),
          absenceAmount: toDecimal(absenceAmount),
          bonusAmount: toDecimal(bonusAmount),
          netSalary: toDecimal(netSalary),
          fixedAllowancesTotal: toDecimal(fixedAllowancesTotal),
          fixedDeductionsTotal: toDecimal(fixedDeductionsTotal),
          variableAllowancesTotal: toDecimal(variableAllowancesTotal),
          variableDeductionsTotal: toDecimal(variableDeductionsTotal),
          lateMinutesPenalty: toDecimal(lateMinutesPenalty),
          gross: toDecimal(gross),
          periodStart: from,
          periodEnd: to,
          explainJson: {
            ruleVersion: RULE_VERSION,
            contractualBase,
            payMode,
            paidWorkDays: useFlatPay ? null : paidWorkDays,
            prorataRatio: useFlatPay ? 1 : prorataRatio,
            lateMinutes: useFlatPay ? 0 : lateMinutes,
            overtimeMinutes,
            workedMinutes,
            extraHours,
            rules,
            missingRates: missingRates(rules),
            unjustifiedAbsences,
            justifiedAbsences: absenceCount?.justified ?? 0,
            leaveDays: leaveCoveredDateKeys.size + unpaidLeaveDateKeys.size,
            unpaidLeaveDays: unpaidLeaveDateKeys.size,
            advancesTotal,
            deferredAdvancesTotal: sumAmounts(deferred),
            inactiveEmployee: employee.status !== EmployeeStatus.ACTIVE,
            scheduledWorkDays,
            workDaysDivisor,
            dailyRate: roundMoney(dailyRate),
            hourlyRate: roundMoney(rate),
            absenceAmountFoldedIntoProrata: !useFlatPay,
            flatStipend: useFlatPay,
            fixedItems: fixedItems.map((i) => ({
              label: i.label,
              kind: i.kind,
              amount: fromDecimal(i.amount),
            })),
            variableItems: [
              ...manualVars.map((v) => ({
                label: v.label,
                kind: v.kind,
                amount: fromDecimal(v.amount),
              })),
              ...retained.map((a) => ({
                label: ADVANCE_LABEL,
                kind: CompensationItemKind.DEDUCTION,
                amount: a.amount,
              })),
            ],
          },
        };
      }),
    );

    const now = new Date();
    for (const advance of retainedAdvances) {
      const variableId = generateDocId('PVITEM');
      await tx.payrollVariableItem.create({
        data: {
          id: variableId,
          companyId,
          employeeId: advance.employeeId,
          payrollRunId,
          label: ADVANCE_LABEL,
          kind: CompensationItemKind.DEDUCTION,
          amount: toDecimal(advance.amount),
          source: PayrollVariableSource.SALARY_ADVANCE,
          notes: advance.notes,
        },
      });
      await tx.salaryAdvance.update({
        where: { id: advance.id },
        data: {
          status: SalaryAdvanceStatus.DEDUCTED,
          deductedAt: now,
          payrollRunId,
          payrollVariableItemId: variableId,
        },
      });
    }

    // createMany + denormalized totals must stay on the same transaction client
    // so a crash between the two cannot leave lines without matching run totals.
    await tx.timeGatePayrollLine.createMany({ data: lineData });
    await this.updateRunTotals(payrollRunId, lineData, undefined, tx);
  }

  private async updateRunTotals(
    payrollRunId: string,
    lines: {
      baseSalary?: Prisma.Decimal | null;
      fixedAllowancesTotal?: Prisma.Decimal | null;
      fixedDeductionsTotal?: Prisma.Decimal | null;
      variableAllowancesTotal?: Prisma.Decimal | null;
      variableDeductionsTotal?: Prisma.Decimal | null;
      overtimeAmount?: Prisma.Decimal | null;
      penaltyAmount?: Prisma.Decimal | null;
      gross?: Prisma.Decimal | null;
      netSalary?: Prisma.Decimal | null;
      paymentStatus: PayrollLinePaymentStatus;
    }[],
    extra?: Pick<Prisma.TimeGatePayrollRunUpdateInput, 'status' | 'paidAt' | 'lockedAt'>,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const totals: PayrollRunTotals = sumPayrollLineTotals(
      lines.map((line) => ({
        baseSalary: line.baseSalary,
        fixedAllowancesTotal: line.fixedAllowancesTotal,
        fixedDeductionsTotal: line.fixedDeductionsTotal,
        variableAllowancesTotal: line.variableAllowancesTotal,
        variableDeductionsTotal: line.variableDeductionsTotal,
        overtimeAmount: line.overtimeAmount,
        penaltyAmount: line.penaltyAmount,
        gross: line.gross,
        netSalary: line.netSalary,
        paymentStatus: line.paymentStatus,
      })),
    );

    return tx.timeGatePayrollRun.update({
      where: { id: payrollRunId },
      data: {
        totalBaseSalary: toDecimal(totals.totalBaseSalary),
        totalFixedAllowances: toDecimal(totals.totalFixedAllowances),
        totalFixedDeductions: toDecimal(totals.totalFixedDeductions),
        totalVariableAllowances: toDecimal(totals.totalVariableAllowances),
        totalVariableDeductions: toDecimal(totals.totalVariableDeductions),
        totalOvertime: toDecimal(totals.totalOvertime),
        totalPenalties: toDecimal(totals.totalPenalties),
        totalGross: toDecimal(totals.totalGross),
        totalNet: toDecimal(totals.totalNet),
        linesCount: totals.linesCount,
        paidCount: totals.paidCount,
        unpaidCount: totals.unpaidCount,
        ...extra,
      },
      include: { _count: { select: { lines: true } } },
    });
  }

  private monthBounds(year: number, month: number) {
    const from = new Date(Date.UTC(year, month - 1, 1));
    const to = new Date(Date.UTC(year, month, 0));
    return { from, to };
  }

  private async getRunForMutation(id: string, user: JwtUser) {
    const run = await this.prisma.timeGatePayrollRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException('Préparation de la paie introuvable');
    this.assertCompanyAccess(user, run.companyId);
    return run;
  }

  private requireCompanyId(user: JwtUser): string {
    if (user.role === PLATFORM_ADMIN) {
      throw new BadRequestException('Choisissez une organisation');
    }
    if (!user.companyId) {
      throw new BadRequestException('Ce compte n’est lié à aucune organisation');
    }
    return user.companyId;
  }

  private resolveCompanyFilter(user: JwtUser): string | undefined {
    if (user.role === PLATFORM_ADMIN) return undefined;
    return user.companyId ?? undefined;
  }

  private assertCompanyAccess(user: JwtUser, companyId: string) {
    if (user.role === PLATFORM_ADMIN) return;
    if (!user.companyId || user.companyId !== companyId) {
      throw new ForbiddenException('Accès refusé pour cette organisation');
    }
  }

  private toRunShape(
    row: Prisma.TimeGatePayrollRunGetPayload<{ include: { _count: { select: { lines: true } } } }>,
  ) {
    const linesCount = row.linesCount;
    const paidCount = row.paidCount;
    const unpaidCount = row.unpaidCount;

    return {
      id: row.id,
      companyId: row.companyId,
      year: row.year,
      month: row.month,
      status: row.status,
      ruleVersion: row.ruleVersion,
      createdAt: row.createdAt.toISOString(),
      lockedAt: row.lockedAt?.toISOString() ?? null,
      paidAt: row.paidAt?.toISOString() ?? null,
      _count: { lines: row._count.lines },
      totals: {
        baseSalary: fromDecimal(row.totalBaseSalary),
        fixedAllowances: fromDecimal(row.totalFixedAllowances),
        fixedDeductions: fromDecimal(row.totalFixedDeductions),
        variableAllowances: fromDecimal(row.totalVariableAllowances),
        variableDeductions: fromDecimal(row.totalVariableDeductions),
        overtime: fromDecimal(row.totalOvertime),
        penalties: fromDecimal(row.totalPenalties),
        gross: fromDecimal(row.totalGross),
        net: fromDecimal(row.totalNet),
      },
      paymentProgress: {
        linesCount,
        paidCount,
        unpaidCount,
        percentPaid: linesCount > 0 ? roundMoney((paidCount / linesCount) * 100) : 0,
      },
    };
  }

  private toLineShape(row: PayrollLineRow) {
    return {
      id: row.id,
      payrollRunId: row.payrollRunId,
      companyId: row.companyId,
      employeeId: row.employeeId,
      baseSalary: fromDecimal(row.baseSalary),
      overtimeAmount: fromDecimal(row.overtimeAmount),
      penaltyAmount: fromDecimal(row.penaltyAmount),
      absenceAmount: fromDecimal(row.absenceAmount),
      bonusAmount: fromDecimal(row.bonusAmount),
      netSalary: fromDecimal(row.netSalary),
      fixedAllowancesTotal: fromDecimal(row.fixedAllowancesTotal),
      fixedDeductionsTotal: fromDecimal(row.fixedDeductionsTotal),
      variableAllowancesTotal: fromDecimal(row.variableAllowancesTotal),
      variableDeductionsTotal: fromDecimal(row.variableDeductionsTotal),
      lateMinutesPenalty: fromDecimal(row.lateMinutesPenalty),
      gross: fromDecimal(row.gross),
      periodStart: row.periodStart?.toISOString?.() ?? null,
      periodEnd: row.periodEnd?.toISOString?.() ?? null,
      explainJson: row.explainJson,
      dueDate: row.dueDate?.toISOString?.() ?? null,
      paidAt: row.paidAt?.toISOString?.() ?? null,
      paymentStatus: row.paymentStatus,
      createdAt: row.createdAt.toISOString(),
      employee: toEmployeeSummary(row.employee) ?? undefined,
    };
  }
}
