'use client'

import { ListPagination } from '@/components/ui/ListPagination'
import type { PagedList } from '@/lib/hooks/use-paged-list'

/** Champ de recherche, affiché seulement si la liste dépasse une page. */
export function ListSearch<T>({
  list,
  placeholder,
  className = '',
}: {
  list: PagedList<T>
  placeholder: string
  className?: string
}) {
  if (list.total <= list.pageSize && !list.query) return null
  return (
    <div className={`relative w-full sm:max-w-xs ${className}`}>
      <i
        className="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400"
        aria-hidden
      />
      <input
        type="search"
        value={list.query}
        onChange={(e) => list.setQuery(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="block w-full rounded-lg border border-slate-200/80 bg-surface py-2 pl-9 pr-3 text-sm focus:border-primary focus:ring-primary dark:border-border-dark dark:bg-surface-dark dark:text-slate-200"
      />
    </div>
  )
}

/** Pagination, ou message quand la recherche ne trouve rien. */
export function ListFooter<T>({ list, entityLabel }: { list: PagedList<T>; entityLabel: string }) {
  if (list.query.trim() && list.filtered.length === 0) {
    return (
      <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Aucun résultat pour « {list.query.trim()} ».{' '}
        <button type="button" onClick={() => list.setQuery('')} className="font-medium text-primary hover:underline dark:text-accent">
          Effacer la recherche
        </button>
      </p>
    )
  }
  return (
    <ListPagination
      page={list.page}
      limit={list.pageSize}
      total={list.filtered.length}
      totalPages={list.totalPages}
      onPageChange={list.setPage}
      entityLabel={entityLabel}
    />
  )
}
