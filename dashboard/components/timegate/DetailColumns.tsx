import type { ReactNode } from 'react'

/**
 * Blocs d'une fiche côte à côte sur grand écran, empilés en dessous.
 * Un bloc seul garde toute la largeur ; plusieurs blocs dans une même colonne : `DetailStack`.
 */
export default function DetailColumns({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 grid items-start gap-4 lg:grid-cols-2 [&_.tg-card]:mb-0 lg:[&>:only-child]:col-span-2">
      {children}
    </div>
  )
}

export function DetailStack({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-4">{children}</div>
}
