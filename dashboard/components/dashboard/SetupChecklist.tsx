'use client'

import type { DashboardSetup } from '@/lib/timegate/dashboard-home'
import Link from 'next/link'

type StepKey = keyof DashboardSetup

const STEPS: Array<{ key: StepKey; title: string; text: string; href: string; action: string }> = [
  { key: 'site', title: 'Un site', text: 'Le lieu où vos employés pointent.', href: '/locations/new', action: 'Ajouter un site' },
  { key: 'shift', title: 'Un horaire', text: 'Les jours, l’heure d’arrivée, de départ et la pause.', href: '/shift-types/new', action: 'Créer un horaire' },
  { key: 'employees', title: 'Vos employés', text: 'Un par un, ou d’un coup avec un fichier CSV.', href: '/employees', action: 'Ajouter des employés' },
  { key: 'scheduled', title: 'Un horaire pour chacun', text: 'Sans horaire, pas de retard ni d’absence calculés.', href: '/planning', action: 'Ouvrir le planning' },
  { key: 'identified', title: 'Un moyen de pointer', text: 'Le visage, un badge ou un code PIN, sur la fiche de l’employé.', href: '/employees', action: 'Ouvrir les employés' },
  { key: 'kiosk', title: 'La borne', text: 'La tablette à l’entrée, reliée à votre entreprise.', href: '/kiosks/new', action: 'Ajouter une borne' },
  { key: 'firstPunch', title: 'Le premier pointage', text: 'Passez devant la borne : cette liste disparaîtra.', href: '/kiosks', action: 'Voir la borne' },
]

/** Mise en route d'un nouveau client. L'API ne l'envoie plus dès le premier pointage. */
export default function SetupChecklist({ setup }: { setup: DashboardSetup }) {
  const done = STEPS.filter((step) => setup[step.key]).length
  const next = STEPS.find((step) => !setup[step.key])

  return (
    <section
      aria-labelledby="setup-title"
      className="rounded-xl border border-slate-200/80 bg-surface-card p-5 shadow-sm dark:border-border-dark dark:bg-surface-card-dark"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="setup-title" className="text-lg font-bold text-slate-900 dark:text-white">
          Pour démarrer
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {done} sur {STEPS.length}
        </p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" aria-hidden>
        <div className="h-full rounded-full bg-primary" style={{ width: `${(done / STEPS.length) * 100}%` }} />
      </div>
      <ol className="mt-4 divide-y divide-slate-100 dark:divide-border-dark">
        {STEPS.map((step, index) => {
          const isDone = setup[step.key]
          const isNext = step === next
          return (
            <li key={step.key} className="flex flex-wrap items-center gap-3 py-3">
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isDone
                    ? 'bg-primary text-white'
                    : 'border border-slate-300 text-slate-500 dark:border-slate-600 dark:text-slate-400'
                }`}
              >
                {isDone ? <i className="fa-solid fa-check" aria-label="Fait" /> : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${isDone ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                  {step.title}
                </p>
                {isDone ? null : <p className="text-sm text-slate-500 dark:text-slate-400">{step.text}</p>}
              </div>
              {isDone ? null : (
                <Link
                  href={step.href}
                  className={
                    isNext
                      ? 'rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-secondary'
                      : 'text-sm font-medium text-primary hover:underline'
                  }
                >
                  {step.action}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
