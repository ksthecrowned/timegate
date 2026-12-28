'use client'

import { useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import KioskForm from '@/components/timegate/KioskForm'
import { createKiosk } from '@/lib/timegate/kiosks'

export default function NewKioskPage() {
  const router = useRouter()

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: 'Bornes', href: '/kiosks' }, { label: 'Ajouter' }]}
      />
      <KioskForm
        submitLabel="Créer"
        onCancel={() => router.push('/kiosks')}
        onSubmit={async (values) => {
          if (!values.name?.trim() || !values.branchId) return
          const kiosk = await createKiosk({
            name: values.name.trim(),
            branchId: values.branchId,
            shiftLocationId: values.shiftLocationId,
            faceEnabled: values.faceEnabled,
            nfcEnabled: values.nfcEnabled,
            qrEnabled: values.qrEnabled,
          })
          router.push(`/kiosks/${kiosk.id}`)
        }}
      />
    </div>
  )
}
