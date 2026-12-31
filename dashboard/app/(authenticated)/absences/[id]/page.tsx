'use client'

import RecordHeader from '@/components/timegate/RecordHeader'
import RecentRecordsCard from '@/components/timegate/RecentRecordsCard'
import StatusBadge from '@/components/ui/StatusBadge'
import WriteLink from '@/components/timegate/WriteLink'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import ActionButtons from '@/components/ui/ActionButtons'
import { ApiErrorBanner, primaryBtnClass } from '@/components/timegate/ui'
import { deleteAbsence, getAbsence, listAbsences } from '@/lib/timegate/absences'
import type { Absence } from '@/lib/timegate/types'
import { formatApiDate, formatApiDateTime } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import { employeeDisplayName } from '@/lib/timegate/employee-display'

function employeeLabel(row: Absence): string {
  return employeeDisplayName(row.employee)
}

export default function AbsenceDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params.id
  const [row, setRow] = useState<Absence | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRow(await getAbsence(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Absence introuvable.')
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
          { label: 'Absences', href: '/absences' },
          { label: row ? employeeLabel(row) : 'Détail' },
        ]}
        action={
          row && (
            <div className="flex gap-2">
              <WriteLink href={`/absences/${id}/edit`} className={primaryBtnClass}>
                Modifier
              </WriteLink>
              <ActionButtons
                onDelete={() => {
                  return deleteAbsence(id).then(() => router.push('/absences'))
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
            subtitle="Absence"
            badge={<StatusBadge status={row.justified ? 'Justifiée' : 'Non justifiée'} />}
            facts={[
            { label: 'Date', value: formatApiDate(row.date) },
            { label: 'Justificatif', value: row.justificationFileUrl ? 'Fourni' : 'Aucun' },
            ]}
          >
            <p className="text-sm text-slate-800 dark:text-slate-200">
              {row.reason ? row.reason : <span className="text-slate-500 dark:text-slate-400">Aucun motif indiqué</span>}
            </p>
            {row.justificationFileUrl ? (
              <a
                href={row.justificationFileUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline dark:text-accent"
              >
                <i className="fa-regular fa-file-lines" aria-hidden /> Ouvrir le justificatif
              </a>
            ) : null}
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Enregistrée le {formatApiDateTime(row.createdAt)}
            </p>
          </RecordHeader>
          <RecentRecordsCard
            title="Autres absences de cet employé"
            emptyText="C’est sa seule absence enregistrée."
            employeeId={row.employeeId}
            currentId={row.id}
            list={listAbsences}
            hrefFor={(other) => `/absences/${other.id}`}
            render={(other) => ({
              title: formatApiDate(other.date),
              detail: other.reason,
              badge: <StatusBadge status={other.justified ? 'Justifiée' : 'Non justifiée'} />,
            })}
          />
        </>
      ) : null}
    </div>
  )
}
