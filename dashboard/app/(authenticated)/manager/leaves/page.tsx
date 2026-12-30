'use client'

import { usePagedList } from '@/lib/hooks/use-paged-list'
import { ListFooter, ListSearch } from '@/components/ui/PagedList'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import LeaveListItem, { type CalendarLeave } from '@/components/timegate/LeaveListItem'
import EmptyState from '@/components/ui/EmptyState'
import { SkeletonBlock } from '@/components/ui/Skeleton'
import { toIsoDate } from '@/lib/date-utils'
import { leaveProgress } from '@/lib/timegate/leave-progress'
import { ApiErrorBanner, secondaryBtnClass } from '@/components/timegate/ui'
import { SelectSearch } from '@/components/ui/FormField'
import PageHeader from '@/components/ui/PageHeader'
import type { SelectOption } from '@/components/ui/select-search-types'
import { HttpError } from '@/lib/http'
import { findOption, toSelectOptions } from '@/lib/select-options'
import { listBranches } from '@/lib/timegate/branches'
import { getPlanningCalendar, type PlanningCalendarDay, type PlanningEmployee } from '@/lib/timegate/planning'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'

function monthBounds(year: number, month: number) {
  const from = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10)
  const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  return { from, to }
}

function weekdayLabels() {
  return ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
}

function leaveStatusClass(status: string) {
  if (status === 'APPROVED') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
}

const navBtnClass =
  'inline-flex size-9 items-center justify-center rounded-lg border border-slate-200/80 text-slate-600 hover:bg-slate-50 dark:border-border-dark dark:text-slate-300 dark:hover:bg-white/5'

/** Ce qui demande une décision d'abord, puis qui est absent maintenant. */
const LEAVE_GROUPS = ['À valider', 'En congé aujourd’hui', 'À venir', 'Terminés']
const LEAVES_PER_DAY = 4

