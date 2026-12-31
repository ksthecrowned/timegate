/**
 * Règles métier vendues aux clients, vérifiées sur des cas dont le résultat est connu.
 * Usage (après `nest build`, sur une base de test) : DATABASE_URL=… bun scripts/test/business-rules.ts
 */
import { NestFactory } from '@nestjs/core'
import { AppModule } from '../../dist/app.module.js'
import { PrismaService } from '../../dist/prisma/prisma.service.js'
import { TimesheetsService } from '../../dist/timesheets/timesheets.service.js'
import { TimesheetAutoCalcService } from '../../dist/timesheets/timesheet-auto-calc.service.js'
import { FindAttendanceDaysQueryDto } from '../../dist/attendance/dto/find-attendance-days-query.dto.js'
import { AttendanceDaysService } from '../../dist/attendance/attendance-days.service.js'
import { ExportAttendanceDaysQueryDto } from '../../dist/attendance/dto/export-attendance-days-query.dto.js'
import { LeavesService } from '../../dist/leaves/leaves.service.js'
import { LeaveTypesService } from '../../dist/leave-types/leave-types.service.js'
import { LeaveBalancesService } from '../../dist/leaves/leave-balances.service.js'
import { PunchCronService } from '../../dist/attendance/punch-cron.service.js'
import { EmployeeContractCronService } from '../../dist/employees/employee-contract-cron.service.js'
import { FaceRecognitionLogsService } from '../../dist/face-recognition-logs/face-recognition-logs.service.js'
import { LateRecordsService } from '../../dist/late-records/late-records.service.js'
import { AbsencesService } from '../../dist/absences/absences.service.js'
import { PunchWindowService } from '../../dist/attendance/punch-window.service.js'
import { ManagerService } from '../../dist/manager/manager.service.js'
import { ManagerTeamTodayQueryDto } from '../../dist/manager/dto/manager-query.dto.js'
import { DashboardService } from '../../dist/dashboard/dashboard.service.js'
import { AiToolRegistry } from '../../dist/ai/ai-tool.registry.js'
import { ShiftAssignmentsService } from '../../dist/shift-assignments/shift-assignments.service.js'
import { PlanningService } from '../../dist/planning/planning.service.js'
import { PayrollRunsService } from '../../dist/payroll-runs/payroll-runs.service.js'
import { BranchesService } from '../../dist/branches/branches.service.js'
import { LocationsService } from '../../dist/locations/locations.service.js'
import { KioskRealtimeService } from '../../dist/kiosks/kiosk-realtime.service.js'
import { KiosksService } from '../../dist/kiosks/kiosks.service.js'
import { EmployeesService } from '../../dist/employees/employees.service.js'
import { EmployeeCompensationService } from '../../dist/employee-compensation/employee-compensation.service.js'
import { SalaryAdvancesService } from '../../dist/salary-advances/salary-advances.service.js'
import { AttendanceService } from '../../dist/attendance/attendance.service.js'
import { MessagingService } from '../../dist/messaging/messaging.service.js'
import { ClientMissionsService } from '../../dist/client-missions/client-missions.service.js'
import { AnomaliesService } from '../../dist/anomalies/anomalies.service.js'
import { SearchService } from '../../dist/search/search.service.js'
import { ShiftSwapsService } from '../../dist/shift-swaps/shift-swaps.service.js'
import { TrustedDevicesService } from '../../dist/trusted-devices/trusted-devices.service.js'
import { AuthService } from '../../dist/auth/auth.service.js'
import { InvitationsService } from '../../dist/auth/invitations.service.js'
import { JwtStrategy } from '../../dist/auth/strategies/jwt.strategy.js'
import { KioskQrPunchService } from '../../dist/attendance/kiosk-qr-punch.service.js'
import { buildKioskQrChallengePayload } from '../../dist/common/utils/kiosk-qr-challenge.util.js'
import { JwtService } from '@nestjs/jwt'
import bcrypt from 'bcrypt'
import { createHash } from 'crypto'
import { PunchClaimsService } from '../../dist/punch-claims/punch-claims.service.js'

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? '')) throw new Error('Base locale uniquement.')

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
const db = app.get(PrismaService)
let failed = 0
function check(name: string, got: unknown, expected: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(expected)
  if (!ok) failed++
  console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` : obtenu ${JSON.stringify(got)}, attendu ${JSON.stringify(expected)}`}`)
}
async function group(name: string, fn: () => Promise<void>) {
  console.log(`\n${name}`)
  try {
    await fn()
  } catch (error) {
    failed++
    console.log(`❌ ${name} : ${error instanceof Error ? error.message.slice(0, 300) : error}`)
  }
}

const uid = () => Math.random().toString(36).slice(2, 10)
const company = await db.company.findFirstOrThrow({ where: { users: { some: { email: 'admin@sotrafer.cg' } } } })
const admin = await db.user.findFirstOrThrow({ where: { email: 'admin@sotrafer.cg' } })
const user = { sub: admin.id, id: admin.id, email: admin.email, role: 'ADMIN', companyId: company.id } as never
const branch = await db.branch.findFirstOrThrow({ where: { companyId: company.id } })
const kiosk = await db.timeGateKiosk.findFirstOrThrow({ where: { companyId: company.id } })
await db.timeGateSystemSettings.update({ where: { companyId: company.id }, data: { timesheetRoundingMinutes: 0, minMinutesBetweenShifts: 0 } })

const clock = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00.000Z`)
const WEEK = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
async function shift(start: string, end: string, breakStart: string | null, breakEnd: string | null, minutes: number) {
  const id = `T-SHIFT-${uid()}`
  return db.shiftType.create({
    data: {
      id, shiftName: id, companyId: company.id, startTime: clock(start), endTime: clock(end), lateGraceMinutes: 5,
      breakWindowStart: breakStart ? clock(breakStart) : null, breakWindowEnd: breakEnd ? clock(breakEnd) : null, breakDurationMinutes: minutes,
      weekDays: { create: WEEK.map((day, idx) => ({ id: `T-WD-${uid()}`, idx, day: day as never, startTime: start, endTime: end })) },
    },
  })
}
async function person(shiftId: string, branchId = branch.id) {
  const id = `T-EMP-${uid()}`
  return db.employee.create({
    data: { id, employeeName: id, firstName: 'Test', lastName: id, companyId: company.id, branchId, defaultShiftId: shiftId, dateOfJoining: new Date('2026-01-01') },
  })
}
/** Heure de Brazzaville (UTC+1). */
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00.000+01:00`)
const punch = (employeeId: string, type: string, when: Date) =>
  db.timeGateAttendanceEvent.create({
    data: { id: `T-EVT-${uid()}`, companyId: company.id, branchId: branch.id, kioskId: kiosk.id, employeeId, type: type as never, status: 'ACCEPTED', occurredAt: when },
  })
async function sheet(employeeId: string, day: string) {
  await app.get(TimesheetsService).recalculate({ from: day, to: day, employeeId } as never, user)
  const row = await db.timeGateTimesheetDay.findFirst({ where: { employeeId, workDate: new Date(`${day}T00:00:00Z`) } })
  return {
    travail: row?.workedMinutes, pause: row?.breakMinutes, retard: row?.lateMinutes, sup: row?.overtimeMinutes,
    signaux: ((row?.anomalyFlags as { flags?: string[] } | null)?.flags ?? []),
  }
}

const D = '2026-12-14' // un lundi
const day = await shift('08:00', '17:00', '12:00', '13:00', 60)
const night = await shift('22:00', '06:00', null, null, 0)

await group('Heures', async () => {
  let e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00')); await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  check('Journée normale : 8 h, pause d’une heure retirée', await sheet(e.id, D), { travail: 480, pause: 60, retard: 0, sup: 0, signaux: [] })

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:04')); await punch(e.id, 'CHECK_OUT', at(D, '17:04'))
  check('4 minutes : dans la tolérance, pas de retard', (await sheet(e.id, D)).retard, 0)

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:25')); await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  check('Arrivée à 8 h 25 : 25 minutes de retard, tolérance non déduite', (await sheet(e.id, D)).retard, 25)

  const tolerant = await db.shiftType.create({ data: { id: `T-SHIFT-${uid()}`, shiftName: 'défaut', companyId: company.id, startTime: clock('08:00'), endTime: clock('17:00') } })
  check('Tolérance par défaut : 15 minutes', tolerant.lateGraceMinutes, 15)
  e = await person(tolerant.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:15')); await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  check('Arrivée à 8 h 15 : à l’heure', (await sheet(e.id, D)).retard, 0)
  e = await person(tolerant.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:16')); await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  check('Arrivée à 8 h 16 : 16 minutes de retard', (await sheet(e.id, D)).retard, 16)

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00')); await punch(e.id, 'CHECK_OUT', at(D, '19:00'))
  const s = await sheet(e.id, D)
  check('Départ à 19 h : 2 h supplémentaires', [s.travail, s.sup], [600, 120])

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00')); await punch(e.id, 'BREAK_START', at(D, '12:00')); await punch(e.id, 'BREAK_END', at(D, '13:30')); await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  check('Pause de 1 h 30 : 7 h 30 travaillées, dépassement signalé', await sheet(e.id, D), { travail: 450, pause: 90, retard: 0, sup: 0, signaux: ['BREAK_OVERRUN'] })

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00'))
  check('Départ oublié : signalé', (await sheet(e.id, D)).signaux, ['UNCLOSED_CHECKIN'])

  e = await person(night.id)
  await punch(e.id, 'CHECK_IN', at(D, '22:10')); await punch(e.id, 'CHECK_OUT', at('2026-12-15', '06:00'))
  const n = await sheet(e.id, D)
  check('Poste de nuit 22 h 10 à 6 h : 7 h 50 et 10 minutes de retard', [n.travail, n.retard], [470, 10])
  check('Le lendemain ne compte rien en double', (await sheet(e.id, '2026-12-15')).travail, 0)
})

await group('Registre exporté', async () => {
  const e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:25')); await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  await sheet(e.id, D)
  await app.get(AttendanceDaysService).recalculate({ from: D, to: D, employeeId: e.id } as never, user)
  const { csv } = await app.get(AttendanceDaysService).exportCsv(
    Object.assign(new ExportAttendanceDaysQueryDto(), { from: D, to: D, employeeId: e.id }) as never,
    user,
  )
  const line = csv.split('\r\n').find((l: string) => l.includes(e.id))?.split(';').map((c: string) => c.replace(/"/g, ''))
  check('Une ligne avec les bons horaires', line && [line[0], line[3], line[4], line[5], line[6], line[7]], ['14/12/2026', 'Présent', '08:25', '17:00', '7h35', '0h25'])
  await app.get(LateRecordsService).syncFromTimesheets({ from: D, to: D } as never, user)
  const late = await db.timeGateLateRecord.findFirst({ where: { employeeId: e.id } })
  check('Le retard arrive dans la liste à justifier', late?.latenessMinutes, 25)
})

await group('Absences', async () => {
  const e = await person(day.id)
  await app.get(AttendanceDaysService).recalculate({ from: D, to: D, employeeId: e.id } as never, user)
  const row = await db.attendance.findFirst({ where: { employeeId: e.id, attendanceDate: new Date(`${D}T00:00:00Z`) } })
  check('Jour prévu sans pointage : absent', row?.status, 'ABSENT')
  await app.get(AbsencesService).syncFromAttendance({ from: D, to: D } as never, user)
  check('L’absence arrive dans la liste à justifier', await db.timeGateAbsenceRecord.count({ where: { employeeId: e.id } }), 1)
})

await group('Congés', async () => {
  const e = await person(day.id)
  const type = await db.leaveType.findFirstOrThrow({ where: { companyId: company.id, isLwp: false, maxDaysPerYear: { gte: 10 } } })
  const balances = app.get(LeaveBalancesService)
  const left = async () => { return (await balances.getBalance(e.id, type.id, 2026)).remaining as number }
  const before = await left()
  const leave = await app.get(LeavesService).create({ employeeId: e.id, leaveTypeId: type.id, startDate: '2026-12-14', endDate: '2026-12-16', status: 'PENDING' } as never, user)
  check('Une demande en attente ne touche pas au solde', (await left()) - before, 0)
  await app.get(LeavesService).update((leave as { id: string }).id, { status: 'APPROVED' } as never, user)
  check('Trois jours approuvés : solde réduit de 3', (await left()) - before, -3)
  const rows = await db.attendance.findMany({ where: { employeeId: e.id }, orderBy: { attendanceDate: 'asc' } })
  check('Les trois jours sont « en congé » au registre', rows.map((r) => r.status), ['ON_LEAVE', 'ON_LEAVE', 'ON_LEAVE'])
})

await group('Alertes', async () => {
  const since = new Date()
  const alerts = (type: string) => db.timeGateNotification.count({ where: { companyId: company.id, type: type as never, createdAt: { gte: since } } })
  await db.timeGateKiosk.update({ where: { id: kiosk.id }, data: { status: 'ONLINE', lastSeenAt: new Date(Date.now() - 20 * 60_000) } })
  await app.get(PunchCronService).markStaleKiosksOffline()
  check('Tablette muette depuis 20 min : hors ligne', (await db.timeGateKiosk.findUnique({ where: { id: kiosk.id } }))?.status, 'OFFLINE')
  // L'envoi se fait en arrière-plan : on lui laisse trois secondes.
  for (let i = 0; i < 30 && (await alerts('KIOSK_OFFLINE')) === 0; i++) await new Promise((r) => setTimeout(r, 100))
  check('… et le responsable est prévenu', (await alerts('KIOSK_OFFLINE')) > 0, true)
  const e = await person(day.id)
  const inDays = (n: number) => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n)) }
  await db.timeGateEmployeeContract.create({ data: { id: `T-CTR-${uid()}`, companyId: company.id, employeeId: e.id, signedAt: new Date('2026-01-01'), expiresAt: inDays(7) } })
  await app.get(EmployeeContractCronService).runDailyHrChecks()
  check('Contrat qui finit dans 7 jours : rappel envoyé', (await alerts('HR_CONTRACT_EXPIRING')) > 0, true)
})

await group('Photos de la borne', async () => {
  const e = await person(day.id)
  const make = (age: number) => db.faceRecognitionLog.create({ data: { id: `T-FRL-${uid()}`, companyId: company.id, kioskId: kiosk.id, employeeId: e.id, photo: 'http://localhost/none.jpg', createdAt: new Date(Date.now() - age * 86_400_000) } as never })
  const old = await make(31), recent = await make(29)
  await app.get(FaceRecognitionLogsService).purgeExpiredPhotos()
  const photo = async (id: string) => (await db.faceRecognitionLog.findUnique({ where: { id } }))?.photo !== null
  check('Effacée après 30 jours, gardée avant', [await photo(old.id), await photo(recent.id)], [false, true])
})

await group('Un fuseau horaire par site', async () => {
  const site = async (timeZone: string | null) => {
    const b = await db.branch.create({ data: { id: `T-BR-${uid()}`, branchName: `Site ${timeZone}`, companyId: company.id, timeZone } })
    return b.id
  }
  const iso = (day: string, hhmm: string, offset: string) => new Date(`${day}T${hhmm}:00.000${offset}`)
  // Même horaire « 8 h – 17 h » partout, chacun à son heure locale.
  const sites: [string, string | null, string][] = [
    ['Dakar', 'Africa/Dakar', '+00:00'], ['Nairobi', 'Africa/Nairobi', '+03:00'],
    ['Montréal', 'America/Toronto', '-05:00'], ['Site sans fuseau : celui de l’entreprise', null, '+01:00'],
  ]
  for (const [name, tz, offset] of sites) {
    const e = await person(day.id, await site(tz))
    await punch(e.id, 'CHECK_IN', iso(D, '08:25', offset)); await punch(e.id, 'BREAK_END', iso(D, '13:00', offset)); await punch(e.id, 'CHECK_OUT', iso(D, '17:00', offset))
    const s = await sheet(e.id, D)
    check(`${name} : 8 h 25 locale → 25 min de retard, 7 h 35`, [s.retard, s.travail, s.signaux], [25, 455, []])
    await app.get(AttendanceDaysService).recalculate({ from: D, to: D, employeeId: e.id } as never, user)
    const { csv } = await app.get(AttendanceDaysService).exportCsv(Object.assign(new ExportAttendanceDaysQueryDto(), { from: D, to: D, employeeId: e.id }) as never, user)
    const line = csv.split('\r\n').find((l: string) => l.includes(e.id))?.split(';').map((c: string) => c.replace(/"/g, ''))
    check(`${name} : registre à l’heure du site`, line && [line[3], line[4], line[5]], ['Présent', '08:25', '17:00'])
  }

  // Le lieu habituel de l'employé l'emporte sur sa branche.
  const loc = await db.timeGateLocation.create({ data: { id: `T-LOC-${uid()}`, companyId: company.id, name: 'Client', type: 'CLIENT_SITE', timeZone: 'Africa/Nairobi' } })
  let e = await person(day.id)
  await db.employee.update({ where: { id: e.id }, data: { homeLocationId: loc.id } })
  await punch(e.id, 'CHECK_IN', iso(D, '08:25', '+03:00')); await punch(e.id, 'CHECK_OUT', iso(D, '17:00', '+03:00'))
  check('Lieu habituel à Nairobi, branche à Brazzaville : heure de Nairobi', (await sheet(e.id, D)).retard, 25)

  // 21 h à Montréal = 2 h le lendemain en UTC : la présence reste au bon jour.
  const evening = await shift('14:00', '22:00', null, null, 0)
  e = await person(evening.id, await site('America/Toronto'))
  await app.get(AttendanceDaysService).markPresentFromCheckin(e.id, iso(D, '21:00', '-05:00'))
  const row = await db.attendance.findFirst({ where: { employeeId: e.id } })
  check('Présence au bon jour à 21 h à Montréal', row?.attendanceDate.toISOString().slice(0, 10), D)

  const schedule = await app.get(PunchWindowService).resolveScheduleForEmployee(e.id, iso('2026-12-13', '21:00', '-05:00'))
  check('Horaire du jour lu à la date locale du site', schedule.isWorkDay, true)

  // Vue Équipe : 2 h 30 à Brazzaville, encore la veille à Montréal.
  const team = await app.get(ManagerService).teamToday(Object.assign(new ManagerTeamTodayQueryDto(), { date: D }), user)
  const member = team.members.find((m: { employeeId: string }) => m.employeeId === e.id)
  check('L’écran Équipe connaît le fuseau de chacun', member?.timeZone, 'America/Toronto')
})

await group('Poste de nuit au registre', async () => {
  const e = await person(night.id)
  await punch(e.id, 'CHECK_IN', at(D, '22:00')); await punch(e.id, 'CHECK_OUT', at('2026-12-15', '06:00'))
  await app.get(AttendanceDaysService).recalculate({ from: D, to: '2026-12-15', employeeId: e.id } as never, user)
  const rows = await db.attendance.findMany({ where: { employeeId: e.id }, orderBy: { attendanceDate: 'asc' } })
  check('Présent la nuit travaillée, absent la suivante', rows.map((r) => r.status), ['PRESENT', 'ABSENT'])
})

await group('Oubli signalé par l’employé', async () => {
  const claims = app.get(PunchClaimsService)
  const claimFor = (employeeId: string, type: string, workDate = D) =>
    db.timeGatePunchClaim.create({ data: { id: `T-CLM-${uid()}`, companyId: company.id, employeeId, workDate: new Date(`${workDate}T00:00:00Z`), type: type as never, reason: 'Oubli' } })
  const refused = async (id: string, body: object) => claims.review(id, body as never, user).then(() => 'accepté', () => 'refusé')
  const read = async (employeeId: string) => {
    const r = await db.timeGateTimesheetDay.findFirst({ where: { employeeId, workDate: new Date(`${D}T00:00:00Z`) } })
    return [r?.workedMinutes, r?.lateMinutes, (r?.anomalyFlags as { flags?: string[] } | null)?.flags ?? []]
  }

  let e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00')); await sheet(e.id, D)
  let claim = await claimFor(e.id, 'MISSED_CHECKOUT')
  check('Le responsable voit la journée à corriger', (await claims.findOne(claim.id, user)).day, { timeZone: 'Africa/Brazzaville', shiftStart: '08:00', shiftEnd: '17:00', checkIn: '08:00', checkOut: null })
  check('Départ oublié : l’heure est obligatoire', await refused(claim.id, { status: 'APPROVED' }), 'refusé')
  check('Un départ avant l’arrivée est refusé', await refused(claim.id, { status: 'APPROVED', punchTime: '07:00' }), 'refusé')
  check('Après un refus, la réclamation reste ouverte', (await db.timeGatePunchClaim.findUnique({ where: { id: claim.id } }))?.status, 'OPEN')
  await claims.review(claim.id, { status: 'APPROVED', punchTime: '17:00' } as never, user)
  check('Départ saisi à 17 h : 8 h comptées, plus rien à corriger', await read(e.id), [480, 0, []])
  check('Toujours juste après un nouveau calcul', (await sheet(e.id, D)).travail, 480)
  const { csv } = await app.get(AttendanceDaysService).exportCsv(Object.assign(new ExportAttendanceDaysQueryDto(), { from: D, to: D, employeeId: e.id }) as never, user)
  check('Le départ apparaît au registre', csv.includes('"08:00";"17:00"'), true)

  e = await person(night.id)
  await punch(e.id, 'CHECK_IN', at(D, '22:00')); await sheet(e.id, D)
  claim = await claimFor(e.id, 'MISSED_CHECKOUT')
  await claims.review(claim.id, { status: 'APPROVED', punchTime: '06:00' } as never, user)
  check('Poste de nuit : 6 h est comprise comme le lendemain matin', await read(e.id), [480, 0, []])

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00')); await punch(e.id, 'CHECK_OUT', at(D, '17:00')); await sheet(e.id, D)
  claim = await claimFor(e.id, 'BREAK_NOT_TAKEN')
  await claims.review(claim.id, { status: 'APPROVED' } as never, user)
  check('Pause non prise : 9 h comptées', (await read(e.id))[0], 540)

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00')); await punch(e.id, 'CHECK_OUT', at(D, '17:00')); await sheet(e.id, D)
  claim = await claimFor(e.id, 'EARLY_DEPARTURE')
  await claims.review(claim.id, { status: 'APPROVED', punchTime: '15:00' } as never, user)
  check('Départ corrigé à 15 h : 6 h comptées', (await read(e.id))[0], 360)
  check('… sans pointage en double', await db.timeGateAttendanceEvent.count({ where: { employeeId: e.id, type: 'CHECK_OUT' } }), 1)

  e = await person(day.id)
  await app.get(AttendanceDaysService).recalculate({ from: D, to: D, employeeId: e.id } as never, user)
  await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  claim = await claimFor(e.id, 'OTHER')
  await claims.review(claim.id, { status: 'APPROVED', punchType: 'CHECK_IN', punchTime: '08:25' } as never, user)
  check('Arrivée oubliée, saisie à 8 h 25 : heures et retard justes', await read(e.id), [455, 25, []])
  check('… et l’absence automatique disparaît', [
    (await db.attendance.findFirst({ where: { employeeId: e.id } }))?.status,
    await db.timeGateAbsenceRecord.count({ where: { employeeId: e.id } }),
  ], ['PRESENT', 0])

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00')); await sheet(e.id, D)
  claim = await claimFor(e.id, 'MISSED_CHECKOUT')
  await claims.review(claim.id, { status: 'REJECTED', reviewNote: 'Non' } as never, user)
  check('Réclamation refusée : rien ne change', (await sheet(e.id, D)).signaux, ['UNCLOSED_CHECKIN'])
})

await group('Recalculer ne défait pas une décision', async () => {
  const late = app.get(LateRecordsService)
  let e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:25')); await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  check('Retard de 25 min avant justification', (await sheet(e.id, D)).retard, 25)
  const record = await db.timeGateLateRecord.findFirstOrThrow({ where: { employeeId: e.id } })
  await late.update(record.id, { justified: true } as never, user)
  check('Retard justifié : toujours 0 après « Recalculer »', (await sheet(e.id, D)).retard, 0)
  await late.update(record.id, { justified: false } as never, user)
  check('Justification retirée : le retard revient', (await sheet(e.id, D)).retard, 25)

  e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:20')); await sheet(e.id, D)
  const row = await db.timeGateTimesheetDay.findFirstOrThrow({ where: { employeeId: e.id } })
  await app.get(TimesheetsService).override(row.id, { workedMinutes: 420, lateMinutes: 0, reason: 'Corrigé' } as never, user)
  check('Retard mis à 0 à la main : retiré de la liste à justifier', await db.timeGateLateRecord.count({ where: { employeeId: e.id } }), 0)
  check('Feuille corrigée à la main : gardée après « Recalculer »', (await sheet(e.id, D)).travail, 420)
  const claim = await db.timeGatePunchClaim.create({ data: { id: `T-CLM-${uid()}`, companyId: company.id, employeeId: e.id, workDate: new Date(`${D}T00:00:00Z`), type: 'MISSED_CHECKOUT', reason: 'Oubli' } })
  await app.get(PunchClaimsService).review(claim.id, { status: 'APPROVED', punchTime: '17:00' } as never, user)
  check('… sauf si une réclamation est approuvée ensuite', (await sheet(e.id, D)).travail, 460)
})

await group('Préparation de la paie', async () => {
  const payroll = app.get(PayrollRunsService)
  const office = await shift('08:00', '17:00', '12:00', '13:00', 60)
  await db.shiftTypeWeekDay.deleteMany({ where: { shiftTypeId: office.id, day: { in: ['SATURDAY', 'SUNDAY'] as never } } })
  const designation = await db.designation.create({ data: { id: `T-DES-${uid()}`, designationName: `Agent ${uid()}`, companyId: company.id } })
  const contract = await db.employmentType.create({ data: { id: `T-ET-${uid()}`, employeeTypeName: `CDI ${uid()}`, companyId: company.id } })
  // 173 330 par mois, soit 1 000 de l'heure.
  await db.compensationGrid.create({ data: { id: `T-GRD-${uid()}`, companyId: company.id, designationId: designation.id, employmentTypeId: contract.id, baseSalary: 173330, effectiveFrom: new Date('2026-01-01') } })
  const holidays = await db.holidayList.create({ data: { id: `T-HL-${uid()}`, holidayListName: `T-${uid()}`, holidays: { create: { id: `T-H-${uid()}`, holidayDate: new Date('2026-11-11') } } } })
  const e = await person(office.id)
  await db.employee.update({ where: { id: e.id }, data: { designationId: designation.id, employmentTypeId: contract.id, holidayListId: holidays.id } })
  const worked: [string, string, string][] = [
    ['2026-09-28', '08:00', '21:00'], ['2026-10-01', '08:00', '21:00'],
    ['2026-11-02', '08:00', '21:00'], ['2026-11-03', '08:00', '20:00'], ['2026-11-04', '08:00', '23:00'],
    ['2026-11-08', '08:00', '13:00'], ['2026-11-11', '08:00', '17:00'],
  ]
  for (const [d, from, to] of worked) { await punch(e.id, 'CHECK_IN', at(d, from)); await punch(e.id, 'CHECK_OUT', at(d, to)) }
  const range = { from: '2026-09-28', to: '2026-11-30', employeeId: e.id } as never
  await app.get(TimesheetsService).recalculate(range, user)
  await app.get(AttendanceDaysService).recalculate(range, user)

  const rules = (data: object) => db.timeGateSystemSettings.update({ where: { companyId: company.id }, data })
  await rules({ overtimeFirstHours: 5, overtimeFirstPercent: 10, overtimeNextPercent: 25, nightPercent: 20, restDayPercent: 50, holidayPercent: 100 })
  const run = async (month: number) => {
    await db.timeGatePayrollRun.deleteMany({ where: { companyId: company.id, year: 2026, month } })
    const { id } = await payroll.create({ year: 2026, month } as never, user)
    return { id, line: (await payroll.findLines(id, user)).find((l) => l.employeeId === e.id)! }
  }
  const nov = await run(11)
  check('Salaire acquis avec le seul horaire habituel : 4 jours sur 21', nov.line.baseSalary, 33015.24)
  // 13 h sup la même semaine : 5 × 1 100 + 8 × 1 250 ; nuit 1 × 200 ; dimanche 5 × 1 500 ; férié 8 × 2 000.
  check('Heures sup par paliers, nuit, repos et férié : 39 200', nov.line.overtimeAmount, 39200)
  const oct = await run(10)
  check('Semaine à cheval sur deux mois : le premier palier ne repart pas à zéro', oct.line.overtimeAmount, 1100 + 3 * 1250)
  check('Le total ne s’appelle plus « net » dans l’export et l’export est un vrai classeur', await (async () => {
    const out = await payroll.exportXlsx(nov.id, user)
    return [out.filename, Buffer.from(out.xlsx, 'base64').subarray(0, 2).toString()]
  })(), ['preparation-paie-2026-11.xlsx', 'PK'])
  await rules({ overtimeFirstHours: null, overtimeFirstPercent: null, overtimeNextPercent: null, nightPercent: null, restDayPercent: null, holidayPercent: null })
  const plain = await run(11)
  check('Sans réglage : payées au taux normal, et signalé', [plain.line.overtimeAmount, (plain.line.explainJson as { missingRates: string[] }).missingRates], [26000, ['overtimeNext', 'night', 'restDay', 'holiday']])
  await db.timeGatePayrollRun.deleteMany({ where: { companyId: company.id, year: 2026, month: { in: [10, 11] } } })
})

await group('Paie : sans solde, départ, avances', async () => {
  const payroll = app.get(PayrollRunsService)
  const office = await shift('08:00', '17:00', '12:00', '13:00', 60)
  await db.shiftTypeWeekDay.deleteMany({ where: { shiftTypeId: office.id, day: { in: ['SATURDAY', 'SUNDAY'] as never } } })
  const designation = await db.designation.create({ data: { id: `T-DES-${uid()}`, designationName: `Agent ${uid()}`, companyId: company.id } })
  const contract = await db.employmentType.create({ data: { id: `T-ET-${uid()}`, employeeTypeName: `CDI ${uid()}`, companyId: company.id } })
  await db.compensationGrid.create({ data: { id: `T-GRD-${uid()}`, companyId: company.id, designationId: designation.id, employmentTypeId: contract.id, baseSalary: 210000, effectiveFrom: new Date('2026-01-01') } })
  // Novembre 2026 : 21 jours prévus, donc 10 000 par jour.
  const hire = async (days: string[]) => {
    const e = await person(office.id)
    await db.employee.update({ where: { id: e.id }, data: { designationId: designation.id, employmentTypeId: contract.id } })
    for (const d of days) await db.attendance.create({ data: { id: `T-ATT-${uid()}`, companyId: company.id, employeeId: e.id, attendanceDate: new Date(d), status: 'PRESENT' } as never })
    return e.id
  }
  const leave = async (employeeId: string, isLwp: boolean) => {
    const type = await db.leaveType.create({ data: { id: `T-LT-${uid()}`, leaveTypeName: `T ${uid()}`, companyId: company.id, isLwp } as never })
    const [fromDate, toDate] = [new Date('2026-11-05'), new Date('2026-11-06')]
    await db.leaveApplication.create({ data: { id: `T-LV-${uid()}`, employeeId, companyId: company.id, leaveTypeId: type.id, fromDate, toDate, status: 'APPROVED' } })
    for (const attendanceDate of [fromDate, toDate]) await db.attendance.create({ data: { id: `T-ATT-${uid()}`, companyId: company.id, employeeId, attendanceDate, status: 'ON_LEAVE' } as never })
  }
  const advance = (employeeId: string, amount: number, paidAt: string) =>
    db.salaryAdvance.create({ data: { id: `T-ADV-${uid()}`, companyId: company.id, employeeId, amount, status: 'DISBURSED', paidAt: new Date(paidAt) } })
  const statusOf = async (id: string) => (await db.salaryAdvance.findUniqueOrThrow({ where: { id } })).status

  const three = ['2026-11-02', '2026-11-03', '2026-11-04']
  const unpaid = await hire(three)
  await leave(unpaid, true)
  const paid = await hire(three)
  await leave(paid, false)
  const gone = await hire(three)
  await db.employee.update({ where: { id: gone }, data: { status: 'LEFT' } })
  const goneBefore = await hire([])
  await db.employee.update({ where: { id: goneBefore }, data: { status: 'LEFT' } })
  const borrower = await hire(three)
  const covered = await advance(borrower, 20000, '2026-11-10T10:00:00Z')
  const tooBig = await advance(borrower, 25000, '2026-11-12T10:00:00Z')
  const lastEvening = await advance(paid, 1000, '2026-11-30T22:30:00Z') // 23 h 30 à Brazzaville
  const later = await advance(paid, 1000, '2026-11-30T23:30:00Z') // déjà le 1er décembre

  const clean = () => db.timeGatePayrollRun.deleteMany({ where: { companyId: company.id, year: 2026, month: 11 } })
  await clean()
  try {
    const { id } = await payroll.create({ year: 2026, month: 11 } as never, user)
    const net = async (employeeId: string) => (await payroll.findLines(id, user)).find((l) => l.employeeId === employeeId)?.netSalary ?? null
    check('Congé sans solde : non payé', await net(unpaid), 30000)
    check('Congé payé : payé ; avance du mois seule retenue', await net(paid), 49000)
    check('Employé parti en cours de mois : ses jours faits sont payés', await net(gone), 30000)
    check('Employé parti avant le mois : absent de la paie', await net(goneBefore), null)
    check('Avance versée le dernier soir retenue, celle du lendemain reportée', [await statusOf(lastEvening.id), await statusOf(later.id)], ['DEDUCTED', 'DISBURSED'])
    check('Avance trop grosse : reportée, pas de total négatif', [await net(borrower), await statusOf(covered.id), await statusOf(tooBig.id)], [10000, 'DEDUCTED', 'DISBURSED'])
    await payroll.regenerate(id, user)
    check('Recalculer ne retient pas l’avance deux fois', await net(borrower), 10000)

    const item = await db.payrollVariableItem.create({ data: { id: `T-PVI-${uid()}`, companyId: company.id, employeeId: gone, payrollRunId: id, label: 'Casse', kind: 'DEDUCTION', amount: 40000 } as never })
    const lock = () => payroll.lock(id, user).then((run) => run.status, (error: Error) => error.message.startsWith('Total négatif') ? 'refusé' : error.message)
    check('Total négatif : verrouillage refusé, brouillon intact', [await lock(), (await payroll.findOne(id, user)).status], ['refusé', 'DRAFT'])
    await db.payrollVariableItem.delete({ where: { id: item.id } })
    check('Retenue enlevée : la paie se verrouille', await lock(), 'LOCKED')
  } finally {
    await clean()
  }
})

await group('Liste de démarrage', async () => {
  const fresh = await db.company.create({ data: { id: `T-CO-${uid()}`, name: `Nouveau ${uid()}`, abbr: uid().slice(0, 6).toUpperCase() } as never })
  const boss = { ...(user as object), companyId: fresh.id } as never
  const progress = async () => (await app.get(DashboardService).home(boss)).setup
  check('Nouvelle entreprise : rien n’est fait', Object.values((await progress()) ?? {}).some(Boolean), false)
  const site = await db.branch.create({ data: { id: `T-BR-${uid()}`, branchName: `T-${uid()}`, companyId: fresh.id } as never })
  await db.employee.create({ data: { id: `T-EMP-${uid()}`, employeeName: 'Neuf', companyId: fresh.id, branchId: site.id } as never })
  check('Site et employé cochés, horaire de chacun encore à faire', [(await progress())?.site, (await progress())?.employees, (await progress())?.scheduled], [true, true, false])
  check('Entreprise qui pointe déjà : plus de liste', (await app.get(DashboardService).home(user)).setup, null)
})

await group('Planning', async () => {
  const usual = await person(day.id)
  const row = async () => (await app.get(PlanningService).getCalendar({ from: D, to: D } as never, user)).days[0].assignments.find((a) => a.employee?.id === usual.id)
  check('Un employé qui n’a que son horaire habituel apparaît', [(await row())?.isDefault, (await row())?.shiftType.id], [true, day.id])
  await db.shiftAssignment.create({ data: { id: `T-SA-${uid()}`, companyId: company.id, employeeId: usual.id, shiftTypeId: night.id, startDate: new Date(`${D}T00:00:00Z`), endDate: new Date(`${D}T00:00:00Z`) } })
  check('Un changement d’un jour remplace l’horaire habituel, au planning comme au pointage', [(await row())?.shiftType.id, (await app.get(PunchWindowService).resolveScheduleForEmployee(usual.id, at(D, '12:00'))).shiftTypeId], [night.id, night.id])
})

await group('Congé et jours de repos', async () => {
  const office = await shift('08:00', '17:00', '12:00', '13:00', 60)
  await db.shiftTypeWeekDay.deleteMany({ where: { shiftTypeId: office.id, day: 'SUNDAY' } })
  const [e, free] = [await person(office.id), await person(office.id)]
  const type = await db.leaveType.findFirstOrThrow({ where: { companyId: company.id } })
  await db.leaveApplication.create({ data: { id: `T-LV-${uid()}`, employeeId: e.id, companyId: company.id, leaveTypeId: type.id, fromDate: new Date('2026-12-07'), toDate: new Date('2026-12-13'), status: 'APPROVED' } })
  const days = (await app.get(PlanningService).getCalendar({ from: '2026-12-07', to: '2026-12-13' } as never, user)).days
  const worked = days.map((d) => d.leaves.find((l) => l.employee?.id === e.id)?.isWorkDay)
  const planned = days.map((d) => d.assignments.some((a) => a.employee?.id === free.id) && !d.holidayEmployeeIds.includes(free.id))
  check('Jours de congé = jours où la personne aurait travaillé', worked, planned)
  check('Le lundi compte, le dimanche non', [worked[0], worked[6]], [true, false])
})

await group('Affectations : un seul horaire par jour', async () => {
  const service = app.get(ShiftAssignmentsService)
  const e = await person(day.id)
  const add = (shiftTypeId: string, startDate?: string, endDate?: string, replaceOverlaps?: boolean) =>
    service.create({ employeeId: e.id, shiftTypeId, startDate, endDate, replaceOverlaps }, user)
  const refused = (run: Promise<unknown>) => run.then(() => 'accepté', (error) => error.status)
  const rows = async () =>
    (await db.shiftAssignment.findMany({ where: { employeeId: e.id }, orderBy: [{ startDate: 'asc' }, { endDate: 'asc' }] }))
      .map((r) => [r.shiftTypeId === day.id ? 'jour' : 'nuit', r.startDate?.toISOString().slice(5, 10) ?? null, r.endDate?.toISOString().slice(5, 10) ?? null])
  const on = async (date: string) => (await app.get(PunchWindowService).resolveScheduleForEmployee(e.id, at(date, '12:00'))).shiftTypeId

  const range = await add(day.id, '2026-12-01', '2026-12-20')
  check('Mêmes dates : refusé', await refused(add(night.id, '2026-12-01', '2026-12-20')), 409)
  check('Dates qui se chevauchent : refusé', await refused(add(night.id, '2026-12-15', '2026-12-31')), 409)
  await add(night.id, D, D)
  check('Exception d’un jour : acceptée et appliquée', [await on(D), await on('2026-12-15')], [night.id, day.id])
  check('Deuxième exception le même jour : refusée', await refused(add(day.id, D, D)), 409)
  check('Modifier les dates vers un chevauchement : refusé', await refused(add(night.id, '2026-12-21', '2026-12-31').then((r) => service.update(r.id, { startDate: '2026-12-18' }, user))), 409)
  check('Changer seulement l’horaire : accepté', (await service.update(range.id, { shiftTypeId: day.id }, user)).id, range.id)

  await add(day.id, D, D, true)
  check('Planning, même jour : remplacé, pas ajouté', (await rows()).filter((r) => r[1] === '12-14'), [['jour', '12-14', '12-14']])
  await add(night.id, '2026-12-18', '2026-12-22', true)
  check('Planning, plusieurs jours : les voisines sont raccourcies', await rows(), [
    ['jour', '12-01', '12-17'], ['jour', '12-14', '12-14'], ['nuit', '12-18', '12-22'], ['nuit', '12-23', '12-31'],
  ])
  const both = await Promise.all([refused(add(day.id, '2027-01-04', '2027-01-04')), refused(add(night.id, '2027-01-04', '2027-01-04'))])
  check('Deux créations en même temps : une seule passe', both.filter((r) => r === 409).length, 1)

  await db.shiftAssignment.create({ data: { id: `T-SA-${uid()}`, companyId: company.id, employeeId: e.id, shiftTypeId: night.id, startDate: new Date('2026-12-01'), endDate: new Date('2026-12-17') } })
  const list = await service.findAll({ employeeId: e.id, limit: 100, resolvedBranchId: () => undefined } as never, user)
  check('Ancien doublon : les deux lignes sont signalées', list.data.filter((r) => r.conflictsWith.length).length, 2)
})

await group('Assistant IA : outils', async () => {
  const tools = app.get(AiToolRegistry)
  const mark = uid()
  const e = await person(day.id)
  await db.employee.update({ where: { id: e.id }, data: { firstName: 'Grâce', lastName: `Zola${mark}` } })
  const ask = async (tool: string, args: object, who = user) => (await tools.execute(tool, args as never, who)) as { data: any; actions?: any[] }
  await punch(e.id, 'CHECK_IN', at(D, '08:40')); await punch(e.id, 'CHECK_OUT', at(D, '17:00')); await sheet(e.id, D)
  const hours = (await ask('get_employee_hours', { employeeName: `zola${mark} grace`, from: D, to: D })).data
  check('Heures d’une personne, nom sans accent et à l’envers', [hours.worked, hours.late, hours.daysWorked], ['7 h 20', '40 min', 1])
  check('Un prénom partagé fait demander laquelle', (await ask('get_employee_hours', { employeeName: 'Test' })).data.candidates.length > 1, true)

  const year = new Date().getFullYear() // l'assistant donne le solde de l'année en cours
  const type = await db.leaveType.create({ data: { id: `T-LT-${uid()}`, leaveTypeName: `Annuel ${mark}`, companyId: company.id, maxDaysPerYear: 12 } })
  const leave = await db.leaveApplication.create({ data: { id: `T-LV-${uid()}`, employeeId: e.id, companyId: company.id, leaveTypeId: type.id, fromDate: new Date(`${year}-12-21`), toDate: new Date(`${year}-12-23`), status: 'OPEN' } })
  const prepared = await ask('prepare_leave_decision', { employeeName: `Zola${mark}`, decision: 'APPROVED' })
  check('Préparer n’accepte rien', [(await db.leaveApplication.findUnique({ where: { id: leave.id } }))?.status, prepared.actions?.[0].leaveId, prepared.actions?.[0].detail], ['OPEN', leave.id, `Annuel ${mark}, du 21/12/${year} au 23/12/${year} (3 jours). Solde avant décision : 12 jours.`])
  await app.get(LeavesService).update(leave.id, { status: 'APPROVED' } as never, user)
  const balance = (await ask('get_leave_balance', { employeeName: `Zola${mark}` })).data.balances.find((b: any) => b.type === `Annuel ${mark}`)
  check('Solde après acceptation', [balance.usedDays, balance.remainingDays], [3, 9])

  await db.timeGateEmployeeContract.create({ data: { id: `T-CT-${uid()}`, companyId: company.id, employeeId: e.id, signedAt: new Date('2026-01-01'), expiresAt: new Date(Date.now() + 20 * 86_400_000) } })
  check('Contrat qui se termine bientôt', (await ask('get_contracts', { days: 30 })).data.endingSoon.some((c: any) => c.employee === `Grâce Zola${mark}`), true)
  const manager = { ...(user as object), role: 'MANAGER' } as never
  const refused = await Promise.all(['get_contracts', 'prepare_leave_decision'].map((t) => ask(t, { decision: 'APPROVED' }, manager).then(() => 'oui', () => 'non')))
  check('Contrats et décisions de congé : pas pour un responsable', refused, ['non', 'non'])
  check('Absences et demandes répondent', [typeof (await ask('get_absences', {})).data.total, typeof (await ask('get_leave_requests', {})).data.total], ['number', 'number'])
})

await group('Décompte des congés : jours travaillés ou calendaires', async () => {
  const office = await shift('08:00', '17:00', '12:00', '13:00', 60)
  await db.shiftTypeWeekDay.deleteMany({ where: { shiftTypeId: office.id, day: 'SUNDAY' } })
  const [e, dto] = [await person(office.id), { name: `Décompte ${uid()}`, maxDaysPerYear: 30 }]
  const [types, leaves, balances] = [app.get(LeaveTypesService), app.get(LeavesService), app.get(LeaveBalancesService)]
  const fresh = await types.create(dto as never, company.id)
  check('Un nouveau type compte les jours travaillés', fresh.countMode, 'WORKING_DAYS')
  // Comme un type d'avant le réglage : calendaire, congé accepté sans décompte figé.
  await db.leaveType.update({ where: { id: fresh.id }, data: { countMode: 'CALENDAR_DAYS' } })
  const year = new Date().getUTCFullYear()
  const first = new Date(Date.UTC(year, 5, 1))
  first.setUTCDate(first.getUTCDate() + ((8 - first.getUTCDay()) % 7)) // un lundi
  const on = (n: number) => new Date(first.getTime() + n * 86_400_000)
  const key = (n: number) => on(n).toISOString().slice(0, 10)
  await db.leaveApplication.create({ data: { id: `T-LV-${uid()}`, employeeId: e.id, companyId: company.id, leaveTypeId: fresh.id, fromDate: on(0), toDate: on(6), status: 'APPROVED' } })
  const used = async () => (await balances.getBalance(e.id, fresh.id, year)).used
  check('Une semaine en jours calendaires : 7 jours, comme avant', await used(), 7)

  const preview = await types.previewCountMode(fresh.id, 'WORKING_DAYS', user)
  check('L’aperçu annonce 1 jour rendu à 1 employé, sans rien changer', [preview.gaining, preview.daysReturned, preview.losing, await used()], [1, 1, 0, 7])
  await types.update(fresh.id, { countMode: 'WORKING_DAYS' } as never, user)
  check('Après le passage : 6 jours', await used(), 6)

  const next = await leaves.create({ employeeId: e.id, leaveTypeId: fresh.id, startDate: key(14), endDate: key(27), status: 'PENDING' } as never, user)
  check('La fiche annonce ce qui sera retiré', (await leaves.findOne(next.id, user)).deduction, { days: 12, countMode: 'WORKING_DAYS' })
  await leaves.decide(next.id, 'APPROVED', user)
  check('Deux semaines acceptées : 12 jours de plus', await used(), 18)
  await db.shiftTypeWeekDay.deleteMany({ where: { shiftTypeId: office.id, day: 'SATURDAY' } })
  await leaves.update(next.id, { reason: 'Précision' } as never, user)
  check('Un horaire modifié ensuite ne change pas le solde', await used(), 18)
  await leaves.update(next.id, { status: 'REJECTED' } as never, user)
  check('Un congé annulé rend ses jours', await used(), 6)

  const register = async () => (await db.attendance.findMany({ where: { employeeId: e.id, attendanceDate: { gte: on(0), lte: on(6) } }, orderBy: { attendanceDate: 'asc' } })).map((r) => r.status)
  await db.attendance.create({ data: { id: `T-ATT-${uid()}`, employeeId: e.id, employeeName: 'Test', companyId: company.id, attendanceDate: on(6), status: 'ON_LEAVE' } })
  await app.get(AttendanceDaysService).syncEmployeeLeaveDays(e.id, on(0), on(6), company.id)
  check('Registre : en congé les jours prévus, rien les jours de repos', await register(), Array(5).fill('ON_LEAVE'))
  await types.update(fresh.id, { countMode: 'CALENDAR_DAYS' } as never, user)
  check('Retour aux jours calendaires', await used(), 7)
})

await group('Demandes de congé sans réponse', async () => {
  const e = await person(day.id)
  const type = await db.leaveType.findFirstOrThrow({ where: { companyId: company.id } })
  const add = (days: [number, number], created: number) => {
    const on = (n: number) => new Date(new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10))
    return db.leaveApplication.create({ data: { id: `T-LV-${uid()}`, employeeId: e.id, companyId: company.id, leaveTypeId: type.id, fromDate: on(days[0]), toDate: on(days[1]), status: 'OPEN', createdAt: new Date(Date.now() + created * 86_400_000) } })
  }
  const past = await add([-40, -35], -60)
  const late = await add([-5, -4], -1)
  const current = await add([-1, 1], -10)
  const next = await add([10, 12], -1)
  const leaves = app.get(LeavesService)
  const names = new Map([[past.id, 'passée'], [late.id, 'après coup'], [current.id, 'en cours'], [next.id, 'à venir']])
  const listed = async (status?: string) => (await leaves.findAll({ employeeId: e.id, limit: 50, status } as never, company.id)).data
  check('En attente : ni la période passée, ni rien de perdu', (await listed('PENDING')).map((l) => names.get(l.id)).sort(), ['après coup', 'en cours', 'à venir'].sort())
  check('La demande passée reste visible, marquée expirée', (await listed()).filter((l) => l.expired).map((l) => names.get(l.id)), ['passée'])
  const inbox = await app.get(ManagerService).inbox({ type: 'LEAVE', limit: 100, resolvedBranchId: () => undefined } as never, user)
  check('À traiter : départ le plus proche d’abord, sans la passée', inbox.items.map((i) => names.get(i.id)).filter(Boolean), ['après coup', 'en cours', 'à venir'])
  check('Les expirées sont comptées à part', inbox.counts.expiredLeaves >= 1 && inbox.counts.leaves === inbox.meta.total, true)
  await leaves.decide(past.id, 'APPROVED', user)
  check('Une demande expirée peut encore être régularisée', (await db.leaveApplication.findUnique({ where: { id: past.id } }))?.status, 'APPROVED')
})

await group('Calcul automatique, sans « Recalculer »', async () => {
  const auto = app.get(TimesheetAutoCalcService)
  const late = (id: string) => db.timeGateLateRecord.findFirst({ where: { employeeId: id } }).then((r) => r?.latenessMinutes ?? null)
  const row = (id: string) => db.timeGateTimesheetDay.findFirst({ where: { employeeId: id, workDate: new Date(`${D}T00:00:00Z`) } })
  const e = await person(day.id)
  const arrival = await punch(e.id, 'CHECK_IN', at(D, '08:40'))
  await punch(e.id, 'CHECK_OUT', at(D, '17:00'))
  await auto.refreshAfterPunches()
  check('Heures et retard calculés après un passage', [(await row(e.id))?.workedMinutes, await late(e.id)], [440, 40])

  await db.attendance.create({ data: { id: `T-ATT-${uid()}`, employeeId: e.id, employeeName: e.id, companyId: company.id, attendanceDate: new Date(`${D}T00:00:00Z`), status: 'PRESENT' } })
  const list = await app.get(AttendanceDaysService).findAll(Object.assign(new FindAttendanceDaysQueryDto(), { employeeId: e.id }), user)
  const shown = list.data[0]
  check('Le registre montre arrivée, départ, heures et retard', [shown.arrival, shown.departure, shown.workedMinutes, shown.lateMinutes], ['08:40', '17:00', 440, 40])

  await db.timeGateAttendanceEvent.update({ where: { id: arrival.id }, data: { occurredAt: at(D, '08:00') } })
  await auto.refreshAfterPunches()
  check('Arrivée corrigée : le retard disparaît de la liste', await late(e.id), null)

  const f = await person(day.id)
  await punch(f.id, 'CHECK_IN', at(D, '08:00'))
  await db.timeGateTimesheetDay.create({ data: { id: `T-TSD-${uid()}`, companyId: company.id, employeeId: f.id, workDate: new Date(`${D}T00:00:00Z`), workedMinutes: 480, breakMinutes: 60, status: 'REVIEW_REQUIRED', anomalyFlags: ['UNCLOSED_CHECKIN', 'CHECKOUT_INFERRED'] } })
  await auto.refreshAfterPunches()
  check('Départ oublié : la durée estimée et la demande de validation restent', [(await row(f.id))?.workedMinutes, (await row(f.id))?.status], [480, 'REVIEW_REQUIRED'])
  await punch(f.id, 'CHECK_OUT', at(D, '16:00'))
  await auto.refreshAfterPunches()
  check('Le vrai départ remplace l’estimation', (await row(f.id))?.workedMinutes, 420)

  const g = await person(day.id)
  await db.employee.update({ where: { id: g.id }, data: { createdAt: new Date('2026-01-01') } })
  await punch(g.id, 'CHECK_IN', at(D, '08:00'))
  await punch(g.id, 'CHECK_OUT', at(D, '17:00'))
  await auto.closeFinishedDays(at('2026-12-15', '02:00'))
  check('Journée finie sans calcul : rattrapée', (await row(g.id))?.status, 'CLOSED')
})

await group('Passages à la borne', async () => {
  const auth = app.get(AuthService) as any
  const qr = app.get(KioskQrPunchService)
  await db.timeGateSystemSettings.update({ where: { companyId: company.id }, data: { offlineSyncMaxAgeMinutes: 7 * 24 * 60, allowOfflineSync: true } })
  const token = app.get(JwtService).sign({ typ: 'mobile_device', kioskId: kiosk.id, branchId: branch.id })
  const secret = 'secret-de-test'
  await db.timeGateKiosk.update({ where: { id: kiosk.id }, data: { deviceToken: createHash('sha256').update(token).digest('hex'), nfcEnabled: true, qrEnabled: true, isActive: true, qrChallengeSecret: secret, branchId: branch.id } })
  const Y = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
  const badge = async (id: string) => {
    const badgeUid = `AB${uid().toUpperCase().replace(/[^A-Z0-9]/g, '0')}`
    await db.employee.update({ where: { id }, data: { nfcBadgeUid: badgeUid } })
    return (when: Date, key = uid()) => auth.verifyMobileNfc(token, { badgeUid }, { offlineSync: true, capturedAt: when, idempotencyKey: key })
  }
  const events = async (employeeId: string) =>
    (await db.timeGateAttendanceEvent.findMany({ where: { employeeId }, orderBy: { occurredAt: 'asc' } })).map((x) => `${x.type}:${x.status}`)

  let e = await person(day.id)
  let tap = await badge(e.id)
  await tap(at(Y, '12:10'))
  await tap(at(Y, '17:05'))
  check('Arrivée très en retard, encore à valider : le départ du soir est bien enregistré', (await events(e.id)).filter((x) => !x.startsWith('BREAK')), ['CHECK_IN:REVIEW_REQUIRED', 'CHECK_OUT:ACCEPTED'])

  e = await person(day.id); tap = await badge(e.id)
  await Promise.all([tap(at(Y, '08:00'), 'meme-cle'), tap(at(Y, '08:00'), 'meme-cle')])
  check('Même passage envoyé deux fois en même temps : compté une fois', await events(e.id), ['CHECK_IN:ACCEPTED'])
  const refusedTap = await tap(at(Y, '15:00')).then(() => tap(at(Y, '15:10')))
  check('Rien d’enregistré : la borne le sait', refusedTap.recorded, false)

  const ahead = await tap(new Date(Date.now() + 20_000)).then(() => 'accepté', (x: Error) => x.message)
  check('Horloge de la tablette en avance de 20 s : passage accepté', ahead, 'accepté')

  const scanner = async (employeeId: string) => {
    const u = await db.user.create({ data: { id: `T-USR-${uid()}`, email: `${uid()}@test.cg`, firstName: 'T', timeGateRole: 'EMPLOYEE', companyId: company.id } as never })
    await db.employee.update({ where: { id: employeeId }, data: { userId: u.id } })
    return { sub: u.id, role: 'EMPLOYEE', companyId: company.id, employeeId } as never
  }
  const allDay = await shift('00:00', '23:59', null, null, 0)
  await db.shiftType.update({ where: { id: allDay.id }, data: { checkInWindowStart: clock('00:00'), checkInWindowEnd: clock('23:59') } })
  e = await person(allDay.id)
  const who = await scanner(e.id)
  const code = buildKioskQrChallengePayload(kiosk.id, secret)
  await qr.scan(who, code.payload)
  const again = await qr.sync(who, [{ clientId: uid(), payload: code.payload, scannedAt: new Date().toISOString() }])
  check('QR déjà compté mais réponse perdue : l’app reçoit une confirmation', again.results[0]!.ok, true)
  const old = buildKioskQrChallengePayload(kiosk.id, secret, new Date(Date.now() - 600_000))
  check('QR périmé : refus simple, sans déconnecter l’employé', await qr.scan(who, old.payload).then(() => 200, (x: any) => x.getStatus()), 400)

  const realDb = auth.prisma
  auth.prisma = { timeGateKiosk: { findUnique: async () => { throw new Error('base injoignable') } } }
  const outage = await auth.heartbeatMobile(token).then(() => 200, (x: any) => (x.getStatus ? x.getStatus() : 500))
  auth.prisma = realDb
  check('Base coupée un instant : la borne ne perd pas sa configuration', outage, 500)

  const real = auth.face
  auth.face = { embedFromBuffer: async () => [0, 0, 1], cosineSimilarity: () => 0.1 }
  await db.employee.update({ where: { id: e.id }, data: { faceEmbedding: [1, 0, 0] } })
  await db.timeGateNotification.deleteMany({ where: { companyId: company.id, type: 'VERIFY_FAILURE_SPIKE' } })
  await db.timeGatePunchAttemptLog.deleteMany({ where: { companyId: company.id } })
  for (let i = 0; i < 5; i++) await auth.verifyMobilePhoto(token, { buffer: Buffer.from('x'), mimetype: 'image/jpeg' }, {})
  await app.get(PunchCronService).sendVerifyFailureSpikeAlerts()
  const alerts = () => db.timeGateNotification.count({ where: { companyId: company.id, type: 'VERIFY_FAILURE_SPIKE', userId: admin.id } })
  check('Cinq visages non reconnus en une heure : alerte', await alerts(), 1)
  await auth.verifyMobilePhoto(token, { buffer: Buffer.from('x'), mimetype: 'image/jpeg' }, { offlineSync: true, capturedAt: at(Y, '08:01') })
  check('Photo hors ligne non reconnue : le responsable est prévenu', await alerts(), 2)
  auth.face = real
})

await group('Suivi automatique', async () => {
  const cron = app.get(PunchCronService)
  const row = (id: string, key = D) => db.timeGateTimesheetDay.findFirst({ where: { employeeId: id, workDate: new Date(`${key}T00:00:00Z`) } })
  const e = await person(day.id)
  await punch(e.id, 'CHECK_IN', at(D, '08:00'))
  await cron.processUnclosedCheckIns(at('2026-12-15', '03:10'))
  check('Serveur arrêté à minuit : le départ oublié est quand même signalé', (await row(e.id))?.status, 'REVIEW_REQUIRED')
  await app.get(TimesheetsService).override((await row(e.id))!.id, { workedMinutes: 400, lateMinutes: 0, reason: 'Vu avec le chef' } as never, user)
  await cron.processUnclosedCheckIns(at('2026-12-15', '04:10'))
  check('Journée corrigée par le responsable : pas rouverte une heure après', [(await row(e.id))?.workedMinutes, (await row(e.id))?.status], [400, 'CLOSED'])
  await sheet(e.id, D)
  check('… ni par un recalcul du mois', [(await row(e.id))?.workedMinutes, (await row(e.id))?.status], [400, 'CLOSED'])

  const f = await person(day.id)
  await punch(f.id, 'CHECK_IN', at(D, '08:00'))
  await db.timeGateAttendanceEvent.update({ where: { id: (await punch(f.id, 'CHECK_OUT', at(D, '17:00'))).id }, data: { status: 'REVIEW_REQUIRED' } })
  await cron.processUnclosedCheckIns(at('2026-12-15', '00:10'))
  check('Départ à valider : pas annoncé comme oublié', ((await row(f.id))?.anomalyFlags as unknown[] | null)?.length ?? 0, 0)

  const g = await person(day.id)
  await cron.processMissedCheckIns(at(D, '13:00'))
  const absence = () => db.timeGateAbsenceRecord.findFirst({ where: { employeeId: g.id } })
  await db.timeGateAbsenceRecord.update({ where: { id: (await absence())!.id }, data: { justified: true, reason: 'Hôpital' } })
  await cron.processMissedCheckIns(at(D, '14:00'))
  check('Motif d’absence saisi : gardé à l’heure suivante', (await absence())?.reason, 'Hôpital')
})

await group('Connexion', async () => {
  const auth = app.get(AuthService) as any
  const password = 'Motdepasse1!'
  const e = await person(day.id)
  const u = await db.user.create({ data: { id: `T-USR-${uid()}`, email: `${uid()}@test.cg`, firstName: 'T', timeGateRole: 'EMPLOYEE', companyId: company.id, passwordHash: await bcrypt.hash(password, 4) } as never })
  await db.employee.update({ where: { id: e.id }, data: { userId: u.id } })
  const login = await auth.employeeLogin({ email: u.email, password, deviceInstallId: 'appareil-test', platform: 'ANDROID' })
  const claims = app.get(JwtService).decode(login.access_token) as { iat: number; exp: number }
  check('Employé : connecté 30 jours, pas 8 heures', Math.round((claims.exp - claims.iat) / 86400), 30)
  const strategy = app.get(JwtStrategy)
  const alive = (t: string) => strategy.validate(app.get(JwtService).decode(t) as never).then(() => true, () => false)
  check('Session valable', await alive(login.access_token), true)
  const me = { sub: u.id, kind: 'user', role: 'EMPLOYEE', companyId: company.id, employeeId: e.id, deviceInstallId: 'appareil-test' } as never
  check('Mot de passe actuel faux : refus sans déconnexion', await auth.changePassword(me, { currentPassword: 'faux-mot', newPassword: 'Nouveau123!' }).then(() => 200, (x: any) => x.getStatus()), 400)
  const changed = await auth.changePassword(me, { currentPassword: password, newPassword: 'Nouveau123!' })
  check('Mot de passe changé : les autres sessions tombent, celle-ci continue', [await alive(login.access_token), await alive(changed.access_token)], [false, true])

  const first = await auth.issueAuthTokens({ id: admin.id, email: admin.email, role: 'ADMIN', companyId: company.id, kind: 'user' })
  const status = (raw: string) => auth.refresh({ refresh_token: raw }).then((r: any) => r.refresh_token as string, () => null)
  const second = await status(first.refresh_token)
  const twin = await status(first.refresh_token)
  check('Deux onglets renouvellent la session en même temps : personne n’est déconnecté', [Boolean(second), Boolean(twin)], [true, true])
  const third = await status(twin!)
  await db.timeGateRefreshToken.updateMany({ where: { subjectId: admin.id, revokedAt: { not: null } }, data: { revokedAt: new Date(Date.now() - 3600_000) } })
  check('Ancien jeton rejoué plus tard : refusé, et les sessions sont coupées', [Boolean(third), await status(first.refresh_token), await status(second!)], [true, null, null])
  const lost = await auth.issueAuthTokens({ id: admin.id, email: admin.email, role: 'ADMIN', companyId: company.id, kind: 'user' })
  await status(lost.refresh_token)
  await db.timeGateRefreshToken.updateMany({ where: { subjectId: admin.id, revokedAt: { not: null } }, data: { revokedAt: new Date(Date.now() - 3600_000) } })
  check('Réponse perdue au renouvellement : la session continue', Boolean(await status(lost.refresh_token)), true)
})

await group('Invitations au tableau de bord', async () => {
  const invitations = app.get(InvitationsService) as any
  const auth = app.get(AuthService) as any
  const code = (p: Promise<unknown>) => p.then(() => 200, (x: any) => x.getStatus())
  const mails: any[] = []
  const realMail = invitations.mail
  invitations.mail = { sendInvitation: async (m: any) => { mails.push(m); return true } }
  process.env.DASHBOARD_URL = 'https://exemple.test'
  const boss = { sub: admin.id, kind: 'user', role: 'ADMIN', companyId: company.id } as never
  const email = `${uid()}@invite.cg`.toLowerCase()
  const password = 'Motdepasse1!'

  const first = await invitations.invite(boss, { email: ` ${email.toUpperCase()} `, role: 'ADMIN' })
  check('E-mail envoyé à la bonne adresse, avec le lien', [first.emailed, mails[0].to, mails[0].url], [true, email, `https://exemple.test/invitation#${first.token}`])
  check('Aucun compte tant que l’invitation n’est pas acceptée', await db.user.count({ where: { email } }), 0)
  check('Le lien n’est pas gardé en clair', JSON.stringify(await db.timeGateUserInvitation.findMany()).includes(first.token), false)
  check('Déjà invité : refus', await code(invitations.invite(boss, { email, role: 'ADMIN' })), 409)
  check('Renvoi trop rapide : refus', await code(invitations.resend(boss, first.id)), 429)
  check('Une autre entreprise ne peut ni renvoyer ni annuler', await Promise.all(['resend', 'cancel'].map((m) => code(invitations[m]({ ...(boss as object), companyId: 'AUTRE' }, first.id)))), [404, 404])

  await db.timeGateUserInvitation.update({ where: { id: first.id }, data: { sentAt: new Date(Date.now() - 120_000) } })
  const second = await invitations.resend(boss, first.id)
  check('Invitation renvoyée : l’ancien lien ne marche plus', [await code(invitations.lookup(first.token)), (await invitations.lookup(second.token)).email], [400, email])
  check('Le lien d’invitation ne change pas un mot de passe', await code(auth.resetPassword({ resetToken: second.token, newPassword: password })), 400)
  const twice = await Promise.all([1, 2].map(() => code(invitations.accept({ token: second.token, password, firstName: 'Awa' }))))
  check('Lien ouvert deux fois au même instant : un seul compte', [twice.sort(), await db.user.count({ where: { email } })], [[200, 400], 1])
  check('Connexion avec le mot de passe choisi', Boolean((await auth.companyLogin({ email, password })).access_token), true)
  check('Compte existant : pas de nouvelle invitation', await code(invitations.invite(boss, { email, role: 'MANAGER' })), 409)

  const late = await invitations.invite(boss, { email: `x${email}`, role: 'MANAGER' })
  await db.timeGateUserInvitation.update({ where: { id: late.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
  check('Invitation expirée : lien refusé, affichée comme expirée', [await code(invitations.accept({ token: late.token, password })), (await invitations.list(boss))[0].expired], [400, true])
  await invitations.cancel(boss, late.id)
  check('Invitation annulée : disparue', (await invitations.list(boss)).length, 0)

  invitations.capabilities = { assertCapability: async () => undefined }
  const site = await db.timeGateLocation.findFirstOrThrow({ where: { companyId: company.id } })
  const chef = await invitations.invite(boss, { email: `y${email}`, role: 'MANAGER', locationIds: [site.id] })
  await invitations.accept({ token: chef.token, password })
  const made = await db.user.findFirstOrThrow({ where: { email: `y${email}` }, include: { managedLocations: true } })
  check('Responsable : son rôle et ses sites sont en place', [made.timeGateRole, made.managedLocations.map((l) => l.locationId)], ['MANAGER', [site.id]])
  check('Site d’une autre entreprise : refus', await code(invitations.invite(boss, { email: `z${email}`, role: 'MANAGER', locationIds: ['AUTRE'] })), 400)
  invitations.mail = realMail
})

await group('Retrait d’accès', async () => {
  const auth = app.get(AuthService) as any
  const strategy = app.get(JwtStrategy)
  const code = (p: Promise<unknown>) => p.then(() => 200, (x: any) => x.getStatus())
  const password = 'Motdepasse1!'
  const make = async (role: string, domain: string) => {
    const u = await db.user.create({ data: { id: `T-USR-${uid()}`, email: `${uid()}@${domain}.cg`.toLowerCase(), timeGateRole: role, companyId: company.id, passwordHash: await bcrypt.hash(password, 4) } as never })
    return { ...u, actor: { sub: u.id, kind: 'user', role, companyId: company.id } }
  }
  const [boss, second, chef, worker] = [await make('ADMIN', 'a'), await make('ADMIN', 'b'), await make('MANAGER', 'c'), await make('EMPLOYEE', 'd')]
  const session = await auth.companyLogin({ email: chef.email, password })
  const alive = () => code(strategy.validate(app.get(JwtService).decode(session.access_token) as never))
  check('Avant : la session du responsable marche', await alive(), 200)
  await auth.setUserAccess(boss.actor, chef.id, false)
  check('Accès retiré : session coupée, pas de renouvellement ni de reconnexion', [await alive(), await code(auth.refresh({ refresh_token: session.refresh_token })), await code(auth.companyLogin({ email: chef.email, password }))], [401, 401, 401])
  await auth.setUserAccess(boss.actor, chef.id, true)
  check('Accès rétabli : même mot de passe', await code(auth.companyLogin({ email: chef.email, password })), 200)
  check('Refus : soi-même, un employé, une autre entreprise, un responsable', [
    await code(auth.setUserAccess(boss.actor, boss.id, false)),
    await code(auth.setUserAccess(boss.actor, worker.id, false)),
    await code(auth.setUserAccess({ ...boss.actor, companyId: 'AUTRE' }, chef.id, false)),
    await code(auth.setUserAccess(chef.actor, boss.id, false)),
  ], [400, 400, 404, 403])
  const duel = await Promise.all([code(auth.setUserAccess(boss.actor, second.id, false)), code(auth.setUserAccess(second.actor, boss.id, false))])
  check('Deux administrateurs se retirent en même temps : un seul y arrive', [duel.sort(), await db.user.count({ where: { id: { in: [boss.id, second.id] }, enabled: true } })], [[200, 403], 1])
  check('Le journal garde la trace', await db.timeGateAuditLog.count({ where: { entityId: chef.id, action: { startsWith: 'USER_ACCESS_' } } }), 2)
})

await group('Téléphones et périmètre du responsable', async () => {
  const devices = app.get(TrustedDevicesService) as any
  const site = await app.get(BranchesService).create({ name: 'Site du responsable', address: 'Rue 3' } as never, company.id)
  const [mine, other] = [await person(day.id), await person(day.id)]
  await db.employee.update({ where: { id: mine.id }, data: { branchId: site.id, homeLocationId: site.locationId } })
  const boss = { sub: admin.id, kind: 'user', role: 'ADMIN', companyId: company.id }
  const chef = await db.user.create({ data: { id: `T-USR-${uid()}`, email: `${uid()}@chef.cg`, timeGateRole: 'MANAGER', companyId: company.id, managedLocations: { create: { id: `T-UL-${uid()}`, locationId: site.locationId! } } } as never })
  const manager = { sub: chef.id, kind: 'user', role: 'MANAGER', companyId: company.id }
  const pending = async (employeeId: string) => {
    const u = await db.user.create({ data: { id: `T-USR-${uid()}`, email: `${uid()}@tel.cg`, timeGateRole: 'EMPLOYEE', companyId: company.id } as never })
    await db.employee.update({ where: { id: employeeId }, data: { userId: u.id } })
    await devices.registerOnLogin({ userId: u.id, deviceInstallId: `premier-${uid()}`, platform: 'ANDROID' })
    const second = { userId: u.id, deviceInstallId: `second-${uid()}`, platform: 'ANDROID' }
    check('Premier téléphone approuvé tout seul, le suivant attend', (await devices.registerOnLogin(second)).status, 'PENDING')
    return { second, id: (await db.timeGateTrustedDevice.findFirstOrThrow({ where: { userId: u.id, status: 'PENDING' } })).id }
  }
  const [a, b] = [await pending(mine.id), await pending(other.id)]
  const alerts = (deviceId: string, unread = false) => db.timeGateNotification.findMany({ where: { type: 'DEVICE_APPROVAL_PENDING', meta: { path: ['deviceId'], equals: deviceId }, ...(unread ? { readAt: null } : {}) }, select: { userId: true } })
  const told = async (deviceId: string) => { const ids = (await alerts(deviceId)).map((n) => n.userId); return [ids.includes(admin.id), ids.includes(chef.id)] }
  check('Alerte : l’administrateur pour tous, le responsable pour son site seulement', [await told(a.id), await told(b.id)], [[true, true], [true, false]])
  const before = (await alerts(a.id)).length
  await devices.registerOnLogin(a.second)
  check('Nouvelle connexion du même téléphone : pas de seconde alerte', (await alerts(a.id)).length, before)
  const scope = devices.managerScope.capabilities
  devices.managerScope.capabilities = { hasCapability: async () => true }
  const seen = async (who: unknown) => (await devices.listPending(who)).data.map((d: any) => d.id).filter((id: string) => [a.id, b.id].includes(id)).length
  check('L’administrateur voit les deux demandes, le responsable celle de son site', [await seen(boss), await seen(manager)], [2, 1])
  await db.timeGateTrustedDevice.create({ data: { id: `T-TDV-${uid()}`, userId: b.second.userId, deviceInstallId: a.second.deviceInstallId, platform: 'ANDROID', status: 'REVOKED' } })
  const detail = async (who: unknown) => { const d = (await devices.listPending(who)).data.find((x: any) => x.id === a.id); return [d.site, d.currentDevices.length, d.sharedDevice, d.sharedWith.map((x: any) => x.id)] }
  check('Demande : site, téléphone déjà autorisé, et partage nommé dans la limite de ses sites', [await detail(boss), await detail(manager)], [['Site du responsable', 1, true, [other.id]], ['Site du responsable', 1, true, []]])
  const code = (p: Promise<unknown>) => p.then(() => 200, (x: any) => x.getStatus())
  check('Responsable : ni décision, ni accès créé hors de ses sites', [await code(devices.updateStatus(other.id, b.id, manager, 'TRUSTED')), await code(devices.ensurePortalUser(other.id, manager)), await code(devices.updateStatus(mine.id, a.id, manager, 'REVOKED'))], [404, 404, 200])
  check('Décision prise : l’alerte est close pour tous, l’autre reste', [(await alerts(a.id, true)).length, (await alerts(b.id, true)).length > 0], [0, true])
  check('Téléphone bloqué : connexion refusée', await code(devices.registerOnLogin(a.second)), 403)
  await devices.updateStatus(mine.id, a.id, manager, 'TRUSTED')
  check('Réautorisé : connexion acceptée', (await devices.registerOnLogin(a.second)).status, 'TRUSTED')
  await Promise.all([devices.updateStatus(mine.id, a.id, manager, 'REVOKED'), devices.updateStatus(mine.id, a.id, boss, 'REVOKED')])
  const heard = await db.timeGateNotification.findMany({ where: { type: 'DEVICE_DECISION', userId: a.second.userId }, orderBy: { createdAt: 'asc' } })
  check('L’employé est prévenu de chaque décision, une seule fois', heard.map((n) => n.title), ['Téléphone refusé', 'Téléphone approuvé', 'Téléphone bloqué'])
  const all = { limit: 100, resolvedBranchId: () => undefined } as any
  const ids = async (p: Promise<any>) => (await p).data.map((x: any) => x.id)
  const elsewhere = await app.get(BranchesService).create({ name: 'Autre site du test', address: 'Rue 4' } as never, company.id)
  const bornes = [site, elsewhere].map((s) => ({ id: `T-KSK-${uid()}`, kioskName: `Borne du test ${uid()}`, companyId: company.id, branchId: s.id, locationId: s.locationId }))
  await db.timeGateKiosk.createMany({ data: bornes as never })
  const kiosks = app.get(KiosksService)
  check('Responsable d’un site : ne liste que son site et ses bornes', [await ids(app.get(BranchesService).findAll(all, company.id, manager as never)), await ids(app.get(LocationsService).findAll(all, manager as never)), await ids(kiosks.findAll(all, manager as never))], [[site.id], [site.locationId], [bornes[0].id]])
  check('Administrateur : voit toujours les deux sites', (await ids(app.get(BranchesService).findAll(all, company.id, boss as never))).filter((id: string) => [site.id, elsewhere.id].includes(id)).length, 2)
  const found = async (who: unknown) => { const r = (await app.get(SearchService).search({ q: 'du test', limit: 20 } as never, who as never)).results; return [r.branches.some((x) => x.id === elsewhere.id), r.kiosks.some((x) => x.id === bornes[1].id)] }
  check('Recherche globale : autres sites et bornes cachés au responsable', [await found(boss), await found(manager)], [[true, true], [false, false]])
  check('Adresse directe d’un autre site ou de sa borne : introuvable', [await code(app.get(BranchesService).findOne(elsewhere.id, manager as never)), await code(app.get(LocationsService).findOne(elsewhere.locationId!, manager as never)), await code(kiosks.findOne(bornes[1].id, manager as never)), await code(app.get(BranchesService).findOne(site.id, manager as never))], [404, 404, 404, 200])
  const slots = [mine, other].map((e) => ({ id: `T-SASN-${uid()}`, employeeId: e.id, shiftTypeId: day.id, companyId: company.id, startDate: new Date('2031-01-06'), endDate: new Date('2031-01-07') }))
  await db.shiftAssignment.createMany({ data: slots as never })
  const swaps = [mine, other].map((e) => ({ id: `T-SSWP-${uid()}`, companyId: company.id, requesterEmployeeId: e.id, swapDate: new Date('2031-01-06') }))
  await db.timeGateShiftSwapRequest.createMany({ data: swaps as never })
  const claims = [mine, other].map((e) => ({ id: `T-PCL-${uid()}`, companyId: company.id, employeeId: e.id, workDate: new Date('2026-01-06'), type: 'OTHER', reason: 'Test', status: 'OPEN' }))
  await db.timeGatePunchClaim.createMany({ data: claims as never })
  const mineOnly = async (p: Promise<any>, pair: { id: string }[]) => { const got = await ids(p); return pair.map((x) => got.includes(x.id)) }
  const [asn, swp, pcl] = [app.get(ShiftAssignmentsService), app.get(ShiftSwapsService), app.get(PunchClaimsService)]
  check('Affectations, échanges et corrections : ceux de son site seulement', [await mineOnly(asn.findAll(all, manager as never), slots), await mineOnly(swp.findAll(all, manager as never), swaps), await mineOnly(pcl.findAll(all, manager as never), claims)], [[true, false], [true, false], [true, false]])
  check('Affectation, échange et correction d’un autre site : aucune action possible', [await code(asn.remove(slots[1].id, manager as never)), await code(asn.close(slots[1].id, {} as never, manager as never)), await code(swp.review(swaps[1].id, { status: 'REJECTED' } as never, manager as never)), await code(pcl.review(claims[1].id, { status: 'REJECTED', reviewNote: 'non' } as never, manager as never)), await code(asn.remove(slots[0].id, manager as never))], [404, 404, 404, 404, 200])
  // Chaque fiche existe pour un employé du site et pour un employé d'ailleurs : la seconde reste introuvable.
  const on = new Date('2026-01-07')
  const fiche = async (e: { id: string }, borne: (typeof bornes)[number]) => {
    const base = () => ({ id: `T-FIC-${uid()}`, companyId: company.id, employeeId: e.id })
    return {
      e: e.id,
      absence: (await db.timeGateAbsenceRecord.create({ data: { ...base(), recordDate: on } as never })).id,
      late: (await db.timeGateLateRecord.create({ data: { ...base(), recordDate: on, recordAt: on, latenessMinutes: 20 } as never })).id,
      day: (await db.attendance.create({ data: { ...base(), attendanceDate: on, status: 'ABSENT' } as never })).id,
      sheet: (await db.timeGateTimesheetDay.create({ data: { ...base(), workDate: on, status: 'REVIEW_REQUIRED', lateMinutes: 20 } as never })).id,
      event: (await db.timeGateAttendanceEvent.create({ data: { ...base(), branchId: borne.branchId, kioskId: borne.id, type: 'CHECK_IN', occurredAt: on, status: 'REVIEW_REQUIRED' } as never })).id,
      contract: (await db.timeGateEmployeeContract.create({ data: { ...base(), signedAt: on } as never })).id,
      punch: (await db.employeeCheckin.create({ data: { id: `T-CHK-${uid()}`, employeeId: e.id, logType: 'IN', time: on } as never })).id,
    }
  }
  const [here, away] = [await fiche(mine, bornes[0]), await fiche(other, bornes[1])]
  const [abs, late, jours, heures, pts, ano, emp] = [app.get(AbsencesService), app.get(LateRecordsService), app.get(AttendanceDaysService), app.get(TimesheetsService), app.get(AttendanceService), app.get(AnomaliesService), app.get(EmployeesService)] as any[]
  ano.capabilities = { assertCapability: async () => undefined }
  type Fiche = typeof here
  const reads: Record<string, (f: Fiche, who: unknown) => Promise<unknown>> = {
    absence: (f, w) => abs.findOne(f.absence, w),
    retard: (f, w) => late.findOne(f.late, w),
    journée: (f, w) => jours.findOne(f.day, w),
    heures: (f, w) => heures.findOne(f.sheet, w),
    'historique des heures': (f, w) => heures.listOverrides(f.sheet, w),
    pointage: (f, w) => pts.findEvent(f.event, w),
    'historique du pointage': (f, w) => pts.getEventReviews(f.event, w),
    anomalie: (f, w) => ano.findOne(`timesheet:${f.sheet}`, w),
    rémunération: (f, w) => emp.getCompensationSummary(f.e, w),
    primes: (f, w) => app.get(EmployeeCompensationService).findAllForEmployee(f.e, w as never),
    avances: (f, w) => app.get(SalaryAdvancesService).findAllForEmployee(f.e, w as never),
  }
  const lots = (list: typeof reads) => async (f: Fiche, who: unknown) => { const out: Record<string, number> = {}; for (const [k, run] of Object.entries(list)) out[k] = await code(run(f, who)); return out }
  const same = (list: typeof reads, n: number) => Object.fromEntries(Object.keys(list).map((k) => [k, n]))
  check('Lire la fiche d’un autre site par son adresse : introuvable', await lots(reads)(away, manager), same(reads, 404))
  check('Lire celles de son site : possible', await lots(reads)(here, manager), same(reads, 200))
  check('Administrateur : lit tout', await lots(reads)(away, boss), same(reads, 200))
  const writes: typeof reads = {
    'créer une absence': (f, w) => abs.create({ employeeId: f.e, date: '2026-01-08' }, w),
    'modifier une absence': (f, w) => abs.update(f.absence, { reason: 'x' }, w),
    'créer un retard': (f, w) => late.create({ employeeId: f.e, date: '2026-01-08T08:30:00.000Z', latenessMinutes: 30 }, w),
    'modifier un retard': (f, w) => late.update(f.late, { reason: 'x' }, w),
    'corriger une journée': (f, w) => jours.update(f.day, { status: 'PRESENT' }, w),
    'corriger des heures': (f, w) => heures.override(f.sheet, { workedMinutes: 60, lateMinutes: 0, reason: 'essai' }, w),
    'vérifier un pointage': (f, w) => pts.reviewEvent(f.event, { status: 'REJECTED', reason: 'x' }, w),
    'changer le code PIN': (f, w) => emp.setKioskPin(f.e, { pin: '4821' }, w),
    'changer le badge': (f, w) => emp.setNfcBadge(f.e, { badgeUid: uid() }, w),
    'clôturer un contrat': (f, w) => emp.endContract(f.e, f.contract, {}, w),
    'supprimer une absence': (f, w) => abs.remove(f.absence, w),
    'supprimer un retard': (f, w) => late.remove(f.late, w),
  }
  check('Modifier la fiche d’un autre site : refusé partout', await lots(writes)(away, manager), same(writes, 404))
  check('Traiter l’anomalie d’heures d’un autre site : refusé', await code(ano.resolve(`timesheet:${away.sheet}`, { decision: 'APPROVED', reason: 'x' }, manager)), 404)
  const [m1, o1] = [await fiche(await person(day.id), bornes[0]), away]
  check('Donner sa propre absence ou son retard à un employé d’ailleurs : refusé', [await code(abs.update(here.absence, { employeeId: other.id }, manager)), await code(late.update(here.late, { employeeId: other.id }, manager))], [404, 404])
  check('Modifier la fiche de son site : possible', await lots(writes)(here, manager), same(writes, 200))
  check('Listes des contrats et des passages : son site seulement', [await mineOnly(emp.findContracts(all, manager), [{ id: here.contract }, { id: o1.contract }, { id: m1.contract }]), await mineOnly(pts.findCheckins({ ...all, from: '2026-01-07', to: '2026-01-08' }, manager), [{ id: here.punch }, { id: o1.punch }, { id: m1.punch }])], [[true, false, false], [true, false, false]])
  const periode = { from: '2026-01-07', to: '2026-01-07', companyId: company.id }
  await db.timeGateAbsenceRecord.deleteMany({ where: { recordDate: on, employeeId: { in: [mine.id, other.id] } } })
  await db.timeGateLateRecord.deleteMany({ where: { recordDate: on, employeeId: { in: [mine.id, other.id] } } })
  await db.attendance.updateMany({ where: { id: here.day }, data: { status: 'ABSENT' } })
  await db.timeGateTimesheetDay.updateMany({ where: { id: here.sheet }, data: { lateMinutes: 20 } })
  await abs.syncFromAttendance(periode, manager)
  await late.syncFromTimesheets(periode, manager)
  const who = async (model: any) => { const got = (await model.findMany({ where: { recordDate: on, employeeId: { in: [mine.id, other.id] } } })).map((r: any) => r.employeeId); return [got.includes(mine.id), got.includes(other.id)] }
  check('Mise à jour des absences et des retards : son site seulement', [await who(db.timeGateAbsenceRecord), await who(db.timeGateLateRecord)], [[true, false], [true, false]])
  check('Recalcul lancé par le responsable : ses employés seulement', [(await heures.recalculate({ ...periode, employeeId: other.id }, manager)).employees ?? 0, (await jours.recalculate({ ...periode, employeeId: other.id }, manager)).employees, (await jours.recalculate({ ...periode, employeeId: mine.id }, manager)).employees], [0, 0, 1])
  const accueil = async (who: unknown) => { const h = await app.get(DashboardService).home(who as never); return { ...h.kpis, bornes: h.today.kiosksTotal, eteintes: h.today.kiosksOffline, aVerifier: h.today.reviewEventsToday } }
  const today = { companyId: company.id, status: 'REVIEW_REQUIRED', type: 'CHECK_IN', occurredAt: new Date() }
  const comptes = [await accueil(manager), await accueil(boss)]
  check('Accueil du responsable : ses employés, son site et sa borne', [comptes[0].employees, comptes[0].branches, comptes[0].kiosks, comptes[0].bornes], [1, 1, 1, 1])
  const recent = new Date(Date.now() - 2 * 864e5); recent.setUTCHours(0, 0, 0, 0)
  const ajoute = async (e: { id: string }, borne: (typeof bornes)[number]) => {
    const base = () => ({ id: `T-ACC-${uid()}`, companyId: company.id, employeeId: e.id })
    await db.timeGateAbsenceRecord.create({ data: { ...base(), recordDate: recent } as never })
    await db.timeGateLateRecord.create({ data: { ...base(), recordDate: recent, recordAt: recent, latenessMinutes: 20 } as never })
    await db.timeGateTimesheetDay.create({ data: { ...base(), workDate: recent, workedMinutes: 60 } as never })
    await db.timeGateAttendanceEvent.create({ data: { ...base(), ...today, branchId: borne.branchId, kioskId: borne.id } as never })
    const type = await db.leaveType.findFirstOrThrow({ where: { companyId: company.id } })
    await db.leaveApplication.create({ data: { ...base(), leaveTypeId: type.id, status: 'OPEN', fromDate: new Date(Date.now() + 40 * 864e5), toDate: new Date(Date.now() + 41 * 864e5) } as never })
  }
  const ecart = (a: any, b: any) => ['absences30', 'late30', 'timesheets30', 'aVerifier', 'pendingLeaves'].map((k) => b[k] - a[k])
  await ajoute(other, bornes[1])
  const apres = [await accueil(manager), await accueil(boss)]
  check('Accueil : une fiche d’un autre site ne compte que pour l’administrateur', [ecart(comptes[0], apres[0]), ecart(comptes[1], apres[1])], [[0, 0, 0, 0, 0], [1, 1, 1, 1, 1]])
  check('Accueil, prévu et réalisé : les heures d’un autre site ne changent rien', [apres[0].plannedMinutes, apres[0].workedMinutes], [comptes[0].plannedMinutes, comptes[0].workedMinutes])
  await ajoute(mine, bornes[0])
  check('Accueil : une fiche de son site compte', ecart(apres[0], await accueil(manager)), [1, 1, 1, 1, 1])
  const msg = app.get(MessagingService)
  const ecrire = (e: { id: string }, w: unknown) => msg.createAsManager({ employeeId: e.id, subject: 'Test', body: 'Bonjour' } as never, w as never)
  const [filIci, filAilleurs] = [await ecrire(mine, boss), await ecrire(other, boss)]
  check('Messagerie : le responsable ne liste que les échanges de son site', [await mineOnly(msg.listForManager(manager as never, all), [filIci, filAilleurs]), await mineOnly(msg.listForManager(boss as never, all), [filIci, filAilleurs])], [[true, false], [true, true]])
  const agir = async (f: { id: string }, e: { id: string }, w: any) => [await code(msg.getForManager(f.id, w)), await code(msg.replyAsManager(f.id, { body: 'Réponse' } as never, w)), await code(msg.markReadForUser(f.id, w)), await code(ecrire(e, w))]
  check('Messagerie : lire, répondre, marquer lu, écrire hors de son site', [await agir(filAilleurs, other, manager), await agir(filIci, mine, manager), await agir(filAilleurs, other, boss)], [[404, 404, 404, 404], [200, 200, 200, 200], [200, 200, 200, 200]])
  const employe = { sub: (await db.employee.findUniqueOrThrow({ where: { id: other.id } })).userId!, kind: 'user', role: 'EMPLOYEE', companyId: company.id, employeeId: other.id }
  check('Messagerie : l’employé garde ses échanges', [await mineOnly(msg.listForEmployee(employe as never, all), [filIci, filAilleurs]), await code(msg.markReadForUser(filAilleurs.id, employe as never))], [[false, true], 200])
  const missions = [bornes[0], bornes[1]].map((b) => ({ id: `T-MSN-${uid()}`, companyId: company.id, title: 'Mission du test', branchId: b.branchId, locationId: b.locationId!, kioskId: b.id, publicSlug: uid() }))
  await db.timeGateClientMission.createMany({ data: missions as never })
  const msn = app.get(ClientMissionsService)
  check('Missions client : celles de son site seulement', [await mineOnly(msn.findAll(all, manager as never), missions), await mineOnly(msn.findAll(all, boss as never), missions)], [[true, false], [true, true]])
  check('Mission d’un autre site par son adresse : introuvable', [await code(msn.findOne(missions[1].id, manager as never)), await code(msn.findOne(missions[0].id, manager as never)), await code(msn.findOne(missions[1].id, boss as never))], [404, 200, 200])
  devices.managerScope.capabilities = scope
  const listed = (await app.get(AuthService).listUsers(boss as never)).find((u) => u.employee?.id === mine.id)
  check('Liste des utilisateurs : le site de l’employé est indiqué', listed?.employee?.site, 'Site du responsable')
})

await group('Sites', async () => {
  const branches = app.get(BranchesService)
  const locations = app.get(LocationsService)
  await db.timeGateSubscription.updateMany({ where: { companyId: company.id }, data: { maxLocations: 50 } })
  const site = await branches.create({ name: 'Dépôt test', address: 'Rue 1' } as never, company.id)
  const read = async () => {
    const b = await db.branch.findUniqueOrThrow({ where: { id: site.id }, include: { punchLocation: true } })
    return [b.isActive, b.punchLocation!.isActive]
  }
  const borne = await db.timeGateKiosk.create({ data: { id: `T-KSK-${uid()}`, kioskName: 'Borne dépôt', companyId: company.id, branchId: site.id, locationId: site.locationId } as never })
  const kiosks = app.get(KiosksService)
  const code = (p: Promise<unknown>) => p.then(() => 200, (x: any) => x.getStatus?.() ?? x.message)
  await db.timeGateSubscription.updateMany({ where: { companyId: company.id }, data: { maxKiosks: 50 } })
  const jumelle = await kiosks.create({ name: 'Borne jumelle', branchId: site.id } as never, user)
  check('Deux bornes du même nom dans une entreprise : refusé avec un message', [await code(kiosks.create({ name: 'Borne dépôt', branchId: site.id } as never, user)), await code(kiosks.update(jumelle.id, { name: 'Borne dépôt' } as never, user))], [409, 409])
  const voisine = await db.company.create({ data: { id: `T-CO-${uid()}`, name: `Voisine ${uid()}`, abbr: uid().slice(0, 6).toUpperCase() } as never })
  const chezElle = await db.branch.create({ data: { id: `T-BR-${uid()}`, branchName: `Dépôt voisin ${uid()}`, companyId: voisine.id } as never })
  check('Le même nom dans une autre entreprise : accepté', await db.timeGateKiosk.create({ data: { id: `T-KSK-${uid()}`, kioskName: 'Borne dépôt', companyId: voisine.id, branchId: chezElle.id } as never }).then(() => true), true)
  await db.timeGateKiosk.delete({ where: { id: jumelle.id } })
  await branches.update(site.id, { isActive: false } as never, user)
  check('Site désactivé depuis sa fiche : archivé partout, bornes éteintes', [...(await read()), (await db.timeGateKiosk.findUniqueOrThrow({ where: { id: borne.id } })).isActive], [false, false, false])
  await locations.restore(site.locationId!, user)
  check('Site réactivé : partout aussi', await read(), [true, true])
  await locations.archive(site.locationId!, {}, user)
  check('Site archivé : partout aussi', await read(), [false, false])
  await locations.update(site.locationId!, { name: 'Dépôt nord', address: 'Rue 2' } as never, user)
  const b = await db.branch.findUniqueOrThrow({ where: { id: site.id } })
  check('Nom et adresse d’un site : une seule valeur', [b.branchName, b.address], ['Dépôt nord', 'Rue 2'])
})

await group('Missions client : place dans l’offre et dates', async () => {
  const missions = app.get(ClientMissionsService)
  const code = (p: Promise<unknown>) => p.then(() => 200, (x: any) => x.getStatus?.() ?? x.message)
  const before = await db.timeGateSubscription.findMany({ where: { companyId: company.id } })
  const limit = (data: object) => db.timeGateSubscription.updateMany({ where: { companyId: company.id }, data })
  await limit({ maxKiosks: (await db.timeGateKiosk.count({ where: { companyId: company.id } })) + 50, maxLocations: 500 })
  const first = await missions.create({ title: `Mission ${uid()}` } as never, user)
  const counted = () => db.timeGateKiosk.count({ where: { companyId: company.id, clientMission: { isNot: { status: 'CLOSED' } } } })
  await limit({ maxKiosks: await counted() })
  const next = () => missions.create({ title: `Mission ${uid()}` } as never, user)
  check('Offre pleine : une mission de plus est refusée', await code(next()), 403)
  await missions.update(first.id, { status: 'CLOSED' } as never, user)
  check('Mission clôturée : sa place est libérée', await code(next()), 200)
  check('Rouvrir la première quand l’offre est pleine : refusé', await code(missions.update(first.id, { status: 'ACTIVE' } as never, user)), 403)
  check('Fin avant le début : refusé', await code(missions.update(first.id, { startsAt: '2027-02-02T00:00:00Z', endsAt: '2027-02-01T00:00:00Z' } as never, user)), 400)
  const dated = await missions.update(first.id, { startsAt: '2027-02-01T00:00:00Z', endsAt: null } as never, user)
  check('Dates modifiables, et effaçables', [dated.startsAt, dated.endsAt], ['2027-02-01T00:00:00.000Z', null])
  for (const s of before) await db.timeGateSubscription.update({ where: { id: s.id }, data: { maxKiosks: s.maxKiosks, maxLocations: s.maxLocations } })
})

await group('Échanges de poste', async () => {
  const swaps = app.get(ShiftSwapsService)
  const windows = app.get(PunchWindowService)
  const notifications = (swaps as any).notifications
  const original = notifications.notifyShiftSwap
  const steps: string[] = []
  notifications.notifyShiftSwap = async (p: { step: string }) => { steps.push(p.step) }
  const attempt = (p: Promise<unknown>) => p.then(() => 200, (x: any) => x.getStatus?.() ?? x.message)
  const as = (employeeId: string) => ({ ...(user as object), role: 'EMPLOYEE', employeeId }) as never
  const settings = await db.timeGateSystemSettings.findUniqueOrThrow({ where: { companyId: company.id } })
  try {
    const morning = await shift('06:00', '14:00', null, null, 0)
    const evening = await shift('14:00', '22:00', null, null, 0)
    const [a, b] = [await person(morning.id), await person(evening.id)]
    const date = '2031-03-05'
    const on = new Date(date)
    const planned = async (id: string, d = on) => (await windows.plannedShiftOn(id, d)).planned?.shiftType.id ?? null
    const ask = (from: string, to: string, d = date) => swaps.create({ requesterEmployeeId: from, targetEmployeeId: to, swapDate: d } as never, as(from))
    const swap = await ask(a.id, b.id)
    check('Deuxième demande pour le même jour : refusée', await attempt(ask(a.id, b.id)), 409)
    check('Sans l’accord du collègue : pas d’approbation', await attempt(swaps.review(swap.id, { status: 'APPROVED' } as never, user)), 400)
    check('Le demandeur ne peut pas accepter à sa place', await attempt(swaps.respond(swap.id, true, as(a.id))), 404)
    await swaps.respond(swap.id, true, as(b.id))
    await swaps.review(swap.id, { status: 'APPROVED' } as never, user)
    check('Horaires habituels échangés ce jour-là', [await planned(a.id), await planned(b.id)], [evening.id, morning.id])
    const after = new Date('2031-03-06')
    check('Le lendemain, chacun retrouve son horaire', [await planned(a.id, after), await planned(b.id, after)], [morning.id, evening.id])
    check('Collègue, responsable puis employés prévenus', steps, ['requested', 'pending', 'approved'])

    const declined = await ask(a.id, b.id, '2031-03-10')
    check('Refus du collègue : demande close', (await swaps.respond(declined.id, false, as(b.id))).status, 'REJECTED')
    const dropped = await ask(a.id, b.id, '2031-03-10')
    check('Le collègue ne peut pas annuler la demande, le demandeur oui', [await attempt(swaps.cancel(dropped.id, as(b.id))), (await swaps.cancel(dropped.id, as(a.id))).status], [404, 'CANCELLED'])
    check('Date passée : refusée', await attempt(ask(a.id, b.id, '2026-01-05')), 400)

    await db.timeGateSystemSettings.update({ where: { companyId: company.id }, data: { defaultShiftTypeId: null } })
    const [c, off] = [await person(morning.id), await person(morning.id)]
    await db.employee.updateMany({ where: { id: { in: [c.id, off.id] } }, data: { defaultShiftId: null } })
    check('Collègue en repos, demandeur à horaire habituel : refusé, il serait compté absent', await attempt(ask(a.id, off.id, '2031-03-12')), 400)
    await db.shiftAssignment.create({ data: { id: `T-SASN-${uid()}`, employeeId: c.id, shiftTypeId: morning.id, companyId: company.id, startDate: new Date('2031-03-01'), endDate: new Date('2031-03-31') } })
    const cover = await ask(c.id, off.id, '2031-03-12')
    await swaps.respond(cover.id, true, as(off.id))
    await swaps.review(cover.id, { status: 'APPROVED' } as never, user)
    const days = ['2031-03-11', '2031-03-12', '2031-03-13'].map((d) => new Date(d))
    check('Remplacement par un collègue en repos : un seul jour change', [await Promise.all(days.map((d) => planned(c.id, d))), await Promise.all(days.map((d) => planned(off.id, d)))], [[morning.id, null, morning.id], [null, morning.id, null]])
  } finally {
    notifications.notifyShiftSwap = original
    await db.timeGateSystemSettings.update({ where: { companyId: company.id }, data: { defaultShiftTypeId: settings.defaultShiftTypeId } })
  }
  const [x, y] = [await person(day.id), await person(night.id)]
  const real = await swaps.create({ requesterEmployeeId: x.id, targetEmployeeId: y.id, swapDate: '2031-04-02' } as never, user)
  await original.call(notifications, { companyId: company.id, swapId: real.id, date: '02/04/2031', requester: { id: x.id, name: 'X' }, target: { id: y.id, name: 'Y' }, step: 'pending' })
  check('Saisi par le responsable : accord déjà donné ; l’alerte est bien enregistrée', [real.targetAcceptedAt != null, (await db.timeGateNotification.count({ where: { type: 'SHIFT_SWAP_PENDING', meta: { path: ['swapId'], equals: real.id } } })) > 0], [true, true])
})

await group('Supprimer une borne', async () => {
  const kiosks = app.get(KiosksService)
  const realtime = app.get(KioskRealtimeService)
  const original = realtime.emitAccessRevoked
  const revoked: string[] = []
  realtime.emitAccessRevoked = ((id: string) => { revoked.push(id) }) as never
  try {
    const make = () => db.timeGateKiosk.create({ data: { id: `T-KSK-${uid()}`, kioskName: `Borne ${uid()}`, companyId: company.id, branchId: branch.id } })
    const used = await make()
    const e = await person(day.id)
    await db.timeGateAttendanceEvent.create({ data: { id: `T-EVT-${uid()}`, companyId: company.id, branchId: branch.id, kioskId: used.id, employeeId: e.id, type: 'CHECK_IN', status: 'ACCEPTED', occurredAt: at(D, '08:00') } })
    const status = await kiosks.remove(used.id, user).then(() => 200, (error: { getStatus?: () => number }) => error.getStatus?.() ?? 500)
    check('Borne qui a servi : refus expliqué, tablette toujours connectée', [status, revoked.length], [409, 0])
    const unused = await make()
    await kiosks.remove(unused.id, user)
    check('Borne jamais utilisée : supprimée, tablette déconnectée', [await db.timeGateKiosk.count({ where: { id: unused.id } }), revoked], [0, [unused.id]])
  } finally {
    realtime.emitAccessRevoked = original
  }
})

console.log(failed ? `\n${failed} écart(s)` : '\nToutes les règles sont respectées')
await app.close()
process.exit(failed ? 1 : 0)
