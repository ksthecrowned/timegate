'use client'

import { useState } from 'react'
import type { Employee } from '@/lib/timegate/types'
import { ensureEmployeePortalUser } from '@/lib/timegate/trusted-devices'
import { HttpError } from '@/lib/http'
import { primaryBtnClass } from '@/components/timegate/ui'

type Props = {
  employee: Employee
  onUpdated: () => void
  bare?: boolean
}

export default function EmployeePortalAccessCard({
  employee,
  onUpdated,
  bare = false,
}: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const hasPortalUser = Boolean(employee.linkedUser ?? employee.userId)

  async function handleCreate() {
    setLoading(true)
    setError('')
    try {
      await ensureEmployeePortalUser(employee.id)
      onUpdated()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Impossible de créer l’accès.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className={
        bare
          ? 'flex flex-col gap-4 rounded-xl border border-slate-200/70 bg-slate-50/60 p-4 dark:border-border-dark dark:bg-white/3'
          : 'tg-card space-y-4 p-6 shadow-2xs'
      }
    >
      <div>
        <h3
          className={
            bare
              ? 'text-sm font-semibold tracking-wide text-slate-800 dark:text-slate-100'
              : 'text-lg font-semibold text-gray-900 dark:text-white'
          }
        >
          Accès application employé
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-neutral-400">
          Pour voir ses heures, demander un congé et pointer avec le QR code.
        </p>
      </div>

      {employee.linkedUser ? (
        <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
          <p>
            Il se connecte avec{' '}
            <span className="font-medium break-all text-slate-900 dark:text-white">{employee.linkedUser.email}</span>
          </p>
          {employee.linkedUser.hasPassword === undefined ? null : employee.linkedUser.hasPassword ? (
            <p>
              <i className="fa-solid fa-circle-check me-1.5 text-teal-600 dark:text-teal-400" aria-hidden />
              Son mot de passe est choisi. S’il l’oublie, il touche « Mot de passe oublié ? » dans l’application.
            </p>
          ) : (
            <p>
              <i className="fa-solid fa-clock me-1.5 text-amber-600 dark:text-amber-400" aria-hidden />
              Il n’a pas encore choisi son mot de passe. Demandez-lui d’ouvrir l’application et de taper cet
              e-mail : il recevra un code.
            </p>
          )}
        </div>
      ) : hasPortalUser ? (
        <p className="text-sm text-slate-700 dark:text-slate-300">Un compte est lié à cette fiche.</p>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {employee.email
            ? `Pas encore d’accès. Le compte utilisera ${employee.email}.`
            : 'Ajoutez d’abord son e-mail avec le bouton « Modifier » de la fiche.'}
        </p>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {!hasPortalUser && (
        <button
          type="button"
          className={primaryBtnClass}
          disabled={loading || !employee.email}
          onClick={() => void handleCreate()}
        >
          {loading ? 'Création…' : 'Créer son accès'}
        </button>
      )}
    </div>
  )
}
