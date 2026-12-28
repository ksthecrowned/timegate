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

## Étape 3 : faite, planning en grille

- Une ligne par employé, une colonne par jour, en semaine ou en mois. Sur téléphone, une journée à la fois.
- Un employé qui n'a que son horaire habituel apparaît, y compris dans son application. Le planning, l'app et le pointage suivent la même règle : `api/src/attendance/day-schedule.util.ts`.
- Un clic sur une case change l'horaire pour un jour ou jusqu'à une date. Pour un jour déjà commencé ou passé, heures et retard sont recalculés.
- Limite : on ne peut pas mettre une seule personne en repos un jour donné. Il faut passer par un congé ; une exception d'horaire vaut pour tous ceux qui le suivent.

## Étape 4 : faite, assistant IA

- Nouveaux outils : heures d'une personne, solde de congés, demandes de congés, absences, contrats. Un nom se retrouve sans accent et dans n'importe quel ordre ; s'il y a plusieurs personnes, l'assistant demande laquelle.
- Congés : il prépare l'acceptation ou le refus, l'administrateur confirme d'un clic. La carte affichée vient de la base, pas du texte du modèle.
- Contrats et décisions de congé restent réservés aux administrateurs. Un responsable limité à certains sites n'a que ses employés.
- Les suggestions ne proposent que des questions auxquelles un outil répond.
- À faire : essai avec les vraies clés Cloudflare. Les tests utilisent un modèle simulé.

## Étape 5 : faite, confort

- Durées saisies et affichées en heures et minutes (`dashboard/components/ui/DurationInput.tsx`). La base garde des minutes. Les tolérances de retard restent en minutes.
- « Pour démarrer » : sept étapes sur l'accueil d'une nouvelle entreprise, cochées d'après ses données. La liste disparaît au premier pointage.
- Tableaux en cartes sur téléphone, dans toutes les listes. Le tri par colonne et les filtres de colonne restent sur ordinateur, la recherche marche partout.
- Calendrier des jours fériés : le mois n'est plus affiché deux fois.

## Idées pour plus tard

- Mettre une seule personne en repos un jour donné, depuis le planning.
- Réunir branches et lieux de pointage dans une seule liste.
- Donner à l'assistant d'autres décisions à préparer : réclamations, pointages à vérifier.
