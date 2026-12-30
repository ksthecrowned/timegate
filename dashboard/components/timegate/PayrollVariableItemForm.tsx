'use client'

import { useState } from 'react'
import { FormField, Input, NumberInput, SelectSearch, Textarea } from '@/components/ui/FormField'
import type { SelectOption } from '@/components/ui/select-search-types'
import { findOption } from '@/lib/select-options'
import type { CompensationItemKind } from '@/lib/timegate/employee-compensation'
import type { PayrollVariableItemPayload } from '@/lib/timegate/payroll-variable-items'
import { HttpError } from '@/lib/http'
import FormDialog from '@/components/timegate/FormDialog'

const KIND_OPTIONS: SelectOption[] = [
  { value: 'ALLOWANCE', label: 'Indemnité' },
  { value: 'DEDUCTION', label: 'Retenue' },
]

type Props = {
  employeeOptions: SelectOption[]
  submitLabel: string
  onSubmit: (values: PayrollVariableItemPayload) => Promise<void>
  onClose: () => void
}

export default function PayrollVariableItemForm({
  employeeOptions,
  submitLabel,
  onSubmit,
  onClose,
}: Props) {
  const [form, setForm] = useState({
    employeeId: '',
    label: '',
    kind: 'ALLOWANCE' as CompensationItemKind,
    amount: 0,
    notes: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await onSubmit({
        employeeId: form.employeeId,
        label: form.label.trim(),
        kind: form.kind,
        amount: form.amount,
        notes: form.notes.trim() || undefined,
      })
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <FormDialog
      title={'Nouvel élément variable'}
      description="Appliqué uniquement à la paie de ce mois."
      submitLabel={submitLabel}
      saving={loading}
      error={error}
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <FormField label="Employé *">
        <SelectSearch
          required
          instanceId="payroll-variable-item-employee"
          options={employeeOptions}
          value={findOption(employeeOptions, form.employeeId)}
          onChange={(opt) => setForm((f) => ({ ...f, employeeId: opt?.value ?? '' }))}
        />
      </FormField>
      <FormField label="Libellé *">
        <Input
          required
          value={form.label}
          onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
          placeholder="Ex. Prime exceptionnelle"
        />
      </FormField>
      <FormField label="Type *">
        <SelectSearch
          instanceId="payroll-variable-item-kind"
          options={KIND_OPTIONS}
          value={findOption(KIND_OPTIONS, form.kind)}
          onChange={(opt) =>
            setForm((f) => ({
              ...f,
              kind: (opt?.value as CompensationItemKind) ?? 'ALLOWANCE',
            }))
          }
        />
      </FormField>
      <FormField label="Montant *">
        <NumberInput
          required
          min={0}
          step="0.01"
          value={form.amount}
          onChange={(amount) => setForm((f) => ({ ...f, amount }))}
        />
      </FormField>
      <div className="sm:col-span-2">
        <FormField label="Notes">
          <Textarea
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder="Précisions optionnelles…"
          />
        </FormField>
      </div>
    </FormDialog>
  )
}
