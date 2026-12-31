'use client'

import { formatApiDateTime } from '@/lib/date-utils'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import PayrollVariableItemsCard from '@/components/timegate/PayrollVariableItemsCard'
import PayrollRunMassBanner from '@/components/timegate/PayrollRunMassBanner'
import PayrollLinesPaymentTable from '@/components/timegate/PayrollLinesPaymentTable'
import PayrollBranchPaymentSummary from '@/components/timegate/PayrollBranchPaymentSummary'
import {
  ApiErrorBanner,
  DetailCard,
  DetailRow,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/timegate/ui'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import {
  exportPayrollRun,
  getPayrollRun,
  lockPayrollRun,
  markLinesPaid,
  MONTH_LABELS,
  regeneratePayrollRun,
} from '@/lib/timegate/payroll-runs'
import { toSelectOptions } from '@/lib/select-options'
import type { EmployeeSummary, PayrollLine, PayrollRun } from '@/lib/timegate/types'
import { employeeDisplayName } from '@/lib/timegate/employee-display'
import { HttpError } from '@/lib/http'

const RATE_LABELS: Record<string, string> = {
  overtimeFirst: 'premières heures sup',
  overtimeNext: 'heures sup',
  night: 'heures de nuit',
  restDay: 'jours de repos travaillés',
  holiday: 'jours fériés travaillés',
}

function payrollStatusBadge(status: string) {
  const map: Record<string, string> = {
    DRAFT: 'Brouillon',
    LOCKED: 'Verrouillé',
    PARTIALLY_PAID: 'Partiellement payé',
    PAID: 'Payé',
  }
  return <StatusBadge status={map[status] ?? status} />
}

type LineFlags = { deferredAdvancesTotal?: number; inactiveEmployee?: boolean }

