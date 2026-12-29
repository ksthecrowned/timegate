import { authHeader, detail, fail, pass, PASS, request } from '../helpers.mjs'

function check(ctx, ok, label, info) {
  if (ok) pass(ctx, label)
  else fail(ctx, label, info)
}

/** Le parcours d'un nouveau client : créé en console ou inscrit seul, puis payant avec une clé. */
export async function runUc23(ctx) {
  const sa = authHeader(ctx.tokens.superAdmin)
  const send = (method, path, headers, body) =>
    request(path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const email = `client-console-${ctx.unique}@timegate.test`

  const org = await send('POST', '/auth/super-admin/organizations', sa, { name: `Client ${ctx.unique}` })
  check(ctx, org.res.status === 201 && org.json?.sku, 'UC-23 Entreprise créée en console, code automatique', detail(org.json))
  if (org.res.status !== 201) return
  const base = `/auth/super-admin/organizations/${org.json.id}`
  await send('POST', `${base}/admins`, sa, { email, password: PASS })
  const login = await send('POST', '/auth/company/login', {}, { email, password: PASS })
  const admin = authHeader(login.json?.access_token)

  const rows = (r) => (Array.isArray(r.json) ? r.json : (r.json?.data ?? []))
  const sites = await send('GET', '/locations', admin)
  const shifts = await send('GET', '/shift-types', admin)
  check(ctx, rows(sites).length === 1 && rows(shifts).length >= 1, 'UC-23 Son administrateur trouve un site et un horaire', `${sites.res.status} ${shifts.res.status}`)

  const addSite = (n) => send('POST', '/branches', admin, { name: `Site ${n}` })
  check(ctx, (await addSite(2)).res.status === 403, 'UC-23 Essai : un seul site')

  const plans = await send('GET', '/plans', sa)
  const pro = rows(plans).find((p) => p.code === 'PRO')
  const makeKey = () => send('POST', `${base}/activation-keys`, sa, { planId: pro.id })
  const activate = (key) => send('POST', '/auth/activate', admin, { activationKey: key.json?.activationKey })

  const lost = await makeKey()
  const revoked = await send('PATCH', `/auth/super-admin/activation-keys/${lost.json?.id}/revoke`, sa)
  check(ctx, revoked.res.status === 200 && (await activate(lost)).res.status === 403, 'UC-23 Clé révoquée : refusée')

  const activated = await activate(await makeKey())
  check(ctx, activated.res.status === 201, 'UC-23 Clé Pro activée', detail(activated.json))
  const added = []
  for (let n = 2; n <= pro.maxLocations + 1; n += 1) added.push((await addSite(n)).res.status)
  check(
    ctx,
    added.slice(0, -1).every((s) => s === 201) && added.at(-1) === 403,
    `UC-23 Offre Pro : ${pro.maxLocations} sites, pas un de plus`,
    added.join(' '),
  )

  const suspend = (suspended) => send('PATCH', `/organizations/${org.json.id}/suspension`, sa, { suspended })
  await suspend(true)
  check(ctx, (await send('GET', '/employees', admin)).res.status === 403, 'UC-23 Entreprise suspendue : accès coupé')
  await suspend(false)
  check(ctx, (await send('GET', '/employees', admin)).res.status === 200, 'UC-23 Entreprise réactivée : accès rendu')
}
