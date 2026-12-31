'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import AddPageLink from '@/components/timegate/AddPageLink'
import { dateTableColumn } from '@/components/timegate/date-table-column'
import { employeeTableColumn } from '@/components/timegate/employee-table-column'
import { ApiErrorBanner } from '@/components/timegate/ui'
import ActionButtons from '@/components/ui/ActionButtons'
import DataTable, { Column } from '@/components/ui/DataTable'
import PageHeader from '@/components/ui/PageHeader'
import { HttpError } from '@/lib/http'
import { deleteAbsence, listAbsences } from '@/lib/timegate/absences'
import type { Absence } from '@/lib/timegate/types'
import { useCallback, useEffect, useState } from 'react'

const columns: Column<Absence>[] = [
  employeeTableColumn<Absence>({ sortable: true }),
  dateTableColumn<Absence>('date', 'Date', { sortable: true }),
  {
    key: 'justified',
    label: 'Justifiée',
    render: (_, row) => (row.justified ? 'Oui' : 'Non'),
  },
  { key: 'reason', label: 'Motif' },
  {
    key: 'justificationFileUrl',
    label: 'Justificatif',
    render: (_, row) =>
      row.justificationFileUrl ? (
        <a href={row.justificationFileUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
          Lien
        </a>
      ) : (
        '—'
      ),
  },
]

export default function AbsencesPage() {
  const [data, setData] = useState<Absence[]>([])
  const [total, setTotal] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchAllPages(listAbsences, {})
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

  const pending = data.filter((row) => !row.justified)

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: 'Absences' }]}
        action={
          <AddPageLink href="/absences/new" label="Ajouter une absence" />
        }
      />
      <ApiErrorBanner message={error} />
      <label className="mb-3 inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={showAll}
          onChange={(e) => setShowAll(e.target.checked)}
          className="rounded border-slate-300 text-primary focus:ring-primary"
        />
        Afficher aussi les absences justifiées
      </label>
      <DataTable
          availableTotal={showAll ? total : undefined}
          loading={loading}
          data={showAll ? data : pending}
          columns={columns}
          entityLabel="absences"
          tableId="hs-absences-table"
          emptyMessage="Aucune absence à justifier."
          actions={(row) => (
            <ActionButtons
              viewHref={`/absences/${row.id}`}
              editHref={`/absences/${row.id}/edit`}
              onDelete={() => {
                return deleteAbsence(row.id).then(load)
              }}
            />
          )}
        />
    </div>
  )
}
