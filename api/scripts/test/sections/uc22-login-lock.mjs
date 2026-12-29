import { detail, fail, pass, PASS, request } from '../helpers.mjs'

const LIMIT = 10

function check(ctx, ok, label, info) {
  if (ok) pass(ctx, label)
  else fail(ctx, label, info)
}

/** Essais de mot de passe et de code : bloqués après 10 erreurs, même pour un e-mail inconnu. */
export async function runUc22(ctx) {
  const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) })
  const device = { deviceInstallId: 'tgtestloginlock', platform: 'ANDROID' }
  const doors = [
    ['dashboard', '/auth/company/login', `dashboard-${ctx.unique}@inconnu.cg`, {}],
    ['console', '/auth/login', `console-${ctx.unique}@inconnu.cg`, {}],
    ['application employé', '/auth/employee/login', `employe-${ctx.unique}@inconnu.cg`, device],
  ]
  for (const [name, path, email, extra] of doors) {
    // Tous en même temps : des essais simultanés ne doivent pas dépasser la limite.
    const tries = await Promise.all(
      Array.from({ length: LIMIT + 4 }, () => post(path, { email, password: 'mauvais-mdp', ...extra })),
    )
    const refused = tries.filter((t) => t.res.status === 401).length
    const blocked = tries.filter((t) => t.res.status === 429)
    check(ctx, refused === LIMIT && blocked.length === 4, `UC-22 Blocage ${name} après ${LIMIT} erreurs`, `${refused} refus, ${blocked.length} blocages`)
    check(ctx, /15 minutes/.test(String(blocked[0]?.json?.message)), `UC-22 Message clair (${name})`, detail(blocked[0]?.json))
  }

  const email = doors[0][2]
  const bootstrap = await post('/auth/kiosk/bootstrap', { email, password: PASS })
  check(ctx, bootstrap.res.status === 429, 'UC-22 Même compteur pour l’installation de borne', String(bootstrap.res.status))
  const other = await post('/auth/company/login', { email: 'admin@sotrafer.cg', password: PASS })
  check(ctx, Boolean(other.json?.access_token), 'UC-22 Les autres comptes ne sont pas bloqués', detail(other.json))

  const codeEmail = `code-${ctx.unique}@inconnu.cg`
  const codes = []
  for (let i = 0; i <= LIMIT; i++) codes.push((await post('/auth/verify-reset-code', { email: codeEmail, code: '000000' })).res.status)
  check(ctx, codes.at(-1) === 429 && codes[0] === 400, 'UC-22 Codes de réinitialisation limités', codes.join(','))
}
