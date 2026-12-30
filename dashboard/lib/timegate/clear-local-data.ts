const PREFIXES = ['timegate.dashboard.notifications.', 'timegate.dashboard.search-recents.']

/** À la déconnexion : retire du navigateur les données qui nomment des employés, tous comptes confondus. */
export function clearLocalUserData(): void {
  try {
    Object.keys(localStorage)
      .filter((key) => PREFIXES.some((prefix) => key.startsWith(prefix)))
      .forEach((key) => localStorage.removeItem(key))
  } catch {
    // Stockage indisponible : rien à effacer.
  }
}
