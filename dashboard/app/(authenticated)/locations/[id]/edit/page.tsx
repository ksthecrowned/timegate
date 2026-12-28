'use client'

import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import LocationForm from '@/components/timegate/LocationForm'
import {
  getLocation,
  updateLocation,
  type TimeGateLocation,
} from '@/lib/timegate/locations'
import { siteHref } from '@/lib/timegate/sites'
import { HttpError } from '@/lib/http'

export default function EditLocationPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [location, setLocation] = useState<TimeGateLocation | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void getLocation(params.id)
      .then((found) => {
        const href = siteHref(found)
        if (href !== `/locations/${found.id}`) router.replace(`${href}/edit`)
        else setLocation(found)
      })
      .catch((err) =>
        setError(err instanceof HttpError ? err.message : 'Site introuvable.'),
      )
  }, [params.id, router])

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Sites', href: '/locations' },
          { label: location?.name ?? '…', href: `/locations/${params.id}` },
          { label: 'Modifier' },
        ]}
      />

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
          {error}
        </div>
      )}

      {location && (
        <LocationForm
          initial={{
            name: location.name,
            type: location.type,
            timeZone: location.timeZone ?? undefined,
            address: location.address ?? undefined,
            clientLabel: location.clientLabel ?? undefined,
            latitude: location.latitude ?? undefined,
            longitude: location.longitude ?? undefined,
            checkinRadius: location.checkinRadius ?? undefined,
            isActive: location.isActive,
          }}
          submitLabel="Enregistrer"
          onCancel={() => router.push(`/locations/${params.id}`)}
          onSubmit={async (values) => {
            await updateLocation(params.id, values)
            router.push(`/locations/${params.id}`)
          }}
        />
      )}
    </div>
  )
}
