# Audit — Chantiers inachevés (2026-09-25)

> Généré par Clixad — revue complète du monorepo TimeGate (code + specs + backlog + pilote).

---

## 1. Spécifications approuvées non implémentées

### 1.1 `2026-06-19-abc-quality-design` — Qualité & tests E2E

| Statut spec | Code |
|-------------|------|
| Approuvé | ❌ Pas implémenté |

**Scope manquant :**

| Lot | Ce qui est fait | Ce qui manque |
|-----|----------------|---------------|
| Lot A — Comptes utilisateurs | ✅ `change-password` dans `auth.controller.ts` | — |
| Lot B — Tests E2E Playwright | ❌ Rien | Aucun dossier `playwright/`, aucune spec Playwright |
| Lot C — Export PDF conformité + KPIs | ❌ Rien | Pas de génération PDF, pas de KPIs conformité |
| PWA employee-web | ❌ Supprimé du repo | Remplacé par `employee-app` Expo, mais la spec n'est pas markée implémentée |

### 1.2 `2026-08-06-timegate-jibc-finances-design`

| Statut spec | Code |
|-------------|------|
| Design verrouillé (v3) | ❌ Document business, pas une feature code |

**Nature :** Grille tarifaire JIBC 2026, budget prévisionnel, plan de financement, packs ENTERPRISE.
**Pas d'implémentation attendue** — document métier seulement.

---

## 2. Backlog technique (TODOS.md)

### 2.1 Pagination serveur — Dashboard (UI)

L'API renvoie déjà `meta` sur la plupart des listes, mais le dashboard pagine côté client (`DataTable`) au lieu de passer `page`/`limit`.

**Fait :** ✅ `/manager/inbox`

**Priorité haute :**

| Page | API meta OK ? | UI serveur branchée ? |
|------|---------------|-----------------------|
| `/employees` | ✅ | ❌ Client-side |
| `/attendance/events`, `/attendance/days` | ✅ | ❌ |
| `/timesheets` | ✅ | ❌ |
| `/anomalies` | ✅ | ❌ |
| `/leaves`, `/absences`, `/late-records` | ✅ | ❌ |
| `/audit-logs`, `/face-recognition-logs` | ✅ | ❌ |
| `/contracts` | ✅ | ❌ |
| `/manager/team` (si > ~50) | ✅ | ❌ |

**Priorité moyenne :**
`/shift-assignments`, `/payroll-runs`, `/client-missions`, `/kiosks`, `/locations`

**Priorité basse (référentiels courts) :**
`branches`, `departments`, `designations`, `leave-types`, `employment-types`, `pay-groups`, `compensation-grid`, `shift-types` — OK en limit:100

**Pattern cible :** passer `page`/`limit` à l'API, utiliser `ListPagination` (ou `DataTable` en mode serveur) avec `meta.total` / `meta.totalPages`.

### 2.2 Moteur facial — remplacer `face_recognition` / dlib

| État | Description |
|------|-------------|
| ❌ **Non migré** | `api/python/face_engine.py` utilise toujours `face_recognition==1.3.0` |
| ⚠️ Dépréciation | `face_recognition_models` importe `pkg_resources` (API setuptools dépréciée, retrait prévu ~nov 2025) |
| ⚠️ Pin temporaire | `setuptools>=65,<81` dans `api/python/requirements.txt` |

**Cible suggérée :** InsightFace ou équivalent maintenu.

**Impact :**
- `api/python/face_engine.py` (enroll + verify)
- `api/src/face/` (contrôleur, service)
- Endpoints : `POST /face/enroll`, `POST /face/verify`
- `POST /auth/kiosk/verify` (photo → verify)
- Embeddings stockés en base
- Seuil `FACE_VERIFY_THRESHOLD`
- Probable ré-enroll des employés si la dimension des vecteurs change

**Docs :** `docs/ecosystem/integrations/face-and-kiosk.md`, `api/.skills/face-engine.md`

---

## 3. Migration Fastify — smoke test incomplet

| Étape | Statut |
|-------|--------|
| ✅ Build | OK |
| ✅ Health check | OK |
| ✅ Swagger / docs | OK |
| ✅ 143 use-cases | OK (2026-09-07) |
| ❌ **Smoke optionnel** | Logo upload + face enroll + SSE kiosk sur device |

---

## 4. Pilote client — pas encore lancé

