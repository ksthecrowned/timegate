# Fonctionnalités de TimeGate

Liste de référence, vérifiée dans le code le 28 décembre 2026.

**États**

- **Disponible** : visible et utilisable.
- **Masqué** : construit, mais retiré des écrans pour garder un produit simple. Se réactive par variable d'environnement.
- **À confirmer** : construit et testé sur ordinateur, pas encore éprouvé en conditions réelles.

## La borne (`kiosk-app`)

| Fonction | État |
| --- | --- |
| Reconnaissance du visage | À confirmer sur la tablette du pilote |
| Clignement demandé, pour écarter les photos | À confirmer : une photo doit être refusée, imprimée puis sur téléphone |
| QR code affiché par la borne et scanné par l'employé | Disponible |
| Badge NFC : un badge inconnu affiche son numéro, à recopier sur la fiche | Disponible, désactivé par défaut |
| Code PIN : l'employé cherche son nom puis tape son code ; bloqué après plusieurs erreurs, côté serveur. Proposé dès qu'un employé a un code | Disponible |
| Arrivée, pause, reprise et départ selon l'horaire | Disponible |
| Hors ligne : visage et badge gardés (1 000 passages), puis envoyés seuls au retour du réseau (12 h par défaut) | À confirmer sur site |
| Écran toujours allumé, présence signalée toutes les 90 secondes | À confirmer sur site |
| Méthodes réglables borne par borne | Disponible |
| Alerte quand la borne ne répond plus | Disponible |

Le PIN et le QR code ont besoin du réseau.

## Le tableau de bord (`dashboard`)

Administrateur (A) et responsable (R). Un compte employé n'y entre pas : il utilise l'application.

Le menu compte 10 entrées (9 pour un responsable). Les écrans voisins sont en onglets en haut de page : `dashboard/lib/navigation.ts`.

| Fonction | Accès | État |
| --- | --- | --- |
| Aujourd'hui : présence de chacun, présence par site, ce qui attend une décision, tendances sur 30 jours | A, R | Disponible |
| Liste « Pour démarrer » d'une nouvelle entreprise, jusqu'au premier pointage | A | Disponible |
| À traiter : congés, réclamations, pointages et journées à vérifier, avec l'historique des décisions | A, R | Disponible |
| Calendrier des congés | A, R | Disponible |
| Assistant IA : il répond, et prépare une décision de congé à confirmer | A, R | À confirmer avec les vraies clés Cloudflare |
| Présence : arrivée, départ, pause, heures, retard, heures sup. Export CSV et PDF | A, R | Disponible |
| Export CSV de chaque tableau, tel qu'il est affiché | A, R | Disponible |
| Événements de pointage | A, R | Disponible |
| Feuille de temps d'une journée, avec correction à la main | A, R | Disponible |
| Retards et absences, avec justificatif | A, R | Disponible |
| Horaires types, nuit comprise | A | Disponible |
| Planning en grille, semaine ou mois : horaire de chacun, congés, fériés, nombre de personnes prévues. Un clic change l'horaire d'un jour ou d'une période | A, R | Disponible |
| Affectations | A, R | Disponible |
| Jours fériés | A | Disponible |
| Accepter ou refuser une demande de congé, depuis « À traiter », sa fiche ou par l'Assistant IA. Un responsable décide pour ses sites. Sans réponse une fois la période passée, la demande devient « Expirée » et sort des demandes en attente ; elle peut encore être régularisée | A, R | Disponible |
| Types de congé, et soldes ajustables sur la fiche de l'employé. Chaque type se décompte en jours travaillés (par défaut) ou en jours calendaires ; l'effet sur les soldes s'affiche avant de changer | A | Disponible |
| Employés, import CSV avec les noms des sites et des postes | A (R en lecture) | Disponible |
| Contrats, alertes d'échéance | A | Disponible |
| Sites (entreprise, client, temporaires), bornes | A (R en lecture) | Disponible |
| Départements, postes, types de contrat | A | Disponible |
| Journal des reconnaissances | A | Disponible |
| Règles de pointage et d'alertes | A | Disponible |
| Inviter un administrateur ou un responsable par e-mail ou par lien : la personne choisit son mot de passe, le lien vaut 7 jours et peut être renvoyé ou annulé | A | Disponible |
| Retirer ou rétablir l'accès d'un administrateur ou d'un responsable, avec déconnexion immédiate | A | Disponible |
| Utilisateurs, journal d'audit, abonnement | A | Disponible |
| Téléphones employés à approuver, bloquer ou réautoriser, avec une alerte à chaque nouveau téléphone et une réponse à l'employé. La demande montre le modèle, le site et le téléphone déjà autorisé. Un responsable décide pour ses sites | A, R | Disponible |
| Webhooks signés | A | Disponible |

