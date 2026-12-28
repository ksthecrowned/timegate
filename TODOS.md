# API — Fastify migration

- [x] Validate: build + health + docs + use-cases  
  Spec: `docs/archives/superpowers/specs/2026-09-07-api-fastify-migration-design.md`  
  Result: `143` use-cases OK (2026-09-07); health/docs 200
- [ ] Optional smoke: logo upload + face enroll + SSE kiosk on device

# Dette technique

## Listes dashboard — pagination serveur (UI)

Les listes enchaînent les pages de l’API jusqu’à 3 000 lignes (`dashboard/lib/fetch-all-pages.ts`), puis paginent côté client. Suffisant pour les pilotes ; à passer en pagination serveur au-delà de 100 employés.

**Fait :** `/manager/inbox` (approbations + messages) — pagination serveur branchée.

**Priorité haute (croissance / volume) :**

- [ ] `/employees`
- [ ] `/attendance/events`, `/attendance/days`
- [ ] `/timesheets`
- [ ] `/anomalies`
- [ ] `/leaves`, `/absences`, `/late-records`
- [ ] `/audit-logs`, `/face-recognition-logs`
- [ ] `/contracts`
- [ ] `/manager/team` (si la liste membres dépasse ~50)

**Priorité moyenne :**

- [ ] `/shift-assignments`, `/payroll-runs`, `/client-missions`, `/kiosks`, `/locations`

**Basse (référentiels courts) :** branches, departments, designations, leave-types, employment-types, pay-groups, compensation-grid, shift-types — OK en `limit:100` tant que le volume reste faible.

Pattern cible : passer `page`/`limit` à l’API, utiliser `ListPagination` (ou `DataTable` en mode serveur) avec `meta.total` / `meta.totalPages`.

## Face engine — remplacer `face_recognition` / dlib

- [ ] Migrer le moteur facial vers une lib plus récente et maintenue (ex. InsightFace / équivalent)

**Pourquoi :** `face_recognition` + `face_recognition_models` sont peu maintenus. `face_recognition_models` importe encore `pkg_resources` (API Setuptools dépréciée, retrait prévu ~nov 2025). Pin actuel `setuptools>=65,<81` dans `api/python/requirements.txt` — mitigation temporaire, pas une solution.

**Impact :** enroll dashboard, verify kiosk, worker Python (`api/python/face_engine.py`), embeddings stockés, seuil `FACE_VERIFY_THRESHOLD`. Probable ré-enroll des employés si la dimension / l’espace des vecteurs change.

**Docs :** `docs/ecosystem/integrations/face-and-kiosk.md` · `api/.skills/face-engine.md`

# Restes de l’audit de septembre

- [ ] Environnement de démonstration stable, puis remplir `docs/pilot/remise-client/03-acces.md`
- [ ] Visite guidée du dashboard : bouton désactivé (`StartTourButton`). La réactiver ou supprimer le code
- [x] Aligner les offres de la console sur `docs/metier/grille-tarifaire.md` (migration `20261228060000_align_offers_and_trial`)
- [x] Offre Essentiel : une borne comprise, sur la tablette du client
- [ ] Page de confidentialité : raison sociale, adresse, région d’hébergement
- [ ] Essai sur la vraie tablette, avec `docs/pilot/interne/essai-tablette/TimeGate-essai-tablette.pdf`
- [ ] Import CSV des employés : proposer aussi l’horaire de travail
- [x] Statistiques d’usage masquées (module `usage_stats`)
- [x] Fuseau horaire propre à chaque site, heure saisie à l’approbation d’une réclamation, tolérance de 15 min (migration `20261228120000_site_timezone_and_late_tolerance`)
- [x] Préparation de la paie : majorations réglables, export Excel pour le comptable, décisions conservées au recalcul (migration `20261228150000_payroll_overtime_rules`)
- [ ] Paie complète (cotisations, impôt, bulletin) : seulement si deux ou trois clients sont prêts à la payer, avec un comptable partenaire

# Refonte des écrans (décembre 2026)

Plan complet, étape par étape : `docs/refonte-ecrans.md`.

- [x] Étape 1 : logo et titres sur mobile, registre avec arrivée, départ, heures et retard, calcul automatique, libellés français, date du jour pour l'assistant
- [x] Étape 2 : fusion des écrans (menu de 34 à 10 entrées, écrans voisins en onglets)
- [x] Étape 3 : planning en grille
- [x] Étape 4 : assistant IA, outils manquants et décision de congé à confirmer (reste l'essai avec les vraies clés Cloudflare)
- [x] Étape 5 : confort (durées en heures, liste de démarrage, tableaux en cartes sur téléphone)
