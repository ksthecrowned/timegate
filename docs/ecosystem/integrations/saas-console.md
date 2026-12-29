# Intégration — Console SaaS

## Rôle

La **console** (port 3002) pilote le multi-tenant : organisations (companies), plans, abonnements, clés d’activation, audit — comptes **`PLATFORM_ADMIN`** uniquement.

## Modules API

| Zone | Chemins |
|------|---------|
| Super-admin auth | `/auth/super-admin/organizations…`, admins, activation keys |
| SaaS | `src/saas/` — `organizations`, plans, platform-settings |
| Admin SaaS | `src/admin-saas/` — subscriptions, audit-logs, system-config, stats |

## Droits d'une entreprise

- `provisionCompany` (`src/auth/auth.service.ts`) prépare toute nouvelle entreprise : inscription et création en console.
- L'activation d'une clé recopie `maxLocations` et `capabilities` de l'offre sur l'abonnement. Une offre créée en console reçoit toutes les options ; ses limites sont ses nombres d'employés, de sites et de bornes.
- Parcours vérifié par `api/scripts/test/sections/uc23-new-clients.mjs`.

## Mapping noms

| UI / path | Modèle |
|-----------|--------|
| Organization | `Company` (`companyId`) |
| SUPER_ADMIN (docs anciennes) | rôle JWT `PLATFORM_ADMIN` |

## Auth console

1. Login NextAuth → tokens API
2. `GET /auth/me` — si rôle ≠ `PLATFORM_ADMIN` → refus UI
3. `AUTH_SECRET` **ne doit pas** être partagé avec dashboard

## Seed / local

Voir README racine et seeds API pour comptes plateforme / org de démo.
