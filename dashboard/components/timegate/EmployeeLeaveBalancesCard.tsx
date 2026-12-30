'use client'

import { countedDays } from '@/lib/timegate/leave-count-mode'
import { useSession } from 'next-auth/react'
import { useCallback, useEffect, useState } from 'react'
import { Input } from '@/components/ui/FormField'
import { useViewOnly } from '@/components/providers/SubscriptionAccessProvider'
import { DetailCard } from '@/components/timegate/ui'
import {
  getEmployeeLeaveBalances,
  setLeaveAllocation,
  type EmployeeLeaveBalances,
} from '@/lib/timegate/employees'
import { HttpError } from '@/lib/http'

export default function EmployeeLeaveBalancesCard({
  employeeId,
  bare = false,
}: {
  employeeId: string
  bare?: boolean
}) {
  const [data, setData] = useState<EmployeeLeaveBalances | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const [editing, setEditing] = useState<string | null>(null)
  const [days, setDays] = useState('')
  const [saving, setSaving] = useState(false)
  const viewOnly = useViewOnly()
  const canEdit = useSession().data?.user?.role === 'ADMIN' && !viewOnly

  const load = useCallback(() => {
    setError('')
    return getEmployeeLeaveBalances(employeeId)
      .then(setData)
      .catch((err) => setError(err instanceof HttpError ? err.message : 'Erreur de chargement'))
      .finally(() => setLoading(false))
  }, [employeeId])

  useEffect(() => {
    void load()
  }, [load])

  async function save(leaveTypeId: string) {
    if (!data) return
    setSaving(true)
    try {
      await setLeaveAllocation(employeeId, { leaveTypeId, year: data.year, allocatedDays: Number(days) })
      setEditing(null)
      await load()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible')
    } finally {
      setSaving(false)
    }
  }

  return (
    <DetailCard
      bare={bare}
      title={`Soldes congés ${data?.year ?? new Date().getFullYear()}`}
    >
      {loading && <p className="text-sm text-slate-500 px-5 py-3">Chargement…</p>}
      {error && <p className="px-5 py-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!loading && data && (
        <dl className="space-y-3">
          {data.balances.map((balance) => (
            <div
              key={balance.leaveTypeId}
              className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/80 dark:border-border-dark px-5 py-3 last:border-0"
            >
              <dt className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {balance.leaveTypeName}
              </dt>
              <dd className="text-sm text-slate-600 dark:text-slate-400">
                {balance.unlimited
                  ? 'Illimité'
                  : editing === balance.leaveTypeId ? (
                    <form
                      className="flex items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        void save(balance.leaveTypeId)
                      }}
                    >
                      <Input
                        type="number"
                        min={0}
                        max={366}
                        step="0.5"
                        required
                        autoFocus
                        aria-label={`Jours accordés, ${balance.leaveTypeName}`}
                        value={days}
                        onChange={(e) => setDays(e.target.value)}
                        className="w-24"
                      />
                      <button type="submit" disabled={saving} className="font-semibold text-primary">
                        Enregistrer
                      </button>
                      <button type="button" onClick={() => setEditing(null)}>
                        Annuler
                      </button>
                    </form>
                  ) : (
                    <span className="flex items-center gap-3">
                      {`${balance.remaining ?? 0} restant(s) sur ${countedDays(balance.allocated ?? 0, balance.countMode)}, ${balance.used} pris`}
                      {canEdit ? (
                        <button
                          type="button"
                          className="font-semibold text-primary hover:underline"
                          onClick={() => {
                            setEditing(balance.leaveTypeId)
                            setDays(String(balance.allocated ?? 0))
                          }}
                        >
                          Ajuster
                        </button>
                      ) : null}
                    </span>
                  )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </DetailCard>
  )
}
