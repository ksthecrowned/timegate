'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import DataTable, { Column } from '@/components/ui/DataTable'
import StatusBadge from '@/components/ui/StatusBadge'
import ActionButtons from '@/components/ui/ActionButtons'
import AddPageLink from '@/components/timegate/AddPageLink'
import { deleteKiosk, listKiosks, updateKiosk } from '@/lib/timegate/kiosks'
import type { Kiosk } from '@/lib/timegate/types'
import { HttpError } from '@/lib/http'
import { formatApiDateTime } from '@/lib/date-utils'

const columns: Column<Kiosk>[] = [
  { key: 'name', label: 'Nom', sortable: true },
  {
    key: 'branch',
    label: 'Site',
    render: (_, row) => row.branch?.name ?? '—',
  },
  {
    key: 'status',
    label: 'Connexion',
    render: (v) => <StatusBadge status={String(v).toLowerCase()} />,
  },
  {
    key: 'isActive',
    label: 'Statut',
    render: (v) => <StatusBadge status={v ? 'active' : 'inactive'} />,
  },
  {
    key: 'lastSeenAt',
    label: 'Dernière activité',
    render: (v) => formatApiDateTime(v == null ? null : String(v)),
  },
]

export default function KiosksPage() {
  const [data, setData] = useState<Kiosk[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchAllPages(listKiosks, {})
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
    <div data-tour="kiosks-list">
      <PageHeader
        breadcrumbs={[{ label: 'Bornes' }]}
        action={
          <AddPageLink href="/kiosks/new" label="Ajouter une borne" tourAction="kiosks-new" />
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
          entityLabel="bornes"
          tableId="hs-kiosks-table"
          emptyMessage="Aucune borne trouvée."
          actions={(row) => (
            <ActionButtons
              viewHref={`/kiosks/${row.id}`}
              editHref={`/kiosks/${row.id}/edit`}
              isActive={row.isActive}
              onToggleStatus={() => {
                return updateKiosk(row.id, { isActive: !row.isActive }).then(load)
              }}
              onDelete={() => {
                return deleteKiosk(row.id).then(load)
              }}
              deleteMessage="Cette borne sera définitivement supprimée."
            />
          )}
        />
    </div>
  )
}
