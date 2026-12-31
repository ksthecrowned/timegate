'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { secondaryBtnClass } from '@/components/timegate/ui'
import PageHeader from '@/components/ui/PageHeader'
import DataTable, { Column } from '@/components/ui/DataTable'
import ActionButtons from '@/components/ui/ActionButtons'
import AddPageLink from '@/components/timegate/AddPageLink'
import { employeeTableColumn } from '@/components/timegate/employee-table-column'
import { dateTableColumn } from '@/components/timegate/date-table-column'
import { deleteShiftAssignment, listShiftAssignments } from '@/lib/timegate/shift-assignments'
import type { ShiftAssignment } from '@/lib/timegate/types'
import { HttpError } from '@/lib/http'
import StatusBadge from '@/components/ui/StatusBadge'

const columns: Column<ShiftAssignment>[] = [
  employeeTableColumn<ShiftAssignment>({ sortable: true }),
  {
    key: 'shiftType',
    label: 'Horaire',
    render: (_, row) => (
      <span className="inline-flex items-center gap-2">
        {row.shiftType?.name ?? '—'}
        {row.conflictsWith?.length ? <StatusBadge status="Doublon" /> : null}
      </span>
    ),
  },
  {
    key: 'shiftLocation',
    label: 'Site',
    render: (_, row) => row.location?.name ?? row.shiftLocation?.name ?? '—',
  },
  dateTableColumn<ShiftAssignment>('startDate', 'Du'),
  dateTableColumn<ShiftAssignment>('endDate', 'Au'),
]

export default function ShiftAssignmentsPage() {
  const [data, setData] = useState<ShiftAssignment[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [onlyDuplicates, setOnlyDuplicates] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchAllPages(listShiftAssignments, {})
      setData(res.data)
      setTotal(res.total)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Erreur de chargement')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Groupés par employé, pour comparer les lignes qui se contredisent.
  const duplicates = useMemo(
    () =>
      data
        .filter((row) => row.conflictsWith?.length)
        .sort((a, b) => a.employeeId.localeCompare(b.employeeId) || (a.startDate ?? '').localeCompare(b.startDate ?? '')),
    [data],
  )
  const showDuplicates = onlyDuplicates && duplicates.length > 0

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: 'Affectations horaires' }]}
        action={
          <AddPageLink href="/shift-assignments/new" label="Ajouter une affectation" />
        }
      />
      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400">
          {error}
        </div>
      )}
      {duplicates.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          <div>
            <p className="font-semibold">{duplicates.length} affectations se contredisent</p>
            <p className="mt-0.5">
              Un employé n’a qu’un horaire par jour : une seule compte pour les heures et les retards. Supprimez ou
              modifiez celles en trop.
            </p>
          </div>
          <button type="button" className={secondaryBtnClass} onClick={() => setOnlyDuplicates((prev) => !prev)}>
            {showDuplicates ? 'Voir toutes les affectations' : 'Voir les doublons'}
          </button>
        </div>
      ) : null}
      <DataTable
          availableTotal={showDuplicates ? undefined : total}
          loading={loading}
          data={showDuplicates ? duplicates : data}
          columns={columns}
          entityLabel="affectations"
          tableId="hs-shift-assignments-table"
          emptyMessage="Aucune affectation trouvée."
          actions={(row) => (
            <ActionButtons
              viewHref={`/shift-assignments/${row.id}`}
              editHref={`/shift-assignments/${row.id}/edit`}
              onDelete={() => {
                return deleteShiftAssignment(row.id).then(load)
              }}
            />
          )}
        />
    </div>
  )
}
