'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import DataTable, { Column } from '@/components/ui/DataTable'
import { HttpError } from '@/lib/http'
import { formatApiDate, formatApiDateTime } from '@/lib/date-utils'
import {
  listAnomalies,
  parseAnomalyRef,
  type AnomalyItem,
} from '@/lib/timegate/anomalies'
import { employeeDisplayName } from '@/lib/timegate/employee-display'

const columns: Column<AnomalyItem>[] = [
  {
    key: 'createdAt',
    label: 'Créée',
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
  {
    key: 'kind',
    label: 'Source',
    render: (v) => {
      const labels: Record<string, string> = {
        ATTENDANCE_EVENT: 'Pointage',
        PUNCH_CLAIM: 'Réclamation',
        TIMESHEET_DAY: 'Feuille de temps',
      }
      return labels[String(v)] ?? String(v)
    },
  },
]

/** Décisions déjà prises sur les pointages, réclamations et feuilles de temps. */
export default function InboxHistoryPanel() {
  const [data, setData] = useState<AnomalyItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchAllPages(listAnomalies, { status: 'RESOLVED' })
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
        entityLabel="décisions"
        tableId="hs-anomalies-table"
        emptyMessage="Aucune décision récente."
        actions={(row) => {
          const { kind, id } = parseAnomalyRef(row.ref)
          return (
            <Link
              href={`/anomalies/${kind}/${id}`}
              className="text-sm text-primary hover:underline"
            >
              Voir
            </Link>
          )
        }}
      />
    </div>
  )
}
