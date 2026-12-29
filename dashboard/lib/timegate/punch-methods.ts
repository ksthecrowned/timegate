import type { Employee } from '@/lib/timegate/types'

/** Façons de pointer déjà prêtes pour cet employé. */
export function punchMethods(employee: Employee): string[] {
  return [
    employee.hasFaceEmbedding && 'Visage',
    employee.hasKioskPin && 'Code PIN',
    employee.hasNfcBadge && 'Badge',
    (employee.linkedUser || employee.userId) && 'QR code',
  ].filter((method): method is string => Boolean(method))
}
