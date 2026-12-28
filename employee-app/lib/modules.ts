/**
 * Modules masqués par défaut pendant les pilotes (écrans seulement).
 * Pour en réactiver : EXPO_PUBLIC_TIMEGATE_MODULES=payroll,messages,shift_swaps puis recompiler l'app.
 */
export type HideableModule = 'payroll' | 'messages' | 'shift_swaps';

const enabled = (process.env.EXPO_PUBLIC_TIMEGATE_MODULES ?? '')
  .split(',')
  .map((name: string) => name.trim());

export function isModuleEnabled(module: HideableModule): boolean {
  return enabled.includes(module);
}
