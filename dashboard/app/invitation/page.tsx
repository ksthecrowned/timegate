'use client'

import AuthShell from '@/components/landing/AuthShell'
import { HttpError } from '@/lib/http'
import { acceptInvitation, lookupInvitation } from '@/lib/timegate/invitations'
import { getRoleLabel } from '@/lib/timegate/roles'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'

type Details = Awaited<ReturnType<typeof lookupInvitation>>

const buttonClass =
  'flex w-full items-center justify-center gap-x-2 rounded-full bg-primary px-4 py-3.5 text-base font-bold text-white transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-70'

export default function InvitationPage() {
  const [token, setToken] = useState('')
  const [details, setDetails] = useState<Details | null>(null)
  const [invalid, setInvalid] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const fromUrl = window.location.hash.slice(1)
    setToken(fromUrl)
    lookupInvitation(fromUrl).then(setDetails, (err) =>
      setInvalid(
        err instanceof HttpError && err.status === 400
          ? 'Cette invitation n’est plus valable. Demandez-en une nouvelle à votre administrateur.'
          : 'Impossible de joindre TimeGate. Vérifiez votre connexion, puis rechargez la page.',
      ),
    )
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const { email } = await acceptInvitation({ token, password, firstName, lastName })
      setAccepted(true)
      const result = await signIn('credentials', { email, password, redirect: false }).catch(() => null)
      // Même e-mail et même mot de passe dans deux entreprises : la page de connexion demande laquelle.
      if (result && !result.error) window.location.assign('/')
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Impossible de joindre TimeGate. Vérifiez votre connexion.')
    } finally {
      setLoading(false)
    }
  }

  if (accepted) {
    return (
      <AuthShell title="Votre compte est prêt" intro={loading ? 'Connexion en cours…' : 'Connectez-vous avec votre e-mail et votre mot de passe.'}>
        {loading ? null : (
          <Link href="/login" className={`mt-8 ${buttonClass}`}>
            Se connecter
          </Link>
        )}
      </AuthShell>
    )
  }

  if (!details) {
    return (
      <AuthShell title="Invitation" intro={invalid || 'Vérification du lien…'}>
        {invalid ? (
          <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-primary hover:underline">
            J’ai déjà un compte
          </Link>
        ) : null}
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title={`Rejoignez ${details.companyName}`}
      intro={`Vous êtes invité comme ${getRoleLabel(details.role).toLowerCase()}. Choisissez votre mot de passe pour ouvrir votre compte.`}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="mt-8 space-y-5">
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400"
          >
            {error}
          </div>
        ) : null}
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-medium dark:text-white">
            E-mail
          </label>
          <input id="email" type="email" className="input" value={details.email} readOnly autoComplete="username" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="firstName" className="mb-2 block text-sm font-medium dark:text-white">
              Prénom
            </label>
            <input
              id="firstName"
              className="input"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              autoComplete="given-name"
              maxLength={140}
              required
            />
          </div>
          <div>
            <label htmlFor="lastName" className="mb-2 block text-sm font-medium dark:text-white">
              Nom
            </label>
            <input
              id="lastName"
              className="input"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              autoComplete="family-name"
              maxLength={140}
              required
            />
          </div>
        </div>
        <div>
          <label htmlFor="password" className="mb-2 block text-sm font-medium dark:text-white">
            Mot de passe (8 caractères minimum)
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              className="input pr-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
        <button type="submit" disabled={loading} className={buttonClass}>
          {loading ? <i className="fa-solid fa-spinner fa-spin" /> : null}
          Ouvrir mon compte
        </button>
      </form>
    </AuthShell>
  )
}
