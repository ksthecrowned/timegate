'use client'

import { useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import EmployeeForm from '@/components/timegate/EmployeeForm'
import { createEmployee } from '@/lib/timegate/employees'

export default function NewEmployeePage() {
  const router = useRouter()

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: 'Employés', href: '/employees' }, { label: 'Ajouter' }]}
      />
      <EmployeeForm
        submitLabel="Créer"
        onCancel={() => router.push('/employees')}
        onSubmit={async (values) => {
          const employee = await createEmployee(values)
          router.push(`/employees/${employee.id}?tab=punch`)
        }}
      />
    </div>
  )
}
