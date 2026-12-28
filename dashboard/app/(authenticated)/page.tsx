'use client'

import DashboardAnalytics from '@/components/dashboard/DashboardAnalytics'
import {
  DashboardStatCard
} from '@/components/dashboard/DashboardStatCards'
import { ApiErrorBanner } from '@/components/timegate/ui'
import OrgSetupReminderBanner from '@/components/tour/OrgSetupReminderBanner'
import StartTourButton from '@/components/tour/StartTourButton'
import { SkeletonChartCard, SkeletonDashboard } from '@/components/ui/Skeleton'
import { HttpError } from '@/lib/http'
import {
  fetchDashboardHome,
  type DashboardHome,
} from '@/lib/timegate/dashboard-home'
import {
  DASH_SPARK_COLORS,
  flatSparkline,
  loadDashboardData,
  type DashboardChartData,
} from '@/lib/timegate/dashboard-stats'
import { isHiddenModulePath, isModuleEnabled } from '@/lib/modules'
import { formatMoney, MONTH_LABELS } from '@/lib/timegate/payroll-runs'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'

export default function DashboardPage() {
  const { data: session } = useSession()
  const role = session?.user?.role
  const isAdmin = role === 'ADMIN'

  const [home, setHome] = useState<DashboardHome | null>(null)
  const [chartData, setChartData] = useState<DashboardChartData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [homeData, charts] = await Promise.all([
        fetchDashboardHome(),
        loadDashboardData(),
      ])
      setHome(homeData)
      setChartData({
        ...charts,
        planningVsActual: homeData.planningVsActual ?? charts.planningVsActual,
      })
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Erreur de chargement')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const todayLabel = useMemo(() => {
    if (!home?.date) return ''
    return new Date(`${home.date}T12:00:00`).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    })
  }, [home?.date])

  const isInitialLoad = loading && !home

  const payrollMassMax = Math.max(...(home?.payrollMassSeries?.map((point) => point.totalGross) ?? [0]))

  const quickLinks = (isAdmin
    ? [
        { href: '/employees', label: 'Employés', icon: 'fa-users' },
        { href: '/manager/inbox', label: 'À traiter', icon: 'fa-inbox' },
        { href: '/attendance/days', label: 'Registre de présence', icon: 'fa-calendar-day' },
        { href: '/timesheets', label: 'Feuilles de temps', icon: 'fa-file-lines' },
        { href: '/payroll-runs', label: 'Préparation de la paie', icon: 'fa-money-bill-wave' },
        { href: '/leaves', label: 'Demandes de congé', icon: 'fa-plane-departure' },
        { href: '/branches', label: 'Branches', icon: 'fa-building' },
        { href: '/kiosks', label: 'Bornes', icon: 'fa-tablet-screen-button' },
      ]
    : [
        { href: '/manager/team', label: 'Équipe du jour', icon: 'fa-users' },
        { href: '/manager/inbox', label: 'À traiter', icon: 'fa-inbox' },
        { href: '/manager/leaves', label: 'Calendrier des congés', icon: 'fa-calendar-days' },
        { href: '/attendance/events', label: 'Pointages', icon: 'fa-clock' },
        { href: '/timesheets', label: 'Feuilles de temps', icon: 'fa-file-lines' },
        { href: '/planning', label: 'Planning prévu', icon: 'fa-calendar-week' },
        { href: '/late-records', label: 'Retards', icon: 'fa-clock' },
        { href: '/trusted-devices', label: 'Téléphones', icon: 'fa-mobile-screen' },
      ]
  ).filter((link) => !isHiddenModulePath(link.href))

  return (
    <div className="space-y-6">
      <OrgSetupReminderBanner />
      <div className="flex flex-wrap items-center justify-between gap-4" data-tour="home-header">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Tableau de bord</h1>
          {todayLabel ? (
            <p className="mt-1 text-sm capitalize text-slate-500 dark:text-slate-400">
              {todayLabel}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* <StartTourButton /> */}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200/80 bg-surface px-3 py-2 text-sm text-slate-700 hover:border-primary/40 disabled:opacity-50 dark:border-border-dark dark:bg-surface-dark dark:text-slate-200"
          >
            <i className={`fa-solid fa-rotate-right ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      <ApiErrorBanner message={error} />

      {isInitialLoad ? (
        <SkeletonDashboard />
      ) : home ? (
        <>
          {/* <section
            data-tour="home-today"
            className={`tg-card space-y-4 p-4 md:p-5 ${loading ? 'opacity-60' : ''}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Aujourd&apos;hui
              </h2>
              <Link
                href="/manager/team"
                className="text-xs font-medium text-primary hover:underline dark:text-accent"
              >
                Voir l&apos;équipe
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <DashboardTodayMetric label="Présents" value={home.today.present} href="/manager/team" tone="ok" />
              <DashboardTodayMetric label="Absents" value={home.today.absent} href="/absences" tone="danger" />
              <DashboardTodayMetric label="En congé" value={home.today.onLeave} href="/manager/leaves" />
              <DashboardTodayMetric label="Retards" value={home.today.late} href="/late-records" tone="warn" />
              <DashboardTodayMetric
                label="À valider"
                value={home.today.reviewEventsToday + home.today.reviewRequired}
                href="/manager/inbox"
                tone="warn"
              />
              <DashboardTodayMetric
                label="Boîte de réception"
                value={home.today.inboxTotal}
                href="/manager/inbox"
                tone={home.today.inboxTotal > 0 ? 'warn' : 'default'}
              />
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Bornes hors ligne :{' '}
                <span
                  className={
                    home.today.kiosksOffline > 0
                      ? 'font-semibold text-amber-700 dark:text-amber-300'
                      : 'font-semibold text-slate-700 dark:text-slate-200'
                  }
                >
                  {home.today.kiosksOffline}/{home.today.kiosksTotal}
                </span>
              </span>
              <Link href="/kiosks" className="font-medium text-primary hover:underline dark:text-accent">
                Voir les bornes
              </Link>
            </div>
          </section> */}

          <div
            data-tour="home-kpis"
            className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-4 sm:gap-6 transition-opacity ${loading ? 'opacity-60' : ''}`}
          >
            {isAdmin ? (
              <>
                <DashboardStatCard
                  label="Employés"
                  value={home.kpis.employees}
                  href="/employees"
                  icon="fa-solid fa-users"
                  sparkline={flatSparkline(home.kpis.employees)}
                  sparklineColor={DASH_SPARK_COLORS.primary}
                />
                <DashboardStatCard
                  label="Branches"
                  value={home.kpis.branches}
                  href="/branches"
                  icon="fa-solid fa-building"
                  sparkline={flatSparkline(home.kpis.branches)}
                  sparklineColor={DASH_SPARK_COLORS.slate}
                />
                <DashboardStatCard
                  label="Bornes"
                  value={home.kpis.kiosks}
                  href="/kiosks"
                  icon="fa-solid fa-tablet-screen-button"
                  sparkline={flatSparkline(home.kpis.kiosks)}
                  sparklineColor={DASH_SPARK_COLORS.primary}
                />
                <DashboardStatCard
                  label="Couverture (30 j)"
                  value={home.kpis.coveragePercent == null ? '—' : `${home.kpis.coveragePercent.toLocaleString('fr-FR')} %`}
                  href="/planning"
                  icon="fa-solid fa-chart-pie"
                  hint={
                    home.kpis.coveragePercent == null
                      ? 'Pas de planning'
                      : `${Math.round(home.kpis.workedMinutes / 60)} h / ${Math.round(home.kpis.plannedMinutes / 60)} h`
                  }
                  sparkline={
                    chartData?.kpiSparklines.coverage ??
                    flatSparkline(home.kpis.coveragePercent ?? 0)
                  }
                  sparklineColor={DASH_SPARK_COLORS.primary}
                />
              </>
            ) : null}
            <DashboardStatCard
              label="Absences non just. (30 j)"
              value={home.kpis.absences30}
              href="/absences"
              icon="fa-solid fa-user-xmark"
              accent="text-red-500"
              sparkline={
                chartData?.kpiSparklines.absences ?? flatSparkline(home.kpis.absences30)
              }
              sparklineColor={DASH_SPARK_COLORS.red}
            />
            <DashboardStatCard
              label="Retards à justifier (30 j)"
              value={home.kpis.late30}
              href="/late-records"
              icon="fa-solid fa-clock"
              accent="text-amber-500"
              sparkline={chartData?.kpiSparklines.late ?? flatSparkline(home.kpis.late30)}
              sparklineColor={DASH_SPARK_COLORS.amber}
            />
            <DashboardStatCard
              label="Congés en attente"
              value={home.kpis.pendingLeaves}
              href={isAdmin ? '/leaves' : '/manager/inbox'}
              icon="fa-solid fa-plane-departure"
              accent="text-sky-500"
              sparkline={flatSparkline(home.kpis.pendingLeaves)}
              sparklineColor={DASH_SPARK_COLORS.sky}
            />
            <DashboardStatCard
              label="Feuilles de temps (30 j)"
              value={home.kpis.timesheets30}
              href="/timesheets"
              icon="fa-solid fa-file-lines"
              accent="text-teal-500"
              sparkline={
                chartData?.kpiSparklines.timesheets ?? flatSparkline(home.kpis.timesheets30)
              }
              sparklineColor={DASH_SPARK_COLORS.teal}
            />
          </div>

          {loading && chartData ? (
            <div data-tour="home-analytics" className="grid gap-4 sm:gap-6 lg:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonChartCard key={i} />
              ))}
            </div>
          ) : chartData ? (
            <div data-tour="home-analytics">
              <DashboardAnalytics data={chartData} />
            </div>
          ) : null}
        </>
      ) : null}

      {isModuleEnabled('payroll') && isAdmin && home?.payrollMassSeries ? (
        <section className={`tg-card p-4 md:p-5 ${loading ? 'opacity-60' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Masse salariale
              </h2>
              {home.payrollMass ? (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {MONTH_LABELS[home.payrollMass.month - 1]} {home.payrollMass.year} ·{' '}
                  {home.payrollMass.status}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Aucun mois verrouillé ou payé
                </p>
              )}
            </div>
            <Link
              href={home.payrollMass ? `/payroll-runs/${home.payrollMass.runId}` : '/payroll-runs'}
              className="text-xs font-medium text-primary hover:underline dark:text-accent"
            >
              Voir les mois
            </Link>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              <p className="text-xs text-slate-500 dark:text-slate-400">Brut</p>
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
                {formatMoney(home.payrollMass?.totalGross)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              <p className="text-xs text-slate-500 dark:text-slate-400">Avant cotisations et impôt</p>
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
                {formatMoney(home.payrollMass?.totalNet)}
              </p>
            </div>
          </div>

          <div
            className="mt-4 flex h-20 items-end gap-2 border-b border-slate-200 dark:border-border-dark"
            aria-label="Évolution de la masse salariale sur six mois"
          >
            {home.payrollMassSeries.map((point) => {
              const height = payrollMassMax > 0 ? (point.totalGross / payrollMassMax) * 100 : 0
              return (
                <div
                  key={`${point.year}-${point.month}`}
                  className="flex h-full flex-1 flex-col justify-end"
                  title={`${MONTH_LABELS[point.month - 1]} ${point.year} : ${formatMoney(point.totalGross)}`}
                >
                  <div
                    className="min-h-px rounded-t bg-primary/80 dark:bg-accent/80"
                    style={{ height: `${height}%` }}
                  />
                </div>
              )
            })}
          </div>
          <div className="mt-1 flex gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            {home.payrollMassSeries.map((point) => (
              <span key={`${point.year}-${point.month}`} className="flex-1 text-center">
                {MONTH_LABELS[point.month - 1]?.slice(0, 3)}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <div data-tour="home-quick" className="tg-card p-5 shadow-2xs">
        <h3 className="mb-4 text-sm font-semibold text-slate-800 dark:text-white">Accès rapide</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {quickLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200/80 p-4 text-sm text-slate-700 hover:border-primary hover:text-primary dark:border-border-dark dark:text-slate-200"
            >
              <i className={`fa-solid ${item.icon} text-lg`} />
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