export default function PayrollRunDetailPage() {
  const params = useParams<{ id: string }>()
  const id = params.id
  const [run, setRun] = useState<PayrollRun | null>(null)
  const [lines, setLines] = useState<PayrollLine[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [error, setError] = useState('')
  const [paymentTableRefreshKey, setPaymentTableRefreshKey] = useState(0)
  const [branchSummaryRefreshKey, setBranchSummaryRefreshKey] = useState(0)

  const employeeOptions = useMemo(
    () =>
      toSelectOptions(
        lines.map((line) => ({
          id: line.employeeId,
          name: employeeDisplayName(line.employee),
        })),
      ),
    [lines],
  )

  const employeesById = useMemo(() => {
    const map = new Map<string, EmployeeSummary | null | undefined>()
    for (const line of lines) map.set(line.employeeId, line.employee)
    return map
  }, [lines])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRun(await getPayrollRun(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Mois introuvable.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const handleLinesLoaded = useCallback((next: PayrollLine[]) => {
    setLines(next)
  }, [])

  async function handleLock() {
    setActionLoading(true)
    setError('')
    try {
      await lockPayrollRun(id)
      await load()
      setPaymentTableRefreshKey((k) => k + 1)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Verrouillage impossible.')
    } finally {
      setActionLoading(false)
    }
  }

  async function handleRegenerate() {
    if (
      !window.confirm(
        'Recalculer ce mois avec les absences, retards et congés à jour ? Les lignes actuelles seront remplacées.',
      )
    ) {
      return
    }
    setActionLoading(true)
    setError('')
    try {
      await regeneratePayrollRun(id)
      await load()
      setPaymentTableRefreshKey((k) => k + 1)
      setBranchSummaryRefreshKey((k) => k + 1)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Recalcul impossible.')
    } finally {
      setActionLoading(false)
    }
  }

  async function handleMarkAllUnpaid() {
    if (!window.confirm('Marquer toutes les lignes non payées comme payées ?')) return
    setActionLoading(true)
    setError('')
    try {
      const unpaidIds = lines
        .filter((l) => l.paymentStatus !== 'PAID')
        .map((l) => l.id)
      if (unpaidIds.length === 0) return
      await markLinesPaid(id, { lineIds: unpaidIds })
      await load()
      setPaymentTableRefreshKey((k) => k + 1)
      setBranchSummaryRefreshKey((k) => k + 1)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Marquage impossible.')
    } finally {
      setActionLoading(false)
    }
  }

  async function handleExport() {
    setActionLoading(true)
    setError('')
    try {
      const res = await exportPayrollRun(id)
      const bytes = Uint8Array.from(atob(res.xlsx), (c) => c.charCodeAt(0))
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = res.filename
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Export impossible.')
    } finally {
      setActionLoading(false)
    }
  }

  function handlePaymentTableChanged() {
    void load()
    setBranchSummaryRefreshKey((k) => k + 1)
  }

  // Majorations non réglées qui touchent vraiment ce mois.
  const missingRates = useMemo(() => {
    const names = new Set<string>()
    for (const line of lines) {
      const explain = line.explainJson as {
        missingRates?: string[]
        extraHours?: { minutes: Record<string, number> }
      } | null
      for (const rate of explain?.missingRates ?? []) {
        if ((explain?.extraHours?.minutes[rate] ?? 0) > 0) names.add(RATE_LABELS[rate] ?? rate)
      }
    }
    return [...names]
  }, [lines])

  // Lignes à regarder avant de verrouiller.
  const toCheck = useMemo(() => {
    const names = (test: (line: (typeof lines)[number], explain: LineFlags) => boolean) =>
      lines
        .filter((line) => test(line, (line.explainJson ?? {}) as LineFlags))
        .map((line) => `${line.employee?.firstName ?? ''} ${line.employee?.lastName ?? ''}`.trim() || line.employeeId)
        .join(', ')
    return [
      { title: 'Total négatif', names: names((line) => line.netSalary < 0), help: 'Réduisez les retenues du mois : la paie ne peut pas être verrouillée ainsi.' },
      { title: 'Avance reportée', names: names((_, x) => (x.deferredAdvancesTotal ?? 0) > 0), help: 'Le salaire du mois ne couvre pas l’avance. Elle reste due et sera proposée le mois suivant.' },
      { title: 'Employé parti ou suspendu', names: names((_, x) => Boolean(x.inactiveEmployee)), help: 'Seuls ses jours enregistrés sont payés. Un forfait, lui, est compté en entier : vérifiez le montant.' },
    ].filter((item) => item.names)
  }, [lines])

  const periodLabel = run
    ? `${MONTH_LABELS[run.month - 1] ?? run.month} ${run.year}`
    : '…'

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Préparation de la paie', href: '/payroll-runs' },
          { label: periodLabel },
        ]}
        action={
          run ? (
            <div className="flex flex-wrap gap-2">
              {run.status === 'DRAFT' && (
                <>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleRegenerate()}
                    className={secondaryBtnClass}
                  >
                    Recalculer
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleLock()}
                    className={primaryBtnClass}
                  >
                    Verrouiller
                  </button>
                </>
              )}
              {(run.status === 'LOCKED' || run.status === 'PARTIALLY_PAID') &&
                (run.paymentProgress?.unpaidCount ?? 0) > 0 && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleMarkAllUnpaid()}
                    className={primaryBtnClass}
                  >
                    Marquer toutes les lignes non payées
                  </button>
                )}
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => void handleExport()}
                className={secondaryBtnClass}
              >
                Exporter pour le comptable
              </button>
            </div>
          ) : null
        }
      />
      <ApiErrorBanner message={error} />
      {loading ? (
        <div className="space-y-6">
          <SkeletonDetailCard rows={5} />
        </div>
      ) : run ? (
        <div className="space-y-6">
          <DetailCard title={`Préparation de la paie, ${periodLabel}`}>
            <DetailRow label="Période" value={periodLabel} />
            <DetailRow label="Statut" value={payrollStatusBadge(run.status)} />
            <DetailRow label="Créée le" value={formatApiDateTime(run.createdAt)} />
            {run.lockedAt && (
              <DetailRow label="Verrouillée le" value={formatApiDateTime(run.lockedAt)} />
            )}
            {run.paidAt && (
              <DetailRow label="Payée le" value={formatApiDateTime(run.paidAt)} />
            )}
          </DetailCard>

          {missingRates.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <p className="font-semibold">Majorations non réglées : {missingRates.join(', ')}</p>
              <p className="mt-1">
                Ces heures sont payées au taux normal.{' '}
                <Link href="/organization/attendance-settings#paie" className="font-medium underline">
                  Régler les majorations
                </Link>
                {run.status === 'DRAFT' ? ', puis cliquez sur « Recalculer ».' : '.'}
              </p>
            </div>
          )}

          {toCheck.length > 0 && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {toCheck.map((item) => (
                <div key={item.title}>
                  <p className="font-semibold">{item.title} : {item.names}</p>
                  <p className="mt-1">{item.help}</p>
                </div>
              ))}
            </div>
          )}

          <PayrollRunMassBanner run={run} />

          <p className="text-sm text-slate-600 dark:text-slate-300">
            Montants avant cotisations sociales et impôt. Votre comptable établit la paie et les bulletins à partir de l’export.
          </p>

          {run.status === 'DRAFT' && (
            <PayrollVariableItemsCard
              runId={id}
              employeeOptions={employeeOptions}
              employeesById={employeesById}
            />
          )}

          <PayrollLinesPaymentTable
            runId={id}
            runStatus={run.status}
            refreshKey={paymentTableRefreshKey}
            onChanged={handlePaymentTableChanged}
            onLinesLoaded={handleLinesLoaded}
          />

          <PayrollBranchPaymentSummary
            runId={id}
            refreshKey={branchSummaryRefreshKey}
            employeesById={employeesById}
          />
        </div>
      ) : null}
    </div>
  )
}
