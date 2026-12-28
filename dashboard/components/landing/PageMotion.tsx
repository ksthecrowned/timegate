'use client'

import { useEffect } from 'react'

/**
 * Vie de la page : barre fixe qui se resserre, rubrique active dans le menu, arrivée des blocs.
 * Sans JavaScript, ou si le visiteur limite les animations, tout est visible tout de suite.
 */
export default function PageMotion({ pageId }: { pageId: string }) {
  useEffect(() => {
    const page = document.getElementById(pageId)
    if (!page) return

    const onScroll = () => page.toggleAttribute('data-scrolled', window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })

    const links = [...page.querySelectorAll<HTMLAnchorElement>('header nav a[href^="#"]')]
    const sections = links
      .map((link) => document.getElementById(link.hash.slice(1)))
      .filter((node): node is HTMLElement => node !== null)
    const spy = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          for (const link of links) {
            if (link.hash === `#${entry.target.id}`) link.toggleAttribute('data-active', entry.isIntersecting)
          }
        }
      },
      { rootMargin: '-45% 0px -54% 0px' },
    )
    sections.forEach((section) => spy.observe(section))

    let reveal: IntersectionObserver | undefined
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const blocks = [...page.querySelectorAll<HTMLElement>('[data-reveal]')]
      reveal = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            entry.target.setAttribute('data-in', '')
            reveal?.unobserve(entry.target)
          }
        },
        { rootMargin: '0px 0px -12% 0px' },
      )
      for (const block of blocks) {
        if (block.getBoundingClientRect().top < window.innerHeight) block.setAttribute('data-in', '')
        else reveal.observe(block)
      }
      page.setAttribute('data-motion', '')
    }

    return () => {
      window.removeEventListener('scroll', onScroll)
      spy.disconnect()
      reveal?.disconnect()
    }
  }, [pageId])

  return null
}
