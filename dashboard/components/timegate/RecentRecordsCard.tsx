'use client'

import { SkeletonBlock } from '@/components/ui/Skeleton'
import type { PaginatedResponse } from '@/lib/http/types'
import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'

const SHOWN = 5

type RecentRecordsCardProps<T extends { id: string }> = {
  title: string
  emptyText: string
  employeeId: string
  /** Fiche ouverte, à ne pas répéter dans la liste. */
  currentId: string
  list: (params: { employeeId: string; limit: number }) => Promise<PaginatedResponse<T>>
  hrefFor: (row: T) => string
  render: (row: T) => { title: string; detail?: string | null; badge?: ReactNode }
}

/** Autres fiches du même type pour le même employé : le contexte d'une décision. */
export default function RecentRecordsCard<T extends { id: string }>({
  title,
  emptyText,
  employeeId,
  currentId,
  list,
  hrefFor,
  render,
}: RecentRecordsCardProps<T>) {
  const [rows, setRows] = useState<T[] | null>(null)
  const [total, setTotal] = useState(0)
  const [failed, setFailed] = useState(false)
  const listRef = useRef(list)
  listRef.current = list

  useEffect(() => {
    let stale = false
    setRows(null)
    setFailed(false)
    listRef
      .current({ employeeId, limit: SHOWN + 1 })
      .then((res) => {
        if (stale) return
        setRows(res.data.filter((row) => row.id !== currentId).slice(0, SHOWN))
        setTotal(Math.max(0, (res.meta?.total ?? res.data.length) - 1))
      })
      .catch(() => {
        if (!stale) setFailed(true)
      })
    return () => {
      stale = true
    }
  }, [employeeId, currentId])

  return (
    <section className="tg-card mb-4 overflow-hidden">
      <h2 className="border-b border-slate-200/80 px-4 py-3 text-sm font-semibold text-slate-800 md:px-5 dark:border-border-dark dark:text-slate-100">
        {title}
        {rows?.length ? (
          <span className="ms-1.5 font-normal text-slate-500 dark:text-slate-400">{total}</span>
        ) : null}
      </h2>
      {failed ? (
        <p className="px-4 py-4 text-sm text-slate-500 md:px-5 dark:text-slate-400">
          L’historique n’a pas pu être chargé.
        </p>
      ) : rows === null ? (
        <div className="space-y-3 p-4 md:px-5" role="status" aria-label="Chargement">
          <SkeletonBlock className="h-3 w-2/3" />
          <SkeletonBlock className="h-3 w-1/2" />
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-500 md:px-5 dark:text-slate-400">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-slate-200/80 dark:divide-border-dark">
          {rows.map((row) => {
            const item = render(row)
            return (
              <li key={row.id}>
                <Link
                  href={hrefFor(row)}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-slate-50 focus:outline-none focus-visible:bg-primary/5 md:px-5 dark:hover:bg-white/5"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-800 dark:text-slate-100">
                      {item.title}
                    </span>
                    {item.detail ? (
                      <span className="block truncate text-slate-500 dark:text-slate-400">{item.detail}</span>
                    ) : null}
                  </span>
                  {item.badge}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
