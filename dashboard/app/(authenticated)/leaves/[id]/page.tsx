'use client'

import RecordHeader from '@/components/timegate/RecordHeader'
import RecentRecordsCard from '@/components/timegate/RecentRecordsCard'
import { leaveProgress } from '@/lib/timegate/leave-progress'
import WriteLink from '@/components/timegate/WriteLink'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import ActionButtons from '@/components/ui/ActionButtons'
import StatusBadge from '@/components/ui/StatusBadge'
import { ApiErrorBanner, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { decideLeave, deleteLeave, getLeave, leaveStatusKey, listLeaves } from '@/lib/timegate/leaves'
import { countedDays } from '@/lib/timegate/leave-count-mode'
import type { Leave } from '@/lib/timegate/types'
import { formatApiDate, formatApiDateTime, toIsoDate } from '@/lib/date-utils'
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

  const progress = row ? leaveProgress(row.startDate, row.endDate, toIsoDate(new Date())) : null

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
                  return deleteLeave(id).then(() => router.push('/leaves'))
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
        <>
        <RecordHeader
          employee={row.employee}
          employeeId={row.employeeId}
          subtitle={row.leaveType?.leaveTypeName ?? row.type ?? 'Congé'}
          badge={<StatusBadge status={leaveStatusKey(row)} />}
          facts={[
            { label: 'Du', value: formatApiDate(row.startDate) },
            { label: 'Au', value: formatApiDate(row.endDate) },
            {
              label: 'Durée',
              value: progress ? `${progress.totalDays} jour${progress.totalDays > 1 ? 's' : ''}` : '—',
            },
            ...(row.deduction && row.status !== 'REJECTED'
              ? [
                  {
                    label: row.status === 'APPROVED' ? 'Retiré du solde' : 'À retirer du solde',
                    value: countedDays(row.deduction.days, row.deduction.countMode),
                  },
                ]
              : []),
            ...(row.status === 'APPROVED' && progress
              ? [{ label: 'Avancement', value: progress.label }]
              : []),
          ]}
        >
          <p className="text-sm text-slate-800 dark:text-slate-200">
            {row.reason ? row.reason : <span className="text-slate-500 dark:text-slate-400">Aucun motif indiqué</span>}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Demande créée le {formatApiDateTime(row.createdAt)}
          </p>
          {decided ? <p className="mt-3 text-sm font-medium text-primary dark:text-accent">{decided}</p> : null}
          {row.expired ? (
            <p className="mt-3 text-sm text-slate-700 dark:text-slate-200">
              La période est passée sans réponse. Acceptez la demande seulement si le congé a bien été pris : les
              jours seront alors comptés comme congé.
            </p>
          ) : null}
          {row.status === 'PENDING' ? (
            <div className="mt-4 flex flex-wrap gap-2 sm:justify-end">
              <button type="button" disabled={deciding} className={secondaryBtnClass} onClick={() => void decide('REJECTED')}>
                Refuser
              </button>
              <button type="button" disabled={deciding} className={primaryBtnClass} onClick={() => void decide('APPROVED')}>
                {row.expired ? 'Régulariser' : 'Accepter'}
              </button>
            </div>
          ) : null}
        </RecordHeader>
        <RecentRecordsCard
          title="Autres congés de cet employé"
          emptyText="C’est son seul congé enregistré."
          employeeId={row.employeeId}
          currentId={row.id}
          list={listLeaves}
          hrefFor={(leave) => `/leaves/${leave.id}`}
          render={(leave) => ({
            title: leave.leaveType?.leaveTypeName ?? leave.type ?? 'Congé',
            detail: `${formatApiDate(leave.startDate)} → ${formatApiDate(leave.endDate)}`,
            badge: <StatusBadge status={leaveStatusKey(leave)} />,
          })}
        />
        </>
      ) : null}
    </div>
  )
}
