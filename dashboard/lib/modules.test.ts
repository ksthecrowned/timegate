import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isHiddenModulePath, parseEnabledModules } from './modules'
import { getNavSectionsForRole, type NavItem } from './navigation'
import { isNotificationTypeVisible, notificationTypeLabel } from './timegate/notification-labels'
import { protectedPathPrefixes } from './auth/route-guard'

const HIDDEN_PATHS = [
  '/payroll-runs',
  '/compensation-grid',
  '/pay-groups',
  '/messages',
  '/client-missions',
  '/shift-swaps',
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
      assert.ok((protectedPathPrefixes as readonly string[]).includes(path), `${path} non protégé`)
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
