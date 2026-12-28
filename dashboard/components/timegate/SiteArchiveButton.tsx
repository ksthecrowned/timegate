'use client'

import { useSubscriptionAccess, useViewOnly } from '@/components/providers/SubscriptionAccessProvider'
import { secondaryBtnClass } from '@/components/timegate/ui'
import ConfirmModal from '@/components/ui/ConfirmModal'
import { HttpError } from '@/lib/http'
import { archiveLocation, restoreLocation } from '@/lib/timegate/locations'
import { useState } from 'react'

/** Archiver ou réactiver un site, quel que soit son type. Rien n'est supprimé. */
export default function SiteArchiveButton({
  locationId,
  isActive,
  onDone,
  onError,
}: {
  locationId: string
  isActive: boolean
  onDone: () => void
  onError: (message: string) => void
}) {
  const viewOnly = useViewOnly('/locations')
  const { canWrite } = useSubscriptionAccess()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  if (viewOnly) return null

  async function run(action: () => Promise<unknown>) {
    setAsking(false)
    setBusy(true)
    onError('')
    try {
      await action()
      onDone()
    } catch (err) {
      onError(err instanceof HttpError ? err.message : 'Action impossible.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={secondaryBtnClass}
        disabled={busy || !canWrite}
        onClick={() => (isActive ? setAsking(true) : void run(() => restoreLocation(locationId)))}
      >
        {isActive ? 'Archiver' : 'Réactiver'}
      </button>
      <ConfirmModal
        open={asking}
        title="Archiver ce site ?"
        message="Ses bornes seront désactivées et ses affectations en cours clôturées. L’historique est conservé. Vous pourrez réactiver le site, puis ses bornes."
        confirmLabel="Archiver"
        cancelLabel="Annuler"
        onConfirm={() => void run(() => archiveLocation(locationId))}
        onCancel={() => setAsking(false)}
      />
    </>
  )
}
