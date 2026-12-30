# Variables d'environnement

Ne pas committer de `.env` locaux. Templates : `*/.env.example`. Valeurs de production : [`domaine.md`](./domaine.md).

## api

| Var | Rôle |
|-----|------|
| `DATABASE_URL` | PostgreSQL (dev / preprod / prod) |
| `E2E_DATABASE_URL` | Postgres **local** pour UC — jamais AlwaysData |
| `TIMEGATE_E2E_DB` | Posé par `start:e2e` → `health.e2eDb=true` |
| `TIMEGATE_UC_ALLOW_ANY_API` | Contournement urgence (éviter) |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `EMPLOYEE_JWT_EXPIRES_IN` (30 j) | Auth |
| `PORT` | Défaut `4001` — bind `0.0.0.0` |
| `CORS_ORIGIN` | Ex. `http://localhost:3000,http://localhost:3002` (+ origins mobiles) |
| `FACE_ENGINE_PYTHON_BIN`, `FACE_ENGINE_SCRIPT_PATH`, `FACE_ENGINE_TIMEOUT_MS`, `FACE_VERIFY_THRESHOLD`, `FACE_MATCH_MARGIN` | Face |
| `R2_*` | Photos Cloudflare R2 |
| `MAIL_*` | OTP reset password, rapports et alertes. `MAIL_FROM` par défaut : `no-reply@timegatehr.app` |
| `DASHBOARD_URL` | Lien vers le dashboard dans le rapport hebdomadaire et les invitations ; sans elle, le rapport part sans lien et l'invitation n'est pas envoyée par e-mail |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | FCM |
| `DATABASE_POOL_MAX`, `DUPLICATE_ATTENDANCE_WINDOW_SECONDS`, `TIMEGATE_ALLOW_CHECKIN_AFTER_BREAK_START` | Ops |

## dashboard / console

| Var | Notes |
|-----|-------|
| `NEXT_PUBLIC_TIMEGATE_API_URL` | Ex. `http://localhost:4001/api/v1` |
| `AUTH_SECRET` | **Unique par app** — ne pas partager dashboard↔console |
| `AUTH_URL` | Optionnel |
| `NEXT_PUBLIC_SITE_URL` (dashboard) | Adresse publique, pour l'aperçu des liens partagés |
| Firebase web (dashboard) | Push navigateur si configuré |

## kiosk-app

| Var | Notes |
|-----|-------|
| `EXPO_PUBLIC_TIMEGATE_API_URL` | LAN IP sur device ; Android emu `10.0.2.2:4001` |

## employee-app

| Var | Notes |
|-----|-------|
| `EXPO_PUBLIC_API_URL` | **Nom différent** du kiosk |

## Render

Voir `render.yaml` (`rootDir: api`) — `PORT` fourni par la plateforme.
