'use client'

import { usePagedList } from '@/lib/hooks/use-paged-list'
import { ListFooter, ListSearch } from '@/components/ui/PagedList'
import { ApiErrorBanner, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import ConfirmModal from '@/components/ui/ConfirmModal'
import EmptyState from '@/components/ui/EmptyState'
import { SkeletonBlock } from '@/components/ui/Skeleton'
import PageHeader from '@/components/ui/PageHeader'
import { formatApiDateTime } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import {
  deviceFacts,
  listPendingTrustedDevices,
  platformLabel,
  updateTrustedDeviceStatus,
  type PendingDevice,
} from '@/lib/timegate/trusted-devices'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

const PLATFORM_ICONS: Record<string, string> = {
  iOS: 'fa-brands fa-apple',
  Android: 'fa-brands fa-android',
  Web: 'fa-solid fa-globe',
}

export default function TrustedDevicesPage() {
  const [devices, setDevices] = useState<PendingDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refusing, setRefusing] = useState<PendingDevice | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await listPendingTrustedDevices()
      setDevices(res.data)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Chargement impossible.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function decide(device: PendingDevice, status: 'TRUSTED' | 'REVOKED') {
    if (!device.employee?.id) return
    setBusyId(device.id)
    setError('')
    try {
      await updateTrustedDeviceStatus(device.employee.id, device.id, status)
      setDevices((prev) => prev.filter((d) => d.id !== device.id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'La décision n’a pas pu être enregistrée.')
    } finally {
      setRefusing(null)
      setBusyId(null)
    }
  }

  const list = usePagedList(devices, {
    text: (d) => `${d.employee?.name ?? ''} ${d.employee?.email ?? ''} ${d.site ?? ''} ${d.deviceLabel ?? ''} ${platformLabel(d.platform)}`,
  })

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Administration' },
          { label: 'Téléphones employés' },
        ]}
      />

      <ApiErrorBanner message={error} />

      <section className="tg-card overflow-hidden">
        <div className="border-b border-slate-200/80 px-4 py-3 md:px-5 dark:border-border-dark">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            À approuver
            {devices.length > 0 ? (
              <span className="ms-1.5 font-normal text-slate-500 dark:text-slate-400">{devices.length}</span>
            ) : null}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Une fois approuvé, le téléphone permet à l’employé de pointer depuis l’application. Ses autres téléphones autorisés le restent.
          </p>
        </div>
        {loading ? (
          <div className="space-y-4 p-4 md:px-5" role="status" aria-label="Chargement des téléphones">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <SkeletonBlock className="size-10" />
                <SkeletonBlock className="h-3 w-48" />
              </div>
            ))}
          </div>
        ) : devices.length === 0 ? (
          <EmptyState icon="fa-solid fa-mobile-screen" title="Aucun téléphone en attente">
            Quand un employé se connecte depuis un nouveau téléphone, sa demande apparaît ici.
          </EmptyState>
        ) : (
          <>
          <ListSearch list={list} placeholder="Rechercher un employé, un site ou un téléphone" className="m-4" />
          <ul className="divide-y divide-slate-200/80 dark:divide-border-dark">
            {list.rows.map((d) => (
              <PendingRow
                key={d.id}
                device={d}
                busy={busyId === d.id}
                onApprove={() => void decide(d, 'TRUSTED')}
                onRefuse={() => setRefusing(d)}
              />
            ))}
          </ul>
          <ListFooter list={list} entityLabel="téléphones" />
          </>
        )}
      </section>

      <ConfirmModal
        open={Boolean(refusing)}
        title="Refuser ce téléphone ?"
        message={`${refusing?.employee?.name ?? 'L’employé'} ne pourra ni pointer ni se reconnecter avec ce téléphone. Vous pourrez le réautoriser depuis sa fiche.`}
        confirmLabel="Refuser"
        cancelLabel="Annuler"
        danger
        onConfirm={() => {
          if (refusing) void decide(refusing, 'REVOKED')
        }}
        onCancel={() => setRefusing(null)}
      />
    </div>
  )
}

function PendingRow({
  device: d,
  busy,
  onApprove,
  onRefuse,
}: {
  device: PendingDevice
  busy: boolean
  onApprove: () => void
  onRefuse: () => void
}) {
  const { model, system } = deviceFacts(d)
  const who = [d.jobTitle, d.site].filter(Boolean).join(' · ') || d.employee?.email
  const others = d.sharedWith ?? []
  const current = d.currentDevices?.[0]
  return (
    <li className="space-y-4 px-4 py-5 md:px-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xl text-slate-500 dark:bg-white/10 dark:text-slate-300"
            aria-hidden
          >
            <i className={PLATFORM_ICONS[platformLabel(d.platform)] ?? 'fa-solid fa-mobile-screen'} />
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900 dark:text-white">
              {d.employee?.id ? (
                <Link href={`/employees/${d.employee.id}?tab=access`} className="hover:text-primary hover:underline">
                  {d.employee.name}
                </Link>
              ) : (
                'Employé'
              )}
            </p>
            {who ? <p className="truncate text-sm text-slate-600 dark:text-slate-300">{who}</p> : null}
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className={secondaryBtnClass} disabled={busy} onClick={onRefuse}>
            Refuser
          </button>
          <button type="button" className={primaryBtnClass} disabled={busy} onClick={onApprove}>
            Approuver
          </button>
        </div>
      </div>

      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
        <Fact label="Nouveau téléphone" value={model ?? 'Modèle inconnu'} note={system} />
        <Fact
          label="Demandé le"
          value={formatApiDateTime(d.createdAt)}
          note={
            new Date(d.lastSeenAt).getTime() - new Date(d.createdAt).getTime() > 60_000
              ? `Reconnecté le ${formatApiDateTime(d.lastSeenAt)}`
              : undefined
          }
        />
        {d.currentDevices ? (
          <Fact
            label="Déjà autorisé"
            value={
              d.currentDevices.map((c) => deviceFacts(c).model ?? deviceFacts(c).system).join(', ') ||
              'Aucun téléphone'
            }
            note={current ? `Dernière connexion le ${formatApiDateTime(current.lastSeenAt)}` : undefined}
          />
        ) : null}
      </dl>

      {d.sharedDevice ? (
        <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
          <i className="fa-solid fa-triangle-exclamation me-1.5" aria-hidden />
          Ce téléphone est aussi utilisé par{' '}
          {others.length > 0
            ? others.map((o, i) => (
                <span key={o.id}>
                  {i > 0 ? ', ' : ''}
                  <Link href={`/employees/${o.id}?tab=access`} className="underline">
                    {o.name}
                  </Link>
                </span>
              ))
            : 'un autre employé'}
        </p>
      ) : null}
    </li>
  )
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-slate-800 dark:text-slate-100">{value}</dd>
      {note ? <dd className="text-xs text-slate-500 dark:text-slate-400">{note}</dd> : null}
    </div>
  )
}
