'use client'

import FormDialog from '@/components/timegate/FormDialog'
import { FormField, Input, MultiSelect, SelectSearch } from '@/components/ui/FormField'
import type { SelectOption } from '@/components/ui/select-search-types'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { HttpError } from '@/lib/http'
import { findOption, toSelectOptions } from '@/lib/select-options'
import { getMyCompany } from '@/lib/timegate/company'
import { inviteUser, type InvitableRole, type SentInvitation } from '@/lib/timegate/invitations'
import { listLocations } from '@/lib/timegate/locations'
import { getRoleLabel } from '@/lib/timegate/roles'
import { useEffect, useState, type FormEvent } from 'react'

const ROLE_OPTIONS: SelectOption[] = (['MANAGER', 'ADMIN'] as InvitableRole[]).map((role) => ({
  value: role,
  label: getRoleLabel(role),
}))

const ROLE_HINTS: Record<InvitableRole, string> = {
  ADMIN: 'Accès complet : employés, paie, réglages et abonnement.',
  MANAGER: 'Suit la présence et décide des demandes de son équipe. Ne voit ni la paie ni les réglages.',
}

export default function InviteUserDialog({
  onClose,
  onInvited,
}: {
  onClose: () => void
  onInvited: (invitation: SentInvitation) => void
}) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<InvitableRole>('MANAGER')
  const [locations, setLocations] = useState<SelectOption[]>([])
  const [locationOptions, setLocationOptions] = useState<SelectOption[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void (async () => {
      const company = await getMyCompany()
      if (!company.usage?.capabilities?.includes('scoped_managers')) return
      setLocationOptions(toSelectOptions((await fetchAllPages(listLocations, { isActive: true })).data))
    })().catch(() => undefined) // Les sites restent réglables sur la fiche de l'utilisateur.
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const locationIds = role === 'MANAGER' ? locations.map((option) => option.value) : []
      onInvited(await inviteUser({ email: email.trim(), role, ...(locationIds.length ? { locationIds } : {}) }))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Invitation impossible.')
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Inviter un utilisateur"
      description="La personne reçoit un lien valable 7 jours et choisit elle-même son mot de passe."
      submitLabel="Envoyer l’invitation"
      saving={saving}
      error={error}
      onSubmit={(e) => void handleSubmit(e)}
      onClose={onClose}
    >
      <FormField label="E-mail" required>
        <Input
          required
          type="email"
          maxLength={140}
          autoComplete="off"
          aria-label="E-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FormField>
      <FormField label="Rôle" required>
        <SelectSearch
          required
          options={ROLE_OPTIONS}
          value={findOption(ROLE_OPTIONS, role)}
          onChange={(option) => setRole((option?.value as InvitableRole) ?? 'MANAGER')}
        />
      </FormField>
      <p className="text-sm text-slate-600 sm:col-span-2 dark:text-slate-300">{ROLE_HINTS[role]}</p>
      {role === 'MANAGER' && locationOptions ? (
        <div className="sm:col-span-2">
          <FormField label="Sites gérés">
            <MultiSelect
              options={locationOptions}
              value={locations}
              onChange={(options) => setLocations([...options])}
              placeholder="Sélectionner des sites…"
            />
          </FormField>
          {locations.length === 0 ? (
            <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
              Sans site, ce responsable ne verra aucun employé.
            </p>
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  )
}
