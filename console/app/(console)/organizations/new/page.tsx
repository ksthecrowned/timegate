'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { FormField, Input } from '@/components/ui/FormField'
import { ApiErrorBanner, FormCard, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { createOrganization } from '@/lib/api/organizations'
import { HttpError } from '@/lib/http'

export default function NewOrganizationPage() {
  const router = useRouter()
  const [form, setForm] = useState({ name: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const org = await createOrganization({
        name: form.name.trim(),
      })
      router.push(`/organizations/${org.id}`)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Création impossible.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Organisations', href: '/organizations' },
          { label: 'Ajouter' },
        ]}
      />
      <form onSubmit={handleSubmit}>
        <FormCard
          title="Nouvelle organisation"
          footer={
            <>
              <Link href="/organizations" className={secondaryBtnClass}>
                Annuler
              </Link>
              <button type="submit" disabled={loading} className={primaryBtnClass}>
                {loading ? 'Création…' : 'Créer'}
              </button>
            </>
          }
        >
          <ApiErrorBanner message={error} />
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Nom *">
              <Input
                required
                minLength={2}
                maxLength={120}
                value={form.name}
                onChange={(e) => setForm({ name: e.target.value })}
              />
            </FormField>
          </div>
          <p className="mt-4 text-sm text-gray-500 dark:text-neutral-400">
            Créée avec un site « Siège », un horaire de journée et l’essai gratuit. Ajoutez ensuite son
            administrateur.
          </p>
        </FormCard>
      </form>
    </div>
  )
}
