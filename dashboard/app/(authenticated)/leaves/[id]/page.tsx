'use client'

import WriteLink from '@/components/timegate/WriteLink'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import ActionButtons from '@/components/ui/ActionButtons'
import StatusBadge from '@/components/ui/StatusBadge'
import { ApiErrorBanner, DetailCard, DetailRow, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { decideLeave, deleteLeave, getLeave } from '@/lib/timegate/leaves'
import type { Leave } from '@/lib/timegate/types'
import { formatApiDate, formatApiDateTime } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'

import { employeeDisplayName } from '@/lib/timegate/employee-display'

function employeeLabel(row: Leave): string {
  return employeeDisplayName(row.employee)
}

export default function LeaveDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params.id
  const [row, setRow] = useState<Leave | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deciding, setDeciding] = useState(false)
  const [decided, setDecided] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRow(await getLeave(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Congé introuvable.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  async function decide(status: 'APPROVED' | 'REJECTED') {
    setDeciding(true)
    setError('')
    try {
      await decideLeave(id, status)
      setDecided(status === 'APPROVED' ? 'Congé accepté. L’employé est prévenu.' : 'Congé refusé. L’employé est prévenu.')
      setRow(await getLeave(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'La décision n’a pas pu être enregistrée.')
    } finally {
      setDeciding(false)
    }
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Congés', href: '/leaves' },
          { label: row ? employeeLabel(row) : 'Détail' },
        ]}
        action={
          row && (
            <div className="flex gap-2">
              <WriteLink href={`/leaves/${id}/edit`} className={primaryBtnClass}>
                Modifier
              </WriteLink>
              <ActionButtons
                onDelete={() => {
                  void deleteLeave(id).then(() => router.push('/leaves'))
                }}
              />
            </div>
          )
        }
      />
      <ApiErrorBanner message={error} />
      {loading ? (
        <SkeletonDetailCard />
      ) : row ? (
        <DetailCard title="Congé">
          <DetailRow label="Employé" value={employeeLabel(row)} />
          <DetailRow
            label="Type"
            value={row.leaveType?.leaveTypeName ?? row.type ?? '—'}
          />
          <DetailRow label="Du" value={formatApiDate(row.startDate)} />
          <DetailRow label="Au" value={formatApiDate(row.endDate)} />
          <DetailRow
            label="Statut"
            value={<StatusBadge status={row.status.toLowerCase()} />}
          />
          <DetailRow label="Motif" value={row.reason ?? '—'} />
          <DetailRow
            label="Créé le"
            value={formatApiDateTime(row.createdAt)}
          />
          {decided ? <p className="px-5 py-4 text-sm font-medium text-primary">{decided}</p> : null}
          {row.status === 'PENDING' ? (
            <div className="flex flex-wrap justify-end gap-2 px-5 py-4">
              <button type="button" disabled={deciding} className={secondaryBtnClass} onClick={() => void decide('REJECTED')}>
                Refuser
              </button>
              <button type="button" disabled={deciding} className={primaryBtnClass} onClick={() => void decide('APPROVED')}>
                Accepter
              </button>
            </div>
          ) : null}
        </DetailCard>
      ) : null}
    </div>
  )
}
