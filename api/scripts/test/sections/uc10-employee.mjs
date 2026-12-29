import { YEAR, PASS, authHeader, detail, employeeLogin, fail, login, pass, request } from '../helpers.mjs'

export async function runUc10(ctx) {
  ctx.tokens.employee = await employeeLogin('patrick.mukendi@sotrafer.cg')
  if (ctx.tokens.employee) pass(ctx, 'UC-10 Login employé')
  else fail(ctx, 'UC-10 Login employé')

  if (!ctx.tokens.employee) return

  const empAuth = authHeader(ctx.tokens.employee)
  const me = await request('/employee/me', { headers: empAuth })
  if (me.res.status === 200 && me.json?.firstName === 'Patrick') pass(ctx, 'UC-10 GET /employee/me')
  else fail(ctx, 'UC-10 /employee/me', detail(me.json))

  const ebal = await request(`/employee/leave-balances?year=${YEAR}`, { headers: empAuth })
  if (ebal.res.status === 200 && ebal.json?.balances?.length) pass(ctx, 'UC-10 Soldes employé')
  else fail(ctx, 'UC-10 leave-balances', String(ebal.res.status))

  const checkins = await request('/employee/checkins?from=2026-01-01&to=2026-06-30&limit=10', {
    headers: empAuth,
  })
  if (checkins.res.status === 200) pass(ctx, 'UC-10 Pointages employé')
  else fail(ctx, 'UC-10 checkins', String(checkins.res.status))

  const leaves = await request('/employee/leaves?limit=10', { headers: empAuth })
  if (leaves.res.status === 200) pass(ctx, 'UC-10 Historique congés employé')
  else fail(ctx, 'UC-10 leaves list', String(leaves.res.status))

  const pending = await request('/employee/leaves?status=pending&limit=100', { headers: empAuth })
  if (pending.res.status === 200 && pending.json?.data?.every((l) => l.status === 'PENDING')) pass(ctx, 'UC-10 Filtre des congés en attente')
  else fail(ctx, 'UC-10 Filtre des congés en attente', detail(pending.json))

  const ltypes = await request('/employee/leave-types', { headers: empAuth })
  if (ltypes.res.status === 200 && ltypes.json?.data?.length) pass(ctx, 'UC-10 Types congé employé')
  else fail(ctx, 'UC-10 leave-types', String(ltypes.res.status))

  const reqLeave = await request('/employee/leaves', {
    method: 'POST',
    headers: empAuth,
    body: JSON.stringify({
      startDate: '2026-09-10',
      endDate: '2026-09-11',
      reason: `Test UC-10 ${ctx.unique}`,
    }),
  })
  if (reqLeave.json?.status === 'PENDING' || reqLeave.json?.status === 'pending') {
    pass(ctx, 'UC-10 Demande congé PENDING')
    const decide = (token, status) =>
      request(`/leaves/${reqLeave.json.id}/decision`, { method: 'PATCH', headers: authHeader(token), body: JSON.stringify({ status }) })
    const self = await decide(ctx.tokens.employee, 'APPROVED')
    if (self.res.status === 403) pass(ctx, 'UC-10 Un employé ne décide pas de son congé')
    else fail(ctx, 'UC-10 Un employé ne décide pas de son congé', String(self.res.status))
    const byManager = await decide(ctx.tokens.manager, 'APPROVED')
    if (byManager.json?.status === 'APPROVED') pass(ctx, 'UC-10 Le responsable accepte le congé')
    else fail(ctx, 'UC-10 Le responsable accepte le congé', detail(byManager.json))
    const twice = await decide(ctx.tokens.admin, 'REJECTED')
    if (twice.res.status === 400) pass(ctx, 'UC-10 Une demande traitée ne se décide pas deux fois')
    else fail(ctx, 'UC-10 Une demande traitée ne se décide pas deux fois', String(twice.res.status))
  } else {
    fail(ctx, 'UC-10 Demande congé', detail(reqLeave.json))
  }

  const NEW_EMP_PASS = `EmpPass${ctx.unique}!`
  const change = await request('/auth/me/password', {
    method: 'PATCH',
    headers: empAuth,
    body: JSON.stringify({ currentPassword: PASS, newPassword: NEW_EMP_PASS }),
  })
  if (change.res.status === 200 && change.json?.ok) pass(ctx, 'UC-10 Change password employé')
  else fail(ctx, 'UC-10 Change password employé', detail(change.json))

  const relogin = await employeeLogin('patrick.mukendi@sotrafer.cg', NEW_EMP_PASS)
  if (relogin) {
    pass(ctx, 'UC-10 Re-login employé nouveau MDP')
    ctx.tokens.employee = relogin
  } else fail(ctx, 'UC-10 Re-login employé')

  const back = await request('/auth/me/password', {
    method: 'PATCH',
    headers: authHeader(ctx.tokens.employee),
    body: JSON.stringify({ currentPassword: NEW_EMP_PASS, newPassword: PASS }),
  })
  // Changer de mot de passe renouvelle la session.
  if (back.json?.access_token) ctx.tokens.employee = back.json.access_token
}
