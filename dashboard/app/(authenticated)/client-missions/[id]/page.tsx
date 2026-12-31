'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import {
  ApiErrorBanner,
  DetailCard,
  DetailRow,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/timegate/ui'
import { FormField, Input } from '@/components/ui/FormField'
import { useViewOnly } from '@/components/providers/SubscriptionAccessProvider'
import { HttpError } from '@/lib/http'
import {
  CLIENT_MISSION_STATUS_LABELS,
  getClientMission,
  missionDateInput,
  missionPeriodLabel,
  missionPeriodToApi,
  updateClientMission,
  type ClientMission,
} from '@/lib/timegate/client-missions'
import { formatApiDateTime } from '@/lib/date-utils'

export default function ClientMissionDetailPage() {
  const params = useParams<{ id: string }>()
  const [mission, setMission] = useState<ClientMission | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const viewOnly = useViewOnly('/client-missions')

  const load = useCallback(async () => {
    setError('')
    try {
      setMission(await getClientMission(params.id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Mission introuvable')
    }
  }, [params.id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setFrom(missionDateInput(mission?.startsAt ?? null))
    setTo(missionDateInput(mission?.endsAt ?? null))
  }, [mission?.startsAt, mission?.endsAt])

  async function copyLink() {
    if (!mission) return
    const url = `${window.location.origin}${mission.publicPath}`
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function save(body: Parameters<typeof updateClientMission>[1]) {
    setBusy(true)
    setError('')
    try {
      setMission(await updateClientMission(params.id, body))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Mise à jour impossible')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Missions client', href: '/client-missions' },
          { label: mission?.title ?? 'Détail' },
        ]}
        action={
          <div className="flex gap-2">
            {mission && (
              <Link
                href={mission.publicPath}
                target="_blank"
                className={primaryBtnClass}
              >
                Ouvrir la page QR
              </Link>
            )}
          </div>
        }
      />

      {error && <ApiErrorBanner message={error} />}

      {mission && (
        <>
          <DetailCard title="Mission">
            <DetailRow label="Titre" value={mission.title} />
            <DetailRow label="Statut" value={CLIENT_MISSION_STATUS_LABELS[mission.status]} />
            <DetailRow
              label="Site"
              value={
                mission.location?.clientLabel ?? mission.location?.name ?? '—'
              }
            />
            <DetailRow label="Site de rattachement" value={mission.branch?.name ?? '—'} />
            <DetailRow label="Période" value={missionPeriodLabel(mission)} />
            <DetailRow
              label="Créée"
              value={formatApiDateTime(mission.createdAt)}
            />
            <DetailRow
              label="Lien public"
              value={
                <span className="inline-flex items-center gap-2">
                  <code className="text-xs">{mission.publicPath}</code>
                  <button
                    type="button"
                    className="text-primary text-sm hover:underline"
                    onClick={() => void copyLink()}
                  >
                    {copied ? 'Copié' : 'Copier'}
                  </button>
                </span>
              }
            />
          </DetailCard>

          {!viewOnly && mission.status !== 'CLOSED' && (
            <form
              className="tg-card mt-4 flex flex-wrap items-end gap-3 p-4"
              onSubmit={(e) => {
                e.preventDefault()
                void save(missionPeriodToApi(from, to))
              }}
            >
              <FormField label="Premier jour">
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </FormField>
              <FormField label="Dernier jour">
                <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              </FormField>
              <button type="submit" disabled={busy} className={secondaryBtnClass}>
                Enregistrer les dates
              </button>
              <p className="w-full text-xs text-slate-500 dark:text-slate-400">
                En dehors de ces dates, la page QR refuse les pointages. Laissez vide pour ne pas limiter.
              </p>
            </form>
          )}

          <div className={viewOnly ? 'hidden' : 'mt-4 flex flex-wrap gap-2'}>
            {mission.status !== 'ACTIVE' && (
              <button
                type="button"
                disabled={busy}
                className={primaryBtnClass}
                onClick={() => void save({ status: 'ACTIVE' })}
              >
                Activer
              </button>
            )}
            {mission.status === 'ACTIVE' && (
              <button
                type="button"
                disabled={busy}
                className={secondaryBtnClass}
                onClick={() => void save({ status: 'CLOSED' })}
              >
                Clôturer
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
