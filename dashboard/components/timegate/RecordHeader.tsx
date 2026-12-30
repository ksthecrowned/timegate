import { employeeDisplayName, resolveEmployeePhotoUrl } from '@/lib/timegate/employee-display'
import type { EmployeeSummary } from '@/lib/timegate/types'
import Link from 'next/link'
import type { ReactNode } from 'react'

export type RecordFact = { label: string; value: ReactNode }

type RecordHeaderProps = {
  /** Fiche liée à un employé : photo, nom et lien vers sa fiche. */
  employee?: EmployeeSummary | null
  employeeId?: string | null
  fallbackName?: string | null
  /** Fiche sans employé (borne…) : titre et icône. */
  title?: string
  icon?: string
  subtitle?: ReactNode
  badge?: ReactNode
  /** Deux à quatre informations clés, lisibles d'un coup d'œil. */
  facts?: RecordFact[]
  children?: ReactNode
}

export default function RecordHeader({
  employee,
  employeeId,
  fallbackName,
  title,
  icon = 'fa-solid fa-user',
  subtitle,
  badge,
  facts = [],
  children,
}: RecordHeaderProps) {
  const name = title ?? employeeDisplayName(employee, fallbackName)
  const photoUrl = title ? null : resolveEmployeePhotoUrl(employee?.photoUrl)
  const linkedId = title ? null : (employeeId ?? employee?.id)

  return (
    <section className="tg-card mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 p-4 md:p-5">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt="" className="size-14 shrink-0 rounded-full object-cover" />
        ) : (
          <span
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg text-primary dark:bg-primary/20 dark:text-accent"
            aria-hidden
          >
            <i className={icon} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-slate-900 dark:text-white">
            {linkedId ? (
              <Link
                href={`/employees/${linkedId}`}
                className="hover:text-primary hover:underline dark:hover:text-accent"
              >
                {name}
              </Link>
            ) : (
              name
            )}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{subtitle}</p>
          ) : null}
        </div>
        {badge}
      </div>
      {facts.length > 0 ? (
        <dl className="grid grid-cols-2 gap-4 border-t border-slate-200/80 p-4 md:px-5 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none dark:border-border-dark">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-xs text-slate-500 dark:text-slate-400">{fact.label}</dt>
              <dd className="mt-0.5 break-words text-sm font-semibold text-slate-900 dark:text-slate-100">
                {fact.value ?? '—'}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children ? (
        <div className="border-t border-slate-200/80 p-4 md:px-5 dark:border-border-dark">{children}</div>
      ) : null}
    </section>
  )
}