## L'application employé (`employee-app`)

| Fonction | État |
| --- | --- |
| Accueil : arrivée du jour, semaine, congés, lendemain | Disponible |
| Heures, planning, historique, contrats | Disponible |
| Congés : soldes, demande, justificatif | Disponible |
| Pointage par QR code (téléphone approuvé) | Disponible |
| Fin de pause, avec contrôle de position | Disponible |
| Réclamation en cas d'oubli | Disponible |
| Notifications, mode sombre | Disponible |

## Le site public (`dashboard`, page d'accueil)

L'adresse du site ouvre la page de présentation pour un visiteur, et le tableau de bord pour une personne connectée. Contenu : `dashboard/app/bienvenue/page.tsx`. Elle présente le produit et les tarifs de `metier/grille-tarifaire.md` : si un prix change, modifier les deux. L'offre de lancement est un bandeau à part, à retirer avec `LAUNCH_OFFER = false`.

## La console (`console`), réservée à TimeGate

Entreprises et suspension, offres et quotas, clés d'activation, essai et période de grâce, pays et villes (consultation), audit de la plateforme, paramètres.

- Une entreprise créée ici reçoit un site « Siège », un horaire et l'essai gratuit, comme après une inscription. Il reste à créer son administrateur.
- Une clé activée donne à l'entreprise les limites et les options de l'offre choisie. Une clé pas encore utilisée peut être révoquée.
- Une suspension coupe le tableau de bord et l'application employé. Les bornes continuent d'enregistrer les pointages, de même après la fin d'un abonnement.

## Offres et essai

| Offre | Employés | Bornes | Sites | Assistant IA |
| --- | --- | --- | --- | --- |
| Essai, 30 jours | 20 | 1 | 1 | Oui |
| Essentiel | 20 | 1 | 1 | Non |
| Pro | 100 | 4 | 4 | Oui |
| Entreprise | 2 000 | 100 | 100 | Oui |

Prix : [`metier/grille-tarifaire.md`](metier/grille-tarifaire.md). Une entreprise peut recevoir une limite différente depuis la console, par exemple pour un pilote de plus de 20 employés.

## Modules masqués

| Module | Contenu | Clé |
| --- | --- | --- |
| Préparation de la paie | Salaire acquis, primes, retenues, avances, heures sup majorées, export Excel pour le comptable. **Ni cotisations, ni impôt, ni bulletin** | `payroll` |
| Missions client | QR code propre à un site client, avec dates de début et de fin. Une mission ouverte compte comme une borne ; clôturée, elle libère sa place | `client_missions` |
| Échanges de poste | Demande, accord du collègue, approbation du responsable, mise à jour du planning. Chacun est prévenu. Limite : un collègue en repos ne peut remplacer qu’une personne sans horaire habituel | `shift_swaps` |
| Messagerie | Échanges entre l'employé et les RH | `messages` |
| Statistiques d'usage | Connexions, pointages QR et demandes de congé depuis l'application. Utile à TimeGate, pas au client | `usage_stats` |

Réactivation : `NEXT_PUBLIC_TIMEGATE_MODULES` (dashboard), `EXPO_PUBLIC_TIMEGATE_MODULES` (app employé), `TIMEGATE_MODULES` (assistant IA). Voir [`env-vars.md`](ecosystem/reference/env-vars.md).

