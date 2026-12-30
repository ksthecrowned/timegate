'use client'

import { fetchAllPages } from '@/lib/fetch-all-pages'
import { FormField, Input, SelectSearch, Textarea } from '@/components/ui/FormField'
import { useAnchoredPosition } from '@/lib/hooks/use-anchored-position'
import { HttpError } from '@/lib/http'
import { findOption } from '@/lib/select-options'
import { employeeDisplayName } from '@/lib/timegate/employee-display'
import { listEmployees } from '@/lib/timegate/employees'
import {
  createConversation,
  getConversation,
  listConversations,
  replyToConversation,
  type ConversationDetail,
  type ConversationSummary,
} from '@/lib/timegate/messages'
import { isHiddenModulePath, isModuleEnabled } from '@/lib/modules'
import {
  groupNotificationsByDay,
  mergeNotifications,
  nextNotificationsPage,
} from '@/lib/timegate/notification-groups'
import {
  notificationTypeGroup,
  notificationTypeLabel,
  type NotificationRuleGroupId,
} from '@/lib/timegate/notification-labels'
import {
  loadNotificationsCache,
  saveNotificationsCache,
} from '@/lib/timegate/notifications-cache'
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '@/lib/timegate/notifications'
import { Bell, CheckCheck, MessageCircle, Settings, X } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type PanelTab = 'notifications' | 'messages'

function formatWhen(iso: string) {
  const date = new Date(iso)
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000)
  if (diffMin < 1) return "À l'instant"
  if (diffMin < 60) return `Il y a ${diffMin} min`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `Il y a ${diffH} h`
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

