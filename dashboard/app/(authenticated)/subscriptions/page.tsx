'use client'

import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import { SubscriptionStatusBadge, SubscriptionUsageMeter } from '@/components/subscriptions/SubscriptionWidgets'
import { ApiErrorBanner, primaryBtnClass } from '@/components/timegate/ui'
import DataTable, { type Column } from '@/components/ui/DataTable'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import { formatApiDate } from '@/lib/date-utils'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { HttpError } from '@/lib/http'
import { planFeatures, planLabel, subscriptionDeadline, upgradeTargetPlan } from '@/lib/subscription-ui'
import { listSubscriptions } from '@/lib/timegate/admin-saas'
import type { Subscription } from '@/lib/timegate/types'
import Link from 'next/link'
import { useEffect, useState } from 'react'

const historyColumns: Column<Subscription>[] = [
  { key: 'plan', label: 'Offre', sortable: true, render: (v) => planLabel(String(v)) },
  { key: 'createdAt', label: 'Début', sortable: true, render: (v) => formatApiDate(String(v)) },
  { key: 'expiresAt', label: 'Fin', sortable: true, render: (v) => formatApiDate(v == null ? null : String(v)) },
  { key: 'maxEmployees', label: 'Employés max.', sortable: true },
  { key: 'maxKiosks', label: 'Bornes max.', sortable: true },
]

export default function SubscriptionsPage() {
  const { status: live, loading } = useSubscriptionAccess()
  const [history, setHistory] = useState<Subscription[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    fetchAllPages(listSubscriptions, {}).then(
      (rows) => setHistory(rows.data ?? []),
      (err) => setError(err instanceof HttpError ? err.message : 'Historique indisponible'),
    )
  }, [])

  const sub = live?.subscription
  const usage = sub?.usage
  const past = history.filter((period) => period.id !== sub?.id)
  const target = live?.status === 'TRIAL' ? upgradeTargetPlan(sub?.plan) : null

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: 'Administration' }, { label: 'Mon abonnement' }]}
        action={
          <Link href="/activate" className={primaryBtnClass}>
            {target ? `Passer à l’offre ${target}` : 'Activer une clé'}
          </Link>
        }
      />

      <ApiErrorBanner message={error} />

      {loading ? (
        <SkeletonDetailCard rows={4} />
      ) : live && sub ? (
        <section className="tg-card">
          <div className="border-b border-slate-200/80 p-5 dark:border-border-dark">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Offre {planLabel(sub.plan)}</h1>
              <SubscriptionStatusBadge status={live.status} />
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{subscriptionDeadline(live)}</p>
          </div>

          <div className="grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <SubscriptionUsageMeter
              label="Employés"
              used={usage?.employees ?? 0}
              max={usage?.maxEmployees ?? sub.maxEmployees}
            />
            <SubscriptionUsageMeter
              label="Bornes"
              used={usage?.kiosks ?? 0}
              max={usage?.maxKiosks ?? sub.maxKiosks}
            />
            {usage?.locations != null && usage.maxLocations != null ? (
              <SubscriptionUsageMeter label="Sites" used={usage.locations} max={usage.maxLocations} />
            ) : null}
          </div>

          {usage?.capabilities ? (
            <div className="border-t border-slate-200/80 p-5 dark:border-border-dark">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Fonctions de votre offre</h2>
              <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {planFeatures(usage.capabilities).map(({ label, included }) => (
                  <li
                    key={label}
                    className={`flex items-baseline gap-2 ${included ? 'text-slate-700 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}`}
                  >
                    <i
                      className={included ? 'fa-solid fa-check text-teal-600 dark:text-teal-400' : 'fa-solid fa-lock text-xs'}
                      aria-hidden
                    />
                    {included ? label : `${label} (non inclus)`}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : (
        <div className="tg-card space-y-3 p-6 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">Votre entreprise n’a pas d’abonnement actif.</p>
          <Link href="/activate" className={primaryBtnClass}>
            Activer une clé
          </Link>
        </div>
      )}

      {/* Une seule période : elle est déjà décrite au-dessus. */}
      {!loading && past.length > 0 ? (
        <div className="mt-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-300">Périodes précédentes</h2>
          <DataTable
            data={past}
            columns={historyColumns}
            entityLabel="périodes"
            tableId="hs-subscriptions-history"
            emptyMessage="Aucune période."
            searchPlaceholder="Rechercher une période…"
          />
        </div>
      ) : null}
    </div>
  )
}
