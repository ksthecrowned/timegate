'use client'

import RecordHeader from '@/components/timegate/RecordHeader'
import RecentRecordsCard from '@/components/timegate/RecentRecordsCard'
import StatusBadge from '@/components/ui/StatusBadge'
import { formatMinutes } from '@/lib/timegate/timesheets'
import WriteLink from '@/components/timegate/WriteLink'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import ActionButtons from '@/components/ui/ActionButtons'
import { ApiErrorBanner, primaryBtnClass } from '@/components/timegate/ui'
import { deleteLateRecord, getLateRecord, listLateRecords } from '@/lib/timegate/late-records'
import type { LateRecord } from '@/lib/timegate/types'
import { formatApiDate, formatApiDateTime } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import { employeeDisplayName } from '@/lib/timegate/employee-display'

function employeeLabel(row: LateRecord): string {
  return employeeDisplayName(row.employee)
}

export default function LateRecordDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params.id
  const [row, setRow] = useState<LateRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRow(await getLateRecord(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Retard introuvable.')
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
          { label: 'Retards', href: '/late-records' },
          { label: row ? employeeLabel(row) : 'Détail' },
        ]}
        action={
          row && (
            <div className="flex gap-2">
              <WriteLink href={`/late-records/${id}/edit`} className={primaryBtnClass}>
                Modifier
              </WriteLink>
              <ActionButtons
                onDelete={() => {
                  return deleteLateRecord(id).then(() => router.push('/late-records'))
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
            subtitle="Retard"
            badge={<StatusBadge status={row.justified ? 'Justifié' : 'Non justifié'} />}
            facts={[
            { label: 'Date', value: formatApiDate(row.date) },
            { label: 'Durée du retard', value: formatMinutes(row.latenessMinutes) },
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
              Enregistré le {formatApiDateTime(row.createdAt)}
            </p>
          </RecordHeader>
          <RecentRecordsCard
            title="Autres retards de cet employé"
            emptyText="C’est son seul retard enregistré."
            employeeId={row.employeeId}
            currentId={row.id}
            list={listLateRecords}
            hrefFor={(other) => `/late-records/${other.id}`}
            render={(other) => ({
              title: formatApiDate(other.date),
              detail: [formatMinutes(other.latenessMinutes), other.reason].filter(Boolean).join(' · '),
              badge: <StatusBadge status={other.justified ? 'Justifié' : 'Non justifié'} />,
            })}
          />
        </>
      ) : null}
    </div>
  )
}
