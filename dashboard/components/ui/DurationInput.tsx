'use client'

import { useId } from 'react'

const fieldClass =
  'w-8 border-0 bg-transparent p-0 text-right text-sm tabular-nums text-slate-800 focus:ring-0 dark:text-slate-200 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

/** Une durée se saisit en heures et minutes, et se garde en minutes. */
export function DurationInput({
  value,
  onChange,
  min = 0,
  max = 99 * 60 + 59,
  disabled = false,
  label,
}: {
  value: number
  onChange: (minutes: number) => void
  min?: number
  max?: number
  disabled?: boolean
  /** Nom lu par un lecteur d'écran. */
  label: string
}) {
  const id = useId()
  const hours = Math.floor(value / 60)
  const minutes = value % 60
  const change = (h: number, m: number) =>
    onChange(Math.min(max, Math.max(0, h) * 60 + Math.min(59, Math.max(0, m))))

  return (
    <div
      role="group"
      aria-label={label}
      onBlur={() => value < min && onChange(min)}
      className={`flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-surface px-4 py-3 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary dark:border-border-dark dark:bg-surface-dark ${disabled ? 'opacity-50' : ''}`}
    >
      <input
        id={`${id}-h`}
        type="number"
        inputMode="numeric"
        min={0}
        max={Math.floor(max / 60)}
        disabled={disabled}
        aria-label={`${label}, heures`}
        className={fieldClass}
        value={String(hours)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => change(Number(e.target.value) || 0, minutes)}
      />
      <span className="text-sm text-slate-500">h</span>
      <input
        id={`${id}-m`}
        type="number"
        inputMode="numeric"
        min={0}
        max={59}
        disabled={disabled}
        aria-label={`${label}, minutes`}
        className={fieldClass}
        value={String(minutes)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => change(hours, Number(e.target.value) || 0)}
      />
      <span className="text-sm text-slate-500">min</span>
    </div>
  )
}
