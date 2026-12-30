'use client'

import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import ConfirmModal from '@/components/ui/ConfirmModal'
import { AdminRoleBadge } from '@/components/users/AdminRoleBadge'
import { formatApiDate } from '@/lib/date-utils'
import { HttpError } from '@/lib/http'
import {
  cancelInvitation,
  invitationUrl,
  resendInvitation,
  type Invitation,
  type SentInvitation,
} from '@/lib/timegate/invitations'
import { useState } from 'react'

/** Résultat d'un envoi, avec le lien à transmettre soi-même si besoin. */
export function InvitationSentNotice({ invitation }: { invitation: SentInvitation }) {
  const [copied, setCopied] = useState(false)
  const url = invitationUrl(invitation.token)

  return (
    <div
      role="status"
      className={`mb-4 rounded-xl border p-4 text-sm ${
        invitation.emailed
          ? 'border-teal-200 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-900/20 dark:text-teal-200'
          : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200'
      }`}
    >
      <p>
        {invitation.emailed
          ? `Invitation envoyée à ${invitation.email}. Vous pouvez aussi transmettre ce lien, à cette personne seulement :`
          : `L’invitation est créée, mais l’e-mail n’est pas parti. Transmettez vous-même ce lien à ${invitation.email} :`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          readOnly
          aria-label="Lien d’invitation"
          value={url}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-700 dark:border-border-dark dark:bg-surface-dark dark:text-slate-200"
        />
        <button
          type="button"
          className="rounded-lg bg-primary px-3 py-2 font-medium text-white hover:bg-secondary"
          onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true), () => undefined)}
        >
          {copied ? 'Copié' : 'Copier le lien'}
        </button>
      </div>
    </div>
  )
}

export default function PendingInvitations({
  invitations,
  onSent,
  onChanged,
}: {
  invitations: Invitation[]
  onSent: (invitation: SentInvitation) => void
  onChanged: () => void
}) {
  const { canWrite } = useSubscriptionAccess()
  const [busy, setBusy] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Invitation | null>(null)
  const [error, setError] = useState('')

  if (invitations.length === 0) return null

  async function run(id: string, action: () => Promise<void>) {
    setBusy(id)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Action impossible.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="tg-card mb-4" aria-labelledby="invitations-title">
      <h2
        id="invitations-title"
        className="border-b border-slate-200/80 px-4 py-4 text-lg font-semibold text-slate-900 md:px-5 dark:border-border-dark dark:text-white"
      >
        {invitations.length > 1 ? `${invitations.length} invitations en attente` : '1 invitation en attente'}
      </h2>
      {error ? <p className="px-4 pt-3 text-sm text-red-600 md:px-5 dark:text-red-400">{error}</p> : null}
      <ul className="divide-y divide-slate-200/80 dark:divide-border-dark">
        {invitations.map((invitation) => (
          <li key={invitation.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-5">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                <span className="break-all">{invitation.email}</span>
                <AdminRoleBadge role={invitation.role} />
              </p>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {invitation.expired ? (
                  <span className="text-amber-700 dark:text-amber-400">
                    Expirée le {formatApiDate(invitation.expiresAt)}
                  </span>
                ) : (
                  `Envoyée le ${formatApiDate(invitation.sentAt)}, valable jusqu’au ${formatApiDate(invitation.expiresAt)}`
                )}
                {invitation.locations?.length ? `, ${invitation.locations.map((l) => l.name).join(', ')}` : ''}
              </p>
            </div>
            {canWrite ? (
              <div className="flex gap-4 text-sm font-semibold">
                <button
                  type="button"
                  disabled={busy !== null}
                  className="text-primary hover:underline disabled:opacity-50"
                  onClick={() => void run(invitation.id, async () => onSent(await resendInvitation(invitation.id)))}
                >
                  {busy === invitation.id ? 'En cours…' : 'Renvoyer'}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  className="text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                  onClick={() => setCancelling(invitation)}
                >
                  Annuler
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <ConfirmModal
        open={cancelling !== null}
        title="Annuler l’invitation"
        message={`Le lien envoyé à ${cancelling?.email ?? ''} ne marchera plus.`}
        confirmLabel="Annuler l’invitation"
        cancelLabel="Garder"
        onCancel={() => setCancelling(null)}
        onConfirm={() => {
          const target = cancelling
          setCancelling(null)
          if (target) {
            void run(target.id, async () => {
              await cancelInvitation(target.id)
              onChanged()
            })
          }
        }}
      />
    </section>
  )
}
