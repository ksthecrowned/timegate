'use client'

import { useSubscriptionAccess } from '@/components/providers/SubscriptionAccessProvider'
import { ApiErrorBanner, primaryBtnClass, secondaryBtnClass } from '@/components/timegate/ui'
import { DialogContainer } from '@/components/ui/dialog-container'
import Link from 'next/link'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'

type FormDialogProps = {
  title: string
  description?: ReactNode
  submitLabel: string
  saving?: boolean
  error?: string
  onSubmit: (e: FormEvent) => void
  /** Échap, croix ou « Annuler ». Un clic à côté ne ferme pas : la saisie serait perdue. */
  onClose: () => void
  children: ReactNode
}

/** Formulaire court en popup, ouvert depuis une fiche. À monter seulement quand il est ouvert. */
export default function FormDialog({
  title,
  description,
  submitLabel,
  saving = false,
  error,
  onSubmit,
  onClose,
  children,
}: FormDialogProps) {
  const { canWrite } = useSubscriptionAccess()
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null)
  const fields = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useEffect(() => {
    if (!dialog) return
    const opener = document.activeElement as HTMLElement | null
    if (!dialog.open) dialog.showModal()
    fields.current
      ?.querySelector<HTMLElement>('input:not([tabindex="-1"]):not([type="hidden"]), select, textarea')
      ?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      dialog.close()
      opener?.focus()
    }
  }, [dialog])

  return (
    <dialog
      ref={setDialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // Le choix d'un fichier annulé envoie aussi « cancel ».
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        if (!saving) onClose()
      }}
      onClose={(e) => {
        // Le navigateur peut forcer la fermeture (Échap deux fois) : la fiche doit le savoir.
        if (e.target === e.currentTarget && !e.currentTarget.open) onClose()
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-transparent p-0 text-start text-slate-900 backdrop:bg-slate-900/50 dark:text-slate-100"
    >
      <DialogContainer.Provider value={dialog}>
        <div className="flex min-h-full items-center justify-center p-4">
          <form
            onSubmit={onSubmit}
            className="w-full max-w-xl rounded-2xl bg-surface-card shadow-xl dark:bg-surface-card-dark"
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
              <div className="min-w-0">
                <h2 id={titleId} className="text-lg font-semibold text-slate-900 dark:text-white">
                  {title}
                </h2>
                {description ? (
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Fermer"
                disabled={saving}
                onClick={onClose}
                className="-me-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
              >
                <i className="fa-solid fa-xmark" aria-hidden />
              </button>
            </div>
            <div className="p-5">
              <ApiErrorBanner message={error ?? ''} />
              <div
                ref={fields}
                className={`grid gap-4 sm:grid-cols-2 ${canWrite ? '' : 'pointer-events-none opacity-60'}`}
              >
                {children}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 px-5 py-4 dark:border-border-dark">
              {canWrite ? null : (
                <p className="me-auto text-xs text-amber-800 dark:text-amber-200">
                  Lecture seule,{' '}
                  <Link href="/activate" className="font-semibold underline underline-offset-2">
                    activer une clé
                  </Link>
                </p>
              )}
              <button type="button" className={secondaryBtnClass} disabled={saving} onClick={onClose}>
                Annuler
              </button>
              <button type="submit" className={primaryBtnClass} disabled={saving || !canWrite}>
                {saving ? 'Enregistrement…' : submitLabel}
              </button>
            </div>
          </form>
        </div>
      </DialogContainer.Provider>
    </dialog>
  )
}
