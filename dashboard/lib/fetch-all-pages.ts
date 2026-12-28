import type { PaginatedResponse } from '@/lib/http/types'

const PAGE_SIZE = 100
const PARALLEL = 5

/**
 * L'API rend 100 lignes au plus par appel : on enchaîne les pages pour que la recherche,
 * les totaux et l'export portent sur toute la liste. `total` garde le vrai nombre si le
 * plafond `max` est atteint.
 */
export async function fetchAllPages<T, P extends { page?: number; limit?: number }>(
  list: (params?: P) => Promise<PaginatedResponse<T>>,
  params: Omit<P, 'page' | 'limit'>,
  max = 3000,
): Promise<{ data: T[]; total: number }> {
  const load = (page: number) => list({ ...params, page, limit: PAGE_SIZE } as P)
  const first = await load(1)
  const data = [...first.data]
  const pages = Math.min(first.meta?.totalPages ?? 1, Math.ceil(max / PAGE_SIZE))
  for (let page = 2; page <= pages; page += PARALLEL) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(PARALLEL, pages - page + 1) }, (_, i) => load(page + i)),
    )
    batch.forEach((res) => data.push(...res.data))
  }
  return { data, total: first.meta?.total ?? data.length }
}
