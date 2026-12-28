'use client'

import DashboardAnalytics from '@/components/dashboard/DashboardAnalytics'
import {
  DashboardStatCard
} from '@/components/dashboard/DashboardStatCards'
import TeamView from '@/components/manager/TeamView'
import TodayAside from '@/components/manager/TodayAside'
import { ApiErrorBanner } from '@/components/timegate/ui'
import SetupChecklist from '@/components/dashboard/SetupChecklist'
import OrgSetupReminderBanner from '@/components/tour/OrgSetupReminderBanner'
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
import { isModuleEnabled } from '@/lib/modules'
import { getManagerControlCenter, type ControlCenterResponse } from '@/lib/timegate/manager'
import { formatMoney, MONTH_LABELS } from '@/lib/timegate/payroll-runs'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'

export default function DashboardPage() {
  const { data: session } = useSession()
  const role = session?.user?.role
  const isAdmin = role === 'ADMIN'

  const [home, setHome] = useState<DashboardHome | null>(null)
  const [chartData, setChartData] = useState<DashboardChartData | null>(null)
  const [control, setControl] = useState<ControlCenterResponse | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [homeData, charts, controlData] = await Promise.all([
        fetchDashboardHome(),
        loadDashboardData(),
        getManagerControlCenter(),
      ])
      setControl(controlData)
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

  return (
    <div className="space-y-6">
      <OrgSetupReminderBanner />
      <div className="flex flex-wrap items-center justify-between gap-4" data-tour="home-header">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Aujourd&apos;hui</h1>
          {todayLabel ? (
            <p className="mt-1 text-sm first-letter:uppercase text-slate-500 dark:text-slate-400">
              {todayLabel}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void load()
              setRefreshKey((k) => k + 1)
            }}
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
          {home.setup ? <SetupChecklist setup={home.setup} /> : null}

          <div data-tour="home-today">
            <Suspense>
              <TeamView refreshKey={refreshKey} aside={<TodayAside today={home.today} control={control} />} />
            </Suspense>
          </div>

          <h2 className="pt-2 text-lg font-bold text-slate-900 dark:text-white">Ces 30 derniers jours</h2>
          <div
            data-tour="home-kpis"
            className={`grid gap-4 sm:grid-cols-3 transition-opacity ${loading ? 'opacity-60' : ''}`}
          >
            <DashboardStatCard
              label="Heures faites sur heures prévues"
              value={home.kpis.coveragePercent == null ? '—' : `${home.kpis.coveragePercent.toLocaleString('fr-FR')} %`}
              href="/planning"
              icon="fa-solid fa-chart-pie"
              hint={
                home.kpis.coveragePercent == null
                  ? 'Pas de planning'
                  : `${Math.round(home.kpis.workedMinutes / 60)} h / ${Math.round(home.kpis.plannedMinutes / 60)} h`
              }
              sparkline={
                chartData?.kpiSparklines.coverage ?? flatSparkline(home.kpis.coveragePercent ?? 0)
              }
              sparklineColor={DASH_SPARK_COLORS.primary}
            />
            <DashboardStatCard
              label="Absences"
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
              label="Retards"
              value={home.kpis.late30}
              href="/late-records"
              icon="fa-solid fa-clock"
              accent="text-amber-500"
              sparkline={chartData?.kpiSparklines.late ?? flatSparkline(home.kpis.late30)}
              sparklineColor={DASH_SPARK_COLORS.amber}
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
    </div>
  )
}
