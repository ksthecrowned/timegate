'use client'

import CopilotNavButton from '@/components/ai/CopilotNavButton'
import OrgLogo from '@/components/brand/OrgLogo'
import GlobalSearchBox from '@/components/layout/GlobalSearchBox'
import NotificationBell from '@/components/layout/NotificationBell'
import { navTitleForPath } from '@/lib/navigation'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function Navbar() {
  const pathname = usePathname()
  return (
    <>
      {/* ========== HEADER ========== */}
      <header className="fixed top-0 inset-x-0 flex flex-wrap md:justify-start md:flex-nowrap z-6 w-full bg-surface-card/95 backdrop-blur-sm border-b border-slate-200/80 text-sm py-2.5 lg:ps-[260px] dark:bg-surface-card-dark/95 dark:border-border-dark">
        <nav className="px-4 sm:px-6 flex basis-full items-center w-full mx-auto">

          {/* Logo mobile */}
          <div className="me-3 shrink-0 lg:hidden">
            <Link
              href="/"
              className="flex items-center focus:outline-none focus:opacity-90"
              aria-label="TimeGate"
            >
              <OrgLogo variant="full" tone="auto" className="h-8! max-w-40" priority />
            </Link>
          </div>

          {/* Global search */}
          <GlobalSearchBox />

          {/* Right section */}
          <div className="flex shrink-0 items-center justify-end gap-x-1 md:w-full md:shrink md:justify-between md:gap-x-3">

            {/* Greeting */}
            <div className="hidden md:block">
              {/* <h1 className="tracking-wider">
                {getGreeting()},{' '}
                <span className="font-semibold uppercase">
                  {roleLabel}
                </span>
              </h1> */}
            </div>

            {/* Actions */}
            <div className="flex flex-row items-center justify-end gap-1 gap-x-2">

              {/* <StartTourButton variant="navbar" /> */}

              <CopilotNavButton />

              <NotificationBell />

              {/* Dark mode — mode sombre */}
              <button
                type="button"
                className="hs-dark-mode hs-dark-mode-active:hidden inline-flex items-center gap-x-2 py-2 px-3 bg-black/10 dark:bg-white/10 rounded-full text-sm text-black dark:text-white hover:bg-black/20 dark:hover:bg-white/20 focus:outline-none focus:bg-black/20 dark:focus:bg-white/20"
                data-hs-theme-click-value="dark"
              >
                <svg className="shrink-0 size-4" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              </button>

              {/* Dark mode — mode clair */}
              <button
                type="button"
                className="hs-dark-mode hs-dark-mode-active:inline-flex hidden items-center gap-x-2 py-2 px-3 bg-black/10 dark:bg-white/10 rounded-full text-sm text-black dark:text-white hover:bg-black/20 dark:hover:bg-white/20 focus:outline-none focus:bg-black/20 dark:focus:bg-white/20"
                data-hs-theme-click-value="light"
              >
                <svg className="shrink-0 size-4" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2" />
                  <path d="M12 20v2" />
                  <path d="m4.93 4.93 1.41 1.41" />
                  <path d="m17.66 17.66 1.41 1.41" />
                  <path d="M2 12h2" />
                  <path d="M20 12h2" />
                  <path d="m6.34 17.66-1.41 1.41" />
                  <path d="m19.07 4.93-1.41 1.41" />
                </svg>
              </button>

            </div>
          </div>
        </nav>
      </header>
      {/* ========== END HEADER ========== */}

      {/* ========== BREADCRUMB MOBILE ========== */}
      <div className="-mt-px">
        <div className="fixed top-[61px] md:top-[65px] inset-x-0 z-20 bg-surface border-y px-4 sm:px-6 lg:px-8 lg:hidden dark:bg-surface-card-dark  dark:border-border-dark  border-slate-200/80">
          <div className="flex items-center py-2">

            {/* Navigation Toggle */}
            <button
              type="button"
              className="size-8 flex justify-center items-center gap-x-2 text-gray-800 hover:text-gray-500 rounded-lg focus:outline-none focus:text-gray-500 disabled:opacity-50 disabled:pointer-events-none dark:text-neutral-200 dark:hover:text-neutral-500 dark:focus:text-neutral-500"
              aria-haspopup="dialog"
              aria-expanded="false"
              aria-controls="hs-application-sidebar"
              aria-label="Ouvrir le menu"
              data-hs-overlay="#hs-application-sidebar"
            >
              <span className="sr-only">Ouvrir le menu</span>
              <svg className="shrink-0 size-6" width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M4 6H20M4 12H14M4 18H9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {/* End Navigation Toggle */}

            {/* Breadcrumb */}
            <ol className="ms-3 flex min-w-0 items-center whitespace-nowrap">
              <li className="text-sm font-semibold text-gray-800 truncate dark:text-neutral-400" aria-current="page">
                {navTitleForPath(pathname)}
              </li>
            </ol>
            {/* End Breadcrumb */}

          </div>
        </div>
      </div>
      {/* ========== END BREADCRUMB MOBILE ========== */}
    </>
  )
}
