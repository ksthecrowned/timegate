import EmployeeTableCell from '@/components/timegate/EmployeeTableCell'
import { formatApiDateShort } from '@/lib/date-utils'
import { leaveProgress } from '@/lib/timegate/leave-progress'
import type { PlanningCalendarDay } from '@/lib/timegate/planning'
import Link from 'next/link'

export type CalendarLeave = PlanningCalendarDay['leaves'][number]

/** Un congé du mois : qui, quel type, quand, et où il en est. Toute la ligne ouvre la fiche. */
export default function LeaveListItem({
  leave,
  workDays,
  site,
  today,
}: {
  leave: CalendarLeave
  /** Jours où la personne aurait travaillé, si on les connaît tous. */
  workDays?: number
  site?: string | null
  today: string
}) {
  const approved = leave.status === 'APPROVED'
  const progress = leaveProgress(leave.fromDate, leave.toDate, today)
  const current = approved && progress?.phase === 'current'

  return (
    <li>
      <Link
        href={`/leaves/${leave.id}`}
        className="group grid items-center gap-x-6 gap-y-3 px-4 py-3.5 hover:bg-slate-50 focus:outline-none focus-visible:bg-primary/5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] dark:hover:bg-white/5"
      >
        <div className="min-w-0">
          <EmployeeTableCell employee={leave.employee} />
          {site ? (
            <p className="truncate ps-12 text-xs text-slate-500 dark:text-slate-400">{site}</p>
          ) : null}
        </div>

        <div className="min-w-0 text-sm">
          <p className="truncate font-medium text-slate-800 dark:text-slate-100">{leave.leaveType}</p>
          <p className="text-slate-600 dark:text-slate-300">
            {formatApiDateShort(leave.fromDate)}
            {progress?.totalDays === 1 ? '' : ` → ${formatApiDateShort(leave.toDate)}`}
            {progress ? ` · ${progress.totalDays} jour${progress.totalDays > 1 ? 's' : ''}` : ''}
            {progress && workDays !== undefined && workDays !== progress.totalDays
              ? `, dont ${workDays} travaillé${workDays > 1 ? 's' : ''}`
              : ''}
          </p>
        </div>

        <div className="min-w-0 text-sm">
          {progress ? (
            <p
              className={
                current
                  ? 'font-medium text-slate-800 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }
            >
              {approved || progress.phase === 'upcoming' ? progress.label : 'Période déjà commencée'}
            </p>
          ) : null}
          {current && progress ? (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="h-1.5 w-full max-w-32 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10" aria-hidden>
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${(progress.elapsedDays / progress.totalDays) * 100}%` }}
                />
              </div>
              <span className="whitespace-nowrap tabular-nums">
                Jour {progress.elapsedDays} sur {progress.totalDays}
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 lg:min-w-32 lg:justify-end">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              approved
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
            }`}
          >
            {approved ? 'Approuvé' : 'À valider'}
          </span>
          <i
            className="fa-solid fa-chevron-right text-xs text-slate-400 group-hover:text-primary dark:group-hover:text-accent"
            aria-hidden
          />
        </div>
      </Link>
    </li>
  )
}
