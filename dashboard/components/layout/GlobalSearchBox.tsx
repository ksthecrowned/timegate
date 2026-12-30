'use client'

import { findNavEntry, getNavSectionsForRole } from '@/lib/navigation'
import { globalSearch, type GlobalSearchResult } from '@/lib/timegate/search'
import { findPages, highlightParts } from '@/lib/timegate/search-helpers'
import {
  addRecentSearch,
  clearRecentSearches,
  loadRecentSearches,
  type RecentSearchItem,
  type SearchKind,
} from '@/lib/timegate/search-recents'
import type { TimeGateRole } from '@/lib/timegate/types'
import { Search, X } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

const MIN_QUERY = 2

const KINDS: Record<Exclude<SearchKind, 'pages'>, { label: string; faIcon: string }> = {
  employees: { label: 'Employés', faIcon: 'fa-solid fa-user' },
  branches: { label: 'Sites', faIcon: 'fa-solid fa-location-dot' },
  otherSites: { label: 'Sites client et temporaires', faIcon: 'fa-solid fa-map-pin' },
  departments: { label: 'Départements', faIcon: 'fa-solid fa-sitemap' },
  designations: { label: 'Postes', faIcon: 'fa-solid fa-briefcase' },
  kiosks: { label: 'Bornes', faIcon: 'fa-solid fa-tablet-screen-button' },
}

type Entry = {
  key: string
  kind: SearchKind
  label: string
  href: string
  meta?: string | null
  faIcon: string
}

type Group = { title: string; entries: Entry[]; onClear?: () => void }