function formatMessageWhen(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function metaConversationId(meta: unknown): string | null {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
  const raw = (meta as Record<string, unknown>).conversationId
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null
}

function metaActionHref(meta: unknown): string | null {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
  const raw = (meta as Record<string, unknown>).href
  if (typeof raw !== 'string') return null
  const href = raw.trim()
  if (!href.startsWith('/') || href.startsWith('//')) return null
  if (isHiddenModulePath(href.split(/[?#]/)[0])) return null
  return href
}

type NotificationFilter = 'all' | 'unread'

const PAGE_SIZE = 20

const GROUP_ICONS: Record<NotificationRuleGroupId, string> = {
  punch: 'fa-solid fa-clock',
  leave: 'fa-solid fa-umbrella-beach',
  payroll: 'fa-solid fa-file-invoice-dollar',
  hr: 'fa-solid fa-file-signature',
  subscription: 'fa-solid fa-credit-card',
  other: 'fa-solid fa-bell',
}

const iconButtonClass =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10'

const actionClass =
  'mt-4 inline-flex items-center gap-2 self-start rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-secondary'

export default function NotificationBell() {
  const { data: session } = useSession()
  const userId = session?.user?.id ?? session?.user?.email ?? null
  const isAdmin = session?.user?.role === 'ADMIN'
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<PanelTab>('notifications')
  const [filter, setFilter] = useState<NotificationFilter>('all')
  const [unreadCount, setUnreadCount] = useState(0)
  const [items, setItems] = useState<NotificationItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pendingConversationId, setPendingConversationId] = useState<string | null>(null)
  const hydratedUserRef = useRef<string | null>(null)
  const requestRef = useRef(0)
  const panelStyle = useAnchoredPosition(buttonRef, panelRef, open)

  const selectedNotif = items.find((item) => item.id === selectedId) ?? null
  const groups = useMemo(() => groupNotificationsByDay(items), [items])
  // En « Non lues », une alerte lue reste affichée mais ne compte plus côté serveur.
  const loadedCount = filter === 'unread' ? items.filter((item) => !item.readAt).length : items.length
  const hasMore = loadedCount < (filter === 'unread' ? unreadCount : total)

  const close = useCallback(() => {
    setOpen(false)
    setSelectedId(null)
  }, [])

  useEffect(() => {
    if (!open) return
    panelRef.current?.focus({ preventScroll: true })
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return
      // La liste d'employés de la messagerie s'affiche hors du panneau.
      if (target.closest('[id^="react-select-"]')) return
      close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      close()
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, close])

  const updateCache = useCallback(
    (update: (cached: NotificationItem[]) => NotificationItem[], nextUnread: number) => {
      if (!userId) return
      const cached = loadNotificationsCache(userId)?.items ?? []
      saveNotificationsCache(userId, { items: update(cached), unreadCount: nextUnread })
    },
    [userId],
  )

  useEffect(() => {
    if (!userId || hydratedUserRef.current === userId) return
    hydratedUserRef.current = userId
    const cached = loadNotificationsCache(userId)
    if (!cached) return
    setItems(cached.items)
    setUnreadCount(cached.unreadCount)
  }, [userId])

  const refreshCount = useCallback(async () => {
    try {
      const res = await getUnreadNotificationCount()
      setUnreadCount(res.count)
      updateCache((cached) => cached, res.count)
    } catch {
      // ignore — keep cached badge if any
    }
  }, [updateCache])

  const loadNotifications = useCallback(
    async (nextFilter: NotificationFilter, page = 1, append = false) => {
      // Seule la dernière demande compte (changement de filtre pendant un chargement).
      const request = ++requestRef.current
      setLoading(true)
      setError('')
      try {
        const res = await listNotifications({
          page,
          limit: PAGE_SIZE,
          unreadOnly: nextFilter === 'unread' ? true : undefined,
        })
        if (request !== requestRef.current) return
        setItems((prev) => (append ? mergeNotifications(prev, res.data) : res.data))
        setTotal(res.meta.total)
        setUnreadCount(res.meta.unreadCount)
        if (nextFilter === 'all' && !append) updateCache(() => res.data, res.meta.unreadCount)
      } catch (err) {
        // Keep cached items visible while offline / API still failing.
        if (request !== requestRef.current) return
        setError(err instanceof HttpError ? err.message : 'Chargement impossible')
      } finally {
        if (request === requestRef.current) setLoading(false)
      }
    },
    [updateCache],
  )

  useEffect(() => {
    void refreshCount()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshCount()
    }
    const interval = setInterval(onVisible, 60_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshCount])

  useEffect(() => {
    if (open && tab === 'notifications') void loadNotifications(filter)
  }, [open, tab, filter, loadNotifications])

  async function openNotification(item: NotificationItem) {
    setSelectedId(item.id)
    if (item.readAt) return
    try {
      await markNotificationRead(item.id)
      const readAt = new Date().toISOString()
      const markRead = (list: NotificationItem[]) =>
        list.map((n) => (n.id === item.id ? { ...n, readAt } : n))
      setItems(markRead)
      updateCache(markRead, Math.max(0, unreadCount - 1))
      setUnreadCount((count) => Math.max(0, count - 1))
    } catch {
      // ignore
    }
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsRead()
      const readAt = new Date().toISOString()
      const markAll = (list: NotificationItem[]) =>
        list.map((n) => ({ ...n, readAt: n.readAt ?? readAt }))
      setItems(markAll)
      setUnreadCount(0)
      updateCache(markAll, 0)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Action impossible')
    }
  }

  function changeFilter(next: NotificationFilter) {
    if (next === filter) return
    setSelectedId(null)
    setItems([])
    setTotal(0)
    setFilter(next)
  }

  const actionHref = selectedNotif ? metaActionHref(selectedNotif.meta) : null
  const conversationId =
    selectedNotif && isModuleEnabled('messages') ? metaConversationId(selectedNotif.meta) : null

  return (
    <div data-tour="notifications">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        className="relative inline-flex items-center justify-center rounded-full p-2.5 text-black hover:bg-black/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-white dark:hover:bg-white/10"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}`
            : 'Notifications'
        }
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Bell className="size-5" strokeWidth={2} />
        {unreadCount > 0 ? (
          <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold tabular-nums text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open
        ? createPortal(
            <div
              ref={panelRef}
              tabIndex={-1}
              style={panelStyle}
              className="z-50 flex h-[min(36rem,calc(100dvh-5rem))] w-[min(100vw-1rem,42rem)] flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-surface-card shadow-xl focus:outline-none dark:border-border-dark dark:bg-surface-card-dark"
              role="dialog"
              aria-label="Centre de notifications"
            >
              <div className="flex items-center gap-1 border-b border-slate-200/80 px-2 dark:border-border-dark">
                {isModuleEnabled('messages') ? (
                  (
                    [
                      { key: 'notifications', label: 'Alertes', icon: Bell },
                      { key: 'messages', label: 'Messagerie', icon: MessageCircle },
                    ] as const
                  ).map((t) => {
                    const active = tab === t.key
                    const Icon = t.icon
                    return (
                      <button
                        key={t.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setTab(t.key)
                          if (t.key === 'notifications') setPendingConversationId(null)
                          else setSelectedId(null)
                        }}
                        className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-3 text-sm font-semibold transition-colors ${
                          active
                            ? 'border-primary text-primary dark:text-accent'
                            : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        <Icon className="size-3.5 opacity-80" strokeWidth={2} />
                        {t.label}
                      </button>
                    )
                  })
                ) : (
                  <h2 className="px-2 py-3 text-sm font-semibold text-slate-900 dark:text-white">
                    Notifications
                  </h2>
                )}
                <div className="ms-auto flex items-center gap-1">
                  {isAdmin ? (
                    <Link
                      href="/organization/notification-rules"
                      onClick={close}
                      aria-label="Régler les alertes"
                      title="Régler les alertes"
                      className={iconButtonClass}
                    >
                      <Settings className="size-4" aria-hidden />
                    </Link>
                  ) : null}
                  <button type="button" onClick={close} aria-label="Fermer" className={iconButtonClass}>
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
              </div>

              {tab === 'notifications' ? (
                <div className="flex min-h-0 flex-1">
                  <div
                    className={`min-h-0 w-full shrink-0 flex-col sm:flex sm:w-72 sm:border-e sm:border-slate-200/80 sm:dark:border-border-dark ${
                      selectedNotif ? 'hidden' : 'flex'
                    }`}
                  >
                    <div className="flex items-center gap-1 px-3 py-2">
                      {(
                        [
                          { key: 'all', label: 'Toutes' },
                          { key: 'unread', label: 'Non lues' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          aria-pressed={filter === f.key}
                          onClick={() => changeFilter(f.key)}
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                            filter === f.key
                              ? 'bg-primary/10 text-primary dark:bg-primary/20 dark:text-accent'
                              : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10'
                          }`}
                        >
                          {f.label}
                          {f.key === 'unread' && unreadCount > 0 ? (
                            <span className="ms-1 tabular-nums">{unreadCount}</span>
                          ) : null}
                        </button>
                      ))}
                      {unreadCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => void handleMarkAllRead()}
                          aria-label="Tout marquer comme lu"
                          title="Tout marquer comme lu"
                          className={`ms-auto ${iconButtonClass}`}
                        >
                          <CheckCheck className="size-4" aria-hidden />
                        </button>
                      ) : null}
                    </div>

                    {error ? (
                      <div
                        role="alert"
                        className="mx-3 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300"
                      >
                        {error}{' '}
                        <button
                          type="button"
                          onClick={() => void loadNotifications(filter)}
                          className="font-semibold underline"
                        >
                          Réessayer
                        </button>
                      </div>
                    ) : null}

                    <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-busy={loading}>
                      {items.length === 0 ? (
                        loading ? (
                          <div className="space-y-3 px-2 py-2" role="status" aria-label="Chargement">
                            {[0, 1, 2, 3].map((i) => (
                              <div key={i} className="flex animate-pulse gap-3">
                                <div className="size-8 rounded-lg bg-slate-200/80 dark:bg-white/10" />
                                <div className="flex-1 space-y-2 py-1">
                                  <div className="h-3 w-2/3 rounded bg-slate-200/80 dark:bg-white/10" />
                                  <div className="h-3 rounded bg-slate-200/80 dark:bg-white/10" />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : error ? null : (
                          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                            <CheckCheck className="size-8 text-slate-300 dark:text-slate-600" strokeWidth={1.5} />
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                              {filter === 'unread' ? 'Vous avez tout lu' : 'Aucune notification'}
                            </p>
                          </div>
                        )
                      ) : (
                        groups.map((group) => (
                          <section key={group.label} aria-label={group.label}>
                            <h3 className="sticky top-0 z-[1] bg-surface-card px-2 py-1.5 text-xs font-semibold text-slate-500 dark:bg-surface-card-dark dark:text-slate-400">
                              {group.label}
                            </h3>
                            <ul className="space-y-0.5">
                              {group.items.map((item) => (
                                <li key={item.id}>
                                  <button
                                    type="button"
                                    onClick={() => void openNotification(item)}
                                    aria-current={item.id === selectedId ? 'true' : undefined}
                                    className={`flex w-full gap-3 rounded-lg px-2 py-2 text-start transition-colors ${
                                      item.id === selectedId
                                        ? 'bg-primary/10 dark:bg-primary/20'
                                        : 'hover:bg-slate-50 dark:hover:bg-white/5'
                                    }`}
                                  >
                                    <TypeIcon type={item.type} />
                                    <span className="min-w-0 flex-1">
                                      <span className="flex items-start gap-2">
                                        <span
                                          className={`line-clamp-2 flex-1 text-sm ${
                                            item.readAt
                                              ? 'text-slate-700 dark:text-slate-300'
                                              : 'font-semibold text-slate-900 dark:text-white'
                                          }`}
                                        >
                                          {item.title}
                                        </span>
                                        {item.readAt ? null : (
                                          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
                                            <span className="sr-only">Non lue</span>
                                          </span>
                                        )}
                                      </span>
                                      <span className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                        {item.body}
                                      </span>
                                      <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                                        {formatWhen(item.createdAt)}
                                      </span>
                                    </span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </section>
                        ))
                      )}
                      {items.length > 0 && hasMore ? (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            void loadNotifications(filter, nextNotificationsPage(loadedCount, PAGE_SIZE), true)
                          }
                          className="mt-2 w-full rounded-lg py-2 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50 dark:text-accent"
                        >
                          {loading ? 'Chargement…' : 'Afficher plus'}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className={`min-w-0 flex-1 flex-col sm:flex ${selectedNotif ? 'flex' : 'hidden'}`}>
                    {selectedNotif ? (
                      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
                        <button
                          type="button"
                          onClick={() => setSelectedId(null)}
                          className="mb-3 inline-flex items-center gap-1.5 self-start text-xs font-medium text-slate-500 hover:text-slate-800 sm:hidden dark:text-slate-400 dark:hover:text-slate-100"
                        >
                          <i className="fa-solid fa-arrow-left" aria-hidden /> Retour
                        </button>
                        <div className="flex items-center gap-3">
                          <TypeIcon type={selectedNotif.type} />
                          <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
                            <p className="font-medium">{notificationTypeLabel(selectedNotif.type)}</p>
                            <p>{formatMessageWhen(selectedNotif.createdAt)}</p>
                          </div>
                        </div>
                        <h4 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                          {selectedNotif.title}
                        </h4>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                          {selectedNotif.body}
                        </p>
                        {actionHref ? (
                          // Rechargement complet : l'accueil ne lit son filtre qu'à l'ouverture.
                          <a href={actionHref} onClick={close} className={actionClass}>
                            Traiter
                          </a>
                        ) : null}
                        {conversationId ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingConversationId(conversationId)
                              setTab('messages')
                            }}
                            className={actionClass}
                          >
                            <MessageCircle className="size-3.5" />
                            Voir la conversation
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
                        <Bell className="size-8 text-slate-300 dark:text-slate-600" strokeWidth={1.5} />
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          Sélectionnez une notification pour en voir le détail
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <TopbarMessagesPane
                  initialConversationId={pendingConversationId}
                  onConsumedInitial={() => setPendingConversationId(null)}
                />
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

function TypeIcon({ type }: { type: string }) {
  return (
    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500 dark:bg-white/10 dark:text-slate-300">
      <i className={GROUP_ICONS[notificationTypeGroup(type)]} aria-hidden />
    </span>
  )
}

function TopbarMessagesPane({
  initialConversationId,
  onConsumedInitial,
}: {
  initialConversationId: string | null
  onConsumedInitial: () => void
}) {
  const threadEndRef = useRef<HTMLDivElement | null>(null)
  const [rows, setRows] = useState<ConversationSummary[]>([])
  const [employees, setEmployees] = useState<Array<{ value: string; label: string }>>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<ConversationDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [composeOpen, setComposeOpen] = useState(false)
  const [employeeId, setEmployeeId] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [creating, setCreating] = useState(false)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)

  const loadList = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await listConversations({ page: 1, limit: 40 })
      setRows(res.data)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Chargement impossible')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadList()
    void fetchAllPages(listEmployees, {}).then((res) =>
      setEmployees(
        res.data.map((e) => ({
          value: e.id,
          label: employeeDisplayName(e),
        })),
      ),
    )
  }, [loadList])

  useEffect(() => {
    if (!initialConversationId) return
    setSelectedId(initialConversationId)
    onConsumedInitial()
  }, [initialConversationId, onConsumedInitial])

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      return
    }
    let cancelled = false
    setDetailLoading(true)
    void getConversation(selectedId)
      .then((data) => {
        if (cancelled) return
        setDetail(data)
        setRows((prev) =>
          prev.map((r) => (r.id === data.id ? { ...r, unread: false } : r)),
        )
      })
      .catch((err) => {
        if (cancelled) return
        setDetail(null)
        setError(err instanceof HttpError ? err.message : 'Conversation introuvable')
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedId])

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [detail?.messages.length])

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!employeeId || !subject.trim() || !body.trim()) return
    setCreating(true)
    setError('')
    try {
      const created = await createConversation({
        employeeId,
        subject: subject.trim(),
        body: body.trim(),
      })
      setComposeOpen(false)
      setEmployeeId('')
      setSubject('')
      setBody('')
      await loadList()
      setSelectedId(created.id)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Envoi impossible')
    } finally {
      setCreating(false)
    }
  }

  async function handleReply(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedId || !detail || !reply.trim()) return
    setSending(true)
    try {
      const message = await replyToConversation(selectedId, reply.trim())
      const preview = reply.trim().slice(0, 240)
      setDetail({
        ...detail,
        messages: [...detail.messages, message],
        lastMessageAt: message.createdAt,
        lastMessagePreview: preview,
      })
      setRows((prev) =>
        prev.map((r) =>
          r.id === selectedId
            ? { ...r, lastMessageAt: message.createdAt, lastMessagePreview: preview, unread: false }
            : r,
        ),
      )
      setReply('')
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Envoi impossible')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1">
      <aside
        className={`w-full shrink-0 flex-col border-slate-200/80 sm:flex sm:w-[16rem] sm:border-e dark:border-border-dark ${
          selectedId ? 'hidden' : 'flex'
        }`}
      >
        <div className="flex items-center gap-2 border-b border-slate-200/80 px-2 py-2 dark:border-border-dark">
          <button
            type="button"
            onClick={() => setComposeOpen((v) => !v)}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-primary px-2 py-1.5 text-xs font-semibold text-white"
          >
            Nouveau
          </button>
          <button
            type="button"
            onClick={() => void loadList()}
            className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
            title="Actualiser"
          >
            <i className={`fa-solid fa-rotate-right text-xs ${loading ? 'fa-spin' : ''}`} />
          </button>
        </div>

        {composeOpen ? (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-2 border-b border-slate-200/80 px-2 py-2 dark:border-border-dark"
          >
            <FormField label="Employé" required>
              <SelectSearch
                instanceId="topbar-message-employee"
                options={employees}
                value={findOption(employees, employeeId)}
                onChange={(opt) => setEmployeeId(opt?.value ?? '')}
                required
              />
            </FormField>
            <FormField label="Sujet" required>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={200}
                required
              />
            </FormField>
            <FormField label="Message" required>
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={2}
                maxLength={4000}
                required
              />
            </FormField>
            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-lg bg-primary px-2 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {creating ? 'Envoi…' : 'Envoyer'}
            </button>
          </form>
        ) : null}

        {error ? (
          <p className="border-b border-red-200/60 bg-red-50 px-2 py-1.5 text-[11px] text-red-700 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </p>
        ) : null}

        <ul className="min-h-0 flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-border-dark">
          {loading ? (
            <li className="px-3 py-4 text-center text-xs text-slate-500">Chargement…</li>
          ) : rows.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-slate-500">Aucune conversation</li>
          ) : (
            rows.map((row) => {
              const name = employeeDisplayName(row.employee)
              const active = row.id === selectedId
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(row.id)}
                    className={`w-full px-3 py-2.5 text-start ${
                      active
                        ? 'bg-primary/10'
                        : row.unread
                          ? 'bg-primary/4 hover:bg-primary/8'
                          : 'hover:bg-slate-50 dark:hover:bg-white/4'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`truncate text-xs ${
                          row.unread || active ? 'font-semibold' : 'font-medium'
                        } text-slate-900 dark:text-white`}
                      >
                        {name}
                      </span>
                      {row.unread ? <span className="size-1.5 rounded-full bg-primary" /> : null}
                    </div>
                    <p className="truncate text-[11px] text-slate-500">{row.subject}</p>
                  </button>
                </li>
              )
            })
          )}
        </ul>
      </aside>

      <section className={`min-w-0 flex-1 flex-col sm:flex ${selectedId ? 'flex' : 'hidden'}`}>
        {selectedId ? (
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-1.5 self-start px-3 pt-3 text-xs font-medium text-slate-500 hover:text-slate-800 sm:hidden dark:text-slate-400 dark:hover:text-slate-100"
          >
            <i className="fa-solid fa-arrow-left" aria-hidden /> Retour
          </button>
        ) : null}
        {!selectedId ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
            <MessageCircle className="size-8 text-slate-300" strokeWidth={1.5} />
            <p className="text-sm text-slate-500">Sélectionnez une conversation</p>
          </div>
        ) : detailLoading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
            Chargement…
          </div>
        ) : detail ? (
          <>
            <div className="border-b border-slate-200/80 px-3 py-2.5 dark:border-border-dark">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {employeeDisplayName(detail.employee)}
              </p>
              <p className="truncate text-xs text-slate-500">{detail.subject}</p>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
              {detail.messages.map((msg) => {
                const mine = msg.senderUserId === detail.viewerUserId
                return (
                  <div
                    key={msg.id}
                    className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${
                      mine
                        ? 'ms-auto rounded-br-md bg-primary text-white'
                        : 'me-auto rounded-bl-md bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-slate-100'
                    }`}
                  >
                    <p className={`mb-0.5 text-[10px] ${mine ? 'text-white/70' : 'text-slate-500'}`}>
                      {formatMessageWhen(msg.createdAt)}
                    </p>
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                  </div>
                )
              })}
              <div ref={threadEndRef} />
            </div>
            <form
              onSubmit={(e) => void handleReply(e)}
              className="flex items-end gap-2 border-t border-slate-200/80 px-3 py-2 dark:border-border-dark"
            >
              <Textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                rows={2}
                maxLength={4000}
                placeholder="Répondre…"
                className="min-h-10 flex-1 resize-none py-2! text-sm"
                required
              />
              <button
                type="submit"
                disabled={sending || !reply.trim()}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-white disabled:opacity-50"
              >
                <i className={`fa-solid ${sending ? 'fa-spinner fa-spin' : 'fa-paper-plane'} text-xs`} />
              </button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
            Conversation introuvable
          </div>
        )}
      </section>
    </div>
  )
}
