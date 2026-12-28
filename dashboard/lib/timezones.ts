/** Common IANA timezones for TimeGate (Africa-focused + UTC). */
export const IANA_TIMEZONES = [
  'UTC',
  'Africa/Abidjan',
  'Africa/Dakar',
  'Africa/Douala',
  'Africa/Libreville',
  'Africa/Kinshasa',
  'Africa/Lubumbashi',
  'Africa/Brazzaville',
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Africa/Cairo',
  'Africa/Nairobi',
  'Europe/Paris',
  'Europe/London',
] as const

function offsetLabel(timeZone: string): string {
  const part = new Intl.DateTimeFormat('fr-FR', { timeZone, timeZoneName: 'shortOffset' })
    .formatToParts(new Date())
    .find((p) => p.type === 'timeZoneName')
  return part?.value ?? 'UTC'
}

/** Les fuseaux courants d'abord, puis tous ceux que connaît le navigateur. */
export function timezoneOptions(): { value: string; label: string }[] {
  const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
  return [...new Set<string>([...IANA_TIMEZONES, ...all])].map((tz) => ({
    value: tz,
    label: `${tz.replace(/_/g, ' ')} (${offsetLabel(tz)})`,
  }))
}

/** Choix d'un site : « comme l'entreprise », ou un fuseau à lui. */
export function siteTimezoneOptions(companyTimeZone?: string | null) {
  return [
    { value: '', label: `Comme l’entreprise (${companyTimeZone || 'Africa/Brazzaville'})` },
    ...timezoneOptions(),
  ]
}
