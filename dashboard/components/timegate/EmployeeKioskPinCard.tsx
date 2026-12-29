'use client'

import { useState } from 'react'
import { FormField, Input } from '@/components/ui/FormField'
import ConfirmModal from '@/components/ui/ConfirmModal'
import StatusBadge from '@/components/ui/StatusBadge'
import { setEmployeeKioskPin } from '@/lib/timegate/shift-swaps'
import { HttpError } from '@/lib/http'
import { ApiErrorBanner, FormCard, primaryBtnClass, secondaryBtnClass } from './ui'

type Props = {
  employeeId: string
  hasKioskPin?: boolean
  onUpdated?: () => void
  bare?: boolean
}

export default function EmployeeKioskPinCard({ employeeId, hasKioskPin, onUpdated, bare }: Props) {
  const [pin, setPin] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)

  async function save(nextPin: string) {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await setEmployeeKioskPin(employeeId, nextPin)
      setMessage(
        nextPin
          ? `Code ${nextPin} enregistré. Donnez-le à l’employé : il ne sera plus affiché.`
          : 'Code PIN supprimé.',
      )
      setPin('')
      onUpdated?.()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible')
    } finally {
      setSaving(false)
      setConfirmRemove(false)
    }
  }

  return (
    <FormCard title="Code PIN" bare={bare}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (pin.length >= 4) void save(pin)
        }}
      >
        <div>
          <StatusBadge status={hasKioskPin ? 'PIN actif' : 'Sans PIN'} />
        </div>
        <p className="text-sm text-gray-600 dark:text-neutral-400">
          Sur la borne, l’employé cherche son nom puis tape ce code. Utile s’il refuse le visage, ou en
          secours.
        </p>
        <FormField label={hasKioskPin ? 'Nouveau code' : 'Code, de 4 à 6 chiffres'}>
          <Input
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="off"
          />
        </FormField>
        <ApiErrorBanner message={error} />
        {message ? (
          <p className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-700 dark:border-teal-800 dark:bg-teal-900/20 dark:text-teal-400">
            {message}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving || pin.length < 4} className={primaryBtnClass}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {hasKioskPin ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmRemove(true)}
              className={secondaryBtnClass}
            >
              Supprimer le code
            </button>
          ) : null}
        </div>
      </form>
      <ConfirmModal
        open={confirmRemove}
        title="Supprimer le code PIN ?"
        message="L’employé ne pourra plus pointer avec son code."
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        onConfirm={() => void save('')}
        onCancel={() => setConfirmRemove(false)}
      />
    </FormCard>
  )
}
