import {
  authHeader,
  detail,
  employeeLogin,
  fail,
  pass,
  provisionKiosk,
  request,
  requestMultipart,
} from '../helpers.mjs'

const GOOD_PIN = '4826'
const BAD_PIN = '0000'
const FAKE_PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])

function check(ctx, ok, label, info) {
  if (ok) pass(ctx, label)
  else fail(ctx, label, info)
}

/** Lectures de gestion : un compte employé ne doit en ouvrir aucune. */
const STAFF_ONLY = [
  'absences', 'anomalies', 'attendance', 'attendance/days', 'attendance/events', 'branches',
  'compensation-grid', 'contracts', 'departments', 'employees', 'face-recognition-logs', 'kiosks',
  'late-records', 'leaves', 'locations', 'messages', 'pay-groups', 'payroll-runs',
  'shift-assignments', 'shift-types', 'timesheets', 'search?q=Patrick',
]

async function checkStaffOnlyReads(ctx) {
  const employee = authHeader(await employeeLogin('kevin.mabiala@sotrafer.cg'))
  const open = []
  for (const path of STAFF_ONLY) {
    const { res } = await request(`/${path}`, { headers: employee })
    if (res.status !== 403 && res.status !== 404) open.push(`${path}=${res.status}`)
  }
  check(ctx, open.length === 0, 'UC-21 Les écrans de gestion sont fermés aux comptes employés', open.join(' '))

  const needed = ['/employee/me', '/employee/leaves', '/notifications', '/notifications/unread-count', '/shift-swaps']
  const closed = []
  for (const path of needed) {
    const { res } = await request(path, { headers: employee })
    if (!res.ok) closed.push(`${path}=${res.status}`)
  }
  check(ctx, closed.length === 0, 'UC-21 L’application employé garde ses propres accès', closed.join(' '))
}

async function checkOwnPlanning(ctx) {
  const token = await employeeLogin('kevin.mabiala@sotrafer.cg')
  const path = '/planning/calendar?from=2026-12-21&to=2026-12-27'
  const ids = (json, key) =>
    new Set((json?.days ?? []).flatMap((day) => (day[key] ?? []).map((row) => row.employee.id)))
  const mine = await request(path, { headers: authHeader(token) })
  const seen = [...ids(mine.json, 'assignments'), ...ids(mine.json, 'leaves')]
  check(
    ctx,
    mine.res.ok && new Set(seen).size === 1,
    'UC-21 Un employé ne voit que son propre planning',
    `${mine.res.status} employés vus=${new Set(seen).size}`,
  )
  const all = await request(path, { headers: authHeader(ctx.tokens.admin) })
  check(ctx, ids(all.json, 'assignments').size > 1, 'UC-21 L’admin voit toute l’équipe', detail(all.json))
}

export async function runUc21(ctx) {
  await checkStaffOnlyReads(ctx)
  await checkOwnPlanning(ctx)
  const admin = authHeader(ctx.tokens.admin)
  const foreign = authHeader(ctx.tokens.tenantA)
  if (!ctx.tokens.admin || !ctx.tokens.tenantA || !ctx.ids.kioskId || !ctx.ids.patrickId) {
    fail(ctx, 'UC-21 Prérequis admin + tenant A + kiosk + patrickId')
    return
  }

  // --- Cloisonnement entre entreprises ---
  const kiosk = await request(`/kiosks/${ctx.ids.kioskId}`, { headers: admin })
  const branchId = kiosk.json?.branchId ?? kiosk.json?.data?.branchId
  for (const [label, body] of [
    ['kioskId', { kioskId: ctx.ids.kioskId }],
    ['branchId', { branchId, deviceName: 'Intrus' }],
  ]) {
    const r = await request('/auth/kiosk/provision', {
      method: 'POST',
      headers: foreign,
      body: JSON.stringify(body),
    })
    check(
      ctx,
      r.res.status === 403 && !r.json?.lifetime_token,
      `UC-21 Provision borne d'une autre entreprise (${label}) → 403`,
      String(r.res.status),
    )
  }
  for (const path of ['/face/enroll', '/face/add-face']) {
    const r = await requestMultipart(path, {
      headers: foreign,
      fields: { employeeId: ctx.ids.patrickId },
      file: { fieldName: 'photo', filename: 'x.jpg', type: 'image/jpeg', buffer: FAKE_PHOTO },
    })
    check(ctx, r.res.status === 403, `UC-21 ${path} employé d'une autre entreprise → 403`, String(r.res.status))
  }

  // --- PIN ---
  const provisioned = await provisionKiosk(ctx.tokens.admin, ctx.ids.kioskId)
  if (!provisioned.token) {
    fail(ctx, 'UC-21 Provision borne', detail(provisioned.json))
    return
  }
  ctx.tokens.kiosk = provisioned.token
  const setPin = (pin) =>
    request(`/employees/${ctx.ids.patrickId}/kiosk-pin`, {
      method: 'PATCH',
      headers: admin,
      body: JSON.stringify({ pin }),
    })
  const tryPin = (pin) =>
    request('/auth/kiosk/verify-pin', {
      method: 'POST',
      headers: authHeader(provisioned.token),
      body: JSON.stringify({ employeeId: ctx.ids.patrickId, pin }),
    })

  await setPin(GOOD_PIN)

  const wrong = await tryPin(BAD_PIN)
  check(
    ctx,
    wrong.res.status === 400 && /PIN incorrect/i.test(String(wrong.json?.message)),
    'UC-21 PIN erroné → 400 (un 401 ferait oublier sa configuration à la borne)',
    `${wrong.res.status} ${detail(wrong.json)}`,
  )

  const recovered = await tryPin(GOOD_PIN)
  check(ctx, recovered.res.ok, 'UC-21 Bon PIN après une erreur accepté', detail(recovered.json))

  const burst = await Promise.all(Array.from({ length: 12 }, () => tryPin(BAD_PIN)))
  const evaluated = burst.filter((r) => r.res.status === 400).length
  const blocked = burst.filter((r) => r.res.status === 429).length
  check(
    ctx,
    evaluated === 3 && blocked === 9,
    'UC-21 12 essais simultanés : 3 évalués, 9 bloqués',
    `évalués=${evaluated} bloqués=${blocked}`,
  )

  const locked = await tryPin(GOOD_PIN)
  check(ctx, locked.res.status === 429, 'UC-21 Même le bon PIN est refusé pendant le blocage', String(locked.res.status))

  await setPin('1234')
  const afterReset = await request('/auth/kiosk/verify-pin', {
    method: 'POST',
    headers: authHeader(provisioned.token),
    body: JSON.stringify({ employeeId: ctx.ids.patrickId, pin: '1234' }),
  })
  check(ctx, afterReset.res.ok, 'UC-21 Un nouveau PIN défini par l’admin lève le blocage', detail(afterReset.json))
}
