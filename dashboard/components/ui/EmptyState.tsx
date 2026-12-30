import type { ReactNode } from 'react'

/** État vide : ce qui manque, et ce qui le fera apparaître. */
export default function EmptyState({
  icon,
  title,
  children,
}: {
  /** Classe Font Awesome, ex. `fa-solid fa-mobile-screen`. */
  icon: string
  title: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-white/10">
        <i className={`${icon} text-lg`} aria-hidden />
      </span>
      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{title}</p>
      {children ? (
        <p className="max-w-md text-sm text-slate-500 dark:text-slate-400">{children}</p>
      ) : null}
    </div>
  )
}
