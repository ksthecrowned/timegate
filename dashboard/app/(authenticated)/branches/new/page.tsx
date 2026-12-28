'use client'

import { useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import BranchForm from '@/components/timegate/BranchForm'
import { createBranch } from '@/lib/timegate/branches'

export default function NewBranchPage() {
  const router = useRouter()

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: 'Branches', href: '/branches' }, { label: 'Ajouter' }]}
      />
      <BranchForm
        submitLabel="Créer"
        onCancel={() => router.push('/branches')}
        onSubmit={async (values) => {
          const branch = await createBranch(values)
          router.push(`/branches/${branch.id}`)
        }}
      />
    </div>
  )
}
