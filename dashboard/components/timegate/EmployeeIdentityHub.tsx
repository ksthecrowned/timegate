'use client'

import { useViewOnly } from '@/components/providers/SubscriptionAccessProvider'
import { useSession } from 'next-auth/react'
import type { Employee } from '@/lib/timegate/types'
import EmployeeKioskPinCard from './EmployeeKioskPinCard'
import EmployeeNfcBadgeCard from './EmployeeNfcBadgeCard'
import EmployeePunchEligibilityCard from './EmployeePunchEligibilityCard'
import FaceEnrollCard from './FaceEnrollCard'

type Props = {
  employee: Employee
  onUpdated: () => void
}

export default function EmployeeIdentityHub({ employee, onUpdated }: Props) {
  const viewOnly = useViewOnly()
  const isAdmin = useSession().data?.user?.role === 'ADMIN'
  return (
    <div className="space-y-4">
      <EmployeePunchEligibilityCard employee={employee} bare />
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        {viewOnly || !isAdmin ? null : (
        <FaceEnrollCard
          bare
          employeeId={employee.id}
          employeeName={`${employee.firstName} ${employee.lastName}`.trim()}
          hasFaceEmbedding={employee.hasFaceEmbedding}
          faceEnrolledAt={employee.faceEnrolledAt}
          onSuccess={onUpdated}
        />
        )}
        <EmployeeKioskPinCard
          bare
          employeeId={employee.id}
          hasKioskPin={employee.hasKioskPin}
          onUpdated={onUpdated}
        />
        <EmployeeNfcBadgeCard
          bare
          employeeId={employee.id}
          hasNfcBadge={employee.hasNfcBadge}
          nfcBadgeUid={employee.nfcBadgeUid}
          onUpdated={onUpdated}
        />
      </div>
    </div>
  )
}
