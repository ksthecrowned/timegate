'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import BranchForm from '@/components/timegate/BranchForm'
import LocationForm from '@/components/timegate/LocationForm'
import PageHeader from '@/components/ui/PageHeader'
import { createBranch } from '@/lib/timegate/branches'
import { createLocation, type TimeGateLocationType } from '@/lib/timegate/locations'
import { SITE_TYPES } from '@/lib/timegate/sites'

const TYPES = Object.keys(SITE_TYPES) as TimeGateLocationType[]

export default function NewSitePage() {
  const router = useRouter()
  const [type, setType] = useState<TimeGateLocationType>('BRANCH_SITE')

  return (
    <div>
      <PageHeader breadcrumbs={[{ label: 'Ajouter' }]} />

      <fieldset className="mb-5 grid gap-3 md:grid-cols-3">
        <legend className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-200">
          Quel type de site ?
        </legend>
        {TYPES.map((key) => (
          <label
            key={key}
            className={`cursor-pointer rounded-xl border bg-surface-card p-4 has-focus-visible:ring-2 has-focus-visible:ring-primary/40 dark:bg-surface-card-dark ${
              type === key
                ? 'border-primary ring-1 ring-primary'
                : 'border-slate-200/80 hover:border-primary/40 dark:border-border-dark'
            }`}
          >
            <input
              type="radio"
              name="site-type"
              className="sr-only"
              checked={type === key}
              onChange={() => setType(key)}
            />
            <span className="block text-sm font-semibold text-slate-900 dark:text-white">
              {SITE_TYPES[key].label}
            </span>
            <span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">
              {SITE_TYPES[key].hint}
            </span>
          </label>
        ))}
      </fieldset>

      {type === 'BRANCH_SITE' ? (
        <BranchForm
          submitLabel="Créer"
          onCancel={() => router.push('/locations')}
          onSubmit={async (values) => {
            const branch = await createBranch(values)
            router.push(`/branches/${branch.id}`)
          }}
        />
      ) : (
        <LocationForm
          key={type}
          initial={{ type }}
          submitLabel="Créer"
          onCancel={() => router.push('/locations')}
          onSubmit={async (values) => {
            const location = await createLocation(values)
            router.push(`/locations/${location.id}`)
          }}
        />
      )}
    </div>
  )
}
