/**
 * Tiny global event bus for cross-screen auth state changes.
 * Used by `fetchApi` (on 401) to broadcast logout and by the root layout
 * to navigate to /login without prop-drilling.
 */

// Simple listes : `EventTarget` n'existe pas sur tous les téléphones.
const logoutHandlers = new Set<() => void>();
const loginHandlers = new Set<() => void>();

function subscribe(handlers: Set<() => void>, handler: () => void): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

export function dispatchLogout(): void {
  for (const handler of [...logoutHandlers]) handler();
}

export function onLogout(handler: () => void): () => void {
  return subscribe(logoutHandlers, handler);
}

export function dispatchLogin(): void {
  for (const handler of [...loginHandlers]) handler();
}

export function onLogin(handler: () => void): () => void {
  return subscribe(loginHandlers, handler);
}
