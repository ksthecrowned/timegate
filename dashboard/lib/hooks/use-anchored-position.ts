'use client'

import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react'

const GAP = 8
const MARGIN = 8

const HIDDEN: CSSProperties = { position: 'fixed', top: 0, left: 0, visibility: 'hidden' }

/**
 * Place un panneau rendu dans `document.body` sous son bouton, aligné à droite.
 * Il s'ouvre vers le haut si la place manque en bas et reste toujours dans l'écran.
 */
export function useAnchoredPosition(
  anchorRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  open: boolean,
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>(HIDDEN)

  useLayoutEffect(() => {
    if (!open) return

    const place = () => {
      const anchor = anchorRef.current?.getBoundingClientRect()
      const panel = panelRef.current
      if (!anchor || !panel) return
      const { offsetWidth: width, offsetHeight: height } = panel
      const viewportWidth = document.documentElement.clientWidth
      const viewportHeight = window.innerHeight

      const below = anchor.bottom + GAP
      const above = anchor.top - GAP - height
      const fitsBelow = below + height <= viewportHeight - MARGIN
      const top = fitsBelow || above < MARGIN ? below : above

      setStyle({
        position: 'fixed',
        top: Math.max(MARGIN, Math.min(top, viewportHeight - height - MARGIN)),
        left: Math.max(MARGIN, Math.min(anchor.right - width, viewportWidth - width - MARGIN)),
      })
    }

    place()
    window.addEventListener('resize', place)
    // `capture` : suit aussi le défilement interne d'un tableau.
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      setStyle(HIDDEN)
    }
  }, [open, anchorRef, panelRef])

  return style
}
