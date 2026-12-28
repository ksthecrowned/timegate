'use client'

import Image from 'next/image'
import { useRef, useState } from 'react'
import Icon, { type IconName } from './icons'
import styles from './landing.module.css'

const FEATURES: Array<{ icon: IconName; title: string; text: string; screen: string; alt: string }> = [
  {
    icon: 'retard',
    title: 'Les retards et les absences',
    text: 'Repérés le jour même. L’employé peut joindre un justificatif, vous décidez.',
    screen: 'retards',
    alt: 'Écran « Aujourd’hui » : neuf présents, un en congé, et ce qui attend une décision',
  },
  {
    icon: 'heures',
    title: 'Les heures',
    text: 'Calculées toutes seules : pauses, heures supplémentaires et postes de nuit compris.',
    screen: 'heures',
    alt: 'Présence : arrivée, départ, heures travaillées et retard de chaque employé',
  },
  {
    icon: 'planning',
    title: 'Le planning',
    text: 'Qui travaille quand, jours fériés inclus. Vous comparez le prévu et le réalisé.',
    screen: 'planning',
    alt: 'Planning de la semaine : une ligne par employé, son horaire chaque jour',
  },
  {
    icon: 'conges',
    title: 'Les congés',
    text: 'La demande part du téléphone, vous répondez en un clic, le solde se met à jour.',
    screen: 'conges',
    alt: 'Calendrier des congés de l’équipe',
  },
  {
    icon: 'sites',
    title: 'Plusieurs sites',
    text: 'Une tablette par site, un seul écran pour tout voir. Un responsable peut n’avoir accès qu’aux siens.',
    screen: 'sites',
    alt: 'Écran « Aujourd’hui » : personnes présentes sur chaque site',
  },
  {
    icon: 'export',
    title: 'La fin du mois',
    text: 'Le registre complet en PDF ou en CSV, prêt pour votre comptable.',
    screen: 'registre',
    alt: 'Présence du mois avec ses boutons d’export CSV et PDF',
  },
]

const MORE: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: 'assistant', title: 'Assistant IA', text: 'Posez la question, il lit vos données et répond.' },
  { icon: 'alerte', title: 'Alertes', text: 'Retard, sortie oubliée, tablette éteinte : vous êtes prévenu.' },
  { icon: 'contrat', title: 'Contrats', text: 'Un rappel avant chaque échéance.' },
  { icon: 'horsLigne', title: 'Sans internet', text: 'Les passages par visage et par badge partent au retour du réseau.' },
]

export default function Features() {
  const [active, setActive] = useState(0)
  const tabs = useRef<Array<HTMLButtonElement | null>>([])

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = (active + step + FEATURES.length) % FEATURES.length
    setActive(next)
    tabs.current[next]?.focus()
  }

  return (
    <section className={styles.features} id="fonctions">
      <h2 data-reveal>Du premier pointage à la fin du mois.</h2>
      <div className={styles.showcase} data-reveal>
        {FEATURES.map((feature, i) => (
          <div key={feature.screen} className={styles.feature} data-active={i === active || undefined}>
            <button
              type="button"
              ref={(node) => {
                tabs.current[i] = node
              }}
              aria-expanded={i === active}
              aria-controls={`ecran-${feature.screen}`}
              onClick={() => setActive(i)}
              onKeyDown={onKeyDown}
            >
              <Icon name={feature.icon} className={styles.icon} />
              <span>{feature.title}</span>
            </button>
            <div className={styles.fold} id={`ecran-${feature.screen}`}>
              <div>
                <p>{feature.text}</p>
                <Image
                  className={styles.screen}
                  src={`/images/accueil/ecran-${feature.screen}.webp`}
                  alt={feature.alt}
                  width={1342}
                  height={888}
                  unoptimized
                />
              </div>
            </div>
          </div>
        ))}
      </div>
      <ul className={styles.more}>
        {MORE.map((item, i) => (
          <li key={item.title} data-reveal style={{ '--d': i } as React.CSSProperties}>
            <Icon name={item.icon} className={styles.icon} />
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
