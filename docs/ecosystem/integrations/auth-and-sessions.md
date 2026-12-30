# Intégration — Auth & sessions

## Matrice login (`/api/v1/auth`)

| Acteur | Route | Client |
|--------|-------|--------|
| ADMIN / MANAGER | `POST /auth/company/login` | dashboard |
| Signup self-serve | `POST /auth/signup` | dashboard |
| Employee portal | `POST /auth/employee/identify` → `POST /auth/employee/login` | employee-app |
| PLATFORM_ADMIN | `POST /auth/login` sans `sku` → session ; APIs `/auth/super-admin/*` | console |
| Kiosk bootstrap | `POST /auth/kiosk/bootstrap` | kiosk-app (opérateur) |
| Kiosk provision | `POST /auth/kiosk/provision` | ADMIN/MANAGER → JWT lifetime appareil |

`company/login` et `kiosk/bootstrap` n'ouvrent jamais un compte console. Même e-mail et même mot de passe dans plusieurs entreprises : réponse 409 `{ companies: [{ id, name }] }`, puis nouvel appel avec `companyId`. `sku` reste accepté pour les bornes déjà installées.

Mot de passe oublié : change le mot de passe de tous les comptes de cet e-mail et ferme leurs sessions.

Essais limités par e-mail (`timegate_login_lock`) : 10 erreurs de mot de passe puis 15 minutes d'attente (429), 10 erreurs de code de réinitialisation puis une heure. Un nouveau mot de passe par « Mot de passe oublié » débloque tout de suite. La console a son propre compteur.

## Tokens

- Login org : `{ access_token, refresh_token, expires_in }`
- Refresh : `POST /auth/refresh` body `{ refresh_token }`
- Logout : `POST /auth/logout`
- Profil : `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/me/password`
- Header : `Authorization: Bearer <jwt>`

## Rôles

| Rôle | Stockage | App principale |
|------|----------|----------------|
| `PLATFORM_ADMIN` | table `Admin` | console |
| `ADMIN` / `MANAGER` / `EMPLOYEE` | `User.timeGateRole` | dashboard / employee-app |
| Kiosk device | JWT provisionné `TimeGateKiosk` | kiosk-app |

**Authz** : `companyId` résolu côté serveur depuis la DB (JWT strategy) — ne jamais autoriser sur un `companyId` fourni par le client seul.

**Comptes `EMPLOYEE`** : limités à `/employee/*`, `/notifications`, `/planning/calendar` et `/shift-swaps` (leurs propres lignes). Toute autre route de gestion répond 403 (`OperationalAccessGuard`, test UC-21).

## Dashboards Next.js

| Aspect | dashboard | console |
|--------|-----------|---------|
| Port | 3000 | 3002 |
| NextAuth | Credentials | Credentials |
| `AUTH_SECRET` | dédié | **autre** secret dédié |
| Post-login | rôles company | refuse ≠ `PLATFORM_ADMIN` |

## Mobile

| App | Stockage token | Client HTTP |
|-----|----------------|-------------|
| employee-app | SecureStore | `lib/api.ts` (`EXPO_PUBLIC_API_URL`) |
| kiosk-app | stockage local JWT lifetime | `lib/timegate.ts` (`EXPO_PUBLIC_TIMEGATE_API_URL`) |

## Password reset

`POST /auth/forgot-password` → OTP mail → `verify-reset-code` → `reset-password`. Écrans : employee-app et dashboard (`/forgot-password`).

## Invitations (admins et responsables)

`POST /auth/invitations` (ADMIN) → e-mail avec `DASHBOARD_URL/invitation#<jeton>` → `invitations/lookup` → `invitations/accept`, qui crée le `User`. Avant l'acceptation, aucun compte n'existe. Jeton haché en base, usage unique, 7 jours ; `:id/resend` le remplace, `DELETE :id` l'annule. Il ne sert jamais à changer le mot de passe d'un compte existant. Sans `DASHBOARD_URL` ou `MAIL_HOST`, l'e-mail ne part pas (`emailed: false`) et l'admin transmet le lien affiché.

## Retrait d'accès

`PATCH /auth/users/:id/access` (ADMIN, `{ enabled }`) : `User.enabled = false` coupe la session en cours, le renouvellement, la connexion et les alertes. Impossible pour soi-même ou pour un compte employé.

## Kiosk session ops

| Route | Auth |
|-------|------|
| `GET /auth/kiosk/config` | Kiosk Bearer |
| `POST /auth/kiosk/heartbeat` | Kiosk Bearer |
| `SSE /auth/kiosk/events` | Kiosk Bearer |

Voir aussi `face-and-kiosk.md`.
