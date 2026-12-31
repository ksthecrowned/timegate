'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { findOption } from '@/lib/select-options'
import { listLocations } from '@/lib/timegate/locations'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import { FormField, Input, SelectSearch } from '@/components/ui/FormField'
import {
  ApiErrorBanner,
  FormCard,
  primaryBtnClass,
} from '@/components/timegate/ui'
import { HttpError } from '@/lib/http'
import { createClientMission, missionPeriodToApi } from '@/lib/timegate/client-missions'

export default function NewClientMissionPage() {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [clientLabel, setClientLabel] = useState('')
  const [address, setAddress] = useState('')
  const [sites, setSites] = useState<{ value: string; label: string }[]>([])
  const [locationId, setLocationId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchAllPages(listLocations, { isActive: true })
      .then((res) =>
        setSites(
          res.data
            .filter((site) => site.type !== 'BRANCH_SITE')
            .map((site) => ({ value: site.id, label: site.clientLabel ?? site.name })),
        ),
      )
      .catch((err) => setError(err instanceof HttpError ? err.message : 'Sites indisponibles'))
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const mission = await createClientMission({
        title: title.trim(),
        ...(locationId
          ? { locationId }
          : { clientLabel: clientLabel.trim() || title.trim(), address: address.trim() || undefined }),
        ...missionPeriodToApi(from, to),
        status: 'ACTIVE',
      })
      router.push(`/client-missions/${mission.id}`)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Création impossible')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Missions client', href: '/client-missions' },
          { label: 'Ajouter' },
        ]}
      />

      {error && <ApiErrorBanner message={error} />}

      <FormCard title="Mission / page QR client">
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Titre mission" required>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="Ex. Nettoyage nuit — ACME"
            />
          </FormField>
          {sites.length > 0 && (
            <FormField label="Site client déjà enregistré">
              <SelectSearch
                instanceId="mission-site"
                options={sites}
                value={findOption(sites, locationId)}
                onChange={(opt) => setLocationId(opt?.value ?? '')}
                isClearable
                placeholder="Aucun : créer un nouveau site"
              />
            </FormField>
          )}
          {!locationId && (
            <>
          <FormField label="Libellé client / site">
            <Input
              value={clientLabel}
              onChange={(e) => setClientLabel(e.target.value)}
              placeholder="Défaut = titre"
            />
          </FormField>
          <FormField label="Adresse (optionnel)">
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </FormField>
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Premier jour (optionnel)">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </FormField>
            <FormField label="Dernier jour (optionnel)">
              <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </FormField>
          </div>
          <p className="text-xs text-slate-500">
            Une mission ouverte compte comme une borne dans votre offre. Clôturez-la pour libérer la place.
          </p>
          <div className="flex justify-end">
            <button type="submit" disabled={loading} className={primaryBtnClass}>
              {loading ? 'Création…' : 'Créer et activer'}
            </button>
          </div>
        </form>
      </FormCard>
    </div>
  )
}
