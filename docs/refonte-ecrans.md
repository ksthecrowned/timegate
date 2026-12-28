# Refonte des écrans

Objectif : moins d'écrans, et des écrans qui disent quoi faire. Le menu est passé de 34 entrées à 10.

## Étape 1 : faite

- Logo (celui du client, sinon TimeGate) et vrai titre de page sur mobile. Les pages ne débordent plus à 390 px.
- Registre de présence : arrivée, départ, heures et retard dans le tableau. Les heures ouvrent la feuille de temps.
- Heures et retards calculés sans clic (`api/src/timesheets/timesheet-auto-calc.service.ts`). Les boutons « Synchroniser » des absences et des retards ont disparu.
- Départ oublié : la durée estimée et la demande de validation résistent à un nouveau calcul.
- Un responsable limité à certains sites ne voit que les employés de ces sites dans le registre, les feuilles de temps, les congés, les absences, les retards, les passages, la liste des employés et la recherche. Avant, seules l'équipe, la boîte de réception et les anomalies respectaient cette limite.
- Anomalies, boîte de réception et journal d'audit : libellés français à la place des codes.
- Assistant IA : il connaît la date du jour et rédige sa réponse au lieu d'afficher un résumé fixe.

## Étape 2 : faite, fusion des écrans

| Menu | Réunit |
|---|---|
| Aujourd'hui (`/`) | Tableau de bord, Centre de contrôle, Équipe du jour |
| À traiter (`/manager/inbox`) | Boîte de réception, Anomalies (onglet « Historique » pour les décisions prises) |
| Présence | Journées (registre et feuilles de temps en un tableau), Pointages, Reconnaissances |
| Justificatifs | Absences, Retards. Seuls ceux à justifier s'affichent, une case montre le reste |
| Planning | Planning, Affectations, Horaires, Jours fériés |
| Congés | Calendrier, Demandes, Types |
| Employés | Employés, Contrats, Départements, Postes, Types de contrat |
| Sites et bornes | Branches, Lieux de pointage, Bornes |
| Accès | Utilisateurs, Téléphones employés, Journal d'audit |
| Réglages | Entreprise, Pointage, Alertes, Consommation IA, Abonnement |

- Le menu et les onglets viennent d'un seul fichier : `dashboard/lib/navigation.ts`. Ajouter un écran voisin, c'est ajouter une ligne dans `tabs`.
- Les adresses n'ont pas changé. Les quatre écrans supprimés redirigent : `/manager/team`, `/manager/control`, `/timesheets`, `/anomalies` (`dashboard/next.config.js`).
- Reste possible : réunir branches et lieux dans une seule liste, au lieu de deux onglets.

## Étape 3 : planning en grille

- Une ligne par employé, une colonne par jour, vue semaine ou mois, à la place des noms empilés dans un calendrier.
- `api/src/planning/planning.service.ts` ne lit que les affectations : un employé qui n'a qu'un horaire habituel n'apparaît pas. Appliquer le repli de `PunchWindowService.listScheduledWorkDateKeys`.

## Étape 4 : assistant IA

- Outils à ajouter : solde et demandes de congés, contrats qui se terminent, heures d'une personne sur une période, absences.
- Certains outils (heures sup, bilan des anomalies) interrogent toute l'entreprise : appliquer `ManagerScopeService.employeeFilter`.
- Suggestions (`dashboard/components/ai/CopilotSuggestions.tsx`) : ne garder que des questions auxquelles un outil répond.
- Ensuite : préparer une action, comme approuver un congé, que la personne confirme d'un clic. L'assistant n'agit jamais seul.
- Essai avec les vraies clés Cloudflare : les tests utilisent un modèle simulé.

## Étape 5 : confort

- Durées saisies en minutes (545, 660, 1440) : passer en heures et minutes dans la correction d'une feuille de temps et les réglages de pointage.
- Liste de démarrage pour un nouveau client : site, horaire, employés, borne, premier passage.
- Tableaux en cartes sur téléphone : aujourd'hui ils défilent sur le côté.
- Calendrier des jours fériés : le titre du mois est affiché deux fois.
