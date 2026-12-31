'use client'

import { formatApiDateTime } from '@/lib/date-utils'
import WriteLink from '@/components/timegate/WriteLink'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import ActionButtons from '@/components/ui/ActionButtons'
import { ApiErrorBanner, DetailCard, DetailRow, primaryBtnClass } from '@/components/timegate/ui'
import { deleteLeaveType, getLeaveType } from '@/lib/timegate/leave-types'
import { COUNT_MODE_HINTS, COUNT_MODE_LABELS } from '@/lib/timegate/leave-count-mode'
import type { LeaveType } from '@/lib/timegate/types'
import { HttpError } from '@/lib/http'

export default function LeaveTypeDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params.id
  const [row, setRow] = useState<LeaveType | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRow(await getLeaveType(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Type de congé introuvable.')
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
          { label: 'Types de congé', href: '/leave-types' },
          { label: row?.name ?? 'Détail' },
        ]}
        action={
          row && (
            <div className="flex gap-2">
              <WriteLink href={`/leave-types/${id}/edit`} className={primaryBtnClass}>
                Modifier
              </WriteLink>
              <ActionButtons
                onDelete={() => {
                  return deleteLeaveType(id).then(() => router.push('/leave-types'))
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
        <DetailCard title={row.name}>
          <DetailRow
            label="Jours par an"
            value={row.maxDaysPerYear != null ? `${row.maxDaysPerYear} jours au plus` : 'Sans limite'}
          />
          {row.countMode && row.maxDaysPerYear != null && !row.isLwp ? (
            <DetailRow
              label="Jours retirés du solde"
              value={`${COUNT_MODE_LABELS[row.countMode]}. ${COUNT_MODE_HINTS[row.countMode]}`}
            />
          ) : null}
          <DetailRow label="Sans solde" value={row.isLwp ? 'Oui' : 'Non'} />
          <DetailRow label="Reportable" value={row.isCarryForward ? 'Oui' : 'Non'} />
          <DetailRow
            label="Créé le"
            value={formatApiDateTime(row.createdAt)}
          />
        </DetailCard>
      ) : null}
    </div>
  )
}
