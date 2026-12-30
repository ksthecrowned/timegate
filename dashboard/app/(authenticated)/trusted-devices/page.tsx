'use client'

import { usePagedList } from '@/lib/hooks/use-paged-list'
import { ListFooter, ListSearch } from '@/components/ui/PagedList'
import { ApiErrorBanner, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import EmptyState from '@/components/ui/EmptyState'
import { SkeletonBlock } from '@/components/ui/Skeleton'
import PageHeader from '@/components/ui/PageHeader'
import { formatApiDateTime } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import {
  listPendingTrustedDevices,
  platformLabel,
  updateTrustedDeviceStatus,
  type TrustedDevice,
} from '@/lib/timegate/trusted-devices'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

const PLATFORM_ICONS: Record<string, string> = {
  iOS: 'fa-brands fa-apple',
  Android: 'fa-brands fa-android',
  Web: 'fa-solid fa-globe',
}

export default function TrustedDevicesPage() {
  const [devices, setDevices] = useState<TrustedDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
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

  async function decide(device: TrustedDevice, status: 'TRUSTED' | 'REVOKED') {
    if (!device.employee?.id) return
    setBusyId(device.id)
    setError('')
    try {
      await updateTrustedDeviceStatus(device.employee.id, device.id, status)
      setDevices((prev) => prev.filter((d) => d.id !== device.id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'La décision n’a pas pu être enregistrée.')
    } finally {
      setBusyId(null)
    }
  }

  const list = usePagedList(devices, {
    text: (d) => `${d.employee?.name ?? ''} ${d.employee?.email ?? ''} ${d.deviceLabel ?? ''} ${platformLabel(d.platform)}`,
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
            Une fois approuvé, le téléphone permet à l’employé de pointer depuis l’application.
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
          <ListSearch list={list} placeholder="Rechercher un employé ou un téléphone" className="m-4" />
          <ul className="divide-y divide-slate-200/80 dark:divide-border-dark">
            {list.rows.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 md:px-5">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-lg text-slate-500 dark:bg-white/10 dark:text-slate-300"
                  aria-hidden
                >
                  <i className={PLATFORM_ICONS[platformLabel(d.platform)] ?? 'fa-solid fa-mobile-screen'} />
                </span>
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {d.employee?.id ? (
                      <Link href={`/employees/${d.employee.id}`} className="hover:text-primary hover:underline">
                        {d.employee.name}
                      </Link>
                    ) : (
                      'Employé'
                    )}
                  </p>
                  <p className="truncate text-sm text-slate-600 dark:text-slate-300">
                    {[d.deviceLabel, platformLabel(d.platform)]
                      .filter((part, i, all) => part && all.indexOf(part) === i)
                      .join(' · ')}
                    {d.employee?.email ? ` · ${d.employee.email}` : ''}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Demandé le {formatApiDateTime(d.createdAt)} · vu le {formatApiDateTime(d.lastSeenAt)}
                  </p>
                  {d.sharedDevice ? (
                    <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                      <i className="fa-solid fa-triangle-exclamation me-1" aria-hidden />
                      Ce téléphone est aussi utilisé par un autre employé
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={secondaryBtnClass}
                    disabled={busyId === d.id}
                    onClick={() => void decide(d, 'REVOKED')}
                  >
                    Refuser
                  </button>
                  <button
                    type="button"
                    className={primaryBtnClass}
                    disabled={busyId === d.id}
                    onClick={() => void decide(d, 'TRUSTED')}
                  >
                    Approuver
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <ListFooter list={list} entityLabel="téléphones" />
          </>
        )}
      </section>
    </div>
  )
}
