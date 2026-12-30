'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCopilot } from '@/components/ai/CopilotProvider'
import { BarChart } from '@/components/dashboard/Charts'
import { ApiErrorBanner, primaryBtnClass } from '@/components/timegate/ui'
import EmptyState from '@/components/ui/EmptyState'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonBlock } from '@/components/ui/Skeleton'
import { formatApiDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import { aiUsagePeriod, type AiUsageHistory } from '@/lib/timegate/ai-usage'
import { getAiUsage, getAiUsageHistory, type AiUsageSummary } from '@/lib/timegate/copilot'

const PERIODS = [7, 30]

const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Figure({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="tg-card p-5">
      <p className="text-sm text-slate-600 dark:text-slate-300">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{value}</p>
      <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{children}</div>
    </div>
  )
}

function QuotaFigure({ usage, now }: { usage: AiUsageSummary; now: Date }) {
  if (!usage.enabled) {
    return (
      <Figure label="Quota du mois" value="Non inclus">
        L’assistant n’est pas compris dans votre abonnement.
      </Figure>
    )
  }
  if (usage.unlimited || !usage.quotaTokens) {
    return (
      <Figure label="Quota du mois" value="Illimité">
        Votre abonnement ne limite pas l’assistant.
      </Figure>
    )
  }
  const percent = Math.min(100, (usage.usedTokens / usage.quotaTokens) * 100)
  const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString()
  return (
    <Figure
      label="Quota du mois utilisé"
      value={`${percent > 0 && percent < 1 ? '< 1' : Math.round(percent)} %`}
    >
      <div className="my-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" aria-hidden>
        <div
          className={`h-full rounded-full ${percent >= 90 ? 'bg-red-500' : percent >= 70 ? 'bg-amber-500' : 'bg-primary'}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {percent >= 100 ? 'L’assistant est en pause. ' : ''}Remis à zéro le {formatApiDate(reset)}
    </Figure>
  )
}

export default function AiUsagePage() {
  const { setOpen, canUseCopilot } = useCopilot()
  const [usage, setUsage] = useState<AiUsageSummary | null>(null)
  const [history, setHistory] = useState<AiUsageHistory | null>(null)
  const [days, setDays] = useState(30)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now] = useState(() => new Date())

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [usageData, historyData] = await Promise.all([getAiUsage(), getAiUsageHistory()])
      setUsage(usageData)
      setHistory(historyData)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Erreur de chargement')
      setUsage(null)
      setHistory(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const period = useMemo(
    () => aiUsagePeriod(history, days, now.toISOString().slice(0, 10)),
    [history, days, now],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Configuration organisation', href: '/organization' },
          { label: 'Consommation IA' },
        ]}
        action={
          <div className="inline-flex rounded-lg border border-slate-200/80 p-0.5 dark:border-border-dark" role="group" aria-label="Période">
            {PERIODS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  days === d
                    ? 'bg-primary text-white'
                    : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5'
                }`}
              >
                {d} jours
              </button>
            ))}
          </div>
        }
      />

      <ApiErrorBanner message={error} />

      {loading ? (
        <div role="status" aria-label="Chargement de la consommation" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="tg-card space-y-3 p-5">
                <SkeletonBlock className="h-3 w-28" />
                <SkeletonBlock className="h-7 w-16" />
                <SkeletonBlock className="h-3 w-40" />
              </div>
            ))}
          </div>
          <div className="tg-card p-5">
            <SkeletonBlock className="h-64 w-full" />
          </div>
        </div>
      ) : usage ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Figure label="Questions posées" value={period.total.toLocaleString('fr-FR')}>
              Sur les {days} derniers jours
            </Figure>
            <Figure label="Personnes qui s’en servent" value={period.people.length.toLocaleString('fr-FR')}>
              {period.people.length
                ? `${(period.total / period.people.length).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} question(s) chacune en moyenne`
                : 'Personne sur cette période'}
            </Figure>
            <QuotaFigure usage={usage} now={now} />
          </div>

          {period.total === 0 ? (
            <div className="tg-card pb-8">
              <EmptyState icon="fa-solid fa-comments" title={`Aucune question en ${days} jours`}>
                L’assistant répond aux administrateurs et aux responsables sur les présences, les retards, les
                heures et les congés. Par exemple : « Qui n’est pas encore arrivé aujourd’hui ? »
              </EmptyState>
              {canUseCopilot ? (
                <div className="flex justify-center">
                  <button type="button" className={primaryBtnClass} onClick={() => setOpen(true)}>
                    Poser une question
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-3">
              <section className="tg-card p-5 lg:col-span-2">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Questions par jour</h2>
                <BarChart
                  wholeNumbers
                  categories={period.daily.map((row) => dayLabel(row.date))}
                  series={[{ name: 'Questions', data: period.daily.map((row) => row.questions) }]}
                />
              </section>
              <section className="tg-card p-5">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Qui l’utilise</h2>
                <ul className="mt-4 max-h-72 space-y-4 overflow-y-auto">
                  {period.people.map((person) => (
                    <li key={person.id}>
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="truncate text-slate-800 dark:text-slate-100">{person.name}</span>
                        <span className="tabular-nums text-slate-600 dark:text-slate-300">{person.questions}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" aria-hidden>
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${(person.questions / period.people[0].questions) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}
        </>
      ) : null}
    </div>
  )
}
