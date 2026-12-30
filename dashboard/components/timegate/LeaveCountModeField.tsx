'use client'

import {
  COUNT_MODE_HINTS,
  COUNT_MODE_LABELS,
  countModeEffect,
  type CountModePreview,
  type LeaveCountMode,
} from '@/lib/timegate/leave-count-mode'
import { useEffect, useState } from 'react'

const MODES: LeaveCountMode[] = ['WORKING_DAYS', 'CALENDAR_DAYS']

/** Comment un congé est retiré du solde. En modification, l'effet s'affiche avant d'enregistrer. */
export default function LeaveCountModeField({
  value,
  saved,
  onChange,
  loadPreview,
}: {
  value: LeaveCountMode
  /** Décompte enregistré ; absent à la création. */
  saved?: LeaveCountMode
  onChange: (mode: LeaveCountMode) => void
  loadPreview?: (mode: LeaveCountMode) => Promise<CountModePreview>
}) {
  const [effect, setEffect] = useState('')
  const changed = saved !== undefined && value !== saved

  useEffect(() => {
    if (!changed || !loadPreview) return
    let active = true
    setEffect('Calcul de l’effet sur les soldes…')
    loadPreview(value)
      .then((preview) => active && setEffect(countModeEffect(preview)))
      .catch(() => active && setEffect('L’effet sur les soldes n’a pas pu être calculé. Réessayez avant d’enregistrer.'))
    return () => {
      active = false
    }
  }, [changed, loadPreview, value])

  return (
    <fieldset className="md:col-span-2">
      <legend className="mb-2 text-sm font-medium dark:text-white">Jours retirés du solde</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {MODES.map((mode) => (
          <label
            key={mode}
            className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${
              value === mode
                ? 'border-primary bg-primary/5'
                : 'border-slate-200/80 hover:bg-slate-50 dark:border-border-dark dark:hover:bg-white/5'
            }`}
          >
            <input
              type="radio"
              name="countMode"
              value={mode}
              checked={value === mode}
              onChange={() => onChange(mode)}
              className="mt-0.5 size-4 border-slate-300 text-primary focus:ring-primary"
            />
            <span className="text-sm">
              <span className="block font-medium text-slate-800 dark:text-slate-100">{COUNT_MODE_LABELS[mode]}</span>
              <span className="text-slate-600 dark:text-slate-300">{COUNT_MODE_HINTS[mode]}</span>
            </span>
          </label>
        ))}
      </div>
      {changed ? (
        <p
          role="status"
          className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
        >
          {effect}
        </p>
      ) : null}
    </fieldset>
  )
}
