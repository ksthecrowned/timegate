import { isHiddenModulePath } from '@/lib/modules'
import type { TimeGateRole } from '@/lib/timegate/types'

export type NavTab = {
  label: string
  href: string
  roles?: TimeGateRole[]
}

/** Une entrée du menu. Ses écrans voisins s'affichent en onglets en haut de page (`SectionTabs`). */
export type NavItem = {
  label: string
  faIcon: string
  tabs: NavTab[]
}

export type NavSection = {
  title: string
  items: NavItem[]
}

const TIMEGATE_PREFIX = '/timegate'

/** @deprecated Ancien préfixe URL — conservé pour liens/bookmarks ; redirigé vers la racine. */
export function stripLegacyTimegatePrefix(pathname: string): string {
  if (pathname === TIMEGATE_PREFIX) return '/'
  if (pathname.startsWith(`${TIMEGATE_PREFIX}/`)) {
    return pathname.replace(/^\/timegate/, '') || '/'
  }
  return pathname
}

const ADMIN: TimeGateRole[] = ['ADMIN']

export const timegateNavSections: NavSection[] = [
  {
    title: 'Au quotidien',
    items: [
      { label: "Aujourd'hui", faIcon: 'fa-solid fa-sun', tabs: [{ label: "Aujourd'hui", href: '/' }] },
      {
        label: 'À traiter',
        faIcon: 'fa-solid fa-inbox',
        tabs: [{ label: 'À traiter', href: '/manager/inbox' }],
      },
    ],
  },
  {
    title: 'Temps',
    items: [
      {
        label: 'Présence',
        faIcon: 'fa-solid fa-clock',
        tabs: [
          { label: 'Journées', href: '/attendance/days' },
          { label: 'Pointages', href: '/attendance/events' },
          { label: 'Reconnaissances', href: '/face-recognition-logs', roles: ADMIN },
        ],
      },
      {
        label: 'Justificatifs',
        faIcon: 'fa-solid fa-file-circle-check',
        tabs: [
          { label: 'Absences', href: '/absences' },
          { label: 'Retards', href: '/late-records' },
        ],
      },
      {
        label: 'Planning',
        faIcon: 'fa-solid fa-calendar-days',
        tabs: [
          { label: 'Planning', href: '/planning' },
          { label: 'Affectations', href: '/shift-assignments' },
          { label: 'Échanges de poste', href: '/shift-swaps' },
          { label: 'Horaires', href: '/shift-types', roles: ADMIN },
          { label: 'Jours fériés', href: '/holidays', roles: ADMIN },
        ],
      },
      {
        label: 'Congés',
        faIcon: 'fa-solid fa-umbrella-beach',
        tabs: [
          { label: 'Calendrier', href: '/manager/leaves' },
          { label: 'Demandes', href: '/leaves', roles: ADMIN },
          { label: 'Types de congé', href: '/leave-types', roles: ADMIN },
        ],
      },
    ],
  },
  {
    title: 'Entreprise',
    items: [
      {
        label: 'Employés',
        faIcon: 'fa-solid fa-users',
        tabs: [
          { label: 'Employés', href: '/employees' },
          { label: 'Contrats', href: '/contracts', roles: ADMIN },
          { label: 'Départements', href: '/departments', roles: ADMIN },
          { label: 'Postes', href: '/designations', roles: ADMIN },
          { label: 'Types de contrat', href: '/employment-types', roles: ADMIN },
        ],
      },
      {
        label: 'Sites et bornes',
        faIcon: 'fa-solid fa-location-dot',
        tabs: [
          { label: 'Branches', href: '/branches' },
          { label: 'Lieux de pointage', href: '/locations' },
          { label: 'Bornes', href: '/kiosks' },
          { label: 'Missions client', href: '/client-missions' },
        ],
      },
      {
        label: 'Préparation de la paie',
        faIcon: 'fa-solid fa-file-invoice-dollar',
        tabs: [
          { label: 'Mois à préparer', href: '/payroll-runs', roles: ADMIN },
          { label: 'Grille salariale', href: '/compensation-grid', roles: ADMIN },
          { label: 'Groupes de paie', href: '/pay-groups', roles: ADMIN },
        ],
      },
      {
        label: 'Accès',
        faIcon: 'fa-solid fa-shield-halved',
        tabs: [
          { label: 'Utilisateurs', href: '/users', roles: ADMIN },
          { label: 'Téléphones employés', href: '/trusted-devices' },
          { label: "Journal d'audit", href: '/audit-logs', roles: ADMIN },
        ],
      },
      {
        label: 'Réglages',
        faIcon: 'fa-solid fa-gear',
        tabs: [
          { label: 'Entreprise', href: '/organization', roles: ADMIN },
          { label: 'Pointage', href: '/organization/attendance-settings', roles: ADMIN },
          { label: 'Alertes', href: '/organization/notification-rules', roles: ADMIN },
          { label: 'Consommation IA', href: '/organization/ai-usage', roles: ADMIN },
          { label: 'Statistiques d’usage', href: '/organization/analytics', roles: ADMIN },
          { label: 'Abonnement', href: '/subscriptions', roles: ADMIN },
        ],
      },
    ],
  },
]

