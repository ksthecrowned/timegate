'use client'

import RecordHeader from '@/components/timegate/RecordHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import WriteLink from '@/components/timegate/WriteLink'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import ActionButtons from '@/components/ui/ActionButtons'
import {
  ApiErrorBanner,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/timegate/ui'
import { employeeLabel } from '@/components/timegate/hooks'
import {
  closeShiftAssignment,
  deleteShiftAssignment,
  getShiftAssignment,
} from '@/lib/timegate/shift-assignments'
import type { ShiftAssignment } from '@/lib/timegate/types'
import { formatApiDate, formatApiDateTime } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'

export default function ShiftAssignmentDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params.id
  const [row, setRow] = useState<ShiftAssignment | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [closing, setClosing] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRow(await getShiftAssignment(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Affectation introuvable.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const isOpen =
    !row?.endDate ||
    new Date(row.endDate).getTime() >=
      new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`).getTime()

  async function handleClose(endContract: boolean) {
    if (!row || closing) return
    const ok = window.confirm(
      endContract
        ? 'Clôturer cette affectation et terminer le contrat courant ? L’employé n’est pas supprimé.'
        : 'Clôturer cette affectation (date de fin = aujourd’hui) ? L’employé n’est pas supprimé.',
    )
    if (!ok) return
    setClosing(true)
    setError('')
    try {
      const updated = await closeShiftAssignment(id, {
        endCurrentContract: endContract,
        reason: endContract ? 'Fin de contrat' : 'Clôture d’affectation',
      })
      setRow(updated)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Clôture impossible.')
    } finally {
      setClosing(false)
    }
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Affectations horaires', href: '/shift-assignments' },
          { label: employeeLabel(row?.employee) },
        ]}
        action={
          row && (
            <div className="flex flex-wrap gap-2">
              {isOpen && (
                <>
                  <button
                    type="button"
                    className={secondaryBtnClass}
                    disabled={closing}
                    onClick={() => void handleClose(false)}
                  >
                    Clôturer
                  </button>
                  <button
                    type="button"
                    className={secondaryBtnClass}
                    disabled={closing}
                    onClick={() => void handleClose(true)}
                  >
                    Clôturer et finir le contrat
                  </button>
                </>
              )}
              <WriteLink href={`/shift-assignments/${id}/edit`} className={primaryBtnClass}>
                Modifier
              </WriteLink>
              <ActionButtons
                onDelete={() => {
                  return deleteShiftAssignment(id).then(() =>
                    router.push('/shift-assignments'),
                  )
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
        <RecordHeader
          employee={row.employee}
          employeeId={row.employeeId}
          subtitle="Affectation"
          badge={<StatusBadge status={isOpen ? 'active' : 'completed'} />}
          facts={[
            { label: 'Horaire', value: row.shiftType?.name },
            { label: 'Site', value: row.location?.name ?? row.shiftLocation?.name },
            { label: 'Du', value: formatApiDate(row.startDate) },
            { label: 'Au', value: row.endDate ? formatApiDate(row.endDate) : 'Sans date de fin' },
          ]}
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Créée le {formatApiDateTime(row.createdAt)}
          </p>
        </RecordHeader>
      ) : null}
    </div>
  )
}
