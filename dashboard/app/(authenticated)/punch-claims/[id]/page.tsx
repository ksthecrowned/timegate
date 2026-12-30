'use client'

import DetailColumns from '@/components/timegate/DetailColumns'
import RecordHeader from '@/components/timegate/RecordHeader'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import StatusBadge from '@/components/ui/StatusBadge'
import { FormField, Input, Textarea } from '@/components/ui/FormField'
import {
  ApiErrorBanner,
  DetailCard,
  DetailRow,
  FormCard,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/timegate/ui'
import {
  getPunchClaim,
  PUNCH_CLAIM_TYPE_LABELS,
  reviewPunchClaim,
  type PunchClaim,
} from '@/lib/timegate/punch-claims'
import { formatApiDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'

/** Passage que l'approbation va enregistrer ; vide si elle ne touche pas aux pointages. */
function defaultCorrection(claim: PunchClaim): 'CHECK_IN' | 'CHECK_OUT' | '' {
  if (claim.type === 'MISSED_CHECKOUT') return 'CHECK_OUT'
  if (claim.type === 'EARLY_DEPARTURE') return 'CHECK_OUT'
  return ''
}

function defaultTime(claim: PunchClaim, target: 'CHECK_IN' | 'CHECK_OUT'): string {
  return target === 'CHECK_IN'
    ? (claim.day?.checkIn ?? claim.day?.shiftStart ?? '')
    : (claim.day?.checkOut ?? claim.day?.shiftEnd ?? '')
}

export default function PunchClaimDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = params.id
  const [claim, setClaim] = useState<PunchClaim | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  const [punchType, setPunchType] = useState<'CHECK_IN' | 'CHECK_OUT' | ''>('')
  const [punchTime, setPunchTime] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const next = await getPunchClaim(id)
      setClaim(next)
      const target = defaultCorrection(next)
      setPunchType(target)
      setPunchTime(target ? defaultTime(next, target) : '')
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Réclamation introuvable.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  async function handleReview(status: 'APPROVED' | 'REJECTED') {
    setSubmitting(true)
    setError('')
    try {
      await reviewPunchClaim(id, {
        status,
        reviewNote: reviewNote.trim() || undefined,
        ...(status === 'APPROVED' && punchType && punchTime ? { punchType, punchTime } : {}),
      })
      router.refresh()
      await load()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Action impossible.')
    } finally {
      setSubmitting(false)
    }
  }

  const canReview = claim?.status === 'OPEN'
  const employeeName = claim?.employee
    ? `${claim.employee.firstName ?? ''} ${claim.employee.lastName ?? ''}`.trim() ||
      claim.employee.employeeName
    : '—'

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Équipe', href: '/manager/inbox' },
          { label: 'À traiter', href: '/manager/inbox' },
          { label: 'Réclamation' },
        ]}
      />
      <ApiErrorBanner message={error} />
      {loading ? (
        <SkeletonDetailCard />
      ) : claim ? (
        <div className="space-y-6">
          <RecordHeader
            employee={claim.employee}
            fallbackName={employeeName}
            subtitle={PUNCH_CLAIM_TYPE_LABELS[claim.type] ?? claim.type}
            facts={[{ label: 'Date concernée', value: formatApiDate(claim.workDate) }]}
          />
          <DetailColumns>
            <DetailCard title="Réclamation de pointage">
              <DetailRow label="Motif" value={claim.reason} />
              {claim.day ? (
                <>
                  <DetailRow
                    label="Horaire prévu"
                    value={
                      claim.day.shiftStart
                        ? `${claim.day.shiftStart} à ${claim.day.shiftEnd}`
                        : 'Aucun horaire ce jour-là'
                    }
                  />
                  <DetailRow
                    label="Passages enregistrés"
                    value={`Arrivée ${claim.day.checkIn ?? 'manquante'}, départ ${claim.day.checkOut ?? 'manquant'}`}
                  />
                </>
              ) : null}
              <DetailRow
                label="Statut"
                value={<StatusBadge status={claim.status === 'OPEN' ? 'pending' : claim.status.toLowerCase()} />}
              />
              {claim.timesheetDayId ? (
                <DetailRow
                  label="Feuille de temps"
                  value={
                    <Link href={`/timesheets/${claim.timesheetDayId}`} className="text-teal-700 underline">
                      Voir la fiche jour
                    </Link>
                  }
                />
              ) : null}
              {claim.reviewNote ? (
                <DetailRow label="Note de revue" value={claim.reviewNote} />
              ) : null}
            </DetailCard>

            {canReview ? (
              <FormCard title="Décision">
                {claim.type === 'OTHER' ? (
                  <div className="mb-4">
                  <FormField label="Passage à corriger">
                    <select
                      className="w-full rounded-lg border border-slate-200 bg-surface-card px-3 py-2 text-sm dark:border-border-dark dark:bg-surface-card-dark"
                      value={punchType}
                      onChange={(e) => {
                        const target = e.target.value as typeof punchType
                        setPunchType(target)
                        setPunchTime(target ? defaultTime(claim, target) : '')
                      }}
                    >
                      <option value="">Aucun, les pointages sont justes</option>
                      <option value="CHECK_IN">L’arrivée</option>
                      <option value="CHECK_OUT">Le départ</option>
                    </select>
                  </FormField>
                  </div>
                ) : null}
                {claim.type === 'BREAK_NOT_TAKEN' ? (
                  <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
                    En approuvant, la pause n’est plus déduite de cette journée.
                  </p>
                ) : null}
                {punchType ? (
                  <div className="my-4 max-w-xs">
                    <FormField
                      label={punchType === 'CHECK_IN' ? 'Heure réelle d’arrivée' : 'Heure réelle de départ'}
                      hint="À l’heure du site. Les heures, le retard et le registre sont recalculés dès l’approbation."
                      required
                    >
                      <Input
                        type="time"
                        value={punchTime}
                        onChange={(e) => setPunchTime(e.target.value)}
                      />
                    </FormField>
                  </div>
                ) : null}
                <FormField label="Note (obligatoire si refus)">
                  <Textarea
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    rows={3}
                    placeholder="Commentaire pour l'employé ou l'admin RH…"
                  />
                </FormField>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    className={primaryBtnClass}
                    disabled={submitting || (punchType !== '' && !punchTime)}
                    onClick={() => void handleReview('APPROVED')}
                  >
                    {punchType || claim.type === 'BREAK_NOT_TAKEN' ? 'Approuver et recalculer' : 'Approuver'}
                  </button>
                  <button
                    type="button"
                    className={secondaryBtnClass}
                    disabled={submitting}
                    onClick={() => void handleReview('REJECTED')}
                  >
                    Rejeter
                  </button>
                </div>
              </FormCard>
            ) : null}
          </DetailColumns>
        </div>
      ) : null}
    </div>
  )
}