export default function ManagerLeavesCalendarPage() {
  const now = new Date()
  const today = toIsoDate(now)
  const [year, setYear] = useState(now.getUTCFullYear())
  const [month, setMonth] = useState(now.getUTCMonth() + 1)
  const [branchId, setBranchId] = useState('')
  const [days, setDays] = useState<PlanningCalendarDay[]>([])
  const [employees, setEmployees] = useState<PlanningEmployee[]>([])
  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const move = (step: number) => {
    const next = new Date(Date.UTC(year, month - 1 + step, 1))
    setYear(next.getUTCFullYear())
    setMonth(next.getUTCMonth() + 1)
  }

  const bounds = useMemo(() => monthBounds(year, month), [year, month])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await getPlanningCalendar({
        from: bounds.from,
        to: bounds.to,
        ...(branchId ? { branchId } : {}),
      })
      setDays(res.days)
      setEmployees(res.employees ?? [])
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Chargement impossible')
    } finally {
      setLoading(false)
    }
  }, [bounds.from, bounds.to, branchId])

  useEffect(() => {
    void fetchAllPages(listBranches, {})
      .then((res) => setBranchOptions(toSelectOptions(res.data)))
      .catch(() => {})
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const gridStart = useMemo(() => {
    const first = new Date(`${bounds.from}T00:00:00.000Z`)
    const dow = first.getUTCDay()
    const offset = dow === 0 ? 6 : dow - 1
    const start = new Date(first)
    start.setUTCDate(start.getUTCDate() - offset)
    return start
  }, [bounds.from])

  const cells = useMemo(() => {
    const byDate = new Map(days.map((d) => [d.date, d]))
    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(gridStart)
      date.setUTCDate(date.getUTCDate() + i)
      const iso = date.toISOString().slice(0, 10)
      return { iso, inMonth: iso >= bounds.from && iso <= bounds.to, day: byDate.get(iso) }
    })
  }, [days, gridStart, bounds.from, bounds.to])

  const monthLeaves = useMemo(() => {
    const seen = new Set<string>()
    const rows: PlanningCalendarDay['leaves'] = []
    for (const day of days) {
      for (const leave of day.leaves) {
        if (seen.has(leave.id)) continue
        seen.add(leave.id)
        rows.push(leave)
      }
    }
    return rows.sort((a, b) => (a.fromDate ?? '').localeCompare(b.fromDate ?? ''))
  }, [days])

  /** Jours travaillés de chaque congé, si le mois affiché le contient en entier. */
  const workDaysByLeave = useMemo(() => {
    const counts = new Map<string, number>()
    for (const leave of days.flatMap((day) => day.leaves)) {
      if (leave.isWorkDay === undefined || !leave.fromDate || !leave.toDate) continue
      if (leave.fromDate < bounds.from || leave.toDate > bounds.to) continue
      counts.set(leave.id, (counts.get(leave.id) ?? 0) + (leave.isWorkDay ? 1 : 0))
    }
    return counts
  }, [days, bounds.from, bounds.to])

  const siteByEmployee = useMemo(() => new Map(employees.map((e) => [e.id, e.branch])), [employees])

  const orderedLeaves = useMemo(() => {
    const groups: CalendarLeave[][] = LEAVE_GROUPS.map(() => [])
    for (const leave of monthLeaves) {
      const phase = leaveProgress(leave.fromDate, leave.toDate, today)?.phase
      const index = leave.status !== 'APPROVED' ? 0 : phase === 'current' ? 1 : phase === 'past' ? 3 : 2
      groups[index].push(leave)
    }
    return groups.flatMap((rows, group) => rows.map((leave) => ({ leave, group })))
  }, [monthLeaves, today])

  const list = usePagedList(orderedLeaves, {
    text: ({ leave }) =>
      `${leave.employee.firstName} ${leave.employee.lastName} ${leave.leaveType} ${siteByEmployee.get(leave.employee.id) ?? ''}`,
    resetKey: `${bounds.from}|${branchId}`,
  })
  const leaveGroups = LEAVE_GROUPS.map((title, group) => ({
    title,
    total: list.filtered.filter((item) => item.group === group).length,
    rows: list.rows.filter((item) => item.group === group).map((item) => item.leave),
  })).filter((group) => group.rows.length > 0)

  const monthLabel = useMemo(() => {
    const d = new Date(Date.UTC(year, month - 1, 1))
    return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  }, [year, month])

  return (
    <div className="space-y-4" data-tour="manager-leaves">
      <PageHeader
        breadcrumbs={[{ label: 'Équipe', href: '/' }, { label: 'Calendrier des congés' }]}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/planning" className={secondaryBtnClass}>
              <i className="fa-solid fa-calendar-days" />
              Planning
            </Link>
            <Link href="/manager/inbox" className={secondaryBtnClass}>
              À traiter
            </Link>
          </div>
        }
      />

      <ApiErrorBanner message={error} />

      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-surface-card shadow-sm dark:border-border-dark dark:bg-surface-card-dark">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200/80 px-4 py-3 dark:border-border-dark">
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => move(-1)} className={navBtnClass} aria-label="Mois précédent">
              <i className="fa-solid fa-chevron-left" />
            </button>
            <p className="min-w-36 text-center text-sm font-semibold text-slate-900 first-letter:uppercase dark:text-white">
              {monthLabel}
            </p>
            <button type="button" onClick={() => move(1)} className={navBtnClass} aria-label="Mois suivant">
              <i className="fa-solid fa-chevron-right" />
            </button>
          </div>

          {branchOptions.length > 1 || branchId ? (
            <div className="min-w-48 flex-1 sm:max-w-xs">
              <SelectSearch
                instanceId="manager-leaves-branch"
                variant="toolbar"
                options={branchOptions}
                value={findOption(branchOptions, branchId)}
                onChange={(opt) => setBranchId(opt?.value ?? '')}
                placeholder="Tous les sites"
                isClearable={Boolean(branchId)}
              />
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-2.5 dark:border-border-dark">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {monthLeaves.length} congé{monthLeaves.length === 1 ? '' : 's'}
            {loading ? <span className="text-slate-400"> · Chargement…</span> : null}
          </p>
          <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded bg-emerald-200 dark:bg-emerald-800/80" /> Approuvé
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded bg-amber-200 dark:bg-amber-800/80" /> En attente
            </span>
          </div>
        </div>

        <div className="border-b border-slate-200/80 p-4 dark:border-border-dark">
          <div className="grid grid-cols-7 gap-2">
            {weekdayLabels().map((label) => (
              <div
                key={label}
                className="py-1 text-center text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                {label}
              </div>
            ))}
            {cells.map(({ iso, inMonth, day }) => {
              // Un jour de repos n'est pas un jour de congé.
              const leaves = day?.leaves.filter((leave) => leave.isWorkDay !== false) ?? []
              return (
              <div
                key={iso}
                className={`min-h-28 rounded-lg border p-2 text-xs ${
                  inMonth
                    ? 'border-slate-200/80 bg-surface dark:border-border-dark dark:bg-surface-elevated-dark/40'
                    : 'border-transparent bg-surface/50 text-slate-400 dark:bg-surface-dark/40 dark:text-slate-600'
                }`}
              >
                <div
                  aria-current={iso === today ? 'date' : undefined}
                  className={`mb-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full font-semibold ${
                    iso === today
                      ? 'bg-primary px-1 text-white'
                      : inMonth
                      ? 'text-slate-800 dark:text-slate-100'
                      : 'text-slate-400 dark:text-slate-600'
                  }`}
                >
                  {Number(iso.slice(8))}
                </div>
                {leaves.slice(0, LEAVES_PER_DAY).map((leave) => (
                  <Link
                    key={`${iso}-${leave.id}`}
                    href={`/leaves/${leave.id}`}
                    className={`mb-0.5 block truncate rounded px-1 py-0.5 text-[10px] hover:opacity-80 ${leaveStatusClass(leave.status)}`}
                    title={`${leave.employee.firstName} ${leave.employee.lastName} — ${leave.leaveType}`}
                  >
                    {leave.employee.firstName} {leave.employee.lastName?.[0]}.
                  </Link>
                ))}
                {leaves.length > LEAVES_PER_DAY ? (
                  <span
                    className="block px-1 text-[10px] text-slate-500 dark:text-slate-400"
                    title={leaves
                      .slice(LEAVES_PER_DAY)
                      .map((leave) => `${leave.employee.firstName} ${leave.employee.lastName}`)
                      .join(', ')}
                  >
                    +{leaves.length - LEAVES_PER_DAY}
                  </span>
                ) : null}
              </div>
              )
            })}
          </div>
        </div>

        {loading && days.length === 0 ? (
          <div className="space-y-4 p-4" role="status" aria-label="Chargement des congés">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <SkeletonBlock className="size-9 rounded-full!" />
                <SkeletonBlock className="h-3 w-40" />
                <SkeletonBlock className="ms-auto h-3 w-56" />
              </div>
            ))}
          </div>
        ) : monthLeaves.length === 0 ? (
          <EmptyState icon="fa-solid fa-umbrella-beach" title={`Aucun congé en ${monthLabel}`}>
            {branchId
              ? 'Personne n’est en congé sur ce site ce mois-ci.'
              : 'Les congés approuvés et les demandes en attente s’affichent ici.'}
          </EmptyState>
        ) : (
          <>
          <ListSearch list={list} placeholder="Rechercher un congé" className="m-4" />
          {leaveGroups.map((group) => (
            <section key={group.title}>
              <h3 className="border-b border-slate-200/80 bg-slate-50/80 px-4 py-2 text-sm font-semibold text-slate-700 dark:border-border-dark dark:bg-white/3 dark:text-slate-200">
                {group.title}{' '}
                <span className="font-normal text-slate-500 dark:text-slate-400">{group.total}</span>
              </h3>
              <ul className="divide-y divide-slate-200/80 border-b border-slate-200/80 dark:divide-border-dark dark:border-border-dark">
                {group.rows.map((leave) => (
                  <LeaveListItem
                    key={leave.id}
                    leave={leave}
                    workDays={workDaysByLeave.get(leave.id)}
                    site={siteByEmployee.get(leave.employee.id)}
                    today={today}
                  />
                ))}
              </ul>
            </section>
          ))}
          <ListFooter list={list} entityLabel="congés" />
          </>
        )}
      </div>
    </div>
  )
}
