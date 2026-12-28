import type { ReactNode } from 'react'
import Link from 'next/link'
import BrandLogo from '@/components/brand/BrandLogo'
import Drawing from './Drawing'
import { MOTIFS, PORTE } from './scenes'

/** Connexion et inscription : la porte en G à gauche, le formulaire à droite. */
export default function AuthShell({
  title,
  intro,
  children,
}: {
  title: string
  intro: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-[1fr_1.05fr] dark:bg-surface-dark">
      <aside className="relative overflow-hidden bg-nuit px-6 py-5 text-white lg:sticky lg:top-0 lg:h-screen lg:px-14 lg:py-10">
        <svg width="0" height="0" className="absolute" aria-hidden>
          <defs dangerouslySetInnerHTML={{ __html: MOTIFS }} />
        </svg>
        <Link href="/" aria-label="TimeGate, accueil" className="relative z-10 inline-block">
          <BrandLogo variant="full" tone="on-dark" className="!h-8" priority />
        </Link>
        <p className="relative z-10 mt-14 hidden max-w-md text-5xl leading-none font-extrabold tracking-[-0.04em] text-balance lg:block xl:text-6xl">
          Qui est vraiment là ce matin ?
        </p>
        <Drawing
          content={PORTE}
          viewBox="2 112 100 88"
          className="absolute bottom-[-6%] left-[8%] hidden h-[58%] overflow-visible lg:block"
        />
      </aside>
      <main className="flex items-center justify-center px-6 py-12 lg:py-16">
        <div className="w-full max-w-md">
          <h1 className="text-4xl leading-none font-extrabold tracking-[-0.035em] text-nuit dark:text-white">
            {title}
          </h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-300">{intro}</p>
          {children}
        </div>
      </main>
    </div>
  )
}
