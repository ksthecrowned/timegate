'use client'

import type { Employee } from '@/lib/timegate/types'
import { punchMethods } from '@/lib/timegate/punch-methods'
import { DetailCard, DetailRow } from './ui'

type Props = {
  employee: Employee
  bare?: boolean
}

export default function EmployeePunchEligibilityCard({ employee, bare = false }: Props) {
  const methods = punchMethods(employee)
  const reasons: string[] = []

  if (!employee.isActive || employee.status !== 'ACTIVE') {
    reasons.push('Employé inactif')
  }
  if (!employee.branchId) {
    reasons.push('Aucun site d’affectation')
  }
  if (methods.length === 0) {
    reasons.push('Donnez-lui une façon de pointer ci-dessous')
  }

  const canPunch = reasons.length === 0

  return (
    <DetailCard title="Où en est cet employé" bare={bare}>
      <DetailRow
        label="Peut pointer"
        value={
          <span className={canPunch ? 'text-primary font-medium' : 'text-red-600 font-medium'}>
            {canPunch ? 'Oui' : 'Non'}
          </span>
        }
      />
      <DetailRow label="Façons de pointer" value={methods.length ? methods.join(', ') : '—'} />
      {!canPunch ? (
        <DetailRow label="Il manque" value={reasons.join(' · ')} />
      ) : null}
    </DetailCard>
  )
}
