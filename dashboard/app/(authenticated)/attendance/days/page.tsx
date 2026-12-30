'use client'

import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import { dateTableColumn } from '@/components/timegate/date-table-column'
import { employeeTableColumn } from '@/components/timegate/employee-table-column'
import { ApiErrorBanner, primaryBtnClass } from '@/components/timegate/ui'
import ActionButtons from '@/components/ui/ActionButtons'
import DataTable, { Column } from '@/components/ui/DataTable'
import { DateField, SelectSearch } from '@/components/ui/FormField'
import PageHeader from '@/components/ui/PageHeader'
import type { SelectOption } from '@/components/ui/select-search-types'
import StatusBadge from '@/components/ui/StatusBadge'
import { attendanceStatusLabel } from '@/constants'
import { formatApiDate, parseApiDate } from '@/lib/date-utils'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useServerPaginatedList } from '@/lib/hooks/useServerPaginatedList'
import { HttpError } from '@/lib/http'
import { findOption, toSelectOptions } from '@/lib/select-options'
import {
  listAttendanceDays,
  recalculateAttendanceDays,
} from '@/lib/timegate/attendance'
import { listBranches } from '@/lib/timegate/branches'
import { lastNDaysRange } from '@/lib/timegate/period-range'
import { formatMinutes, recalculateTimesheets } from '@/lib/timegate/timesheets'
import type { AttendanceDay } from '@/lib/timegate/types'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

const DAY_STATUS_OPTIONS: SelectOption[] = ['PRESENT', 'ABSENT', 'HALF_DAY', 'ON_LEAVE', 'ON_HOLIDAY'].map(
  (value) => ({ value, label: attendanceStatusLabel(value) }),
)

const defaultRange = lastNDaysRange(30)

const duration = (minutes?: number | null) => (minutes ? formatMinutes(minutes) : '—')

const columns: Column<AttendanceDay>[] = [
  employeeTableColumn<AttendanceDay>({
    getFallbackName: (row) => row.employeeName,
  }),
  dateTableColumn<AttendanceDay>('date', 'Date', { sortable: true }),
  {
    key: 'status',
    label: 'Statut',
    render: (v, row) => (
      <span className="inline-flex items-center gap-2">
        <StatusBadge status={attendanceStatusLabel(v as string)} />
        {row.leaveType ? (
          <span className="text-xs text-slate-500">{row.leaveType.leaveTypeName}</span>
        ) : null}
        {row.timesheetStatus === 'REVIEW_REQUIRED' ? <StatusBadge status="À valider" /> : null}
      </span>
    ),
  },
  { key: 'arrival', label: 'Arrivée', sortable: true, render: (_, row) => row.arrival ?? '—' },
  { key: 'departure', label: 'Départ', sortable: true, render: (_, row) => row.departure ?? '—' },
  { key: 'breakMinutes', label: 'Pause', render: (_, row) => duration(row.breakMinutes) },
  {
    key: 'workedMinutes',
    label: 'Heures',
    sortable: true,
    render: (_, row) =>
      row.workedMinutes && row.timesheetId ? (
        <Link href={`/timesheets/${row.timesheetId}`} className="text-primary hover:underline">
          {formatMinutes(row.workedMinutes)}
        </Link>
      ) : (
        '—'
      ),
  },
  {
    key: 'lateMinutes',
    label: 'Retard',
    sortable: true,
    render: (_, row) => duration(row.lateMinutes),
  },
  {
    key: 'overtimeMinutes',
    label: 'Heures sup.',
    sortable: true,
    render: (_, row) => duration(row.overtimeMinutes),
  },
]

function formatPeriodLabel(from: string, to: string) {
  const a = formatApiDate(from)
  const b = formatApiDate(to)
  return from === to ? a : `${a} → ${b}`
}

