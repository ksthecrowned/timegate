'use client'

import AuthShell from '@/components/landing/AuthShell'
import { requestPasswordReset, resetPassword, verifyResetCode } from '@/lib/auth/timegate-auth'
import { HttpError } from '@/lib/http'
import Link from 'next/link'
import { useEffect, useState } from 'react'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RESEND_SECONDS = 60

type Step = 'email' | 'code' | 'password' | 'done'

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof HttpError ? err.message : fallback
}

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('email')?.trim() ?? ''
    if (fromUrl) setEmail(fromUrl)
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setInterval(() => {
      setCooldown((seconds) => (seconds > 0 ? seconds - 1 : 0))
    }, 1000)
    return () => window.clearInterval(id)
  }, [cooldown])

  const sendCode = async (target: string) => {
    setLoading(true)
    setError('')
    try {
      await requestPasswordReset(target)
      setEmail(target)
      setStep('code')
      setCooldown(RESEND_SECONDS)
    } catch (err) {
      setError(errorMessage(err, 'Impossible d’envoyer le code. Vérifiez votre connexion.'))
    } finally {
      setLoading(false)
    }
  }

  const handleEmail = async (event: React.FormEvent) => {
    event.preventDefault()
    const target = email.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(target)) {
      setError('Indiquez une adresse e-mail valide.')
      return
    }
    await sendCode(target)
  }

  const handleCode = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!/^\d{6}$/.test(code)) {
      setError('Le code doit contenir 6 chiffres.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await verifyResetCode(email, code)
      setResetToken(result.resetToken)
      setStep('password')
    } catch (err) {
      setError(errorMessage(err, 'Code invalide ou expiré.'))
    } finally {
      setLoading(false)
    }
  }

  const handlePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.')
      return
    }
    if (password !== confirm) {
      setError('La confirmation ne correspond pas au nouveau mot de passe.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await resetPassword(resetToken, password)
      setResetToken('')
      setPassword('')
      setConfirm('')
      setStep('done')
    } catch (err) {
      setError(errorMessage(err, 'Impossible d’enregistrer le mot de passe.'))
    } finally {
      setLoading(false)
    }
  }

  const title =
    step === 'code'
      ? 'Code de vérification'
      : step === 'password'
        ? 'Nouveau mot de passe'
        : step === 'done'
          ? 'Mot de passe mis à jour'
          : 'Mot de passe oublié'

  const intro =
    step === 'code'
      ? `Saisissez le code envoyé à ${email}. Il expire dans 10 minutes.`
      : step === 'password'
        ? 'Choisissez un mot de passe d’au moins 8 caractères.'
        : step === 'done'
          ? 'Vous pouvez vous connecter avec ce nouveau mot de passe.'
          : 'Indiquez votre e-mail. S’il correspond à un compte, vous recevrez un code à 6 chiffres.'

  return (
    <AuthShell title={title} intro={intro}>
      <div className="mt-8">
        {error ? (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
            {error}
          </div>
        ) : null}

        {step === 'email' ? (
          <form onSubmit={handleEmail} className="space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium dark:text-white">
                E-mail
              </label>
              <input
                type="email"
                id="email"
                className="input"
                placeholder="vous@entreprise.cg"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoComplete="email"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-x-2 rounded-full bg-primary px-4 py-3.5 text-base font-bold text-white transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? <i className="fa-solid fa-spinner fa-spin" /> : null}
              Recevoir le code
            </button>
          </form>
        ) : null}

        {step === 'code' ? (
          <form onSubmit={handleCode} className="space-y-5">
            <div>
              <label htmlFor="code" className="mb-2 block text-sm font-medium dark:text-white">
                Code à 6 chiffres
              </label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="\d{6}"
                className="input tracking-[0.3em]"
                placeholder="000000"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-x-2 rounded-full bg-primary px-4 py-3.5 text-base font-bold text-white transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? <i className="fa-solid fa-spinner fa-spin" /> : null}
              Vérifier
            </button>
            <button
              type="button"
              disabled={loading || cooldown > 0}
              onClick={() => void sendCode(email)}
              className="w-full text-sm font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
            >
              {cooldown > 0 ? `Renvoyer le code dans ${cooldown} s` : 'Renvoyer le code'}
            </button>
          </form>
        ) : null}

        {step === 'password' ? (
          <form onSubmit={handlePassword} className="space-y-5">
            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium dark:text-white">
                Nouveau mot de passe
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="input pr-10"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((shown) => !shown)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600 dark:hover:text-neutral-300"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`} />
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="confirm" className="mb-2 block text-sm font-medium dark:text-white">
                Confirmation
              </label>
              <input
                id="confirm"
                type={showPassword ? 'text' : 'password'}
                className="input"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-x-2 rounded-full bg-primary px-4 py-3.5 text-base font-bold text-white transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? <i className="fa-solid fa-spinner fa-spin" /> : null}
              Enregistrer
            </button>
          </form>
        ) : null}

        {step === 'done' ? (
          <Link
            href="/login"
            className="flex w-full items-center justify-center rounded-full bg-primary px-4 py-3.5 text-base font-bold text-white transition-colors hover:bg-secondary"
          >
            Se connecter
          </Link>
        ) : (
          <p className="mt-6 text-center text-sm text-gray-500 dark:text-neutral-400">
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Retour à la connexion
            </Link>
          </p>
        )}
      </div>
    </AuthShell>
  )
}
