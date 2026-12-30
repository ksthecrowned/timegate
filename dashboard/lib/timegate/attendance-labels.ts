const TYPES: Record<string, string> = {
  CHECK_IN: 'Arrivée',
  CHECK_OUT: 'Départ',
  BREAK_START: 'Début de pause',
  BREAK_END: 'Fin de pause',
}

const SOURCES: Record<string, string> = {
  KIOSK_ONLINE: 'Borne',
  KIOSK_OFFLINE_SYNC: 'Borne, hors ligne',
  EMPLOYEE_APP: 'Application employé',
  MANUAL: 'Saisie manuelle',
}

const METHODS: Record<string, string> = {
  FACE: 'Visage',
  PIN: 'Code PIN',
  QR: 'QR code',
  NFC: 'Badge NFC',
  MANUAL: 'Saisie manuelle',
}

const label = (labels: Record<string, string>) => (value?: string | null) =>
  value ? (labels[value.toUpperCase()] ?? value) : '—'

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, text]) => ({ value, label: text }))

export const attendanceTypeOptions = options(TYPES)
export const attendanceSourceOptions = options(SOURCES)
export const attendanceTypeLabel = label(TYPES)
export const attendanceSourceLabel = label(SOURCES)
export const authMethodLabel = label(METHODS)
