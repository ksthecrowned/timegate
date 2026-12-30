'use client'

import type { ServerPaginationProps } from '@/components/ui/DataTable'
import { fetchAllPages } from '@/lib/fetch-all-pages'
import { HttpError } from '@/lib/http'
import type { PaginatedResponse } from '@/lib/http/types'
import { useCallback, useEffect, useRef, useState } from 'react'

export type ListQuery = {
  page?: number
  limit?: number
  search?: string
  sort?: string
  order?: 'asc' | 'desc'
}

const SEARCH_DELAY_MS = 300
const EXPORT_MAX_ROWS = 10_000

/**
 * Liste cherchée, triée et paginée par l'API : seule la page affichée est chargée.
 * `filters` : filtres métier ; tout changement de filtre, de recherche ou de tri revient à la page 1.
 */
export function useServerPaginatedList<T, F extends object>(
  list: (params: F & ListQuery) => Promise<PaginatedResponse<T>>,
  filters: F,
  { initialLimit = 20 }: { initialLimit?: number } = {},
) {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(initialLimit)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<ServerPaginationProps['sort']>(null)
  const [data, setData] = useState<T[]>([])
  const [meta, setMeta] = useState({ total: 0, totalPages: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const lastRequest = useRef(0)

  useEffect(() => {
    const id = window.setTimeout(() => setSearch(searchInput.trim()), SEARCH_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [searchInput])

  const query = {
    ...filters,
    ...(search ? { search } : {}),
    ...(sort ? { sort: sort.key, order: sort.dir } : {}),
  }
  const queryKey = JSON.stringify(query)
  const [loadedKey, setLoadedKey] = useState(queryKey)
  if (loadedKey !== queryKey) {
    setLoadedKey(queryKey)
    setPage(1)
  }

  const load = useCallback(async () => {
    // Une réponse lente ne doit pas remplacer celle d'une recherche plus récente.
    const request = ++lastRequest.current
    setLoading(true)
    setError('')
    try {
      const res = await list({ ...(JSON.parse(queryKey) as F), page, limit })
      if (request !== lastRequest.current) return
      setData(res.data)
      setMeta({ total: res.meta.total, totalPages: res.meta.totalPages })
      // La dernière page a pu disparaître entre-temps.
      if (page > 1 && page > res.meta.totalPages) setPage(Math.max(1, res.meta.totalPages))
    } catch (err) {
      if (request !== lastRequest.current) return
      setError(err instanceof HttpError ? err.message : 'Erreur de chargement')
    } finally {
      if (request === lastRequest.current) setLoading(false)
    }
  }, [list, queryKey, page, limit])

  useEffect(() => {
    void load()
  }, [load])

  const serverPagination: ServerPaginationProps = {
    page,
    limit,
    total: meta.total,
    totalPages: meta.totalPages,
    onPageChange: setPage,
    onPageSizeChange: (next) => {
      setLimit(next)
      setPage(1)
    },
    search: searchInput,
    onSearchChange: setSearchInput,
    sort,
    onSortChange: setSort,
    loadAll: () =>
      fetchAllPages<T, F & ListQuery>(
        (params) => list(params as F & ListQuery),
        query as unknown as Omit<F & ListQuery, 'page' | 'limit'>,
        EXPORT_MAX_ROWS,
      ),
  }

  return { data, total: meta.total, loading, error, setError, reload: load, serverPagination }
}
