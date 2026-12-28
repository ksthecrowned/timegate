'use client'

import { useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import LocationForm from '@/components/timegate/LocationForm'
import { createLocation } from '@/lib/timegate/locations'

export default function NewLocationPage() {
  const router = useRouter()

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Lieux de pointage', href: '/locations' },
          { label: 'Ajouter' },
        ]}
      />
      <LocationForm
        submitLabel="Créer"
        onCancel={() => router.push('/locations')}
        onSubmit={async (values) => {
          const location = await createLocation(values)
          router.push(`/locations/${location.id}`)
        }}
      />
    </div>
  )
}
