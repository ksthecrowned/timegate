import type { ReactNode } from 'react'

const HIDDEN_KEY = /^id$|Id$|Ids$|Url$|^(meta|metadata|createdAt|updatedAt|password.*)$/

/** Texte lisible d'une valeur, objets compris (« employee » → « Grâce Ngoma »). Sans identifiants. */
export function valueText(value: unknown): string {
  if (value == null || typeof value === 'boolean') return ''
  if (typeof value !== 'object') return String(value)
  if (Array.isArray(value)) return value.map(valueText).filter(Boolean).join(' ')
  return Object.entries(value)
    .filter(([key]) => !HIDDEN_KEY.test(key))
    .map(([, v]) => valueText(v))
    .filter(Boolean)
    .join(' ')
}

type ElementLike = { props?: Record<string, unknown> }

/** Texte affiché par une cellule, pour chercher et exporter ce que l'on voit. */
export function nodeText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join('')
  const props = (node as ElementLike).props
  if (!props) return ''
  if (props.children != null) return nodeText(props.children as ReactNode)
  if (typeof props.status === 'string') return props.status
  const person = props.employee as { firstName?: string; lastName?: string } | null | undefined
  const name = [person?.firstName, person?.lastName].filter(Boolean).join(' ')
  return name || (typeof props.fallbackName === 'string' ? props.fallbackName : '')
}

const isNumeric = (value: unknown) =>
  typeof value === 'number' || (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim()))

export function compareCells(a: unknown, b: unknown): number {
  if (isNumeric(a) && isNumeric(b)) return Number(a) - Number(b)
  return valueText(a).trim().localeCompare(valueText(b).trim(), 'fr')
}

/** CSV lisible par Excel en français : point-virgule et marque d'encodage. */
export function toCsv(rows: string[][]): string {
  const cell = (text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim()
    return `"${(/^[=@]/.test(clean) ? `'${clean}` : clean).replace(/"/g, '""')}"`
  }
  return '\uFEFF' + rows.map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n'
}
