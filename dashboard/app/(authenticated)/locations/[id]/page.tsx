'use client'

import { useViewOnly } from '@/components/providers/SubscriptionAccessProvider'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import {
  archiveLocation,
  getLocation,
  restoreLocation,
  type TimeGateLocation,
} from '@/lib/timegate/locations'
import { HttpError } from '@/lib/http'
import StatusBadge from '@/components/ui/StatusBadge'
import { ApiErrorBanner, DetailCard, DetailRow, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { formatApiDateTime } from '@/lib/date-utils'

const TYPE_LABELS: Record<string, string> = {
  BRANCH_SITE: 'Branche',
  CLIENT_SITE: 'Client',
  TEMPORARY: 'Temporaire',
}

export default function LocationDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [location, setLocation] = useState<TimeGateLocation | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void getLocation(params.id)
      .then(setLocation)
      .catch((err) =>
        setError(err instanceof HttpError ? err.message : 'Lieu introuvable'),
      )
  }, [params.id])

  const viewOnly = useViewOnly()
  async function handleArchive() {
    if (!location?.isActive) return
    if (
      !window.confirm(
        'Archiver ce lieu ? Les bornes seront désactivées et les affectations ouvertes clôturées. L’historique est conservé.',
      )
    ) {
      return
    }
    setBusy(true)
    setError('')
    try {
      const updated = await archiveLocation(params.id)
      setLocation(updated)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Archivage impossible')
    } finally {
      setBusy(false)
    }
  }

  async function handleRestore() {
    if (location?.isActive) return
    setBusy(true)
    setError('')
    try {
      const updated = await restoreLocation(params.id)
      setLocation(updated)
      router.refresh()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Réactivation impossible')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Lieux de pointage', href: '/locations' },
          { label: location?.name ?? 'Détail' },
        ]}
        action={
          <div className="flex flex-wrap gap-2">
            {viewOnly ? null : location?.isActive ? (
              <>
                <Link href={`/locations/${params.id}/edit`} className={primaryBtnClass}>
                  Modifier
                </Link>
                <button
                  type="button"
                  className={secondaryBtnClass}
                  disabled={busy}
                  onClick={() => void handleArchive()}
                >
                  Archiver
                </button>
              </>
            ) : (
              <button
                type="button"
                className={primaryBtnClass}
                disabled={busy}
                onClick={() => void handleRestore()}
              >
                Réactiver
              </button>
            )}
          </div>
        }
      />

      <ApiErrorBanner message={error} />

      {location && (
        <DetailCard title={location.name}>
          <DetailRow label="Type" value={TYPE_LABELS[location.type] ?? location.type} />
          <DetailRow
            label="Statut"
            value={<StatusBadge status={location.isActive ? 'active' : 'Archivé'} />}
          />
          {location.clientLabel ? <DetailRow label="Client" value={location.clientLabel} /> : null}
          <DetailRow label="Adresse" value={location.address || '—'} />
          <DetailRow label="Fuseau horaire" value={location.timeZone ?? 'Celui de l’entreprise'} />
          <DetailRow
            label="Position GPS"
            value={
              location.latitude != null && location.longitude != null
                ? `${location.latitude}, ${location.longitude}`
                : '—'
            }
          />
          <DetailRow
            label="Rayon de pointage"
            value={location.checkinRadius != null ? `${location.checkinRadius} m` : '—'}
          />
          <DetailRow label="Créé le" value={formatApiDateTime(location.createdAt)} />
        </DetailCard>
      )}
      {location && !location.isActive ? (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          Lieu archivé : ses bornes restent désactivées jusqu’à ce que vous le réactiviez.
        </p>
      ) : null}
    </div>
  )
}
