'use client'

import { primaryBtnClass } from '@/components/timegate/ui'
import { HttpError } from '@/lib/http'
import type { CopilotAction } from '@/lib/timegate/copilot'
import { updateLeave } from '@/lib/timegate/leaves'
import Link from 'next/link'
import { useState } from 'react'

/** L'assistant prépare, la personne décide : rien ne part avant ce clic. */
export default function CopilotActionCard({ action }: { action: CopilotAction }) {
  const [state, setState] = useState<'ready' | 'saving' | 'done'>('ready')
  const [error, setError] = useState('')
  const accept = action.decision === 'APPROVED'

  async function confirm() {
    setState('saving')
    setError('')
    try {
      await updateLeave(action.leaveId, { status: action.decision })
      setState('done')
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'La décision n’a pas pu être enregistrée.')
      setState('ready')
    }
  }

  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3.5 text-sm dark:bg-primary/10">
      <p className="font-semibold text-slate-900 dark:text-white">{action.title}</p>
      <p className="mt-0.5 text-slate-600 dark:text-slate-300">{action.detail}</p>
      {error ? (
        <p role="alert" className="mt-2 text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-3" aria-live="polite">
        {state === 'done' ? (
          <p className="font-medium text-primary dark:text-accent">
            <i className="fa-solid fa-check me-1.5" aria-hidden />
            {accept ? 'Congé accepté.' : 'Congé refusé.'} L&apos;employé est prévenu.
          </p>
        ) : (
          <button type="button" className={primaryBtnClass} disabled={state === 'saving'} onClick={() => void confirm()}>
            {state === 'saving' ? 'Enregistrement…' : accept ? 'Accepter le congé' : 'Refuser le congé'}
          </button>
        )}
        <Link href={action.href} className="font-medium text-primary hover:underline dark:text-accent">
          Voir la demande
        </Link>
      </div>
    </div>
  )
}
