import { auth } from '@/auth'
import { safeCallbackUrl } from '@/lib/auth/callback-url'
import { isRoleAllowedForPathname } from '@/lib/auth/route-guard'
import { isDashboardRole } from '@/lib/timegate/roles'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import AuthenticatedShell from '@/components/layout/AuthenticatedShell'

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()
  const pathname = (await headers()).get('x-pathname') ?? '/'

  if (!session?.user) {
    const returnTo = safeCallbackUrl(pathname)
    redirect(returnTo ? `/login?callbackUrl=${encodeURIComponent(returnTo)}` : '/login')
  }

  if (!isDashboardRole(session.user.role)) {
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          Votre espace est dans l’application TimeGate
        </h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Ce site est réservé aux administrateurs et aux responsables. Vos heures, votre planning et vos
          congés sont sur votre téléphone.
        </p>
        <a href="/api/auth/signout" className="mt-6 inline-block text-sm text-primary hover:underline">
          Se déconnecter
        </a>
      </main>
    )
  }

  if (session.user.subscriptionActive === false) {
    redirect('/activate')
  }

  if (!isRoleAllowedForPathname(pathname, session.user.role)) {
    redirect('/')
  }

  return <AuthenticatedShell>{children}</AuthenticatedShell>
}
