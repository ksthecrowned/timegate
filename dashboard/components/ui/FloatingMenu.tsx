'use client'

import { useAnchoredPosition } from '@/lib/hooks/use-anchored-position'
import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

type FloatingMenuProps = {
  /** Bouton qui ouvre le menu. */
  anchorRef: RefObject<HTMLElement | null>
  open: boolean
  onClose: () => void
  label: string
  children: ReactNode
}

/** Menu rendu hors de la page : ni le défilement d'un tableau ni ses colonnes figées ne le coupent. */
export default function FloatingMenu({ anchorRef, open, onClose, label, children }: FloatingMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const style = useAnchoredPosition(anchorRef, menuRef, open)
  const placed = style.visibility !== 'hidden'

  useEffect(() => {
    if (open && placed) {
      menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    }
  }, [open, placed])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) return
      onClose()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open, onClose, anchorRef])

  if (!open) return null

  function onKeyDown(event: KeyboardEvent) {
    event.stopPropagation()
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      onClose()
      anchorRef.current?.focus()
      return
    }
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    )
    const index = items.indexOf(document.activeElement as HTMLElement)
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (Math.max(index, 0) - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    items[next]?.focus()
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      style={style}
      onKeyDown={onKeyDown}
      // Les événements React remontent jusqu'à la ligne du tableau, qui peut être cliquable.
      onClick={(event) => event.stopPropagation()}
      className="z-70 max-h-[calc(100vh-1rem)] w-max min-w-48 max-w-[calc(100vw-1rem)] divide-y divide-slate-200/80 overflow-y-auto rounded-lg border border-slate-200/80 bg-surface-card text-start shadow-lg dark:divide-border-dark dark:border-border-dark dark:bg-surface-card-dark"
    >
      {children}
    </div>,
    document.body,
  )
}
