'use client'

import { ApiErrorBanner, FormCard, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { FormField, Input, SelectSearch, SwitcherField } from '@/components/ui/FormField'
import { HttpError } from '@/lib/http'
import type { LocationPayload } from '@/lib/timegate/locations'
import { siteTimezoneOptions } from '@/lib/timezones'
import { useMemo, useState } from 'react'
import { useOrganization } from '@/components/providers/OrganizationProvider'

type LocationFormProps = {
  initial?: Partial<LocationPayload>
  submitLabel: string
  onSubmit: (values: LocationPayload) => Promise<void>
  onCancel?: () => void
}

export default function LocationForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: LocationFormProps) {
  const { company } = useOrganization()
  const tzOptions = useMemo(() => siteTimezoneOptions(company?.timeZone), [company?.timeZone])
  const [form, setForm] = useState<LocationPayload>({
    name: initial?.name ?? '',
    type: initial?.type ?? 'CLIENT_SITE',
    timeZone: initial?.timeZone ?? '',
    address: initial?.address ?? '',
    clientLabel: initial?.clientLabel ?? '',
    latitude: initial?.latitude,
    longitude: initial?.longitude,
    checkinRadius: initial?.checkinRadius ?? undefined,
    isActive: initial?.isActive ?? true,
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await onSubmit({
        name: form.name.trim(),
        type: form.type,
        timeZone: form.timeZone ?? '',
        address: form.address?.trim() || undefined,
        clientLabel: form.clientLabel?.trim() || undefined,
        latitude: form.latitude,
        longitude: form.longitude,
        checkinRadius: form.checkinRadius,
        isActive: form.isActive,
      })
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible')
    } finally {
      setLoading(false)
    }
  }

  return (
    <FormCard title="Site">
      {error && <ApiErrorBanner message={error} />}
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Nom" required>
          <Input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
        </FormField>

        {form.type === 'CLIENT_SITE' && (
          <FormField label="Client">
            <Input
              value={form.clientLabel ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, clientLabel: e.target.value }))}
              placeholder="Ex. Chantier ACME"
            />
          </FormField>
        )}

        <FormField
          label="Fuseau horaire"
          hint="Les horaires, les retards et le registre de ce site se lisent à cette heure."
        >
          <SelectSearch
            instanceId="location-timezone"
            options={tzOptions}
            value={tzOptions.find((o) => o.value === (form.timeZone ?? ''))}
            onChange={(opt) =>
              setForm((f) => ({ ...f, timeZone: opt?.value ?? '' }))
            }
          />
        </FormField>

        <FormField label="Adresse">
          <Input
            value={form.address ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
          />
        </FormField>

        <div className="grid md:grid-cols-3 gap-4">
          <FormField label="Latitude">
            <Input
              type="number"
              step="any"
              value={form.latitude ?? ''}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  latitude: e.target.value === '' ? undefined : Number(e.target.value),
                }))
              }
            />
          </FormField>
          <FormField label="Longitude">
            <Input
              type="number"
              step="any"
              value={form.longitude ?? ''}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  longitude: e.target.value === '' ? undefined : Number(e.target.value),
                }))
              }
            />
          </FormField>
          <FormField label="Rayon de pointage (m)">
            <Input
              type="number"
              value={form.checkinRadius ?? ''}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  checkinRadius: e.target.value === '' ? undefined : Number(e.target.value),
                }))
              }
            />
          </FormField>
        </div>

        <SwitcherField
          label="Site actif"
          checked={form.isActive ?? true}
          onCheckedChange={(checked) => setForm((f) => ({ ...f, isActive: checked }))}
        />

        <div className="flex justify-end gap-3 pt-2">
          {onCancel && (
            <button type="button" className={secondaryBtnClass} onClick={onCancel}>
              Annuler
            </button>
          )}
          <button type="submit" disabled={loading} className={primaryBtnClass}>
            {loading ? 'Enregistrement…' : submitLabel}
          </button>
        </div>
      </form>
    </FormCard>
  )
}
