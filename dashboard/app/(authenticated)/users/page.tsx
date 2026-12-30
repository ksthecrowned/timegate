'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import { primaryBtnClass } from '@/components/timegate/ui'
import InviteUserDialog from '@/components/users/InviteUserDialog'
import PendingInvitations, { InvitationSentNotice } from '@/components/users/PendingInvitations'
import { listInvitations, type Invitation, type SentInvitation } from '@/lib/timegate/invitations'
import PageHeader from '@/components/ui/PageHeader'
import DataTable, { type Column } from '@/components/ui/DataTable'
import { AccessRemovedBadge, AdminRoleBadge } from '@/components/users/AdminRoleBadge'
import {
  adminUserHref,
  adminUserName,
  adminUserSites,
  listAdminUsers,
  type AdminUser,
} from '@/lib/timegate/auth-admin'
import { getMyCompany } from '@/lib/timegate/company'
import { HttpError } from '@/lib/http'
import { formatApiDate } from '@/lib/date-utils'

const buildColumns = (scopedManagers: boolean): Column<AdminUser>[] => [
  {
    key: 'employee',
    label: 'Nom',
    sortable: true,
    render: (_v, row) => (
      <Link
        href={adminUserHref(row)}
        className="font-medium text-primary hover:underline"
        onClick={(e) => e.stopPropagation()}
      >
        {adminUserName(row) || 'Nom à compléter'}
      </Link>
    ),
  },
  { key: 'email', label: 'E-mail', sortable: true },
  {
    key: 'role',
    label: 'Rôle',
    sortable: true,
    render: (v, row) => (
      <span className="flex flex-wrap items-center gap-1.5">
        <AdminRoleBadge role={String(v)} />
        {row.enabled === false ? <AccessRemovedBadge /> : null}
      </span>
    ),
  },
  {
    key: 'managedLocations',
    label: 'Sites',
    render: (_v, row) => {
      const sites = adminUserSites(row, scopedManagers)
      return sites === 'Aucun site' ? (
        <span className="text-amber-700 dark:text-amber-400">{sites}</span>
      ) : (
        sites || '—'
      )
    },
  },
  {
    key: 'createdAt',
    label: 'Créé le',
    sortable: true,
    render: (v) => formatApiDate(v == null ? null : String(v)),
  },
]

export default function AdminsPage() {
  const router = useRouter()
  const [data, setData] = useState<AdminUser[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [scopedManagers, setScopedManagers] = useState(false)
  const columns = useMemo(() => buildColumns(scopedManagers), [scopedManagers])
  const [inviting, setInviting] = useState(false)
  const [sent, setSent] = useState<SentInvitation | null>(null)
  const { canWrite } = useSubscriptionAccess()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [users, pending, company] = await Promise.all([listAdminUsers(), listInvitations(), getMyCompany()])
      setData(users)
      setInvitations(pending)
      setScopedManagers(company.usage?.capabilities?.includes('scoped_managers') ?? false)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Erreur de chargement')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function handleSent(invitation: SentInvitation) {
    setInviting(false)
    setSent(invitation)
    void load()
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ label: 'Administration' }, { label: 'Utilisateurs' }]}
        action={
          <button type="button" className={primaryBtnClass} disabled={!canWrite} onClick={() => setInviting(true)}>
            Inviter un utilisateur
          </button>
        }
      />
      {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {sent ? <InvitationSentNotice key={sent.token} invitation={sent} /> : null}
      <PendingInvitations
        invitations={invitations}
        onSent={handleSent}
        onChanged={() => {
          setSent(null)
          void load()
        }}
      />
      {inviting ? <InviteUserDialog onClose={() => setInviting(false)} onInvited={handleSent} /> : null}
      <DataTable
        loading={loading}
        data={data}
        columns={columns}
        entityLabel="utilisateurs"
        tableId="hs-admin-users-table"
        emptyMessage="Aucun utilisateur trouvé."
        onRowClick={(row) => router.push(adminUserHref(row))}
      />
    </div>
  )
}
