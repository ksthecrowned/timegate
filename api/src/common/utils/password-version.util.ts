import { createHash } from 'crypto';

/** Empreinte du mot de passe portée par la session employé : le changer coupe les sessions ouvertes. */
export function passwordVersion(passwordHash: string | null | undefined): string {
  return createHash('sha256').update(passwordHash ?? '').digest('hex').slice(0, 16);
}
