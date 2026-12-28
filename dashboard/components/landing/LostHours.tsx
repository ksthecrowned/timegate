'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './landing.module.css'

const DAYS = 22
const CELL = 10

/** Part de cadran, à partir de midi. */
function wedge(x: number, y: number, minutes: number) {
  const r = 4.8
  const angle = (minutes / 60) * 2 * Math.PI
  const px = x + r * Math.sin(angle)
  const py = y - r * Math.cos(angle)
  return `M${x} ${y}V${y - r}A${r} ${r} 0 0 1 ${px.toFixed(2)} ${py.toFixed(2)}Z`
}

/** Le total glisse vers sa nouvelle valeur au lieu de sauter. */
function useSmooth(target: number) {
  const [value, setValue] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      current.current = target
      setValue(target)
      return
    }
    const from = current.current
    const begin = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - begin) / 450)
      current.current = from + (target - from) * (1 - (1 - t) ** 3)
      setValue(Math.round(current.current))
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target])
  return value
}

export default function LostHours() {
  const [people, setPeople] = useState(20)
  const [minutes, setMinutes] = useState(15)

  const hours = Math.round((people * minutes * DAYS) / 60)
  const shown = useSmooth(hours)
  const cells = people * DAYS
  const columns = Math.ceil(Math.sqrt(cells * 1.25))
  const rows = Math.ceil(cells / columns)
  const path = Array.from({ length: cells }, (_, i) =>
    wedge((i % columns) * CELL + 5, Math.floor(i / columns) * CELL + 5, minutes),
  ).join('')

  return (
    <section className={styles.hours} id="retards">
      <div>
        <h2 data-reveal>Un quart d’heure de retard, ce n’est rien ?</h2>
        <p className={styles.total}>
          <strong>{shown.toLocaleString('fr-FR')}</strong> heures
        </p>
        <p className={styles.after}>
          payées chaque mois.
          <br />
          Jamais travaillées.
        </p>
        <div className={styles.controls}>
          <label>
            <span>
              Vos employés <b>{people}</b>
            </span>
            <input type="range" min={5} max={100} step={5} value={people} onChange={(e) => setPeople(Number(e.target.value))} />
          </label>
          <label>
            <span>
              Retard moyen par jour <b>{minutes} min</b>
            </span>
            <input type="range" min={5} max={30} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </label>
        </div>
        <p className={styles.small}>Calcul sur {DAYS} jours de travail. Mettez vos propres chiffres.</p>
      </div>
      <svg
        className={styles.quarters}
        viewBox={`0 0 ${columns * CELL} ${rows * CELL}`}
        role="img"
        aria-label={`${cells} retards de ${minutes} minutes : un par employé et par jour`}
      >
        <path d={path} fill="#fff" />
      </svg>
    </section>
  )
}
