'use client'

import { useState } from 'react'
import type { Employee } from '@/lib/timegate/types'
import { ensureEmployeePortalUser } from '@/lib/timegate/trusted-devices'
import { HttpError } from '@/lib/http'
import { primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'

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
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const hasPortalUser = Boolean(employee.linkedUser ?? employee.userId)

  async function handleCreate() {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const res = await ensureEmployeePortalUser(employee.id)
      if (res.created) {
        setMessage(
          `Accès créé. Dites-lui d’ouvrir l’application TimeGate et de taper ${res.email} : il recevra un code par e-mail pour choisir son mot de passe.`,
        )
      } else if (!res.hasPassword) {
        setMessage(
          `${res.email} ne s’est pas encore connecté. Il doit ouvrir l’application et taper cet e-mail : il recevra un code.`,
        )
      } else {
        setMessage(`${res.email} a déjà choisi son mot de passe.`)
      }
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
        <div className="space-y-1 text-sm text-gray-700 dark:text-neutral-300">
          <p>
            Compte lié :{' '}
            <span className="font-medium">{employee.linkedUser.email}</span>
          </p>
          <p className="text-xs text-gray-500 dark:text-neutral-400">
            À la première connexion, il reçoit un code par e-mail et choisit son mot de passe.
          </p>
        </div>
      ) : hasPortalUser ? (
        <p className="text-sm text-gray-700 dark:text-neutral-300">
          Compte utilisateur lié (rechargez si l’e-mail n’apparaît pas).
        </p>
      ) : (
        <p className="text-sm text-gray-500">
          {employee.email
            ? 'Pas encore d’accès.'
            : 'Ajoutez d’abord son e-mail avec le bouton « Modifier » de la fiche.'}
        </p>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-emerald-700 dark:text-emerald-400">{message}</p>}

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

      {hasPortalUser && !employee.email && (
        <p className="text-xs text-amber-600">
          Ajoutez un e-mail personnel à la fiche employé pour permettre la connexion.
        </p>
      )}

      {hasPortalUser && (
        <button type="button" className={secondaryBtnClass} disabled={loading} onClick={() => void handleCreate()}>
          {loading ? 'Vérification…' : 'Vérifier sa connexion'}
        </button>
      )}
    </div>
  )
}