/** Écrans absents du menu, rattachés à une entrée pour le titre et la mise en évidence. */
const RELATED: Record<string, string> = {
  '/timesheets': '/attendance/days',
  '/punch-claims': '/manager/inbox',
  '/anomalies': '/manager/inbox',
}

/** Menu d'un rôle : onglets interdits ou masqués retirés, entrées vides aussi. */
export function getNavSectionsForRole(role?: TimeGateRole | null): NavSection[] {
  if (role !== 'ADMIN' && role !== 'MANAGER') return []
  return timegateNavSections
    .map((section) => ({
      ...section,
      items: section.items
        .map((item) => ({
          ...item,
          tabs: item.tabs.filter(
            (tab) => (!tab.roles || tab.roles.includes(role)) && !isHiddenModulePath(tab.href),
          ),
        }))
        .filter((item) => item.tabs.length > 0),
    }))
    .filter((section) => section.items.length > 0)
}

const covers = (href: string, pathname: string) =>
  pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))

/** Entrée et onglet de la page ouverte ; l'adresse la plus précise l'emporte. */
export function findNavEntry(pathname: string, sections: NavSection[] = timegateNavSections) {
  const related = Object.keys(RELATED).find((href) => covers(href, pathname))
  const target = related ? RELATED[related] : pathname
  let best: { item: NavItem; tab: NavTab } | undefined
  for (const item of sections.flatMap((section) => section.items)) {
    for (const tab of item.tabs) {
      if (covers(tab.href, target) && (!best || tab.href.length > best.tab.href.length)) {
        best = { item, tab }
      }
    }
  }
  return best
}

export function navTitleForPath(pathname: string): string {
  return findNavEntry(pathname)?.item.label ?? 'TimeGate'
}

export type Crumb = { label: string; href?: string }

/**
 * Fil d'Ariane : entrée du menu, onglet, puis ce que la page ajoute (nom de la fiche, « Modifier »…).
 * Les deux premiers viennent du menu, pour que les mêmes mots désignent partout le même écran.
 */
export function navCrumbs(pathname: string, own: Crumb[]): Crumb[] {
  const entry = findNavEntry(pathname)
  if (!entry || entry.tab.href === '/') return own
  const { item, tab } = entry
  // Un responsable n'a pas accès aux onglets réservés : le lien mène au premier qu'il peut ouvrir.
  const first = tab.roles ? item.tabs[0]! : (item.tabs.find((t) => !t.roles) ?? tab)
  const base: Crumb[] = [
    ...(item.label === tab.label ? [] : [{ label: item.label, href: first.href }]),
    { label: tab.label, href: tab.href },
  ]
  if (tab.href === pathname) return base
  const known = new Set(['/', ...timegateNavSections.flatMap((s) => s.items.flatMap((i) => i.tabs.map((t) => t.href)))])
  return [...base, ...own.filter((crumb, i) => i === own.length - 1 || (crumb.href && !known.has(crumb.href)))]
}
