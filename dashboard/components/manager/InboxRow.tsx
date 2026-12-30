'use client'

import { primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { formatApiDate } from '@/lib/date-utils'
import { employeeDisplayName } from '@/lib/timegate/employee-display'
import { inboxItemDetail, inboxItemTitle, leaveUrgency, validatableMinutes } from '@/lib/timegate/inbox-item'
import type { ManagerInboxItem } from '@/lib/timegate/manager'
import { formatMinutes } from '@/lib/timegate/timesheets'
import Link from 'next/link'
import { useState } from 'react'

export type LeaveDecision = 'APPROVED' | 'REJECTED'

const small = 'px-3! py-1.5! text-xs!'

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

/** Une ligne « À traiter » : de quoi décider, et la décision, sans ouvrir la fiche. */
export default function InboxRow({
  item,
  today,
  overlaps,
  busy,
  selected,
  onToggle,
  onDecideLeave,
  onValidateDay,
}: {
  item: ManagerInboxItem
  today: string
  overlaps: boolean
  busy: boolean
  selected: boolean
  /** Absent si la ligne ne se valide pas en lot. */
  onToggle?: () => void
  onDecideLeave: (decision: LeaveDecision) => void
  onValidateDay: () => void
}) {
  const [asking, setAsking] = useState<LeaveDecision | null>(null)
  const name = item.employee ? employeeDisplayName(item.employee) : item.title
  const urgency = leaveUrgency(item, today)
  const worked = validatableMinutes(item)

  return (
    <li
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${
        selected ? 'bg-primary/10' : 'hover:bg-slate-50 dark:hover:bg-white/4'
      }`}
    >
      <span className="flex w-4 shrink-0 justify-center">
        {onToggle ? (
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            className="size-4 rounded border-slate-300 text-primary focus:ring-primary"
            aria-label={`Sélectionner : ${name}, ${inboxItemDetail(item)}`}
          />
        ) : null}
      </span>

      <Link
        href={item.href}
        className="group flex min-w-0 flex-1 basis-56 items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
          aria-hidden
        >
          {initialsOf(name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-semibold text-slate-900 group-hover:text-primary dark:text-white">{name}</span>
            {item.employee ? (
              <span className="text-slate-600 dark:text-slate-300">{inboxItemTitle(item)}</span>
            ) : null}
          </span>
          <span className="line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{inboxItemDetail(item)}</span>
          {item.type === 'LEAVE' ? (
            <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500 dark:text-slate-400">
              {urgency ? (
                <span className={urgency.urgent ? 'font-medium text-amber-700 dark:text-amber-400' : ''}>
                  {urgency.label}
                </span>
              ) : null}
              {overlaps ? (
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  Chevauche une autre demande de cette personne
                </span>
              ) : null}
              {item.meta?.hasDocument ? <span>Justificatif joint</span> : null}
              <span>Demandé le {formatApiDate(item.createdAt)}</span>
            </span>
          ) : null}
        </span>
      </Link>

      <div className="ms-auto flex shrink-0 items-center gap-2">
        {item.type === 'LEAVE' ? (
          asking ? (
            <>
              <button type="button" disabled={busy} className={`${secondaryBtnClass} ${small}`} onClick={() => setAsking(null)}>
                Annuler
              </button>
              <button
                type="button"
                autoFocus
                disabled={busy}
                className={`${primaryBtnClass} ${small}`}
                onClick={() => onDecideLeave(asking)}
              >
                {asking === 'APPROVED' ? 'Confirmer l’accord' : 'Confirmer le refus'}
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={busy} className={`${secondaryBtnClass} ${small}`} onClick={() => setAsking('REJECTED')}>
                Refuser
              </button>
              <button type="button" disabled={busy} className={`${primaryBtnClass} ${small}`} onClick={() => setAsking('APPROVED')}>
                Accepter
              </button>
            </>
          )
        ) : worked != null ? (
          <button type="button" disabled={busy} className={`${secondaryBtnClass} ${small}`} onClick={onValidateDay}>
            Valider {formatMinutes(worked)}
          </button>
        ) : (
          <Link href={item.href} className={`${secondaryBtnClass} ${small}`}>
            {item.meta?.unclosed ? 'Corriger' : 'Examiner'}
          </Link>
        )}
      </div>
    </li>
  )
}
