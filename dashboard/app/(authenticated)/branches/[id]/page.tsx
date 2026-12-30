'use client'

import AssignedEmployeesCard from '@/components/timegate/AssignedEmployeesCard'
import { formatApiDateTime } from '@/lib/date-utils'
import WriteLink from '@/components/timegate/WriteLink'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { SkeletonDetailCard } from '@/components/ui/Skeleton'
import SiteArchiveButton from '@/components/timegate/SiteArchiveButton'
import ResourceDetailSection from '@/components/timegate/ResourceDetailSection'
import ResourceProfileHeader from '@/components/timegate/ResourceProfileHeader'
import { ApiErrorBanner, primaryBtnClass } from '@/components/timegate/ui'
import { getBranch } from '@/lib/timegate/branches'
import type { Branch } from '@/lib/timegate/types'
import { SITE_TYPES } from '@/lib/timegate/sites'
import { HttpError } from '@/lib/http'

export default function BranchDetailPage() {
  const params = useParams<{ id: string }>()
  const id = params.id
  const [branch, setBranch] = useState<Branch | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setBranch(await getBranch(id))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Site introuvable.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Sites', href: '/locations' },
          { label: branch?.name ?? 'Détail' },
        ]}
      />
      <ApiErrorBanner message={error} />
      {loading ? (
        <SkeletonDetailCard />
      ) : branch ? (
        <div className="space-y-6">
          <ResourceProfileHeader
            title={branch.name}
            subtitle={branch.branchCode ?? undefined}
            meta={[branch.city?.name, branch.country?.name].filter(Boolean).join(', ') || undefined}
            initials={branch.name.slice(0, 2).toUpperCase()}
            isActive={branch.isActive ?? true}
          >
            <div className="flex gap-2 pb-1">
              <WriteLink href={`/branches/${id}/edit`} className={primaryBtnClass}>
                Modifier
              </WriteLink>
              {branch.locationId ? (
                <SiteArchiveButton
                  locationId={branch.locationId}
                  isActive={branch.isActive ?? true}
                  onDone={() => void load()}
                  onError={setError}
                />
              ) : null}
            </div>
          </ResourceProfileHeader>

          <div className="grid gap-6 lg:grid-cols-2">
            <ResourceDetailSection
              title="Localisation"
              items={[
                { label: 'Type', value: SITE_TYPES.BRANCH_SITE.label },
                { label: 'Adresse', value: branch.address },
                { label: 'Ville', value: branch.city?.name },
                { label: 'Pays', value: branch.country?.name },
                { label: 'Latitude', value: branch.latitude },
                { label: 'Longitude', value: branch.longitude },
                { label: 'Rayon de pointage (m)', value: branch.checkinRadius },
                { label: 'Fuseau horaire', value: branch.timezone ?? 'Celui de l’entreprise' },
              ]}
            />
            <ResourceDetailSection
              title="Contact & statut"
              items={[
                { label: 'Téléphone', value: branch.phone },
                { label: 'E-mail', value: branch.email },
                { label: 'Siège social', value: branch.isHeadOffice ? 'Oui' : 'Non' },
                {
                  label: 'Créé le',
                  value: formatApiDateTime(branch.createdAt),
                },
              ]}
            />
          </div>
          <AssignedEmployeesCard
            field="branchId"
            id={id}
            emptyText="Rattachez un employé à ce site depuis sa fiche."
          />
        </div>
      ) : null}
    </div>
  )
}