| Document | Statut |
|----------|--------|
| `docs/pilot/remise-client/01-perimetre.md` | ✅ Rédigé |
| `docs/pilot/remise-client/03-acces.md` | ❌ À remplir (URL, comptes) |
| `docs/pilot/remise-client/05-feuille-retour.md` | ❌ Vierge (pas de pilote en cours) |
| `docs/pilot/interne/00-avant-remise.md` | ❌ Checklist ⬜⬜⬜⬜⬜ (tout à faire) |
| `docs/pilot/interne/02-staging-checklist.md` | ❌ Checklist ⬜⬜⬜ (hébergement, déploiement, seed) |

**Décision en suspens :** Phase A web only d'abord, ou kiosk/app dès jour 1 ?
**Blocage :** Aucun environnement staging n'est documenté comme opérationnel.

---

## 5. Features existantes mais désactivées / masquées

### 5.1 Product Tour dashboard

Le module tour existe (`dashboard/lib/tour/`, `dashboard/components/tour/`) avec :
- Catalogs ADMIN et MANAGER (driver.js)
- `dashboard/components/tour/StartTourButton.tsx`

**Mais le bouton est commenté partout** (commit `5b38991`) :
- `Navbar.tsx` : `{/* <StartTourButton variant="navbar" /> */}`
- `page.tsx` (accueil) : `{/* <StartTourButton /> */}`

**Cause probable :** Tour jugé pas encore assez stable pour la prod.
**Action possible :** Réactiver, ou supprimer le code si abandonné.

### 5.2 Pages `salaries` legacy — supprimées

Le plan prévoyait (Task 9 du refactor paie) de passer les pages `/salaries` en lecture seule avec bandeau de dépréciation. Mais les pages ont été **carrément supprimées** :
- `dashboard/app/(authenticated)/salaries/` : inexistant
- Navigation remplacée par `Grille de rémunération` (`/compensation-grid`)

**Aucune action requise :** la migration est effective, les fichiers legacy ne gênent pas.

---

## 6. Spécifications entièrement implémentées (vérifié)

Pour référence — ces specs sont **complètes** et ne sont plus des chantiers :

| Spec | Statut réel |
|------|-------------|
| ✅ Compensation & Payroll Refactor | Modèles, services, contrôleurs, dashboard |
| ✅ Payroll Mass & Deferred Payments | PayGroup, mark-lines-paid, totaux dénormalisés, alertes |
| ✅ Salary Advances | API, migration, dashboard |
| ✅ Employee-app Catchup | API colleagues/timesheets/payroll/pending-hr + app screens |
| ✅ QR punch employee scans kiosk | `kiosk-qr-punch.service.ts`, app QR |
| ✅ Kiosk face scan UI | `OvalScrimOverlay`, `CaptureStage` |
| ✅ Anomalies & Audit | `anomalies/`, `audit/` |
| ✅ Client mission QR page | `client-missions/` |
| ✅ Locations & presence assignment | `locations/` |
| ✅ Offline hardening | Files d'attente kiosk + employee |
| ✅ Org capabilities & quotas | SaaS quotas, capabilities |
| ✅ Presence core invariants | PunchWindow, resolvers |
| ✅ Verification context | Util partagé |
| ✅ AI Copilot Manager | Tool registry, Cloudflare AI |
| ✅ Trusted devices | `trusted-devices/` |
| ✅ Employee-app migration (Expo) | App entière |

---

## 7. Synthèse — priorisation

| Priorité | Chantier | Effort | Blocage |
|----------|----------|--------|---------|
| **P0** | Migrer face engine hors `face_recognition` | 2–3 j | Dépréciation `pkg_resources` ~nov 2025 |
| **P1** | Pagination serveur dashboard (10+ écrans) | 3–5 j | Volume data client croissant |
| **P2** | Smoke Fastify (logo upload + face + SSE) | 0,5 j | Aucun blocage |
| **P2** | Réactiver / finaliser Product Tour | 0,5 j | Décision produit |
| **P2** | Pilote — checklist + env staging | 2–3 j | Décision commerciale |
| **P3** | ABC Quality — Playwright + PDF KPIs | 3–5 j | Aucun (priorité basse) |
| **—** | JIBC Finances (doc business) | N/A | Pas de code attendu |
| **—** | Pages salaries legacy (supprimées) | N/A | Déjà fait, pas d'action |