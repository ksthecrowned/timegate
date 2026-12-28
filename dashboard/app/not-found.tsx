import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 dark:bg-surface-elevated-dark px-4">
      <img src="/images/logo/logo-icon.svg" alt="" className="mb-6 size-20 rounded-2xl" />
      <h1 className="text-4xl font-bold text-gray-800 dark:text-white mb-2">Page introuvable</h1>
      <p className="text-gray-500 dark:text-neutral-400 mb-6">La page que vous cherchez n’existe pas.</p>
      <Link
        href="/"
        className="px-6 py-3 rounded-lg bg-gradient-to-r from-primary to-secondary text-white font-semibold hover:from-secondary hover:to-primary transition-all"
      >
        Retour à l’accueil
      </Link>
    </div>
  )
}
