'use client'

import { useCallback, useEffect, useState } from 'react'
import SiteArchiveButton from '@/components/timegate/SiteArchiveButton'
import WriteLink from '@/components/timegate/WriteLink'
import { useParams, useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import {
  getLocation,
  type TimeGateLocation,
} from '@/lib/timegate/locations'
import { HttpError } from '@/lib/http'
import StatusBadge from '@/components/ui/StatusBadge'
import { ApiErrorBanner, DetailCard, DetailRow, primaryBtnClass } from '@/components/timegate/ui'
import { SITE_TYPES, siteHref } from '@/lib/timegate/sites'
import { formatApiDateTime } from '@/lib/date-utils'

export default function LocationDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [location, setLocation] = useState<TimeGateLocation | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    void getLocation(params.id)
      .then((found) => {
        // Un site de l'entreprise a sa fiche complète ailleurs.
        const href = siteHref(found)
        if (href !== `/locations/${found.id}`) router.replace(href)
        else setLocation(found)
      })
      .catch((err) => setError(err instanceof HttpError ? err.message : 'Site introuvable.'))
  }, [params.id, router])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Sites', href: '/locations' },
          { label: location?.name ?? 'Détail' },
        ]}
        action={
          <div className="flex flex-wrap gap-2">
            {location ? (
              <>
                {location.isActive ? (
                  <WriteLink href={`/locations/${params.id}/edit`} className={primaryBtnClass}>
                    Modifier
                  </WriteLink>
                ) : null}
                <SiteArchiveButton
                  locationId={location.id}
                  isActive={location.isActive}
                  onDone={load}
                  onError={setError}
                />
              </>
            ) : null}
          </div>
        }
      />

      <ApiErrorBanner message={error} />

      {location && (
        <DetailCard title={location.name}>
          <DetailRow label="Type" value={SITE_TYPES[location.type].label} />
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
          Site archivé. Si vous le réactivez, pensez à réactiver aussi ses bornes.
        </p>
      ) : null}
    </div>
  )
}
