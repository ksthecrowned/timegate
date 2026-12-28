'use client'

import Link from 'next/link'
import { useState } from 'react'
import BrandLogo from '@/components/brand/BrandLogo'
import styles from './landing.module.css'

const LINKS = [
  ['#geste', 'Comment ça marche'],
  ['#fonctions', 'Fonctions'],
  ['#tarifs', 'Tarifs'],
  ['#questions', 'Questions'],
]

export default function SiteHeader({ demo }: { demo: string }) {
  const [open, setOpen] = useState(false)
  return (
    <header className={styles.header} data-open={open || undefined}>
      <Link href="/" aria-label="TimeGate, accueil">
        <BrandLogo variant="full" tone="on-dark" className={styles.logo} priority />
      </Link>
      <button
        type="button"
        className={styles.burger}
        aria-expanded={open}
        aria-controls="menu"
        aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
        onClick={() => setOpen(!open)}
      >
        <i />
        <i />
      </button>
      <nav id="menu" aria-label="Navigation" onClick={() => setOpen(false)}>
        {LINKS.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
        <Link href="/login">Se connecter</Link>
        <a href={demo} className={styles.navDemo}>
          Demander une démo
        </a>
      </nav>
    </header>
  )
}
