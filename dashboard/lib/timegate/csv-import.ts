import type { EmployeePayload } from '@/lib/timegate/employees'

type Field = Exclude<keyof EmployeePayload, 'payDueDayOverride' | 'payGroupId'>

/** Colonnes du modèle, dans l'ordre : titre lisible → champ. */
const TEMPLATE: Array<[string, Field, string]> = [
  ['Prénom', 'firstName', 'Jean'],
  ['Nom', 'lastName', 'Dupont'],
  ['Site', 'branchId', ''],
  ['Email', 'email', 'jean.dupont@exemple.cg'],
  ['Téléphone', 'phone', '+242060000000'],
  ['WhatsApp', 'whatsappPhone', ''],
  ['Département', 'departmentId', ''],
  ['Poste', 'designationId', ''],
  ['Type de contrat', 'employmentTypeId', ''],
  ['Date d’embauche', 'hireDate', '01/03/2024'],
  ['Date de naissance', 'birthDate', '15/01/1990'],
  ['Genre', 'gender', 'Homme'],
  ['Nationalité', 'nationality', ''],
  ['Situation matrimoniale', 'maritalStatus', ''],
  ['Adresse', 'addressLine1', ''],
  ['Contact d’urgence', 'emergencyContactName', ''],
  ['Téléphone d’urgence', 'emergencyContactPhone', ''],
  ['Carte d’identité', 'nationalIdNumber', ''],
  ['Passeport', 'passportNumber', ''],
  ['Actif', 'isActive', 'oui'],
]

/** Champs encore acceptés sous leur nom technique (anciens modèles). */
const TECHNICAL: Field[] = [
  ...TEMPLATE.map(([, field]) => field),
  'addressLine2', 'countryId', 'cityId', 'province', 'postalCode', 'defaultShiftId', 'holidayListId',
]

const VALUES: Partial<Record<Field, Record<string, string>>> = {
  gender: { homme: 'Male', h: 'Male', m: 'Male', femme: 'Female', f: 'Female', autre: 'Other' },
  maritalStatus: {
    celibataire: 'Single', marie: 'Married', mariee: 'Married', divorce: 'Divorced',
    divorcee: 'Divorced', veuf: 'Widowed', veuve: 'Widowed',
  },
}

export type ParsedEmployeeCsvRow = Partial<Record<Field, string>>

export type NamedItem = { id: string; name: string }
export type ImportReferences = Partial<
  Record<'branchId' | 'departmentId' | 'designationId' | 'employmentTypeId', NamedItem[]>
>

const REFERENCE_LABELS: Record<keyof ImportReferences, string> = {
  branchId: 'Le site',
  departmentId: 'Le département',
  designationId: 'Le poste',
  employmentTypeId: 'Le type de contrat',
}

const plain = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')

const FIELD_BY_HEADER = new Map<string, Field>([
  ...TECHNICAL.map((field): [string, Field] => [plain(field), field]),
  ...TEMPLATE.map(([label, field]): [string, Field] => [plain(label), field]),
  ['branche', 'branchId'], // titre de l'ancien modèle
])

function parseCsvLine(line: string, separator: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else inQuotes = !inQuotes
    } else if (char === separator && !inQuotes) {
      cells.push(current.trim())
      current = ''
    } else current += char
  }
  cells.push(current.trim())
  return cells
}

export function parseEmployeeCsv(text: string): ParsedEmployeeCsvRow[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.replace(/[;,\s]/g, ''))
  if (lines.length < 2) return []
  const separator = lines[0].split(';').length > lines[0].split(',').length ? ';' : ','
  const fields = parseCsvLine(lines[0], separator).map((header) => FIELD_BY_HEADER.get(plain(header)))
  return lines.slice(1).map((line) => {
    const row: ParsedEmployeeCsvRow = {}
    parseCsvLine(line, separator).forEach((value, index) => {
      const field = fields[index]
      if (field && value) row[field] = value
    })
    return row
  })
}

export function employeeCsvTemplate(branchName = 'Siège'): string {
  const line = (cells: string[]) => cells.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')
  return (
    '\uFEFF' +
    line(TEMPLATE.map(([label]) => label)) +
    '\r\n' +
    line(TEMPLATE.map(([, field, example]) => (field === 'branchId' ? branchName : example))) +
    '\r\n'
  )
}

function toIsoDate(value: string, line: number, label: string): string {
  const french = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value)
  const iso = french ? `${french[3]}-${french[2].padStart(2, '0')}-${french[1].padStart(2, '0')}` : value
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    throw new Error(`Ligne ${line} : ${label} « ${value} » n’est pas une date. Écrivez 31/12/2026.`)
  }
  return iso
}

export function csvRowsToEmployeePayloads(
  rows: ParsedEmployeeCsvRow[],
  references: ImportReferences = {},
): EmployeePayload[] {
  return rows.map((row, index) => {
    const line = index + 2
    if (!row.firstName || !row.lastName || !row.branchId) {
      throw new Error(`Ligne ${line} : le prénom, le nom et le site sont obligatoires.`)
    }
    const payload: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(row) as Array<[Field, string]>) {
      if (key === 'isActive') payload[key] = ['true', '1', 'yes', 'oui', 'actif'].includes(plain(value))
      else if (key === 'hireDate') payload[key] = toIsoDate(value, line, 'la date d’embauche')
      else if (key === 'birthDate') payload[key] = toIsoDate(value, line, 'la date de naissance')
      else if (key in REFERENCE_LABELS) {
        const items = references[key as keyof ImportReferences] ?? []
        const found = items.find((item) => item.id === value || plain(item.name) === plain(value))
        if (!found) {
          throw new Error(
            `Ligne ${line} : ${REFERENCE_LABELS[key as keyof ImportReferences].toLowerCase()} « ${value} » n’existe pas dans TimeGate.`,
          )
        }
        payload[key] = found.id
      } else payload[key] = VALUES[key]?.[plain(value)] ?? value
    }
    return payload as EmployeePayload
  })
}
