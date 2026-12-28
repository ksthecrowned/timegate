/**
 * Modules masqués par défaut pendant les pilotes (écrans seulement : code, API et données intacts).
 * Pour en réactiver : NEXT_PUBLIC_TIMEGATE_MODULES=payroll,messages puis redéployer.
 */
const MODULE_PATHS = {
  payroll: ['/payroll-runs', '/compensation-grid', '/pay-groups'],
  messages: ['/messages'],
  client_missions: ['/client-missions'],
  shift_swaps: ['/shift-swaps'],
  usage_stats: ['/organization/analytics'],
} as const

export type HideableModule = keyof typeof MODULE_PATHS

export function parseEnabledModules(raw: string | undefined): Set<HideableModule> {
  const names = (raw ?? '').split(',').map((name) => name.trim())
  return new Set(names.filter((name): name is HideableModule => Object.hasOwn(MODULE_PATHS, name)))
}

const enabledModules = parseEnabledModules(process.env.NEXT_PUBLIC_TIMEGATE_MODULES)

export function isModuleEnabled(module: HideableModule): boolean {
  return enabledModules.has(module)
}

export function isHiddenModulePath(
  pathname: string,
  enabled: ReadonlySet<HideableModule> = enabledModules,
): boolean {
  return (Object.keys(MODULE_PATHS) as HideableModule[]).some(
    (module) =>
      !enabled.has(module) &&
      MODULE_PATHS[module].some((path) => pathname === path || pathname.startsWith(`${path}/`)),
  )
}
