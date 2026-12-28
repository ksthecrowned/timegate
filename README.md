# TimeGate

Pointage par reconnaissance du visage, suivi des heures et des congés, pour les entreprises. Conçu à Brazzaville.

Un employé se présente devant une tablette, cligne des yeux, et son arrivée est notée. Le responsable voit qui est là. L'employé retrouve ses heures sur son téléphone.

- **Voir le produit :** [présentation complète (PDF)](docs/presentation/TimeGate-presentation.pdf)
- **Savoir ce qui existe :** [liste des fonctionnalités](docs/fonctionnalites.md)
- **Tous les documents :** [`docs/README.md`](docs/README.md)
- **Agents et contexte technique :** [`docs/ecosystem/INDEX.md`](docs/ecosystem/INDEX.md)

## Les cinq projets

| Dossier | Rôle | Technologie | Port |
| --- | --- | --- | --- |
| `api/` | API métier et moteur de visage | NestJS, Prisma, PostgreSQL, Python | 4001 (`/api/v1`) |
| `dashboard/` | Tableau de bord de l'entreprise | Next.js | 3000 |
| `console/` | Console de la plateforme, réservée à TimeGate | Next.js | 3002 |
| `kiosk-app/` | La borne, sur tablette | Expo, React Native | Metro |
| `employee-app/` | L'application des employés | Expo, React Native | Metro |

## Démarrer en local

Il faut [Bun](https://bun.sh), PostgreSQL et Python 3.

```bash
# API
cd api
cp .env.example .env          # DATABASE_URL, JWT_SECRET, CORS_ORIGIN…
bun install
bunx prisma migrate deploy
bun run prisma:seed           # entreprise de démonstration SOTR
bun run start:dev

# Tableau de bord, dans un autre terminal
cd dashboard
cp .env.example .env.local
bun install
bun run dev

# Borne ou application employé, avec l'adresse de l'API sur le réseau local
cd kiosk-app                  # ou employee-app
bun install
bun run start
```

Sur un appareil réel, l'adresse de l'API est l'IP de l'ordinateur : `EXPO_PUBLIC_TIMEGATE_API_URL` pour la borne, `EXPO_PUBLIC_API_URL` pour l'application employé. Toutes les variables sont dans [`env-vars.md`](docs/ecosystem/reference/env-vars.md).

## Vérifier

```bash
cd api && bun test src                 # tests unitaires
cd api && bun run test:use-cases:e2e   # parcours complets, sur une base dédiée
cd kiosk-app && bun test
cd employee-app && bun test
```

## Marque

Logo, couleurs et police sont dans [`docs/marque/`](docs/marque/). Nuit `#0b1f4b`, Azur `#1273eb`, Ciel `#cfe4ff`, Corail `#ff5a3c` (réservé aux retards et aux alertes). Police : Red Hat Display.
