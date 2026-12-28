'use client'

import { useEffect, useRef, useState } from 'react'
import Drawing from './Drawing'
import { PERSONNES, SILHOUETTE } from './scenes'
import styles from './landing.module.css'

/** Minutes autour de 8 heures. */
const START = -15
const END = 30
const LEFT = -17
const SPAN = 50

const TEAM: Array<{ name: string; at: number | null; seen: number; drawing?: keyof typeof PERSONNES }> = [
  { name: 'Mireille', at: -14, seen: -14, drawing: 'mireille' },
  { name: 'Rodrigue', at: -11, seen: -11, drawing: 'rodrigue' },
  { name: 'Amina', at: -8, seen: -8, drawing: 'amina' },
  { name: 'Thierry', at: -5, seen: -5, drawing: 'thierry' },
  { name: 'Grâce', at: -2, seen: -2, drawing: 'grace' },
  { name: 'Kevin', at: 25, seen: 25, drawing: 'kevin' },
  { name: 'Patrick', at: null, seen: 30 },
]

const NUMBERS = ['Personne', 'Une', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six']

function clock(minutes: number) {
  const total = 8 * 60 + Math.round(minutes)
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')}`
}

function sentence(now: number): [string, string] {
  const here = TEAM.filter((p) => p.at !== null && p.at <= now).length
  if (here === 0) return ['Personne n’est là.', 'La journée commence à 8 heures.']
  if (now >= 25) return ['Kevin arrive enfin.', 'Et Patrick, on l’appelle ?']
  if (now >= 1) return ['Cinq sont là.', 'Il en manque deux.']
  return [here === 1 ? 'Une personne est là.' : `${NUMBERS[here]} sont là.`, 'Les autres arrivent.']
}

export default function Morning() {
  // Sans JavaScript, la matinée s'affiche à 8 h 01 : la phrase du dépliant.
  const [now, setNow] = useState(1)
  const stage = useRef<HTMLDivElement>(null)
  const frame = useRef(0)

  const stop = () => cancelAnimationFrame(frame.current)

  // La matinée se joue une fois, à l'arrivée sur la section, puis s'arrête à 8 h 01.
  useEffect(() => {
    const node = stage.current
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        const begin = performance.now()
        const step = (t: number) => {
          const minute = Math.min(1, START + ((t - begin) / 4500) * (1 - START))
          setNow(minute)
          if (minute < 1) frame.current = requestAnimationFrame(step)
        }
        frame.current = requestAnimationFrame(step)
      },
      { threshold: 0.45 },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
      stop()
    }
  }, [])

  const [first, second] = sentence(now)
  const progress = (now - START) / (END - START)
  const place = (minute: number) => `${((minute - LEFT) / SPAN) * 100}%`

  return (
    <section className={styles.morning} id="matin" aria-label="Un lundi matin, minute par minute">
      <div className={styles.morningText}>
        <h2 aria-live="off">
          {first}
          <br />
          {second}
        </h2>
        <p>
          <label htmlFor="heure">Faites avancer l’heure.</label> C’est ce que TimeGate vous montre, chaque
          matin.
        </p>
      </div>

      <div className={styles.stage} ref={stage}>
        <div className={styles.strip} style={{ '--p': progress } as React.CSSProperties}>
          <span className={styles.sun} style={{ left: place(0) }} />
          {TEAM.map((person) => {
            const arrived = person.at !== null && person.at <= now
            const late = now >= 1 && (person.at === null || person.at > 0)
            return (
              <div
                key={person.name}
                className={styles.person}
                data-arrived={arrived}
                style={{ left: place(person.seen) }}
              >
                <span className={styles.name}>{person.name}</span>
                <span className={styles.hour} data-late={late}>
                  {arrived ? clock(person.at as number) : now >= 1 ? 'pas là' : '\u00a0'}
                </span>
                <span className={styles.body}>
                  <Drawing content={SILHOUETTE} viewBox="-32 -108 64 114" className={styles.ghost} />
                  {person.drawing ? (
                    <Drawing content={PERSONNES[person.drawing]} viewBox="-32 -108 64 114" className={styles.real} />
                  ) : null}
                </span>
              </div>
            )
          })}
          <div className={styles.ground}>
            {[-15, 0, 15, 30].map((m) => (
              <span key={m} style={{ left: place(m) }}>
                {m === 0 ? '8 heures' : clock(m)}
              </span>
            ))}
            <i className={styles.hand} style={{ left: place(now) }}>
              {clock(now)}
            </i>
          </div>
        </div>
      </div>

      <div className={styles.slider}>
        <input
          id="heure"
          type="range"
          min={START}
          max={END}
          step={1}
          value={Math.round(now)}
          aria-valuetext={clock(now)}
          onPointerDown={stop}
          onChange={(event) => {
            stop()
            setNow(Number(event.target.value))
          }}
        />
      </div>
    </section>
  )
}
