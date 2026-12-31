'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import DataTable, { Column } from '@/components/ui/DataTable'
import { HttpError } from '@/lib/http'
import { formatApiDate, formatApiDateTime } from '@/lib/date-utils'
import { listAnomalies, type AnomalyItem } from '@/lib/timegate/anomalies'
import { employeeDisplayName } from '@/lib/timegate/employee-display'

const columns: Column<AnomalyItem>[] = [
  {
    key: 'createdAt',
    label: 'Demandée le',
    sortable: true,
    render: (v) => formatApiDateTime(v == null ? null : String(v)),
  },
  {
    key: 'title',
    label: 'Sujet',
    sortable: true,
  },
  {
    key: 'employee',
    label: 'Employé',
    render: (_, row) =>
      row.employee ? employeeDisplayName(row.employee) : row.employeeId ?? '—',
  },
  {
    key: 'workDate',
    label: 'Jour',
    render: (v) => (v ? formatApiDate(String(v)) : '—'),
  },
]

/** Réclamations acceptées ou refusées : aucun autre écran ne les liste. */
export default function ResolvedClaimsPanel() {
  const [data, setData] = useState<AnomalyItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchAllPages(listAnomalies, { status: 'RESOLVED', kind: 'PUNCH_CLAIM' })
      setData(res.data)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Erreur de chargement')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      {error && (
        <div className="m-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400">
          {error}
        </div>
      )}

      <DataTable
        embedded
        loading={loading}
        data={data}
        columns={columns}
        entityLabel="réclamations"
        tableId="hs-resolved-claims-table"
        emptyMessage="Aucune réclamation traitée."
        actions={(row) => (
          <Link href={row.href} className="text-sm text-primary hover:underline">
            Voir
          </Link>
        )}
      />
    </div>
  )
}
