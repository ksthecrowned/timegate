'use client'

import AuthShell from '@/components/landing/AuthShell'
import { signupTimeGate } from '@/lib/auth/timegate-auth'
import { HttpError } from '@/lib/http'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

const ORGANIZATION_SIZES = [
  { value: '1-10', label: '1 – 10 salariés' },
  { value: '11-50', label: '11 – 50 salariés' },
  { value: '51-200', label: '51 – 200 salariés' },
  { value: '201-500', label: '201 – 500 salariés' },
  { value: '500+', label: 'Plus de 500 salariés' },
] as const

const CONTACT_ROLES = [
  { value: 'founder', label: 'Fondateur / Dirigeant' },
  { value: 'executive', label: 'Direction' },
  { value: 'hr', label: 'RH / DRH' },
  { value: 'manager', label: 'Manager / Responsable' },
  { value: 'operations', label: 'Opérations / IT' },
  { value: 'other', label: 'Autre' },
] as const

import {
  INDUSTRY_SECTOR_OPTIONS as INDUSTRY_SECTORS,
  SCHEDULE_PATTERN_OPTIONS as SCHEDULE_PATTERNS,
} from '@/lib/timegate/org-profile-options'

export default function SignupPage() {
  const router = useRouter()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [contactRole, setContactRole] = useState('')
  const [organizationSize, setOrganizationSize] = useState('')
  const [industrySector, setIndustrySector] = useState('')
  const [schedulePattern, setSchedulePattern] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const res = await signupTimeGate({
        organizationName: organizationName.trim(),
        organizationSize: organizationSize as (typeof ORGANIZATION_SIZES)[number]['value'],
        contactRole: contactRole as (typeof CONTACT_ROLES)[number]['value'],
        industrySector: industrySector || undefined,
        schedulePattern: schedulePattern || undefined,
        adminEmail: adminEmail.trim(),
        adminPassword,
        adminFirstName: firstName.trim(),
        adminLastName: lastName.trim(),
      })

      const signInResult = await signIn('credentials', {
        email: adminEmail.trim(),
        password: adminPassword,
        companyId: res.organization.id,
        redirect: false,
      })

      if (signInResult?.error) {
        router.replace('/login')
        return
      }

      router.replace('/')
      router.refresh()
    } catch (err) {
      setError(err instanceof HttpError ? err.message : "Impossible de créer votre espace.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Créer votre espace"
      intro="30 jours pour essayer, jusqu’à 20 employés."
    >
        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="lastName" className="block text-sm font-medium mb-2 dark:text-white">
                Nom
              </label>
              <input
                id="lastName"
                className="input"
                autoComplete="family-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                minLength={1}
              />
            </div>
            <div>
              <label htmlFor="firstName" className="block text-sm font-medium mb-2 dark:text-white">
                Prénom
              </label>
              <input
                id="firstName"
                className="input"
                autoComplete="given-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                minLength={1}
              />
            </div>
          </div>

          <div>
            <label htmlFor="adminEmail" className="block text-sm font-medium mb-2 dark:text-white">
              E-mail
            </label>
            <input
              id="adminEmail"
              type="email"
              className="input"
              autoComplete="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <label
              htmlFor="organizationName"
              className="block text-sm font-medium mb-2 dark:text-white"
            >
              Nom de l’entreprise
            </label>
            <input
              id="organizationName"
              className="input"
              autoComplete="organization"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              required
              minLength={2}
            />
          </div>

          <div>
            <label htmlFor="contactRole" className="block text-sm font-medium mb-2 dark:text-white">
              Votre rôle
            </label>
            <select
              id="contactRole"
              className="input"
              value={contactRole}
              onChange={(e) => setContactRole(e.target.value)}
              required
            >
              <option value="" disabled>
                Sélectionner…
              </option>
              {CONTACT_ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="organizationSize"
              className="block text-sm font-medium mb-2 dark:text-white"
            >
              Taille de l’entreprise
            </label>
            <select
              id="organizationSize"
              className="input"
              value={organizationSize}
              onChange={(e) => setOrganizationSize(e.target.value)}
              required
            >
              <option value="" disabled>
                Sélectionner…
              </option>
              {ORGANIZATION_SIZES.map((size) => (
                <option key={size.value} value={size.value}>
                  {size.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="industrySector"
              className="block text-sm font-medium mb-2 dark:text-white"
            >
              Secteur <span className="text-slate-400 font-normal">(optionnel)</span>
            </label>
            <select
              id="industrySector"
              className="input"
              value={industrySector}
              onChange={(e) => setIndustrySector(e.target.value)}
            >
              <option value="">Passer…</option>
              {INDUSTRY_SECTORS.map((sector) => (
                <option key={sector.value} value={sector.value}>
                  {sector.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="schedulePattern"
              className="block text-sm font-medium mb-2 dark:text-white"
            >
              Rythme de travail <span className="text-slate-400 font-normal">(optionnel)</span>
            </label>
            <select
              id="schedulePattern"
              className="input"
              value={schedulePattern}
              onChange={(e) => setSchedulePattern(e.target.value)}
            >
              <option value="">Journée fixe (défaut)</option>
              {SCHEDULE_PATTERNS.map((pattern) => (
                <option key={pattern.value} value={pattern.value}>
                  {pattern.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-gray-500 dark:text-neutral-400">
              Prépare vos horaires de départ. Tout se change ensuite.
            </p>
          </div>

          <div>
            <label
              htmlFor="adminPassword"
              className="block text-sm font-medium mb-2 dark:text-white"
            >
              Mot de passe
            </label>
            <input
              id="adminPassword"
              type="password"
              className="input"
              autoComplete="new-password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              required
              minLength={8}
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-neutral-400">
              Au moins 8 caractères.
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-x-2 rounded-full bg-primary px-4 py-3.5 text-base font-bold text-white transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? 'Création…' : 'Commencer l’essai'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-500 dark:text-neutral-400">
          Déjà un compte ?{' '}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Se connecter
          </Link>
        </p>
    </AuthShell>
  )
}
