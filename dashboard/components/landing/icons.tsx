import type { ReactNode } from 'react'

/** Icônes du site : trait rond comme le G du logo, une touche de couleur pleine derrière. */
const SHAPES = {
  retard: [<circle key="f" cx="12" cy="13" r="8" />, <><circle cx="12" cy="13" r="8" /><path d="M12 8.5V13l3 2M9.5 2.5h5M12 2.5V5" /></>],
  heures: [<path key="f" d="M12 12V4a8 8 0 0 1 8 8Z" />, <><circle cx="12" cy="12" r="9" /><path d="M12 6.5V12h5.5" /></>],
  planning: [<path key="f" d="M7 12.5h4v4H7z" />, <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 2.5v4M16 2.5v4M14 14.5h3" /></>],
  conges: [<path key="f" d="M4 13a8.5 8.5 0 0 1 16 0Z" />, <><path d="M3.5 13a8.8 8.8 0 0 1 17 0ZM12 4.5V3M12 13v6a2 2 0 0 0 4 0" /></>],
  sites: [<circle key="f" cx="12" cy="10" r="3" />, <><path d="M12 21.5C7 16.6 4.8 13.300 4.800 10a7.200 7.200 0 0 1 14.400 0c0 3.300-2.200 6.600-7.200 11.500Z" /><circle cx="12" cy="10" r="2.600" /></>],
  export: [<path key="f" d="M6 13h12v8H6z" />, <><path d="M14 2.500H7a2.500 2.500 0 0 0-2.500 2.500v14A2.500 2.500 0 0 0 7 21.500h10a2.500 2.500 0 0 0 2.500-2.500V8Z" /><path d="M14 2.500V8h5.500M12 11.500v5.500M9.500 14.800 12 17.300l2.500-2.500" /></>],
  alerte: [<path key="f" d="M6 17V11a6 6 0 0 1 12 0v6Z" />, <><path d="M6 17v-6a6 6 0 0 1 12 0v6l1.500 1.500h-15ZM12 5V3M10 21.500h4" /></>],
  contrat: [<path key="f" d="M8 12h8v3H8z" />, <><rect x="4.500" y="2.500" width="15" height="19" rx="3" /><path d="M8.500 7.500h7M8.500 12h4M8.500 17c1.500-2 2.500-2 3 0 1.200-1 2.200-1 4 0" /></>],
  assistant: [<path key="f" d="M12 7.500 13.500 11l3.500 1.500-3.500 1.500L12 17.500 10.500 14 7 12.500 10.500 11Z" />, <><path d="M12 6 13.800 10.700 18.500 12.500 13.800 14.300 12 19l-1.800-4.700L5.500 12.500l4.700-1.800ZM19 3v4M17 5h4M5 17.500v3M3.500 19h3" /></>],
  horsLigne: [<circle key="f" cx="12" cy="18" r="2" />, <><path d="M3.500 9.500a12.500 12.500 0 0 1 5-3M20.500 9.500a12.500 12.500 0 0 0-7.500-3.400M7.500 13.700a7 7 0 0 1 3-1.600M12 18h.01M4 3.500l16 17" /></>],
  matin: [<path key="f" d="M6.500 17a5.500 5.500 0 0 1 11 0Z" />, <><path d="M6.500 17a5.500 5.500 0 0 1 11 0M2.500 17h19M12 3.500V8M4.600 9.600l1.800 1.800M19.400 9.600l-1.800 1.800M7 21h10" /></>],
  soir: [<path key="f" d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500Z" />, <path key="t" d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500Z" />],
  coche: [null, <path key="t" d="m5 12.500 4.500 4.500L19 7.500" />],
  pin: [<rect key="f" x="5" y="3" width="14" height="18" rx="3" />, <><rect x="4.500" y="2.500" width="15" height="19" rx="3" /><path d="M9 7.500h.01M12 7.500h.01M15 7.500h.01M9 12h.01M12 12h.01M15 12h.01M12 16.500h.01" /></>],
  telephone: [null, <path key="t" d="M6.500 3h3l1.500 5-2.200 1.500a12 12 0 0 0 5.700 5.700L16 13l5 1.500v3A3.500 3.500 0 0 1 17.500 21 14.500 14.500 0 0 1 3 6.500 3.500 3.500 0 0 1 6.500 3Z" />],
  courriel: [null, <><rect x="2.500" y="4.500" width="19" height="15" rx="3" /><path d="m3.500 7 8.500 6.500L20.500 7" /></>],
  message: [null, <path key="t" d="M4 20.500 5.300 16.300a8.700 8.700 0 1 1 3.300 3Z" />],
} satisfies Record<string, [ReactNode, ReactNode]>

export type IconName = keyof typeof SHAPES

export default function Icon({ name, className }: { name: IconName; className?: string }) {
  const [fill, line] = SHAPES[name]
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      {fill ? (
        <g className="tg-plein" fill="currentColor" transform="translate(1.3 1.3)">
          {fill}
        </g>
      ) : null}
      <g stroke="currentColor" strokeWidth="1.900" strokeLinecap="round" strokeLinejoin="round">
        {line}
      </g>
    </svg>
  )
}
