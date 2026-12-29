import { createContext, summarize, waitForApi } from './test/helpers.mjs'
import { assertUcMutationsAllowed } from './test/uc-safety.mjs'
import { runUc01 } from './test/sections/uc01-auth.mjs'
import { runUc02 } from './test/sections/uc02-structure.mjs'
import { runUc03 } from './test/sections/uc03-employees.mjs'
import { runUc03b } from './test/sections/uc03b-import.mjs'
import { runUc04 } from './test/sections/uc04-leaves.mjs'
import { runUc05 } from './test/sections/uc05-attendance.mjs'
import { runUc06 } from './test/sections/uc06-timesheets.mjs'
import { runUc07 } from './test/sections/uc07-payroll.mjs'
import { runUc08 } from './test/sections/uc08-saas.mjs'
import { runUc09 } from './test/sections/uc09-superadmin.mjs'
import { runUc10 } from './test/sections/uc10-employee.mjs'
import { runUc11 } from './test/sections/uc11-sequential.mjs'
import { runUc12 } from './test/sections/uc12-e2e.mjs'
import { runUc13 } from './test/sections/uc13-planning-kpi.mjs'
import { runUc14 } from './test/sections/uc14-face.mjs'
import { runUc15 } from './test/sections/uc15-nfc-qr-offline.mjs'
import { runUc16 } from './test/sections/uc16-notifications.mjs'
import { runUc17 } from './test/sections/uc17-punch-windows.mjs'
import { runUc18 } from './test/sections/uc18-multitenant.mjs'
import { runUc19 } from './test/sections/uc19-perf.mjs'
import { runUc20 } from './test/sections/uc20-stress-sectors.mjs'
import { runUc21 } from './test/sections/uc21-kiosk-security.mjs'
import { runUc22 } from './test/sections/uc22-login-lock.mjs'
import { runUc23 } from './test/sections/uc23-new-clients.mjs'

const sections = [
  { name: 'UC-01 Auth & rôles', run: runUc01 },
  { name: 'UC-02 Structure', run: runUc02 },
  { name: 'UC-03 Employés', run: runUc03 },
  { name: 'UC-03b Import CSV', run: runUc03b },
  { name: 'UC-04 Congés', run: runUc04 },
  { name: 'UC-05 Présence', run: runUc05 },
  { name: 'UC-06 Timesheets', run: runUc06 },
  { name: 'UC-07 Paie', run: runUc07 },
  { name: 'UC-08 SaaS', run: runUc08 },
  { name: 'UC-09 Super admin', run: runUc09 },
  { name: 'UC-10 Portail employé', run: runUc10 },
  { name: 'UC-11 Séquentiel', run: runUc11 },
  { name: 'UC-12 Bout-en-bout', run: runUc12 },
  { name: 'UC-13 Planning vs actual', run: runUc13 },
  { name: 'UC-14 Moteur facial', run: runUc14 },
  { name: 'UC-15 NFC/QR offline', run: runUc15 },
  { name: 'UC-16 Notifications push', run: runUc16 },
  { name: 'UC-17 Fenêtres de pointage', run: runUc17 },
  { name: 'UC-18 Multi-tenant agressif', run: runUc18 },
  { name: 'UC-19 Perf smoke', run: runUc19 },
  { name: 'UC-20 Stress multi-secteurs (G)', run: runUc20 },
  { name: 'UC-21 Sécurité borne', run: runUc21 },
  { name: 'UC-22 Essais de mot de passe', run: runUc22 },
  { name: 'UC-23 Nouveau client', run: runUc23 },
]

async function main() {
  await assertUcMutationsAllowed()

  if (process.env.TIMEGATE_WAIT_API !== '0') {
    process.stdout.write('Attente API… ')
    const ready = await waitForApi()
    console.log(ready ? 'OK' : 'TIMEOUT')
    if (!ready) process.exit(1)
  }

  const ctx = createContext()
  console.log('TimeGate — tests use-cases API\n')

  for (const section of sections) {
    console.log(`\n--- ${section.name} ---`)
    await section.run(ctx)
  }

  process.exit(summarize(ctx))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
