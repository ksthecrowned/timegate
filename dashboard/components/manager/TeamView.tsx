'use client'

import { usePagedList } from '@/lib/hooks/use-paged-list'
import { ListFooter } from '@/components/ui/PagedList'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import {
  TEAM_STATUS_STYLES,
  TeamSummaryCard,
} from '@/components/manager/TeamSummaryCard'
import { ApiErrorBanner } from '@/components/timegate/ui'
import { DateField, SelectSearch } from '@/components/ui/FormField'
import IconMenuDropdown from '@/components/ui/IconMenuDropdown'
import type { SelectOption } from '@/components/ui/select-search-types'
import { isIsoDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import { findOption, toSelectOptions } from '@/lib/select-options'
import { listBranches } from '@/lib/timegate/branches'
import {
  getManagerTeamToday,
  TEAM_STATUS_LABELS,
  type TeamMemberStatus,
  type TeamTodayMember,
} from '@/lib/timegate/manager'
import { formatMinutes } from '@/lib/timegate/timesheets'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

function isoTodayLocal(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + deltaDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatDateLabel(iso: string, todayIso: string): string {
  if (iso === todayIso) return "Aujourd'hui"
  if (iso === shiftIsoDate(todayIso, -1)) return 'Hier'
  if (iso === shiftIsoDate(todayIso, 1)) return 'Demain'
  const d = new Date(`${iso}T12:00:00`)
  return d.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

function memberInitials(member: TeamTodayMember): string {
  const fromEmployee = `${member.employee?.firstName?.[0] ?? ''}${member.employee?.lastName?.[0] ?? ''}`.toUpperCase()
  if (fromEmployee.trim()) return fromEmployee
  const parts = member.employeeName.trim().split(/\s+/)
  const a = parts[0]?.[0] ?? ''
  const b = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : ''
  return `${a}${b}`.toUpperCase() || '?'
}

function formatLastEvent(iso: string | null, timeZone?: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone })
}

const LAST_EVENT_LABELS: Record<string, string> = {
  CHECK_IN: 'arrivée',
  CHECK_OUT: 'départ',
  BREAK_START: 'début pause',
  BREAK_END: 'reprise',
}

function formatLastEventLine(
  at: string | null,
  type: string | null,
  timeZone?: string,
): string | null {
  const time = formatLastEvent(at, timeZone)
  if (!time) return null
  const kind = type ? LAST_EVENT_LABELS[type] : null
  return kind ? `${kind} ${time}` : `dernier pointage ${time}`
}

type SummaryCardDef = {
  key: TeamMemberStatus | 'ALL'
  label: string
  value: number
  icon: string
  accent: string
}

/** Présence d'une journée. `aside` se place à côté de la liste. */
export default function TeamView({ aside, refreshKey = 0 }: { aside?: ReactNode; refreshKey?: number }) {
  const today = useMemo(() => isoTodayLocal(), [])
  const router = useRouter()
  const searchParams = useSearchParams()
  const [date, setDateState] = useState(() => {
    const fromUrl = searchParams.get('date')
    return isIsoDate(fromUrl) ? fromUrl : today
  })
  const setDate = (value: string) => {
    setDateState(isIsoDate(value) ? value : today)
  }
  const [branchId, setBranchId] = useState(searchParams.get('branchId') || '')
  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([])
  const [members, setMembers] = useState<TeamTodayMember[]>([])
  const [summary, setSummary] = useState<Record<string, number> | null>(null)
  const [statusFilter, setStatusFilter] = useState<TeamMemberStatus | 'ALL'>(() => {
    const raw = searchParams.get('status')
    if (raw === 'ALL') return 'ALL'
    if (raw && raw in TEAM_STATUS_LABELS) return raw as TeamMemberStatus
    return 'ALL'
  })
  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const isFuture = date > today

  useEffect(() => {
    void fetchAllPages(listBranches, {}).then((res) => setBranchOptions(toSelectOptions(res.data)))
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await getManagerTeamToday({
        date,
        ...(branchId ? { branchId } : {}),
      })
      setMembers(res.members)
      setSummary(res.summary)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Chargement impossible.')
    } finally {
      setLoading(false)
    }
  }, [date, branchId])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  // Keep shareable filters in the URL (date / branch / status / q).
  useEffect(() => {
    const params = new URLSearchParams()
    if (date && date !== today) params.set('date', date)
    if (branchId) params.set('branchId', branchId)
    if (statusFilter !== 'ALL') params.set('status', statusFilter)
    if (query.trim()) params.set('q', query.trim())
    const qs = params.toString()
    router.replace(qs ? `/?${qs}` : '/', { scroll: false })
  }, [date, branchId, statusFilter, query, today, router])

  // Live refresh while viewing today.
  useEffect(() => {
    if (date !== today) return
    const id = window.setInterval(() => {
      void load()
    }, 60_000)
    return () => window.clearInterval(id)
  }, [date, today, load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return members.filter((m) => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false
      if (!q) return true
      const hay = [
        m.employeeName,
        m.department,
        m.branch?.name,
        TEAM_STATUS_LABELS[m.status],
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [members, statusFilter, query])

  const list = usePagedList(filtered, { resetKey: [date, branchId, statusFilter, query].join('|') })

  const summaryCards: SummaryCardDef[] = useMemo(() => {
    const cards: SummaryCardDef[] = [
      {
        key: 'ALL',
        label: 'Total',
        value: summary?.total ?? 0,
        icon: 'fa-users',
        accent: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
      },
      {
        key: 'PRESENT',
        label: 'Présents',
        value: summary?.present ?? 0,
        icon: 'fa-circle-check',
        accent: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
      },
    ]

    if (!isFuture) {
      cards.push({
        key: 'ABSENT',
        label: 'Absents',
        value: summary?.absent ?? 0,
        icon: 'fa-user-xmark',
        accent: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
      })
    }

    cards.push({
      key: 'EXPECTED',
      label: 'Prévus',
      value: summary?.expected ?? 0,
      icon: 'fa-calendar-day',
      accent: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
    })

    cards.push({
      key: 'OFF',
      label: 'Repos / férié',
      value: summary?.off ?? 0,
      icon: 'fa-moon',
      accent: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
    })

    cards.push(
      {
        key: 'LATE',
        label: 'Non arrivés',
        value: summary?.late ?? 0,
        icon: 'fa-clock',
        accent: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
      },
      {
        key: 'ON_BREAK',
        label: 'En pause',
        value: summary?.onBreak ?? 0,
        icon: 'fa-mug-saucer',
        accent: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
      },
      {
        key: 'ON_LEAVE',
        label: 'Congés',
        value: summary?.onLeave ?? 0,
        icon: 'fa-umbrella-beach',
        accent: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300',
      },
      {
        key: 'REVIEW_REQUIRED',
        label: 'À valider',
        value: summary?.reviewRequired ?? 0,
        icon: 'fa-triangle-exclamation',
        accent: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
      },
    )

    return cards
  }, [summary, isFuture])

  const datePresets = [
    { label: 'Hier', value: shiftIsoDate(today, -1) },
    { label: "Aujourd'hui", value: today },
    { label: 'Demain', value: shiftIsoDate(today, 1) },
  ]

  return (
    <div className="space-y-4" data-tour="manager-team">
      <ApiErrorBanner message={error} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none">
        {summaryCards.map((card) => (
          // Sur téléphone, les compteurs à zéro ne prennent pas de place.
          <div key={card.key} className={card.value === 0 && statusFilter !== card.key ? 'hidden sm:block' : ''}>
          <TeamSummaryCard
            label={card.label}
            value={card.value}
            icon={card.icon}
            accent={card.accent}
            active={statusFilter === card.key}
            onClick={() => setStatusFilter(statusFilter === card.key ? 'ALL' : card.key)}
          />
          </div>
        ))}
      </div>

      <div className={aside ? 'grid items-start gap-4 lg:grid-cols-3' : ''}>
      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-surface-card shadow-sm dark:border-border-dark dark:bg-surface-card-dark lg:col-span-2">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200/80 px-4 py-3 dark:border-border-dark">
          <div className="min-w-40">
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              Date
            </label>
            <DateField
              variant="toolbar"
              value={date}
              onChange={setDate}
              placeholder="Date"
            />
          </div>

          {branchOptions.length > 1 || branchId ? (
            <div className="min-w-48 flex-1 sm:max-w-xs">
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                Site
              </label>
              <SelectSearch
                instanceId="manager-team-branch"
                variant="toolbar"
                options={branchOptions}
                value={findOption(branchOptions, branchId)}
                onChange={(opt) => setBranchId(opt?.value ?? '')}
                placeholder="Tous"
                isClearable={Boolean(branchId)}
              />
            </div>
          ) : null}

          <div className="min-w-48 flex-1 sm:max-w-sm">
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              Recherche
            </label>
            <div className="relative">
              <i className="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nom, site, statut…"
                className="block w-full rounded-lg border border-slate-200/80 bg-surface py-2 pl-9 pr-3 text-sm focus:border-primary focus:ring-primary dark:border-border-dark dark:bg-surface-dark dark:text-slate-200"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-0.5">
            <IconMenuDropdown
              options={datePresets}
              value={date}
              onChange={setDate}
              ariaLabel="Raccourcis de date"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-2.5 dark:border-border-dark">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">
              {formatDateLabel(date, today)}
            </span>
            <span className="text-slate-400"> · </span>
            {filtered.length} employé{filtered.length === 1 ? '' : 's'}
            {statusFilter !== 'ALL' ? (
              <span className="text-slate-400">
                {' '}
                · filtre « {TEAM_STATUS_LABELS[statusFilter]} »
              </span>
            ) : null}
          </p>
        </div>

        <div className="min-h-60">
          {loading && members.length === 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-border-dark">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <div className="size-10 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-2.5 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                  <div className="h-6 w-20 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex min-h-96 flex-col items-center justify-center gap-2 px-6 text-center">
              <div className="mb-2 flex size-14 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-white/10">
                <i className="fa-solid fa-users text-2xl" />
              </div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                Aucun employé
              </p>
              <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">
                Aucun résultat pour ce filtre ou ce site.
              </p>
              {statusFilter !== 'ALL' || query ? (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('ALL')
                    setQuery('')
                  }}
                  className="mt-2 text-sm font-medium text-primary hover:underline"
                >
                  Réinitialiser les filtres
                </button>
              ) : null}
            </div>
          ) : (
            <>
            <ul className="divide-y divide-slate-100 dark:divide-border-dark">
              {list.rows.map((member) => {
                const style = TEAM_STATUS_STYLES[member.status]
                const lastLine = formatLastEventLine(
                  member.lastEventAt,
                  member.lastEventType,
                  member.timeZone,
                )
                const metaParts = [
                  member.branch?.name,
                  member.department,
                  lastLine,
                  member.workedMinutes > 0
                    ? `${formatMinutes(member.workedMinutes)} travaillées`
                    : null,
                ].filter(Boolean)
                return (
                  <li
                    key={member.employeeId}
                    className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50/80 dark:hover:bg-white/3"
                  >
                    <div className="relative shrink-0">
                      <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary dark:bg-primary/20 dark:text-accent">
                        {memberInitials(member)}
                      </div>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-white dark:border-surface-card-dark ${style.dot}`}
                        title={TEAM_STATUS_LABELS[member.status]}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900 dark:text-white">
                        {member.employeeName}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {metaParts.join(' · ') || '—'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {member.lateMinutes > 0 ? (
                        <span
                          className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-200"
                          title="Retard à l’arrivée par rapport à l’heure prévue"
                        >
                          Retard {formatMinutes(member.lateMinutes)}
                        </span>
                      ) : null}
                      {member.pendingReviewEvents > 0 ? (
                        <Link
                          href="/manager/inbox"
                          className="text-xs font-medium text-orange-600 hover:underline dark:text-orange-300"
                        >
                          {member.pendingReviewEvents} à valider
                        </Link>
                      ) : null}
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.badge}`}
                      >
                        <i className={`fa-solid ${style.icon} text-[10px] opacity-80`} aria-hidden />
                        {TEAM_STATUS_LABELS[member.status]}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
            <ListFooter list={list} entityLabel="employés" />
            </>
          )}
        </div>
      </div>
      {aside ? <div className="space-y-4">{aside}</div> : null}
      </div>
    </div>
  )
}
