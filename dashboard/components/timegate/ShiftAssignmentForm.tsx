'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useEffect, useState } from 'react'
import { FormField, SelectSearch, DateField } from '@/components/ui/FormField'
import { normalizeApiDate, parseApiDate } from '@/lib/date-utils'
import { findOption, toSelectOptions } from '@/lib/select-options'
import { listEmployees } from '@/lib/timegate/employees'
import { listShiftTypes } from '@/lib/timegate/shift-types'
import type { ShiftAssignmentPayload } from '@/lib/timegate/shift-assignments'
import { HttpError } from '@/lib/http'
import { ApiErrorBanner, FormCard, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import type { SelectOption } from '@/components/ui/select-search-types'

type ShiftAssignmentFormProps = {
  initial?: Partial<ShiftAssignmentPayload>
  submitLabel: string
  onSubmit: (values: ShiftAssignmentPayload) => Promise<void>
  onCancel?: () => void
}

export default function ShiftAssignmentForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: ShiftAssignmentFormProps) {
  const [form, setForm] = useState<ShiftAssignmentPayload>({
    employeeId: initial?.employeeId ?? '',
    shiftTypeId: initial?.shiftTypeId ?? '',
    startDate: normalizeApiDate(initial?.startDate),
    endDate: normalizeApiDate(initial?.endDate),
  })
  const [employeeOptions, setEmployeeOptions] = useState<SelectOption[]>([])
  const [shiftOptions, setShiftOptions] = useState<SelectOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void Promise.all([fetchAllPages(listEmployees, {}), fetchAllPages(listShiftTypes, {})]).then(
      ([employees, shifts]) => {
      setEmployeeOptions(
        toSelectOptions(
          employees.data.map((e) => ({
            id: e.id,
            name: `${e.firstName} ${e.lastName}`.trim(),
          })),
        ),
      )
      setShiftOptions(toSelectOptions(shifts.data))
    },
    )
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await onSubmit({
        ...form,
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
      })
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible.')
    } finally {
      setLoading(false)
    }
  }

  const sections = [
      {
        id: 'assignment',
        content: () => (
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Employé *">
              <SelectSearch
                required
                options={employeeOptions}
                value={findOption(employeeOptions, form.employeeId)}
                onChange={(opt) => setForm((f) => ({ ...f, employeeId: opt?.value ?? '' }))}
              />
            </FormField>
            <FormField label="Horaire *">
              <SelectSearch
                required
                options={shiftOptions}
                value={findOption(shiftOptions, form.shiftTypeId)}
                onChange={(opt) => setForm((f) => ({ ...f, shiftTypeId: opt?.value ?? '' }))}
              />
            </FormField>
          </div>
        ),
      },
      {
        id: 'period',
        content: () => (
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Du">
              <DateField
                value={form.startDate ?? ''}
                onChange={(startDate) => setForm((f) => ({ ...f, startDate }))}
              />
            </FormField>
            <FormField label="Au">
              <DateField
                value={form.endDate ?? ''}
                minDate={parseApiDate(form.startDate) ?? undefined}
                onChange={(endDate) => setForm((f) => ({ ...f, endDate }))}
              />
            </FormField>
          </div>
        ),
      },
    ]

  return (
    <form onSubmit={handleSubmit}>
      <FormCard
        title="Affectation"
        footer={
          <>
            {onCancel && (
              <button type="button" onClick={onCancel} className={secondaryBtnClass}>
                Annuler
              </button>
            )}
            <button type="submit" disabled={loading} className={primaryBtnClass}>
              {loading ? 'Enregistrement…' : submitLabel}
            </button>
          </>
        }
      >
        <ApiErrorBanner message={error} />
        <div className="space-y-4">
          {sections.map((section) => (
            <div key={section.id}>{section.content()}</div>
          ))}
        </div>
      </FormCard>
    </form>
  )
}
