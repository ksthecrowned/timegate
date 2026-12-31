'use client'

import InboxRow, { type LeaveDecision } from '@/components/manager/InboxRow'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { ApiErrorBanner, primaryBtnClass } from '@/components/timegate/ui'
import { ListPagination } from '@/components/ui/ListPagination'
import { SelectSearch } from '@/components/ui/SelectSearch'
import type { SelectOption } from '@/components/ui/select-search-types'
import { toIsoDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import { isModuleEnabled } from '@/lib/modules'
import { findOption, toSelectOptions } from '@/lib/select-options'
import { listBranches } from '@/lib/timegate/branches'
import { overlappingLeaveIds, validatableMinutes } from '@/lib/timegate/inbox-item'
import { decideLeave } from '@/lib/timegate/leaves'
import {
  bulkReviewAttendanceEvents,
  getManagerInbox,
  type InboxItemType,
  type ManagerInboxItem,
} from '@/lib/timegate/manager'
import { getTimesheet, overrideTimesheet } from '@/lib/timegate/timesheets'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'

const ALL_BRANCHES_OPTION: SelectOption = { value: '', label: 'Tous les sites' }
const PAGE_SIZE = 20

type TabKey = InboxItemType | 'ALL'

const TABS: Array<{
  key: TabKey
  label: string
  countKey: keyof ManagerInboxCounts
  icon: string
}> = [
  { key: 'ALL', label: 'Tout', countKey: 'total', icon: 'fa-inbox' },
  { key: 'ATTENDANCE_EVENT', label: 'Pointages', countKey: 'attendanceEvents', icon: 'fa-fingerprint' },
  { key: 'TIMESHEET_DAY', label: 'Feuilles de temps', countKey: 'timesheetDays', icon: 'fa-calendar-day' },
  { key: 'LEAVE', label: 'Congés', countKey: 'leaves', icon: 'fa-umbrella-beach' },
  ...(isModuleEnabled('shift_swaps')
    ? [
        {
          key: 'SHIFT_SWAP' as const,
          label: 'Échanges',
          countKey: 'shiftSwaps' as const,
          icon: 'fa-right-left',
        },
      ]
    : []),
  { key: 'PUNCH_CLAIM', label: 'Réclamations', countKey: 'punchClaims', icon: 'fa-flag' },
]

type ManagerInboxCounts = {
  attendanceEvents: number
  timesheetDays: number
  leaves: number
  shiftSwaps: number
  punchClaims: number
  expiredLeaves?: number
  total: number
}

type InboxMeta = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export default function InboxApprovalsPanel() {
  const [branchId, setBranchId] = useState('')
  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([ALL_BRANCHES_OPTION])
  const [items, setItems] = useState<ManagerInboxItem[]>([])
  const [counts, setCounts] = useState<Partial<ManagerInboxCounts>>({})
  const [meta, setMeta] = useState<InboxMeta>({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 })
  const searchParams = useSearchParams()
  const [tab, setTab] = useState<TabKey>(
    () => TABS.find((t) => t.key === searchParams.get('type'))?.key ?? 'ALL',
  )
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    void fetchAllPages(listBranches, {}).then((res) =>
      setBranchOptions([ALL_BRANCHES_OPTION, ...toSelectOptions(res.data)]),
    )
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const res = await getManagerInbox({
        page,
        limit: PAGE_SIZE,
        ...(branchId ? { branchId } : {}),
        ...(tab !== 'ALL' ? { type: tab } : {}),
      })
      if (isModuleEnabled('shift_swaps')) {
        setItems(res.items)
        setCounts(res.counts)
      } else {
        setItems(res.items.filter((item) => item.type !== 'SHIFT_SWAP'))
        setCounts({ ...res.counts, total: res.counts.total - res.counts.shiftSwaps })
      }
      setMeta(
        res.meta ?? {
          page,
          limit: PAGE_SIZE,
          total: res.items.length,
          totalPages: 1,
        },
      )
      setSelected(new Set())
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Chargement impossible.')
    } finally {
      setLoading(false)
    }
  }, [branchId, page, tab])

  useEffect(() => {
    void load()
  }, [load])

  function changeTab(next: TabKey) {
    setTab(next)
    setPage(1)
  }

  function changeBranch(next: string) {
    setBranchId(next)
    setPage(1)
  }

  const today = toIsoDate(new Date())
  const overlaps = useMemo(() => overlappingLeaveIds(items), [items])
  // Un lot ne contient que ce qui se valide tel quel, avec ses heures sous les yeux.
  const batchable = items.filter((i) => i.type === 'ATTENDANCE_EVENT' || validatableMinutes(i) != null)
  const allSelected = batchable.length > 0 && batchable.every((i) => selected.has(i.id))

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  /** Valide les heures affichées ; si elles ont changé entre-temps, la journée reste à traiter. */
  async function validateDay(item: ManagerInboxItem) {
    const day = await getTimesheet(item.id)
    if (day.workedMinutes !== validatableMinutes(item)) {
      throw new Error('Les heures ont changé depuis l’affichage. Vérifiez-les avant de valider.')
    }
    await overrideTimesheet(item.id, {
      workedMinutes: day.workedMinutes,
      lateMinutes: day.lateMinutes,
      breakMinutes: day.breakMinutes,
      overtimeMinutes: day.overtimeMinutes,
      reason: 'Heures validées sans changement',
    })
  }

  /** Exécute, recharge la liste, puis affiche le résultat. */
  async function run(action: () => Promise<string>) {
    setSubmitting(true)
    setError('')
    setMessage('')
    try {
      const done = await action()
      await load()
      setMessage(done)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'L’action n’a pas pu être enregistrée.')
    } finally {
      setSubmitting(false)
    }
  }

  const decide = (item: ManagerInboxItem, status: LeaveDecision) =>
    run(async () => {
      await decideLeave(item.id, status)
      return `Congé ${status === 'APPROVED' ? 'accepté' : 'refusé'}. L’employé est prévenu.`
    })

  const validateSelected = () =>
    run(async () => {
      const chosen = batchable.filter((i) => selected.has(i.id))
      const events = chosen.filter((i) => i.type === 'ATTENDANCE_EVENT').map((i) => i.id)
      const days = chosen.filter((i) => i.type === 'TIMESHEET_DAY')
      let failed = 0
      if (events.length) {
        const res = await bulkReviewAttendanceEvents({ eventIds: events, status: 'ACCEPTED' }).catch(() => null)
        failed += res ? res.failed : events.length
      }
      for (let i = 0; i < days.length; i += 4) {
        const results = await Promise.allSettled(days.slice(i, i + 4).map(validateDay))
        failed += results.filter((r) => r.status === 'rejected').length
      }
      const done = chosen.length - failed
      return `${done} élément${done > 1 ? 's' : ''} validé${done > 1 ? 's' : ''}${
        failed ? `, ${failed} à revoir : ouvrez la fiche pour vérifier` : ''
      }.`
    })

  // Seuls les types en attente ont un onglet ; avec un seul type, « Tout » suffit.
  const waitingTabs = TABS.filter((t) => t.key !== 'ALL' && Number(counts[t.countKey] ?? 0) > 0)
  const visibleTabs =
    tab === 'ALL' && waitingTabs.length < 2
      ? []
      : TABS.filter((t) => t.key === 'ALL' || t.key === tab || waitingTabs.includes(t))

  const expired = tab === 'LEAVE' || tab === 'ALL' ? (counts.expiredLeaves ?? 0) : 0

  return (
    <div>
      <ApiErrorBanner message={error} />
      {message ? (
        <p className="border-b border-emerald-200/60 bg-emerald-50 px-4 py-2 text-sm text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
          {message}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 px-3 py-2 dark:border-border-dark mb-3">
        {batchable.length > 0 ? (
          <>
            <label className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? new Set() : new Set(batchable.map((i) => i.id)))}
                className="size-4 rounded border-slate-300 text-primary focus:ring-primary"
                title="Sélectionner ce qui peut être validé sur cette page"
              />
              <span className="sr-only">Tout sélectionner</span>
            </label>
            {selected.size > 0 ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void validateSelected()}
                className={`${primaryBtnClass} py-1.5! px-3! text-xs`}
              >
                {submitting ? 'Validation…' : `Valider (${selected.size})`}
              </button>
            ) : null}
            <div className="mx-1 hidden h-5 w-px bg-slate-200 sm:block dark:bg-border-dark" />
          </>
        ) : null}

        {branchOptions.length > 2 || branchId ? (
          <div className="min-w-48 flex-1 sm:max-w-xs">
            <SelectSearch
              instanceId="inbox-branch"
              variant="toolbar"
              options={branchOptions}
              value={findOption(branchOptions, branchId) ?? ALL_BRANCHES_OPTION}
              onChange={(opt) => changeBranch(opt?.value ?? '')}
              placeholder="Tous les sites"
              isClearable={Boolean(branchId)}
            />
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => void load()}
          className="ms-auto inline-flex size-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-slate-100"
          title="Actualiser"
        >
          <i className={`fa-solid fa-rotate-right ${loading ? 'fa-spin' : ''}`} />
        </button>
      </div>

      {visibleTabs.length > 0 ? (
        <div className="overflow-x-auto border-b border-slate-200/80 dark:border-border-dark">
          <nav className="flex min-w-max gap-0 px-1" role="tablist" aria-label="Types d’approbation">
            {visibleTabs.map((t) => {
              const count = Number(counts[t.countKey] ?? 0)
              const active = tab === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => changeTab(t.key)}
                  className={`relative inline-flex items-center gap-2 border-b-2 px-4 py-3 pt-0 text-sm font-medium transition-colors ${
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
                  }`}
                >
                  <i className={`fa-solid ${t.icon} text-xs opacity-70`} aria-hidden />
                  {t.label}
                  {count > 0 ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        active
                          ? 'bg-primary/15 text-primary'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                      }`}
                    >
                      {count}
                    </span>
                ) : null}
              </button>
            )
          })}
        </nav>
      </div>
      ) : null}

      {!loading && expired > 0 ? (
        <p className="border-b border-slate-200/80 px-4 py-2.5 text-sm text-slate-600 dark:border-border-dark dark:text-slate-300">
          {expired === 1
            ? '1 demande de congé est restée sans réponse et sa période est passée.'
            : `${expired} demandes de congé sont restées sans réponse et leur période est passée.`}{' '}
          <Link href="/leaves" className="font-medium text-primary hover:underline">
            Voir les demandes
          </Link>
        </p>
      ) : null}

      <div role="tabpanel" className="min-h-112">
        {loading ? (
          <div className="space-y-0 divide-y divide-slate-100 dark:divide-border-dark">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <div className="size-4 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                <div className="size-9 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-2.5 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex min-h-112 flex-col items-center justify-center gap-2 px-6 text-center">
            <div className="mb-2 flex size-14 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-white/10">
              <i className="fa-regular fa-envelope-open text-2xl" />
            </div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Rien à traiter</p>
            <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">
              Aucune approbation en attente
              {tab !== 'ALL' ? ` pour « ${TABS.find((t) => t.key === tab)?.label} »` : ''}.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-border-dark">
            {items.map((item) => (
              <InboxRow
                key={`${item.type}-${item.id}`}
                item={item}
                today={today}
                overlaps={overlaps.has(item.id)}
                busy={submitting}
                selected={selected.has(item.id)}
                onToggle={batchable.includes(item) ? () => toggle(item.id) : undefined}
                onDecideLeave={(decision) => void decide(item, decision)}
                onValidateDay={() =>
                  void run(async () => {
                    await validateDay(item)
                    return 'Journée validée.'
                  })
                }
              />
            ))}
          </ul>
        )}
      </div>

      <ListPagination
        page={meta.page}
        limit={meta.limit}
        total={meta.total}
        totalPages={meta.totalPages}
        onPageChange={setPage}
        entityLabel="éléments"
      />
    </div>
  )
}
