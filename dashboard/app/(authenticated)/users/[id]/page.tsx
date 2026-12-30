'use client'

import DetailColumns from '@/components/timegate/DetailColumns'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import { FormField, MultiSelect } from '@/components/ui/FormField'
import {
  ApiErrorBanner,
  DetailCard,
  DetailRow,
  FormCard,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/timegate/ui'
import ConfirmModal from '@/components/ui/ConfirmModal'
import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import { useSession } from 'next-auth/react'
import { AccessRemovedBadge, AdminRoleBadge } from '@/components/users/AdminRoleBadge'
import { formatApiDate } from '@/lib/date-utils'
import {
  adminUserHref,
  adminUserName,
  adminUserSites,
  getManagedLocations,
  listAdminUsers,
  setManagedLocations,
  setUserAccess,
  type AdminUser,
} from '@/lib/timegate/auth-admin'
import { getMyCompany } from '@/lib/timegate/company'
import { listLocations } from '@/lib/timegate/locations'
import { toSelectOptions } from '@/lib/select-options'
import type { SelectOption } from '@/components/ui/select-search-types'
import { HttpError } from '@/lib/http'

export default function UserDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [user, setUser] = useState<AdminUser | null>(null)
  const [locationOptions, setLocationOptions] = useState<SelectOption[]>([])
  const [selected, setSelected] = useState<SelectOption[]>([])
  const [scopedManagers, setScopedManagers] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [removing, setRemoving] = useState(false)
  const { data: session } = useSession()
  const { canWrite } = useSubscriptionAccess()
  const isSelf = session?.user?.id === params.id

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [users, company, locs, managed] = await Promise.all([
        listAdminUsers(),
        getMyCompany(),
        fetchAllPages(listLocations, { isActive: true }),
        getManagedLocations(params.id),
      ])
      const found = users.find((u) => u.id === params.id) ?? null
      if (found?.role === 'EMPLOYEE' && found.employee) {
        router.replace(adminUserHref(found))
        return
      }
      setUser(found)
      setScopedManagers(company.usage?.capabilities?.includes('scoped_managers') ?? false)
      const opts = toSelectOptions(locs.data)
      setLocationOptions(opts)
      const ids = new Set(managed.locations.map((l) => l.id))
      setSelected(opts.filter((o) => ids.has(o.value)))
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Chargement impossible')
    } finally {
      setLoading(false)
    }
  }, [params.id, router])

  useEffect(() => {
    void load()
  }, [load])

  async function changeAccess(enabled: boolean) {
    setRemoving(false)
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await setUserAccess(params.id, enabled)
      await load()
      setSuccess(enabled ? 'Accès rétabli. La personne se connecte avec son mot de passe habituel.' : 'Accès retiré.')
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Modification impossible')
    } finally {
      setSaving(false)
    }
  }

  async function saveScope() {
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await setManagedLocations(
        params.id,
        selected.map((o) => o.value),
      )
      setSuccess('Périmètre enregistré.')
      await load()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Enregistrement impossible')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: 'Utilisateurs', href: '/users' },
          { label: (user && adminUserName(user)) || user?.email || 'Détail' },
        ]}
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryBtnClass} onClick={() => router.push('/users')}>
              Retour
            </button>
            {user && !isSelf && user.role !== 'EMPLOYEE' && canWrite ? (
              user.enabled === false ? (
                <button
                  type="button"
                  className={primaryBtnClass}
                  disabled={saving}
                  onClick={() => void changeAccess(true)}
                >
                  Rétablir l’accès
                </button>
              ) : (
                <button
                  type="button"
                  className={`${secondaryBtnClass} text-red-600 dark:text-red-400`}
                  disabled={saving}
                  onClick={() => setRemoving(true)}
                >
                  Retirer l’accès
                </button>
              )
            ) : null}
          </div>
        }
      />
      <ApiErrorBanner message={error} />
      {success && (
        <p className="mb-4 text-sm text-teal-700 dark:text-teal-400">{success}</p>
      )}
      {loading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : user ? (
        <div className="space-y-4">
          <DetailColumns>
            <DetailCard title={adminUserName(user) || user.email}>
              <DetailRow label="E-mail" value={user.email} />
              <DetailRow label="Rôle" value={
                  <span className="flex flex-wrap items-center gap-1.5">
                    <AdminRoleBadge role={user.role} />
                    {user.enabled === false ? <AccessRemovedBadge /> : null}
                  </span>
                }
              />
              <DetailRow
                label="Sites"
                value={adminUserSites(user, scopedManagers) || '—'}
              />
              <DetailRow label="Compte créé le" value={formatApiDate(user.createdAt)} />
            </DetailCard>

            {user.role === 'MANAGER' && (
              <FormCard
                title="Sites gérés"
                footer={
                  scopedManagers ? (
                    <button
                      type="button"
                      disabled={saving}
                      className={primaryBtnClass}
                      onClick={() => void saveScope()}
                    >
                      {saving ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                  ) : undefined
                }
              >
                {!scopedManagers ? (
                  <p className="text-sm text-slate-500">
                    Avec votre offre, un responsable voit tous les sites. Une offre supérieure permet de
                    le limiter à certains sites.
                  </p>
                ) : (
                  <FormField
                    label="Sites gérés"
                    hint="Le responsable ne voit que l’équipe et les anomalies de ces sites."
                  >
                    <MultiSelect
                      options={locationOptions}
                      value={selected}
                      onChange={(opts) => setSelected([...opts])}
                      placeholder="Sélectionner des sites…"
                    />
                  </FormField>
                )}
              </FormCard>
            )}
          </DetailColumns>
        </div>
      ) : (
        <p className="text-sm text-slate-500">Utilisateur introuvable.</p>
      )}
      <ConfirmModal
        open={removing}
        title="Retirer l’accès"
        message={`${(user && adminUserName(user)) || user?.email || ''} sera déconnecté du tableau de bord et ne pourra plus s’y connecter. Ses décisions passées restent dans l’historique, et vous pourrez rétablir l’accès.`}
        confirmLabel="Retirer l’accès"
        cancelLabel="Annuler"
        onCancel={() => setRemoving(false)}
        onConfirm={() => void changeAccess(false)}
      />
    </div>
  )
}
