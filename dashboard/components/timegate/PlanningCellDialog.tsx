'use client'

import { ApiErrorBanner, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { DateField, FormField, Select } from '@/components/ui/FormField'
import { formatApiDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import type { PlanningEmployee } from '@/lib/timegate/planning'
import { shiftHour, type PlanningCell } from '@/lib/timegate/planning-grid'
import { createShiftAssignment, deleteShiftAssignment } from '@/lib/timegate/shift-assignments'
import { recalculateTimesheets } from '@/lib/timegate/timesheets'
import type { ShiftType } from '@/lib/timegate/types'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

export type SelectedCell = { employee: PlanningEmployee; date: string; cell: PlanningCell }

/** Change l'horaire d'une personne, pour un jour ou jusqu'à une date. */
export default function PlanningCellDialog({
  selected,
  shiftTypes,
  today,
  onClose,
  onSaved,
}: {
  selected: SelectedCell
  shiftTypes: ShiftType[]
  today: string
  onClose: () => void
  onSaved: () => void
}) {
  const { employee, date, cell } = selected
  const dialog = useRef<HTMLDialogElement>(null)
  const shift = cell.kind === 'shift' ? cell.shift : null
  const [shiftTypeId, setShiftTypeId] = useState(shift?.shiftType.id ?? shiftTypes[0]?.id ?? '')
  const [until, setUntil] = useState(date)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const oneDay = shift && !shift.isDefault && shift.startDate === date && shift.endDate === date
  const unchanged = shift?.shiftType.id === shiftTypeId && until === date

  async function apply(change: () => Promise<unknown>, to: string) {
    setSaving(true)
    setError('')
    try {
      await change()
      // Journée déjà commencée ou passée : heures et retard suivent le nouvel horaire.
      if (date <= today) {
        await recalculateTimesheets({ from: date, to: to < today ? to : today, employeeId: employee.id })
      }
      onSaved()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible.')
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-labelledby="planning-cell-title"
      className="m-auto w-[min(26rem,calc(100vw-2rem))] overflow-visible rounded-2xl bg-surface-card p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50 dark:bg-surface-card-dark dark:text-slate-100"
    >
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault()
          void apply(
            () => 
              createShiftAssignment({
                employeeId: employee.id,
                shiftTypeId,
                startDate: date,
                endDate: until,
                replaceOverlaps: true,
              }),
            until,
          )
        }}
      >
        <div>
          <h2 id="planning-cell-title" className="text-lg font-bold">
            {employee.firstName} {employee.lastName}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{formatApiDate(date)}</p>
        </div>

        <p className="rounded-lg bg-primary/5 px-3 py-2 text-sm dark:bg-primary/10">
          {cell.kind === 'shift' ? (
            <>
              {cell.shift.shiftType.name}, {shiftHour(cell.shift.shiftType.startTime)}–
              {shiftHour(cell.shift.shiftType.endTime)}
              {cell.shift.isDefault ? ' (horaire habituel)' : ''}
              {cell.pendingLeave ? '. Congé demandé, en attente.' : ''}
            </>
          ) : cell.kind === 'off' ? (
            'Aucun horaire ce jour-là.'
          ) : cell.kind === 'leave' ? (
            `${cell.label}${cell.pending ? ' (en attente)' : ''}`
          ) : (
            cell.label
          )}
        </p>

        <ApiErrorBanner message={error} />

        {shiftTypes.length === 0 ? (
          <p className="text-sm text-slate-500">Créez d&apos;abord un horaire dans l&apos;onglet « Horaires ».</p>
        ) : (
          <>
            <FormField label="Horaire">
              <Select value={shiftTypeId} onChange={(e) => setShiftTypeId(e.target.value)}>
                {shiftTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Jusqu'au" hint="Le même jour pour un changement ponctuel.">
              <DateField
                value={until}
                onChange={(value) => setUntil(value || date)}
                minDate={new Date(`${date}T00:00:00`)}
              />
            </FormField>
          </>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {oneDay ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void apply(() => deleteShiftAssignment(shift.id), date)}
              className="me-auto text-sm font-medium text-primary hover:underline disabled:opacity-50"
            >
              Annuler ce changement
            </button>
          ) : shift && !shift.isDefault ? (
            <Link href={`/shift-assignments/${shift.id}`} className="me-auto text-sm font-medium text-primary hover:underline">
              Voir l&apos;affectation
            </Link>
          ) : null}
          <button type="button" className={secondaryBtnClass} onClick={() => dialog.current?.close()}>
            Fermer
          </button>
          <button type="submit" className={primaryBtnClass} disabled={saving || !shiftTypeId || unchanged}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
