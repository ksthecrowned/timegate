'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useEffect, useState } from 'react'
import FileUpload from '@/components/ui/FileUpload'
import { uploadLateJustification } from '@/lib/timegate/late-records'
import { FormField, SelectSearch, SwitcherField, Textarea, DateField } from '@/components/ui/FormField'
import { normalizeApiDate } from '@/lib/date-utils'
import { findOption, toSelectOptions } from '@/lib/select-options'
import type { AbsencePayload } from '@/lib/timegate/absences'
import { listEmployees } from '@/lib/timegate/employees'
import { HttpError } from '@/lib/http'
import { ApiErrorBanner, FormCard, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import type { SelectOption } from '@/components/ui/select-search-types'

type AbsenceFormProps = {
  initial?: Partial<AbsencePayload>
  submitLabel: string
  onSubmit: (values: AbsencePayload) => Promise<void>
  onCancel?: () => void
}

export default function AbsenceForm({ initial, submitLabel, onSubmit, onCancel }: AbsenceFormProps) {
  const [form, setForm] = useState<AbsencePayload>({
    employeeId: initial?.employeeId ?? '',
    date: normalizeApiDate(initial?.date),
    justified: initial?.justified ?? false,
    reason: initial?.reason ?? '',
    justificationFileUrl: initial?.justificationFileUrl ?? '',
  })
  const [employeeOptions, setEmployeeOptions] = useState<SelectOption[]>([])
  const [fileUploadKey, setFileUploadKey] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void fetchAllPages(listEmployees, {}).then((res) => {
      setEmployeeOptions(
        toSelectOptions(
          res.data.map((e) => ({
            id: e.id,
            name: `${e.firstName} ${e.lastName}`.trim(),
          })),
        ),
      )
    })
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await onSubmit({
        ...form,
        reason: form.reason?.trim() || undefined,
        justificationFileUrl: form.justificationFileUrl?.trim() || undefined,
      })
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible.')
    } finally {
      setLoading(false)
    }
  }

  const sections = [
      {
        id: 'absence',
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
            <FormField label="Date *">
              <DateField
                required
                value={form.date}
                onChange={(date) => setForm((f) => ({ ...f, date }))}
              />
            </FormField>
            <FormField label="Justifiée">
              <SwitcherField
                label="Absence justifiée"
                checked={!!form.justified}
                onCheckedChange={(checked) => setForm((f) => ({ ...f, justified: checked }))}
              />
            </FormField>
          </div>
        ),
      },
      {
        id: 'justification',
        content: () => (
          <div className="space-y-4">
            <FormField label="Motif">
              <Textarea
                rows={3}
                value={form.reason ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
              />
            </FormField>
            <FormField label="Justificatif">
              {form.justificationFileUrl ? (
                <p className="mb-2 text-sm text-gray-600 dark:text-neutral-400">
                  Fichier actuel :{' '}
                  <a
                    href={form.justificationFileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline"
                  >
                    Voir le justificatif
                  </a>
                </p>
              ) : null}
              <FileUpload
                key={fileUploadKey}
                accept={{
                  'application/pdf': ['.pdf'],
                  'image/*': ['.png', '.jpg', '.jpeg', '.webp'],
                }}
                hint={
                  form.employeeId
                    ? 'PDF ou image — glissez-déposez ou parcourez (max 5 Mo).'
                    : 'Choisissez d’abord un employé.'
                }
                disabled={!form.employeeId || loading}
                uploadHandler={async (file, onProgress) => {
                  if (!form.employeeId) {
                    throw new Error('Sélectionnez un employé avant d’envoyer le justificatif.')
                  }
                  setError('')
                  onProgress(20)
                  try {
                    const res = await uploadLateJustification(form.employeeId, file)
                    onProgress(100)
                    setForm((f) => ({ ...f, justificationFileUrl: res.url }))
                    setFileUploadKey((k) => k + 1)
                  } catch (err) {
                    throw err instanceof HttpError
                      ? err
                      : new Error('Téléversement du justificatif impossible.')
                  }
                }}
              />
            </FormField>
          </div>
        ),
      },
    ]

  return (
    <form onSubmit={handleSubmit}>
      <FormCard
        title="Absence"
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
