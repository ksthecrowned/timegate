'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import DataTable, { Column } from '@/components/ui/DataTable'
import ActionButtons from '@/components/ui/ActionButtons'
import AddPageLink from '@/components/timegate/AddPageLink'
import { listLocations, type TimeGateLocation } from '@/lib/timegate/locations'
import { HttpError } from '@/lib/http'
import { SITE_TYPES, siteHref } from '@/lib/timegate/sites'

const columns: Column<TimeGateLocation>[] = [
  { key: 'name', label: 'Nom', sortable: true },
  {
    key: 'type',
    label: 'Type',
    render: (v) => SITE_TYPES[v as TimeGateLocation['type']]?.label ?? String(v),
  },
  { key: 'address', label: 'Adresse' },
  { key: 'clientLabel', label: 'Client' },
  {
    key: 'isActive',
    label: 'Statut',
    render: (v) => <StatusBadge status={v ? 'active' : 'Archivé'} />,
  },
]

export default function LocationsPage() {
  const [data, setData] = useState<TimeGateLocation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchAllPages(listLocations, {})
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
    <div data-tour="locations-list">
      <PageHeader
        breadcrumbs={[{ label: 'Sites' }]}
        action={
          <AddPageLink
            href="/locations/new"
            label="Ajouter un site"
            tourAction="locations-new"
          />
        }
      />

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400">
          {error}
        </div>
      )}

      <DataTable
        loading={loading}
        data={data}
        columns={columns}
        entityLabel="sites"
        tableId="hs-locations-table"
        emptyMessage="Aucun site."
        actions={(row) => (
          <ActionButtons
            viewHref={siteHref(row)}
            editHref={`${siteHref(row)}/edit`}
          />
        )}
      />
    </div>
  )
}
