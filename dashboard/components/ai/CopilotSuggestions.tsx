'use client'

import { isModuleEnabled } from '@/lib/modules'
import { useSession } from 'next-auth/react'

/** Chaque suggestion correspond à un outil de `api/src/ai/ai-tool.registry.ts`. */
const SUGGESTIONS = [
  { label: 'Qui manque aujourd’hui ?', prompt: 'Qui est absent, en congé ou pas encore arrivé aujourd’hui ?' },
  { label: 'Qu’est-ce que je dois valider ?', prompt: 'Qu’est-ce qui attend ma validation en ce moment ?' },
  { label: 'Les retards de la semaine', prompt: 'Qui a été en retard ces 7 derniers jours, et de combien ?' },
  { label: 'Les congés à venir', prompt: 'Qui sera en congé dans les 30 prochains jours ?' },
]

const ADMIN_SUGGESTIONS = [
  { label: 'Les contrats qui se terminent', prompt: 'Quels contrats se terminent dans les 60 prochains jours ?' },
  ...(isModuleEnabled('payroll')
    ? [
        {
          label: 'Paie & risques',
          prompt:
            'Comment se porte la paie en ce moment ? Impayés, retards de cycle, points de vigilance.',
        },
      ]
    : []),
]

export default function CopilotSuggestions({ onSelect }: { onSelect: (text: string) => void }) {
  const { data: session } = useSession()
  const isAdmin = session?.user?.role === 'ADMIN'
  const suggestions = isAdmin ? [...SUGGESTIONS, ...ADMIN_SUGGESTIONS] : SUGGESTIONS

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
        Pour commencer
      </p>
      <div className="grid gap-2">
        {suggestions.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onSelect(item.prompt)}
            className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 text-left text-sm font-medium text-slate-700 shadow-xs transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary dark:border-border-dark dark:bg-surface-card-dark dark:text-slate-200 dark:hover:bg-primary/10 dark:hover:text-teal-300"
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}