## L'assistant IA

Il sait répondre sur : l'équipe à une date, les heures d'une personne, les retards et les absences, les congés et les soldes, les validations en attente, les heures supplémentaires, le prévu et le réalisé, l'état des bornes, les contrats qui se terminent (administrateur). Il connaît la date du jour et respecte les sites d'un responsable. Il ne modifie rien : pour un congé, il prépare la décision et l'administrateur la confirme d'un clic.

## Sécurité et données

- Un compte employé n'accède qu'à ses propres données (test UC-21).
- Les entreprises sont séparées ; l'appartenance est lue côté serveur.
- Un responsable limité à ses sites n'ouvre et ne modifie que les fiches de ses employés, même par une adresse directe : présence, heures, absences, retards, congés, contrats, rémunération, code PIN et badge. Les chiffres de l'accueil et le prévu et réalisé suivent la même limite, comme la messagerie et les missions client si elles sont activées.
- Connexion par e-mail et mot de passe. Après 10 erreurs, 15 minutes d'attente (test UC-22).
- Les photos prises à la borne sont effacées après 30 jours, durée réglable. La photo d'inscription est conservée avec la fiche ; l'administrateur peut supprimer le visage à tout moment, et tout part avec la fiche si l'employé est supprimé.
- Enregistrement d'un visage : une seule personne sur la photo, alerte si elle ressemble à un autre employé, refus si une photo ajoutée n'est pas la même personne.
- Reconnaissance : seuil 0,92 et refus si deux employés se ressemblent trop.

## Règles de calcul

- Fuseau : le site de l'employé, sinon l'entreprise. Un site sans fuseau suit celui de l'entreprise. Horaires, retards, absences, registre et alertes en dépendent.
- Retard : dans la tolérance, l'arrivée compte à l'heure ; au-delà, tout le retard est compté (8 h 25 pour 8 h fait 25 min). Tolérance de 15 min par défaut, réglable pour l'entreprise et pour chaque horaire.
- Réclamation : à l'approbation, le responsable saisit l'heure réelle ; heures, retard et registre sont recalculés. « Pause non prise » supprime la déduction de la pause. L'ancienne heure reste dans le journal d'audit.
- Heures et retards se calculent seuls : dans les cinq minutes après un passage, puis à la fin de la journée. « Recalculer » sert surtout après un changement d'horaire ou de réglage.
- « Recalculer » ne défait pas une décision : un retard justifié reste à 0, une journée corrigée à la main reste telle quelle, sauf si une réclamation est approuvée après.
- Heures sup (préparation de la paie) : comptées par jour au-delà de l'horaire, puis réparties en deux paliers du lundi au dimanche. Nuit, repos et fériés ont leur propre taux. Sans taux réglé, l'heure est payée au taux normal et l'écran le signale. Les heures d'un jour de repos ou férié s'ajoutent au salaire du mois.
- Vérification : `bun run test:business` dans `api/`, sur une base de test.

- Préparation de la paie : un congé sans solde n’est pas payé ; un employé parti en cours de mois est payé pour ses jours enregistrés ; une avance que le salaire ne couvre pas est reportée en entier ; un total négatif empêche de verrouiller.
- Une borne qui a déjà servi ne se supprime pas, elle se désactive : ses pointages sont conservés.

## Limites connues

- Le moteur de visage repose sur `face_recognition`, peu maintenu. Son remplacement demandera sans doute de réenregistrer les visages.
- Un tableau charge 3 000 lignes au plus. L'export du registre, lui, est complet. À revoir pour un client de plus de 100 employés.
- Une vidéo du visage pourrait tromper le clignement.
- Il n'y a pas d'écran pour saisir un pointage à la main : l'employé signale un oubli et le responsable saisit l'heure en l'approuvant.
- Un employé envoyé ponctuellement sur un lieu d'un autre fuseau reste compté à l'heure de son site habituel.
- Webhooks : une seule adresse par entreprise, un seul événement (`notification.emitted`).
