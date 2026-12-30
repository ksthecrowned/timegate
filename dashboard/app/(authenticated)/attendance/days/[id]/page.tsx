'use client'

import RecordHeader from '@/components/timegate/RecordHeader'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import StatusBadge from '@/components/ui/StatusBadge'
import AttendanceDayEditForm from '@/components/timegate/AttendanceDayEditForm'
import { ApiErrorBanner } from '@/components/timegate/ui'
import { getAttendanceDay } from '@/lib/timegate/attendance'
import type { AttendanceDay } from '@/lib/timegate/types'
import { formatApiDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import { attendanceStatusLabel } from '@/constants'

export default function AttendanceDayDetailPage() {
  const params = useParams<{ id: string }>()
  const id = params.id
  const [day, setDay] = useState<AttendanceDay | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setDay(await getAttendanceDay(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Jour introuvable.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Présence', href: '/attendance/days' },
          { label: 'Jours', href: '/attendance/days' },
          { label: day ? formatApiDate(day.date) : 'Détail' },
        ]}
      />
      <ApiErrorBanner message={error} />
      {loading ? (
        <SkeletonDetailCard />
      ) : day ? (
        <div className="space-y-6">
          <RecordHeader
            employee={day.employee}
            employeeId={day.employeeId}
            fallbackName={day.employeeName}
            subtitle={formatApiDate(day.date)}
            badge={<StatusBadge status={attendanceStatusLabel(day.status)} />}
            facts={[
              { label: 'Horaire', value: day.shift?.name ?? 'Aucun horaire' },
              ...(day.leaveType ? [{ label: 'Type de congé', value: day.leaveType.leaveTypeName }] : []),
            ]}
          />

          <AttendanceDayEditForm day={day} onSaved={() => void load()} />
        </div>
      ) : null}
    </div>
  )
}