export default function GlobalSearchBox() {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [shortcut, setShortcut] = useState('Ctrl K')

  useEffect(() => {
    if (/mac|iphone|ipad/i.test(navigator.userAgent)) setShortcut('⌘ K')
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus()
  }, [])

  return (
    <div className="ms-auto shrink-0 md:ms-0 md:w-full md:max-w-md md:shrink" data-tour="search">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Recherche globale"
        className="flex items-center gap-2 rounded-full p-2.5 text-sm text-black hover:bg-black/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-full md:rounded-lg md:border md:border-slate-200/80 md:bg-surface md:px-3 md:py-2 md:text-slate-500 md:shadow-xs md:hover:border-primary/40 md:hover:bg-surface dark:text-white dark:hover:bg-white/10 md:dark:border-border-dark md:dark:bg-surface-dark md:dark:text-slate-400"
      >
        <Search className="size-5 shrink-0 md:size-4" strokeWidth={2} aria-hidden />
        <span className="hidden truncate md:inline">Rechercher un employé, un site, un écran…</span>
        <kbd className="ms-auto hidden shrink-0 rounded border border-slate-200/80 bg-surface-card px-1.5 py-0.5 font-sans text-[11px] text-slate-500 lg:inline dark:border-border-dark dark:bg-surface-card-dark dark:text-slate-400">
          {shortcut}
        </kbd>
      </button>
      {open ? <SearchDialog onClose={close} /> : null}
    </div>
  )
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const { data: session } = useSession()
  const role = session?.user?.role as TimeGateRole | undefined
  const userId = session?.user?.id ?? session?.user?.email ?? null
  const listRef = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [data, setData] = useState<GlobalSearchResult['results'] | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [attempt, setAttempt] = useState(0)
  const [activeIndex, setActiveIndex] = useState(0)
  const [recents, setRecents] = useState<RecentSearchItem[]>([])
  const query = q.trim()

  useEffect(() => {
    if (userId) setRecents(loadRecentSearches(userId))
  }, [userId])

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  useEffect(() => {
    setActiveIndex(0)
    if (query.length < MIN_QUERY) {
      setData(null)
      setStatus('idle')
      return
    }
    // Une réponse arrivée après une nouvelle frappe est ignorée.
    let stale = false
    setStatus('loading')
    const timer = setTimeout(() => {
      globalSearch(query, 5)
        .then((res) => {
          if (stale) return
          setData(res.results)
          setStatus('idle')
        })
        .catch(() => {
          if (stale) return
          setData(null)
          setStatus('error')
        })
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [query, attempt])

  const groups = useMemo<Group[]>(() => {
    const sections = getNavSectionsForRole(role)
    // Un responsable n'ouvre pas les fiches des écrans réservés aux administrateurs.
    const canOpen = (href: string) => Boolean(findNavEntry(href, sections))
    const pages = findPages(sections, query, query ? 5 : 6).map((page) => ({
      ...page,
      key: `page:${page.href}`,
      kind: 'pages' as const,
    }))

    if (!query) {
      const recent = recents
        .filter((item) => canOpen(item.href))
        .map((item) => ({
          ...item,
          key: `recent:${item.href}`,
          faIcon:
            item.kind === 'pages'
              ? (findNavEntry(item.href, sections)?.item.faIcon ?? 'fa-solid fa-file')
              : (KINDS[item.kind]?.faIcon ?? 'fa-solid fa-file'),
        }))
      return [
        {
          title: 'Récents',
          entries: recent,
          onClear: () => {
            if (userId) clearRecentSearches(userId)
            setRecents([])
          },
        },
        { title: 'Accès rapide', entries: pages },
      ].filter((group) => group.entries.length > 0)
    }

    const records = (Object.keys(KINDS) as Array<keyof typeof KINDS>).map((kind) => ({
      title: KINDS[kind].label,
      entries: (data?.[kind] ?? [])
        .filter((item) => canOpen(item.href))
        .map((item) => ({ ...item, key: `${kind}:${item.id}`, kind, faIcon: KINDS[kind].faIcon })),
    }))
    return [{ title: 'Écrans', entries: pages }, ...records].filter((g) => g.entries.length > 0)
  }, [role, query, recents, data, userId])

  const entries = groups.flatMap((group) => group.entries)
  const active = entries[Math.min(activeIndex, entries.length - 1)]

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active?.key])

  function remember(entry: Entry) {
    if (userId) addRecentSearch(userId, entry)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!entries.length) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      const current = Math.min(activeIndex, entries.length - 1)
      setActiveIndex((current + step + entries.length) % entries.length)
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing && active) {
      // Un bouton qui a le focus (Effacer, Réessayer) garde son propre Entrée.
      if (!(event.target instanceof HTMLInputElement)) return
      event.preventDefault()
      remember(active)
      router.push(active.href)
      onClose()
    } else if (event.key === 'Tab') {
      // Le focus reste dans la fenêtre.
      const focusable = Array.from(
        event.currentTarget.querySelectorAll<HTMLElement>('input, button'),
      ).filter((el) => el.offsetParent !== null)
      const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1]
      if (document.activeElement === edge) {
        event.preventDefault()
        ;(event.shiftKey ? focusable[focusable.length - 1] : focusable[0])?.focus()
      }
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-70 flex items-start justify-center p-2 sm:p-4 sm:pt-[12vh]">
      <div className="absolute inset-0 bg-slate-900/50 dark:bg-slate-950/80" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Recherche globale"
        onKeyDown={onKeyDown}
        className="relative flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-surface-card shadow-xl sm:max-h-[70vh] dark:border-border-dark dark:bg-surface-card-dark"
      >
        <div className="flex items-center gap-3 border-b border-slate-200/80 px-4 dark:border-border-dark">
          {status === 'loading' ? (
            <i className="fa-solid fa-spinner fa-spin w-4 text-center text-primary" aria-hidden />
          ) : (
            <Search className="size-4 shrink-0 text-slate-400" aria-hidden />
          )}
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded={entries.length > 0}
            aria-controls="global-search-results"
            aria-activedescendant={active ? `search-${active.key}` : undefined}
            aria-autocomplete="list"
            aria-label="Rechercher"
            autoComplete="off"
            maxLength={120}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un employé, un site, un écran…"
            className="min-w-0 flex-1 border-0 bg-transparent px-0 py-3.5 text-base text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-0 sm:text-sm dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la recherche"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-2">
          <div id="global-search-results" role="listbox" aria-label="Résultats">
            {groups.map((group) => (
              <div key={group.title} role="group" aria-label={group.title} className="mb-2 last:mb-0">
                <div className="flex items-center justify-between px-2 py-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <span>{group.title}</span>
                  {group.onClear ? (
                    <button
                      type="button"
                      onClick={group.onClear}
                      className="font-medium hover:text-primary dark:hover:text-accent"
                    >
                      Effacer
                    </button>
                  ) : null}
                </div>
                {group.entries.map((entry) => {
                  const selected = entry.key === active?.key
                  return (
                    <Link
                      key={entry.key}
                      id={`search-${entry.key}`}
                      href={entry.href}
                      role="option"
                      aria-selected={selected}
                      tabIndex={-1}
                      onMouseMove={() => {
                        if (!selected) setActiveIndex(entries.indexOf(entry))
                      }}
                      onClick={(event) => {
                        remember(entry)
                        // Ctrl/⌘ + clic ouvre un onglet : la recherche reste ouverte.
                        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) onClose()
                      }}
                      className={`flex items-center gap-3 rounded-lg px-2 py-2 text-sm focus:outline-none ${
                        selected
                          ? 'bg-primary/10 text-primary dark:bg-primary/20 dark:text-accent'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500 dark:bg-white/10 dark:text-slate-300">
                        <i className={entry.faIcon} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {highlightParts(entry.label, query).map((part, i) =>
                            part.match ? (
                              <strong key={i} className="font-bold">
                                {part.text}
                              </strong>
                            ) : (
                              <span key={i}>{part.text}</span>
                            ),
                          )}
                        </span>
                        {entry.meta ? (
                          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                            {entry.meta}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>

          <div role="status">
            {status === 'error' ? (
              <p className="px-2 py-4 text-center text-sm text-slate-500 dark:text-slate-400">
                La recherche n’a pas abouti.{' '}
                <button
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                  className="font-semibold text-primary hover:underline dark:text-accent"
                >
                  Réessayer
                </button>
              </p>
            ) : entries.length === 0 ? (
              <p className="px-2 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {status === 'loading'
                  ? 'Recherche…'
                  : query.length < MIN_QUERY
                    ? 'Saisissez au moins 2 caractères.'
                    : `Aucun résultat pour « ${query} »`}
              </p>
            ) : null}
          </div>
        </div>

        <div className="hidden gap-4 border-t border-slate-200/80 px-4 py-2 text-xs text-slate-500 sm:flex dark:border-border-dark dark:text-slate-400">
          <span>↑ ↓ pour naviguer</span>
          <span>Entrée pour ouvrir</span>
          <span>Échap pour fermer</span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
