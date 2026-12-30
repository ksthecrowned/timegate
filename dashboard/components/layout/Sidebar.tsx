'use client'

import OrgLogo from '@/components/brand/OrgLogo'
import SidebarProfileMenu from '@/components/layout/SidebarProfileMenu'
import { SkeletonBlock } from '@/components/ui/Skeleton'
import { findNavEntry, getNavSectionsForRole } from '@/lib/navigation'
import type { TimeGateRole } from '@/lib/timegate/types'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINK_IDLE =
  'flex items-center gap-x-3.5 py-2 px-2.5 text-sm text-slate-600 rounded-lg hover:bg-primary/10 hover:text-primary focus:outline-none focus:bg-primary/10 focus:text-primary dark:text-slate-300 dark:hover:bg-primary/15 dark:hover:text-accent dark:focus:text-accent line-clamp-1'
const LINK_ACTIVE =
  'flex items-center gap-x-3.5 py-2 px-2.5 text-sm text-primary font-semibold rounded-lg bg-primary/5 focus:outline-none dark:bg-primary/10 dark:text-accent line-clamp-1'

/** Même gabarit que le menu, pour que rien ne bouge à l'arrivée de la session. */
function SidebarSkeleton() {
  return (
    <div className="mb-4 space-y-1 px-3" role="status" aria-label="Chargement du menu">
      {[2, 4, 4].map((count, section) => (
        <div key={section}>
          <div className="flex h-10 items-center">
            <SkeletonBlock className="h-3 w-24" />
          </div>
          {Array.from({ length: count }).map((_, i) => (
            <div key={i} className="flex h-9 items-center gap-x-3.5 px-2.5">
              <SkeletonBlock className="size-4 shrink-0" />
              <SkeletonBlock className={`h-3 ${['w-24', 'w-28', 'w-20', 'w-32'][i]}`} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export default function Sidebar() {
  const { data: session, status } = useSession()
  // `status` repasse à « loading » quand la session se rafraîchit : le menu déjà affiché reste.
  const loading = status === 'loading' && !session
  const role = session?.user?.role as TimeGateRole | undefined
  const navSections = getNavSectionsForRole(role)
  const current = findNavEntry(usePathname(), navSections)?.item

  return (
    <div
      id="hs-application-sidebar"
      data-tour="sidebar"
      className="hs-overlay [--auto-close:lg] hs-overlay-open:translate-x-0 -translate-x-full transition-all duration-300 transform w-[260px] h-full hidden fixed inset-y-0 start-0 z-60 bg-surface-card border-e border-slate-200/80 lg:block lg:translate-x-0 lg:end-auto lg:bottom-0 dark:bg-surface-card-dark dark:border-border-dark"
      role="dialog"
      tabIndex={-1}
      aria-label="Menu"
    >
      <div className="relative flex flex-col h-full max-h-full">
        <div className="mx-3 mt-3 mb-2 rounded-xl">
          <Link
            href="/"
            className="flex h-12 items-center justify-start rounded-lg focus:outline-none focus:opacity-90"
            aria-label="TimeGate"
          >
            <OrgLogo variant="full" tone="auto" className="max-h-12 w-auto" fallbackClassName="h-8! w-auto" priority />
          </Link>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-thumb]:bg-slate-300 dark:[&::-webkit-scrollbar-track]:bg-surface-dark dark:[&::-webkit-scrollbar-thumb]:bg-gray-600">
          {loading ? <SidebarSkeleton /> : (
          <nav className="hs-accordion-group px-3 w-full flex flex-col flex-wrap" data-hs-accordion-always-open>
            <ul className="flex flex-col space-y-1 mb-4">
              {navSections.map((section, si) => (
                <span key={si}>
                  <li className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-500 py-3">
                    {section.title}
                  </li>
                  {section.items.map((item) => (
                    <li key={item.label}>
                      <Link
                        href={item.tabs[0].href}
                        className={item === current ? LINK_ACTIVE : LINK_IDLE}
                      >
                        <i className={`${item.faIcon} shrink-0 size-4`} aria-hidden />
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </span>
              ))}
            </ul>
          </nav>
          )}
        </div>

        <div className="mx-3 mt-auto pt-2 mb-3 shrink-0">
          <SidebarProfileMenu />
        </div>
      </div>
    </div>
  )
}