export default function AttendanceDaysPage() {
  const { canWrite } = useSubscriptionAccess()
  const [from, setFrom] = useState(defaultRange.from)
  const [to, setTo] = useState(defaultRange.to)
  const [branchId, setBranchId] = useState('')
  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([])
  const [status, setStatus] = useState('')
  const [recalculating, setRecalculating] = useState(false)
  const [success, setSuccess] = useState('')

  const queryParams = useMemo(
    () => ({
      from,
      to,
      ...(branchId ? { branchId } : {}),
    }),
    [from, to, branchId],
  )

  const { data, total, loading, error, setError, reload, serverPagination } = useServerPaginatedList(
    listAttendanceDays,
    useMemo(() => ({ ...queryParams, ...(status ? { status } : {}) }), [queryParams, status]),
  )

  useEffect(() => {
    void fetchAllPages(listBranches, {})
      .then((res) => setBranchOptions(toSelectOptions(res.data)))
      .catch(() => {})
  }, [])

  async function handleRecalculate() {
    if (!canWrite) return
    setRecalculating(true)
    setError('')
    setSuccess('')
    try {
      const sheets = await recalculateTimesheets(queryParams)
      await recalculateAttendanceDays(queryParams)
      setSuccess(
        `Heures et présences recalculées sur ${sheets.days} jour(s).${
          sheets.kept ? ` ${sheets.kept} journée(s) corrigée(s) à la main, gardée(s) telles quelles.` : ''
        }`,
      )
      await reload()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Recalcul impossible.')
    } finally {
      setRecalculating(false)
    }
  }

  return (
    <div className="space-y-4" data-tour="attendance-days">
      <PageHeader
        breadcrumbs={[{ label: 'Présence' }, { label: 'Journées' }]}
        action={
          <button
            type="button"
            disabled={recalculating || !canWrite}
            title={!canWrite ? 'Lecture seule — activez une clé' : undefined}
            onClick={() => void handleRecalculate()}
            className={primaryBtnClass}
          >
            <i className="fa-solid fa-rotate" />
            {recalculating ? 'Recalcul…' : 'Recalculer'}
          </button>
        }
      />

      <ApiErrorBanner message={error} />
      {success ? (
        <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-700 dark:border-teal-800 dark:bg-teal-900/20 dark:text-teal-400">
          {success}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-surface-card shadow-sm dark:border-border-dark dark:bg-surface-card-dark">
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200/80 px-4 py-3 dark:border-border-dark">
          <div className="min-w-40">
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              Du
            </label>
            <DateField variant="toolbar" value={from} onChange={setFrom} />
          </div>
          <div className="min-w-40">
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              Au
            </label>
            <DateField
              variant="toolbar"
              value={to}
              onChange={setTo}
              minDate={parseApiDate(from) ?? undefined}
            />
          </div>
          {branchOptions.length > 1 || branchId ? (
            <div className="min-w-48 flex-1 sm:max-w-xs">
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                Site
              </label>
              <SelectSearch
                instanceId="attendance-days-branch"
                variant="toolbar"
                options={branchOptions}
                value={findOption(branchOptions, branchId)}
                onChange={(opt) => setBranchId(opt?.value ?? '')}
                placeholder="Tous"
                isClearable={Boolean(branchId)}
              />
            </div>
          ) : null}
          <div className="min-w-40 flex-1 sm:max-w-56">
            <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
              Statut
            </label>
            <SelectSearch
              instanceId="attendance-days-status"
              variant="toolbar"
              options={DAY_STATUS_OPTIONS}
              value={findOption(DAY_STATUS_OPTIONS, status)}
              onChange={(opt) => setStatus(opt?.value ?? '')}
              placeholder="Tous"
              isClearable={Boolean(status)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">
              {formatPeriodLabel(from, to)}
            </span>
            <span className="text-slate-400"> · </span>
            {total.toLocaleString('fr-FR')} journée{total > 1 ? 's' : ''}
            {loading ? <span className="text-slate-400"> · Chargement…</span> : null}
          </p>
        </div>
      </div>

      <DataTable
        serverPagination={serverPagination}
        searchPlaceholder="Employé, horaire ou site"
        loading={loading}
        data={data}
        columns={columns}
        entityLabel="journées"
        tableId="hs-attendance-days-table"
        apiBaseUrl="/attendance/days"
        exportParams={{ from, to, branchId: branchId || undefined }}
        emptyMessage="Aucun jour de présence."
        actions={(row) => <ActionButtons viewHref={`/attendance/days/${row.id}`} />}
      />
    </div>
  )
}
