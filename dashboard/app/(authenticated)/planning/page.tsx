'use client'

import { usePagedList } from '@/lib/hooks/use-paged-list'
import { ListFooter, ListSearch } from '@/components/ui/PagedList'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import PlanningCellDialog, { type SelectedCell } from '@/components/timegate/PlanningCellDialog'
import { ApiErrorBanner } from '@/components/timegate/ui'
import { SelectSearch } from '@/components/ui/FormField'
import PageHeader from '@/components/ui/PageHeader'
import type { SelectOption } from '@/components/ui/select-search-types'
import { toIsoDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import { findOption, toSelectOptions } from '@/lib/select-options'
import { listBranches } from '@/lib/timegate/branches'
import {
  getPlanningCalendar,
  type PlanningCalendar,
  type PlanningCalendarDay,
  type PlanningEmployee,
} from '@/lib/timegate/planning'
import {
  periodAround,
  plannedCount,
  planningCell,
  shiftHour,
  shiftPeriod,
  shortHour,
  type PlanningCell,
} from '@/lib/timegate/planning-grid'
import { listShiftTypes } from '@/lib/timegate/shift-types'
import type { ShiftType } from '@/lib/timegate/types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type View = 'week' | 'month'

/** Une teinte par horaire. Le corail reste réservé aux retards et absences. */
const SHIFT_TONES = [
  'bg-[#cfe4ff] text-[#0b1f4b] dark:bg-[#1273eb]/30 dark:text-[#cfe4ff]',
  'bg-[#0b1f4b] text-white dark:bg-[#0b1f4b] dark:text-[#cfe4ff]',
  'bg-[#e4dcff] text-[#3b2a7a] dark:bg-violet-500/25 dark:text-violet-200',
  'bg-[#1273eb] text-white',
  'bg-slate-200 text-slate-800 dark:bg-slate-600/60 dark:text-slate-100',
]

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  utc(iso).toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' })
const isWeekend = (iso: string) => [0, 6].includes(utc(iso).getUTCDay())

function periodLabel(from: string, to: string, view: View): string {
  if (view === 'month') return format(from, { month: 'long', year: 'numeric' })
  return `${format(from, { day: 'numeric', month: 'short' })} – ${format(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
}

function describe(cell: PlanningCell): string {
  if (cell.kind === 'off') return 'Repos'
  if (cell.kind === 'holiday') return cell.label
  if (cell.kind === 'leave') return `${cell.label}${cell.pending ? ', en attente' : ''}`
  const { shiftType, shiftLocation } = cell.shift
  return [
    `${shiftType.name}, ${shiftHour(shiftType.startTime)}–${shiftHour(shiftType.endTime)}`,
    shiftLocation?.name,
    cell.pendingLeave ? 'congé demandé' : null,
  ]
    .filter(Boolean)
    .join(', ')
}

function CellContent({ cell, tone, compact }: { cell: PlanningCell; tone: string; compact: boolean }) {
  if (cell.kind === 'off') return <span className="text-slate-300 dark:text-slate-600">·</span>
  if (cell.kind === 'shift') {
    const { shiftType } = cell.shift
    return (
      <span className={`relative block rounded-md px-1.5 py-1.5 leading-tight ${tone}`}>
        <span className="block font-semibold tabular-nums">
          {compact
            ? shortHour(shiftType.startTime)
            : `${shiftHour(shiftType.startTime)}–${shiftHour(shiftType.endTime)}`}
        </span>
        {compact ? null : <span className="block truncate text-[11px] opacity-80">{shiftType.name}</span>}
        {cell.pendingLeave ? (
          <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-white bg-violet-500 dark:border-surface-card-dark" />
        ) : null}
      </span>
    )
  }
  return (
    <span
      className={`block truncate rounded-md border border-dashed px-1 py-1.5 text-[11px] leading-tight ${
        cell.kind === 'leave'
          ? 'border-violet-300 text-violet-700 dark:border-violet-500/60 dark:text-violet-300'
          : 'border-slate-300 text-slate-500 dark:border-slate-600 dark:text-slate-400'
      }`}
    >
      {compact ? (cell.kind === 'leave' ? 'C' : 'F') : cell.label}
      {!compact && cell.kind === 'leave' && cell.pending ? ' ?' : ''}
    </span>
  )
}

export default function PlanningPage() {
  const { canWrite } = useSubscriptionAccess()
  const today = useMemo(() => toIsoDate(new Date()), [])
  const [view, setView] = useState<View>('week')
  const [anchor, setAnchor] = useState(today)
  const [branchId, setBranchId] = useState('')
  const [calendar, setCalendar] = useState<PlanningCalendar | null>(null)
  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([])
  const [shiftTypes, setShiftTypes] = useState<ShiftType[]>([])
  const [selected, setSelected] = useState<SelectedCell | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const { from, to } = useMemo(() => periodAround(anchor, view), [anchor, view])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setCalendar(await getPlanningCalendar({ from, to, ...(branchId ? { branchId } : {}) }))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Chargement impossible')
    } finally {
      setLoading(false)
    }
  }, [from, to, branchId])

  useEffect(() => {
    void fetchAllPages(listBranches, {})
      .then((res) => setBranchOptions(toSelectOptions(res.data)))
      .catch(() => {})
    void fetchAllPages(listShiftTypes, {})
      .then((res) => setShiftTypes(res.data))
      .catch(() => {})
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Le mois déborde à droite : on l'ouvre sur aujourd'hui.
  const todayColumn = useRef<HTMLTableCellElement>(null)
  useEffect(() => {
    if (view === 'month') todayColumn.current?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [calendar, view])

  const days = calendar?.days ?? []
  const employees = useMemo(() => calendar?.employees ?? [], [calendar])
  const ids = employees.map((employee) => employee.id)
  const compact = view === 'month'
  const list = usePagedList(employees, {
    text: (employee) => `${employee.firstName} ${employee.lastName} ${employee.branch ?? ''}`,
    resetKey: branchId,
  })

  /** Horaires visibles sur la période : ils donnent la légende et les teintes. */
  const legend = useMemo(() => {
    const seen = new Map<string, string>()
    for (const day of calendar?.days ?? []) {
      for (const { shiftType } of day.assignments) seen.set(shiftType.id, shiftType.name)
    }
    return [...seen].sort((a, b) => a[1].localeCompare(b[1], 'fr'))
  }, [calendar])
  const toneOf = (cell: PlanningCell) =>
    cell.kind === 'shift'
      ? SHIFT_TONES[legend.findIndex(([id]) => id === cell.shift.shiftType.id) % SHIFT_TONES.length]
      : ''

  // Sur téléphone, une journée à la fois.
  const phoneDay = days.find((day) => day.date === anchor) ?? days[0]

  function cellButton(day: PlanningCalendarDay, employee: PlanningEmployee) {
    const cell = planningCell(day, employee.id)
    const content = <CellContent cell={cell} tone={toneOf(cell)} compact={compact} />
    const label = `${employee.firstName} ${employee.lastName}, ${format(day.date, { weekday: 'long', day: 'numeric', month: 'long' })} : ${describe(cell)}`
    if (!canWrite) return <div title={label}>{content}</div>
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={() => setSelected({ employee, date: day.date, cell })}
        className="block w-full rounded-md hover:ring-2 hover:ring-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {content}
      </button>
    )
  }

  const arrowClass =
    'inline-flex size-9 items-center justify-center rounded-lg border border-slate-200/80 text-slate-600 hover:border-primary/40 hover:text-primary dark:border-border-dark dark:text-slate-300'

  return (
    <div className="space-y-4" data-tour="planning">
      <PageHeader breadcrumbs={[{ label: 'Planning' }]} />
      <ApiErrorBanner message={error} />

      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-surface-card shadow-sm dark:border-border-dark dark:bg-surface-card-dark">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-slate-200/80 px-4 py-3 dark:border-border-dark">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Période précédente" className={arrowClass} onClick={() => setAnchor(shiftPeriod(anchor, view, -1))}>
              <i className="fa-solid fa-chevron-left text-xs" aria-hidden />
            </button>
            <button type="button" aria-label="Période suivante" className={arrowClass} onClick={() => setAnchor(shiftPeriod(anchor, view, 1))}>
              <i className="fa-solid fa-chevron-right text-xs" aria-hidden />
            </button>
            {today < from || today > to ? (
              <button type="button" onClick={() => setAnchor(today)} className="px-2 text-sm font-medium text-primary hover:underline">
                Aujourd&apos;hui
              </button>
            ) : null}
          </div>
          <p className="text-base font-semibold text-slate-900 first-letter:uppercase dark:text-white" aria-live="polite">
            {periodLabel(from, to, view)}
          </p>

          <div className="ms-auto flex w-full flex-wrap items-center gap-3 sm:w-auto">
            <ListSearch list={list} placeholder="Rechercher un employé" className="sm:w-56" />
            {branchOptions.length > 1 || branchId ? (
              <div className="min-w-44 flex-1">
                <SelectSearch
                  instanceId="planning-branch"
                  variant="toolbar"
                  options={branchOptions}
                  value={findOption(branchOptions, branchId)}
                  onChange={(opt) => setBranchId(opt?.value ?? '')}
                  placeholder="Tous les sites"
                  isClearable={Boolean(branchId)}
                />
              </div>
            ) : null}
            <div className="hidden rounded-lg bg-slate-100 p-1 md:flex dark:bg-white/10" role="group" aria-label="Affichage">
              {(['week', 'month'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                    view === key
                      ? 'bg-white text-primary shadow-sm dark:bg-surface-card-dark dark:text-accent'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {key === 'week' ? 'Semaine' : 'Mois'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {employees.length === 0 ? (
          <p className="px-4 py-16 text-center text-sm text-slate-500 dark:text-slate-400">
            {loading ? 'Chargement…' : 'Aucun employé actif ici.'}
          </p>
        ) : (
          <>
            {/* Ordinateur : employés en lignes, jours en colonnes */}
            <div className={`hidden overflow-x-auto transition-opacity md:block ${loading ? 'opacity-60' : ''}`}>
              <table className={`w-full border-separate border-spacing-0 text-xs ${compact ? '' : 'table-fixed'}`}>
                <thead>
                  <tr>
                    <th scope="col" className="sticky left-0 z-10 w-44 min-w-44 border-b border-slate-200/80 bg-surface-card px-4 py-2 text-left font-medium text-slate-500 dark:border-border-dark dark:bg-surface-card-dark">
                      Employé
                    </th>
                    {days.map((day) => (
                      <th
                        key={day.date}
                        scope="col"
                        ref={day.date === today ? todayColumn : undefined}
                        className={`border-b border-slate-200/80 px-1 py-2 text-center font-medium dark:border-border-dark ${compact ? 'min-w-9' : ''} ${isWeekend(day.date) ? 'bg-slate-50 dark:bg-white/3' : ''}`}
                      >
                        <span className="block text-slate-500">
                          {format(day.date, { weekday: compact ? 'narrow' : 'short' })}
                        </span>
                        <span
                          className={`mt-0.5 inline-flex size-6 items-center justify-center rounded-full text-sm ${
                            day.date === today ? 'bg-primary font-bold text-white' : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {Number(day.date.slice(8))}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((employee) => (
                    <tr key={employee.id}>
                      <th scope="row" className="sticky left-0 z-10 border-b border-slate-100 bg-surface-card px-4 py-1.5 text-left font-normal dark:border-border-dark dark:bg-surface-card-dark">
                        <span className="block max-w-40 truncate text-sm font-medium text-slate-900 dark:text-white">
                          {employee.firstName} {employee.lastName}
                        </span>
                        <span className="block max-w-40 truncate text-[11px] text-slate-500">{employee.branch}</span>
                      </th>
                      {days.map((day) => (
                        <td
                          key={day.date}
                          className={`border-b border-slate-100 p-0.5 text-center dark:border-border-dark ${isWeekend(day.date) ? 'bg-slate-50 dark:bg-white/3' : ''}`}
                        >
                          {cellButton(day, employee)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" className="sticky left-0 z-10 bg-surface-card px-4 py-2.5 text-left font-medium text-slate-500 dark:bg-surface-card-dark">
                      Personnes prévues
                    </th>
                    {days.map((day) => (
                      <td key={day.date} className={`py-2.5 text-center text-sm font-semibold tabular-nums text-slate-900 dark:text-white ${isWeekend(day.date) ? 'bg-slate-50 dark:bg-white/3' : ''}`}>
                        {plannedCount(day, ids)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Téléphone : une journée, choisie dans la semaine */}
            <div className={`transition-opacity md:hidden ${loading ? 'opacity-60' : ''}`}>
              <div className="flex gap-1 overflow-x-auto border-b border-slate-200/80 p-2 dark:border-border-dark">
                {days.map((day) => (
                  <button
                    key={day.date}
                    type="button"
                    aria-pressed={day === phoneDay}
                    onClick={() => setAnchor(day.date)}
                    className={`min-w-11 flex-1 rounded-lg py-1.5 text-center text-xs ${
                      day === phoneDay ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="block">{format(day.date, { weekday: 'short' })}</span>
                    <span className="block text-base font-semibold">{Number(day.date.slice(8))}</span>
                  </button>
                ))}
              </div>
              {phoneDay ? (
                <>
                  <p className="px-4 pt-3 text-sm text-slate-500">
                    {plannedCount(phoneDay, ids)} prévu{plannedCount(phoneDay, ids) > 1 ? 's' : ''} sur {employees.length}
                  </p>
                  <ul className="divide-y divide-slate-100 dark:divide-border-dark">
                    {list.rows.map((employee) => (
                      <li key={employee.id} className="flex items-center justify-between gap-3 px-4 py-2">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">
                            {employee.firstName} {employee.lastName}
                          </span>
                          <span className="block truncate text-xs text-slate-500">{employee.branch}</span>
                        </span>
                        <span className="w-36 shrink-0 text-center text-xs">{cellButton(phoneDay, employee)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
            <ListFooter list={list} entityLabel="employés" />
          </>
        )}

        <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200/80 px-4 py-3 text-xs text-slate-600 dark:border-border-dark dark:text-slate-400">
          {legend.map(([id, name], index) => (
            <span key={id} className="inline-flex items-center gap-1.5">
              <span className={`size-3 rounded ${SHIFT_TONES[index % SHIFT_TONES.length]}`} /> {name}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded border border-dashed border-violet-400" /> Congé
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-violet-500" /> Congé demandé
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded border border-dashed border-slate-400" /> Férié
          </span>
          {canWrite ? <span className="md:ms-auto">Cliquez sur une case pour changer l&apos;horaire.</span> : null}
        </div>
      </div>

      {selected ? (
        <PlanningCellDialog
          key={`${selected.employee.id}-${selected.date}`}
          selected={selected}
          shiftTypes={shiftTypes}
          today={today}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null)
            void load()
          }}
        />
      ) : null}
    </div>
  )
}
