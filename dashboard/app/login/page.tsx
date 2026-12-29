'use client'

import AuthShell from '@/components/landing/AuthShell'
import { SwitcherField } from '@/components/ui/FormField'
import { safeCallbackUrl } from '@/lib/auth/callback-url'
import { companyChoices, loginTimeGate, type CompanyChoice } from '@/lib/auth/timegate-auth'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

function pathFromAuthUrl(url: string | null | undefined, fallback: string): string {
  if (!url) return fallback
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.origin !== window.location.origin) return fallback
    return safeCallbackUrl(`${parsed.pathname}${parsed.search}`) ?? fallback
  } catch {
    return fallback
  }
}

export default function LoginPage() {
  const [sessionExpired, setSessionExpired] = useState(false)
  const [callbackUrl, setCallbackUrl] = useState('/')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [companies, setCompanies] = useState<CompanyChoice[]>([])
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rememberMe, setRememberMe] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setSessionExpired(params.get('error') === 'SessionExpired')
    setCallbackUrl(safeCallbackUrl(params.get('callbackUrl')) ?? '/')
  }, [])

  const login = async (companyId?: string) => {
    setLoading(true)
    setError('')
    setSessionExpired(false)

    try {
      const credentials = { email: email.trim(), password, ...(companyId ? { companyId } : {}) }
      const result = await signIn('credentials', { ...credentials, redirect: false, callbackUrl })

      if (result?.code === 'company_choice') {
        const found = await loginTimeGate(credentials).then(() => [], companyChoices)
        setCompanies(found)
        if (!found.length) setError('Impossible de joindre TimeGate. Vérifiez votre connexion.')
        setLoading(false)
        return
      }

      if (result?.error) {
        setCompanies([])
        setError(
          result.code === 'too_many_attempts'
            ? 'Trop d’essais. Attendez 15 minutes ou réinitialisez votre mot de passe.'
            : 'Connexion refusée. Vérifiez l’e-mail et le mot de passe. Les employés se connectent depuis l’application TimeGate.',
        )
        setLoading(false)
        return
      }

      // Hard redirect : soft nav depuis ?error=… bloquait la session ; callbackUrl honoré.
      window.location.assign(pathFromAuthUrl(result?.url, callbackUrl))
    } catch {
      setError('Impossible de joindre TimeGate. Vérifiez votre connexion.')
      setLoading(false)
    }
  }

  if (companies.length > 0) {
    return (
      <AuthShell title="Quelle entreprise ?" intro="Votre e-mail donne accès à plusieurs entreprises.">
        <div className="mt-8 space-y-3">
          {companies.map((company) => (
            <button
              key={company.id}
              type="button"
              disabled={loading}
              onClick={() => void login(company.id)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3.5 text-left text-base font-semibold transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-70 dark:border-border-dark dark:text-white"
            >
              <span className="min-w-0 truncate">{company.name}</span>
              <i className="fa-solid fa-chevron-right text-sm text-primary" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCompanies([])}
            className="pt-2 text-sm font-semibold text-primary hover:underline"
          >
            Changer de compte
          </button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Connexion" intro="Votre tableau de bord vous attend.">
      <div className="mt-8">
        {sessionExpired && !error && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-300">
            Votre session a expiré. Veuillez vous reconnecter.
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void login()
          }}
          className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-medium mb-2 dark:text-white">
              E-mail
            </label>
            <input
              type="email"
              id="email"
              className="input"
              placeholder="vous@entreprise.cg"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium mb-2 dark:text-white">
              Mot de passe
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className="input pr-10"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600 dark:hover:text-neutral-300"
                aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              >
                <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`} />
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <Link
              href={
                email.trim()
                  ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                  : '/forgot-password'
              }
              className="text-sm font-semibold text-primary hover:underline"
            >
              Mot de passe oublié ?
            </Link>
          </div>

          <SwitcherField
            label="Se souvenir de moi"
            checked={rememberMe}
            onCheckedChange={setRememberMe}
            className="py-1"
          />

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-x-2 rounded-full bg-primary px-4 py-3.5 text-base font-bold text-white transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading && <i className="fa-solid fa-spinner fa-spin" />}
            Se connecter
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-500 dark:text-neutral-400">
          Pas encore de compte ?{' '}
          <Link href="/signup" className="font-semibold text-primary hover:underline">
            Créer votre espace
          </Link>
        </p>
      </div>
    </AuthShell>
  )
}
