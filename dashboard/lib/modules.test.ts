import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { isHiddenModulePath, parseEnabledModules } from './modules'
import { getNavSectionsForRole, type NavItem } from './navigation'
import { isNotificationTypeVisible, notificationTypeLabel } from './timegate/notification-labels'
import { isAdminOnlyWrite, isProtectedAppPath, isRoleAllowedForPathname, protectedPathPrefixes } from './auth/route-guard'

const HIDDEN_PATHS = [
  '/payroll-runs',
  '/compensation-grid',
  '/pay-groups',
  '/messages',
  '/client-missions',
  '/shift-swaps',
  '/organization/analytics',
]

function hrefs(items: NavItem[]): string[] {
  return items.flatMap((item) => [
    ...(item.href ? [item.href] : []),
    ...hrefs(item.children ?? []),
  ])
}

describe('modules masqués par défaut', () => {
  it('le menu ne propose ni paie, ni messagerie, ni missions, ni échanges', () => {
    const sections = getNavSectionsForRole('ADMIN')
    const visible = hrefs(sections.flatMap((s) => s.items))
    for (const path of HIDDEN_PATHS) assert.ok(!visible.includes(path), path)
    assert.ok(!sections.some((s) => s.title === 'Paie'))
  })

  it('le reste du menu est conservé, dont la consommation IA', () => {
    const visible = hrefs(getNavSectionsForRole('ADMIN').flatMap((s) => s.items))
    for (const path of ['/employees', '/kiosks', '/attendance/days', '/organization/ai-usage']) {
      assert.ok(visible.includes(path), path)
    }
  })

  it('une adresse tapée à la main est bloquée, sous-pages comprises', () => {
    for (const path of HIDDEN_PATHS) {
      assert.equal(isHiddenModulePath(path), true, path)
      assert.equal(isHiddenModulePath(`${path}/abc`), true, path)
      assert.ok(isProtectedAppPath(path), `${path} non protégé`)
    }
    assert.equal(isHiddenModulePath('/employees'), false)
    assert.equal(isHiddenModulePath('/messages-archive'), false)
  })

  it('les règles d’alertes liées aux modules masqués disparaissent', () => {
    for (const type of [
      'PAYROLL_OVERDUE',
      'MESSAGE_RECEIVED',
      'MISSION_NO_PUNCH',
    ]) {
      assert.equal(isNotificationTypeVisible(type), false, type)
    }
    assert.equal(isNotificationTypeVisible('PUNCH_LATE'), true)
    // Alerte utile sans la paie : conservée, libellé neutre.
    assert.equal(isNotificationTypeVisible('ANOMALY_BEFORE_PAYROLL'), true)
    assert.doesNotMatch(notificationTypeLabel('ANOMALY_BEFORE_PAYROLL'), /paie/i)
  })
})

describe('réactivation', () => {
  it('lit la liste et ignore les noms inconnus', () => {
    assert.deepEqual(
      [...parseEnabledModules(' payroll, messages ,inconnu')],
      ['payroll', 'messages'],
    )
    assert.equal(parseEnabledModules(undefined).size, 0)
  })

  it('un module réactivé n’est plus bloqué', () => {
    const enabled = parseEnabledModules('payroll')
    assert.equal(isHiddenModulePath('/pay-groups', enabled), false)
    assert.equal(isHiddenModulePath('/messages', enabled), true)
  })
})

describe('droits du responsable', () => {
  it('toute page absente de son menu lui est fermée', () => {
    const admin = hrefs(getNavSectionsForRole('ADMIN').flatMap((s) => s.items))
    const manager = new Set(hrefs(getNavSectionsForRole('MANAGER').flatMap((s) => s.items)))
    // Les congés s'ouvrent depuis la boîte de réception et le calendrier.
    for (const path of admin.filter((p) => !manager.has(p) && p !== '/leaves')) {
      assert.equal(isRoleAllowedForPathname(path, 'MANAGER'), false, path)
    }
    for (const path of manager) assert.equal(isRoleAllowedForPathname(path, 'MANAGER'), true, path)
  })

  it('il consulte les fiches sans pouvoir les créer ni les modifier', () => {
    assert.equal(isRoleAllowedForPathname('/employees/EMP-1', 'MANAGER'), true)
    assert.equal(isRoleAllowedForPathname('/employees/EMP-1/edit', 'MANAGER'), false)
    assert.equal(isRoleAllowedForPathname('/kiosks/new', 'MANAGER'), false)
    assert.equal(isRoleAllowedForPathname('/employees/new', 'ADMIN'), true)
    assert.equal(isAdminOnlyWrite('/absences/ABS-1/edit', 'MANAGER'), false)
  })

  it('le middleware surveille chaque section protégée', () => {
    const source = readFileSync(new URL('../middleware.ts', import.meta.url), 'utf8')
    for (const prefix of protectedPathPrefixes) {
      assert.ok(source.includes(`'${prefix}',`) && source.includes(`'${prefix}/:path*'`), prefix)
    }
  })

  it('toutes les pages du menu exigent une connexion', () => {
    for (const path of hrefs(getNavSectionsForRole('ADMIN').flatMap((s) => s.items))) {
      if (path !== '/') assert.ok(protectedPathPrefixes.some((p) => path === p || path.startsWith(`${p}/`)), path)
    }
  })
})
