'use client'

const pageBtnClass =
  'p-2.5 min-w-[40px] inline-flex justify-center items-center text-sm rounded-full text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:pointer-events-none dark:text-slate-200 dark:hover:bg-surface-elevated-dark'

const pageBtnActiveClass =
  'bg-primary/10 text-primary font-medium dark:bg-primary/15 dark:text-teal-300'

type ListPaginationProps = {
  page: number
  limit: number
  total: number
  totalPages: number
  onPageChange: (page: number) => void
  entityLabel?: string
  className?: string
  /** Compact : masque le libellé « Affichage X sur Y » (sidebar messages). */
  compact?: boolean
}

function pageWindow(page: number, totalPages: number): number[] {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const start = Math.max(1, Math.min(page - 2, totalPages - 4))
  return Array.from({ length: 5 }, (_, i) => start + i)
}

export function ListPagination({
  page,
  limit,
  total,
  totalPages,
  onPageChange,
  entityLabel = 'éléments',
  className = '',
  compact = false,
}: ListPaginationProps) {
  if (total === 0 || totalPages <= 1) return null

  const from = (page - 1) * limit + 1
  const to = Math.min(page * limit, total)
  const pages = pageWindow(page, totalPages)

  return (
    <div
      className={`flex flex-wrap items-center gap-2 border-t border-slate-200/80 px-3 py-2 dark:border-border-dark ${className}`}
    >
      <div className="flex items-center space-x-1">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className={pageBtnClass}
          aria-label="Page précédente"
        >
          <span>«</span>
        </button>
        {pages.map((pg) => (
          <button
            key={pg}
            type="button"
            onClick={() => onPageChange(pg)}
            className={`${pageBtnClass} ${pg === page ? pageBtnActiveClass : ''}`}
            aria-current={pg === page ? 'page' : undefined}
          >
            {pg}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className={pageBtnClass}
          aria-label="Page suivante"
        >
          <span>»</span>
        </button>
      </div>
      {!compact ? (
        <div className="ms-auto text-xs text-slate-500 dark:text-slate-400">
          Affichage <span className="font-semibold">{from}</span>–
          <span className="font-semibold">{to}</span> sur{' '}
          <span className="font-semibold">{total}</span> {entityLabel}
        </div>
      ) : (
        <div className="ms-auto text-[10px] tabular-nums text-slate-400">
          {page}/{totalPages}
        </div>
      )}
    </div>
  )
}
