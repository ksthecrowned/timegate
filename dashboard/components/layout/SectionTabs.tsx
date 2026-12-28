'use client'

import { findNavEntry, getNavSectionsForRole } from '@/lib/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** Écrans voisins d'une même entrée du menu. Absents des fiches de détail. */
export default function SectionTabs() {
  const pathname = usePathname()
  const { data: session } = useSession()
  const entry = findNavEntry(pathname, getNavSectionsForRole(session?.user?.role))
  if (!entry || entry.tab.href !== pathname || entry.item.tabs.length < 2) return null

  return (
    <nav aria-label={entry.item.label} className="overflow-x-auto border-b border-slate-200/80 dark:border-border-dark">
      <ul className="flex min-w-max gap-1">
        {entry.item.tabs.map((tab) => {
          const active = tab.href === entry.tab.href
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px inline-block border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-primary text-primary dark:border-accent dark:text-accent'
                    : 'border-transparent text-slate-500 hover:text-primary dark:text-slate-400 dark:hover:text-accent'
                }`}
              >
                {tab.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
