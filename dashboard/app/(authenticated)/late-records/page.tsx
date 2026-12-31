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
import { deleteLateRecord, listLateRecords } from '@/lib/timegate/late-records'
import { formatMinutes } from '@/lib/timegate/timesheets'
import type { LateRecord } from '@/lib/timegate/types'
import { useCallback, useEffect, useState } from 'react'

const columns: Column<LateRecord>[] = [
  employeeTableColumn<LateRecord>({ sortable: true }),
  dateTableColumn<LateRecord>('date', 'Date', { sortable: true }),
  {
    key: 'latenessMinutes',
    label: 'Retard',
    sortable: true,
    render: (_, row) => formatMinutes(row.latenessMinutes),
  },
  {
    key: 'justified',
    label: 'Justifié',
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

export default function LateRecordsPage() {
  const [data, setData] = useState<LateRecord[]>([])
  const [total, setTotal] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchAllPages(listLateRecords, {})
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
        breadcrumbs={[{ label: 'Retards à justifier' }]}
        action={
          <AddPageLink href="/late-records/new" label="Ajouter un retard" />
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
        Afficher aussi les retards justifiés
      </label>
      <DataTable
        availableTotal={showAll ? total : undefined}
        loading={loading}
        data={showAll ? data : pending}
        columns={columns}
        entityLabel="retards"
        tableId="hs-late-records-table"
        emptyMessage="Aucun retard à justifier."
        actions={(row) => (
          <ActionButtons
            viewHref={`/late-records/${row.id}`}
            editHref={`/late-records/${row.id}/edit`}
            onDelete={() => {
              return deleteLateRecord(row.id).then(load)
            }}
          />
        )}
      />
    </div>
  )
}
