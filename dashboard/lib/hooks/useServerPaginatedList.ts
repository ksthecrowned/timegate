'use client'

import { HttpError } from '@/lib/http'
import type { PaginatedResponse } from '@/lib/http/types'
import type { ServerPaginationProps } from '@/components/ui/DataTable'
import { useCallback, useEffect, useState } from 'react'

type PageArgs = { page: number; limit: number }

type Options = {
  initialLimit?: number
}

const defaultMeta = (limit: number) => ({
  page: 1,
  limit,
  total: 0,
  totalPages: 0,
})

/**
 * Charge une liste paginée API (`data` + `meta`).
 * `deps` : filtres métier — reset automatique à la page 1 quand ils changent.
 */
export function useServerPaginatedList<T>(
  fetchPage: (args: PageArgs) => Promise<PaginatedResponse<T>>,
  deps: unknown[] = [],
  options?: Options,
) {
  const initialLimit = options?.initialLimit ?? 20
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(initialLimit)
  const [data, setData] = useState<T[]>([])
  const [meta, setMeta] = useState(() => defaultMeta(initialLimit))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const depsKey = JSON.stringify(deps)
  const [depsSnapshot, setDepsSnapshot] = useState(depsKey)
  if (depsSnapshot !== depsKey) {
    setDepsSnapshot(depsKey)
    if (page !== 1) setPage(1)
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchPage({ page, limit })
      setData(res.data)
      setMeta(res.meta ?? { page, limit, total: res.data.length, totalPages: 1 })
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Erreur de chargement')
    } finally {
      setLoading(false)
    }
    // fetchPage est stabilisé par le caller via useCallback + deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, depsKey])

  useEffect(() => {
    void load()
  }, [load])

  const setPageSize = useCallback((next: number) => {
    setLimit(next)
    setPage(1)
  }, [])

  const serverPagination: ServerPaginationProps = {
    page: meta.page || page,
    limit: meta.limit || limit,
    total: meta.total,
    totalPages: meta.totalPages,
    onPageChange: setPage,
    onPageSizeChange: setPageSize,
  }

  return {
    data,
    meta,
    loading,
    error,
    setError,
    page,
    setPage,
    limit,
    setPageSize,
    reload: load,
    serverPagination,
  }
}
