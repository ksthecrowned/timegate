'use client'

import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import { isRoleAllowedForPathname } from '@/lib/auth/route-guard'
import { useClickOutside } from '@/lib/hooks/use-click-outside'
import { Plus } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useCallback, useRef, useState } from 'react'

const ACTIONS = [
  { href: '/employees/new', label: 'Employé', faIcon: 'fa-solid fa-user-plus' },
  { href: '/shift-assignments/new', label: 'Affectation', faIcon: 'fa-solid fa-calendar-plus' },
  { href: '/leaves/new', label: 'Congé', faIcon: 'fa-solid fa-umbrella-beach' },
  { href: '/absences/new', label: 'Absence', faIcon: 'fa-solid fa-user-xmark' },
  { href: '/late-records/new', label: 'Retard', faIcon: 'fa-solid fa-clock' },
  { href: '/locations/new', label: 'Site', faIcon: 'fa-solid fa-location-dot' },
]

/** « Ajouter » : les créations courantes, depuis n'importe quel écran. */
export default function QuickAddMenu() {
  const role = useSession().data?.user?.role
  const { canWrite } = useSubscriptionAccess()
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  useClickOutside(ref, open, close)

  const actions = role ? ACTIONS.filter((a) => isRoleAllowedForPathname(a.href, role)) : []
  if (!canWrite || actions.length === 0) return null

  return (
    <div
      ref={ref}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape') close()
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Ajouter"
        className="inline-flex items-center gap-1.5 rounded-full bg-primary p-2 text-sm font-medium text-white hover:bg-primary/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:rounded-lg md:px-3 dark:focus-visible:ring-offset-surface-card-dark"
      >
        <Plus className="size-4" strokeWidth={2.5} aria-hidden />
        <span className="hidden md:inline">Ajouter</span>
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute end-0 top-full z-50 mt-2 w-52 rounded-lg border border-slate-200/80 bg-surface-card p-1 shadow-lg dark:border-border-dark dark:bg-surface-card-dark"
        >
          {actions.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              role="menuitem"
              onClick={close}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-primary/10 hover:text-primary focus:bg-primary/10 focus:outline-none dark:text-slate-200 dark:hover:bg-primary/15 dark:hover:text-teal-300"
            >
              <i className={`${a.faIcon} w-4 text-center text-slate-400`} aria-hidden />
              {a.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  )
}
