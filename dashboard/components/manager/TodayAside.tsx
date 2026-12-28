'use client'

import type { DashboardHomeToday } from '@/lib/timegate/dashboard-home'
import type { ControlCenterResponse, ControlCenterSite } from '@/lib/timegate/manager'
import Link from 'next/link'

const SITE_TYPES: Record<string, string> = {
  BRANCH_SITE: 'Site de l’entreprise',
  CLIENT_SITE: 'Site client',
  TEMPORARY: 'Site temporaire',
}

function SiteRow({ site, asOf }: { site: ControlCenterSite; asOf: string }) {
  const issues = site.absent + site.late + site.reviewRequired
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 py-3 last:border-0 dark:border-border-dark">
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900 dark:text-white">
          {site.name}
          {site.locationId && site.timeZone ? (
            <span className="ml-2 text-xs font-normal tabular-nums text-slate-500">
              <i className="fa-regular fa-clock mr-1" aria-hidden />
              {new Date(asOf).toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: site.timeZone,
              })}
            </span>
          ) : null}
        </p>
        <p className="text-xs text-slate-500">
          {[site.type ? (SITE_TYPES[site.type] ?? site.type) : null, site.clientLabel].filter(Boolean).join(' · ') || 'Site'}
          {' · '}
          {site.total} personne{site.total === 1 ? '' : 's'}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
          {site.present + site.onBreak} sur site
        </span>
        {issues > 0 ? (
          <span className="rounded-md bg-orange-50 px-2 py-1 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300">
            {issues} à traiter
          </span>
        ) : (
          <span className="rounded-md bg-slate-50 px-2 py-1 text-slate-600 dark:bg-white/5 dark:text-slate-300">
            OK
          </span>
        )}
      </div>
    </div>
  )
}

const cardClass =
  'rounded-xl border border-slate-200/80 bg-surface-card p-4 shadow-sm dark:border-border-dark dark:bg-surface-card-dark'

export default function TodayAside({
  today,
  control,
}: {
  today: DashboardHomeToday
  control: ControlCenterResponse | null
}) {
  const { inbox } = today
  const waiting = [
    { label: 'Pointages à vérifier', count: inbox.attendanceEvents, type: 'ATTENDANCE_EVENT' },
    { label: 'Journées à valider', count: inbox.timesheetDays, type: 'TIMESHEET_DAY' },
    { label: 'Demandes de congé', count: inbox.leaves, type: 'LEAVE' },
    { label: 'Échanges de poste', count: inbox.shiftSwaps, type: 'SHIFT_SWAP' },
    { label: 'Réclamations', count: inbox.punchClaims, type: 'PUNCH_CLAIM' },
  ].filter((row) => row.count > 0)

  return (
    <>
      <section className={cardClass}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">À traiter</h2>
          <Link href="/manager/inbox" className="text-xs font-medium text-primary hover:underline">
            Tout voir
          </Link>
        </div>
        {waiting.length === 0 ? (
          <p className="text-sm text-slate-500">Rien n&apos;attend votre décision.</p>
        ) : (
          <ul>
            {waiting.map((row) => (
              <li key={row.type}>
                <Link
                  href={`/manager/inbox?type=${row.type}`}
                  className="-mx-2 flex items-center justify-between rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-primary/5 hover:text-primary dark:text-slate-200"
                >
                  {row.label}
                  <span className="rounded-full bg-[#ff5a3c]/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#d93a1c] dark:text-[#ff8a73]">
                    {row.count}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {today.kiosksOffline > 0 ? (
          <Link
            href="/kiosks"
            className="mt-2 flex items-center gap-2 border-t border-slate-100 pt-3 text-sm text-[#d93a1c] dark:text-[#ff8a73] hover:underline dark:border-border-dark"
          >
            <i className="fa-solid fa-tablet-screen-button" aria-hidden />
            {today.kiosksOffline} borne{today.kiosksOffline > 1 ? 's' : ''} hors ligne sur {today.kiosksTotal}
          </Link>
        ) : null}
      </section>

      {control && control.sites.length > 0 ? (
        <section className={cardClass}>
          <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Par site</h2>
          {control.sites.map((site) => (
            <SiteRow key={site.locationId ?? 'none'} site={site} asOf={control.asOf} />
          ))}
        </section>
      ) : null}
    </>
  )
}
