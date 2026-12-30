'use client'

import { useState } from 'react'
import { FormField, Input, DateField, SwitcherField } from '@/components/ui/FormField'
import type { ScheduleDayExceptionPayload } from '@/lib/timegate/schedule-day-exceptions'
import { HttpError } from '@/lib/http'
import FormDialog from '@/components/timegate/FormDialog'

type Props = {
  shiftTypeId: string
  initial?: Partial<Omit<ScheduleDayExceptionPayload, 'shiftTypeId'>>
  submitLabel: string
  onSubmit: (values: ScheduleDayExceptionPayload) => Promise<void>
  onClose: () => void
}

export default function ScheduleDayExceptionForm({
  shiftTypeId,
  initial,
  submitLabel,
  onSubmit,
  onClose,
}: Props) {
  const [form, setForm] = useState({
    workDate: initial?.workDate ?? '',
    isOff: initial?.isOff ?? false,
    startTime: initial?.startTime ?? '08:00',
    endTime: initial?.endTime ?? '12:00',
    note: initial?.note ?? '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.workDate) {
      setError('Choisissez une date.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await onSubmit({
        shiftTypeId,
        workDate: form.workDate,
        isOff: form.isOff,
        ...(form.isOff ? {} : { startTime: form.startTime, endTime: form.endTime }),
        note: form.note.trim() || undefined,
      })
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <FormDialog
      title={initial?.workDate ? 'Modifier l’exception' : 'Nouvelle exception'}
      description="S’applique à tous les employés de cet horaire, à la date choisie."
      submitLabel={submitLabel}
      saving={loading}
      error={error}
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <FormField label="Date *">
        <DateField
          required
          value={form.workDate}
          onChange={(workDate) => setForm((f) => ({ ...f, workDate }))}
        />
      </FormField>
      <div className="sm:col-span-2">
        <SwitcherField
          label="Jour non travaillé"
          checked={form.isOff}
          onCheckedChange={(isOff) => setForm((f) => ({ ...f, isOff }))}
          description="Si activé, personne sur cet horaire n’est prévu ce jour-là."
        />
      </div>
      {!form.isOff ? (
        <>
          <FormField label="Début *">
            <Input
              required
              type="time"
              value={form.startTime}
              onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
            />
          </FormField>
          <FormField label="Fin *">
            <Input
              required
              type="time"
              value={form.endTime}
              onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
            />
          </FormField>
        </>
      ) : null}
      <div className="sm:col-span-2">
        <FormField label="Note">
          <Input
            value={form.note}
            onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            placeholder="Ex. veille de fête"
          />
        </FormField>
      </div>
    </FormDialog>
  )
}
