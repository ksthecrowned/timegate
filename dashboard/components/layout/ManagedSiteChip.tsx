'use client'

import { listBranches } from '@/lib/timegate/branches'
import { MapPin } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

/** Rappelle au responsable le périmètre qu'il a sous les yeux. */
export default function ManagedSiteChip() {
  const { data: session } = useSession()
  const token = session?.user?.role === 'MANAGER' ? session.accessToken : undefined
  const [label, setLabel] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    listBranches({ limit: 1 })
      .then(({ data, meta }) => {
        if (active) setLabel(meta.total === 1 ? (data[0]?.name ?? '') : meta.total > 1 ? `${meta.total} sites` : 'Aucun site')
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [token])

  if (!token || !label) return null
  return (
    <Link
      href="/locations"
      title="Sites que vous gérez"
      className="hidden min-w-0 items-center gap-1.5 rounded-lg border border-slate-200/80 px-3 py-2 text-sm text-slate-600 hover:border-primary/40 hover:text-primary lg:inline-flex dark:border-border-dark dark:text-slate-300"
    >
      <MapPin className="size-4 shrink-0" aria-hidden />
      <span className="max-w-48 truncate">{label}</span>
    </Link>
  )
}
