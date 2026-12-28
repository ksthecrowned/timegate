# Grille tarifaire

Prix de référence, en FCFA. Version relue le 28 décembre 2026 : les prix n'ont pas changé, le contenu a été ramené à ce que le logiciel fait vraiment. L'original remis au JIBC est dans `docs/archives/jibc-2026/`.

## L'essai

30 jours, tablette prêtée, installation et suivi compris. **25 000 FCFA** à la fin si le client est convaincu, **0 FCFA** sinon. Voir [le dépliant](../depliant-2026/textes.md).

## Les abonnements

| Offre | Par mois | Employés | Sites compris | Sites au maximum |
| --- | ---: | ---: | ---: | ---: |
| Essentiel | 15 000 | 20 | 1 | 1 |
| **Pro** | **50 000** | 100 | 1 | 4 |
| Entreprise | 220 000 | Plus de 100 | 3 | Selon le devis |

L'application employé est comprise partout.

## L'installation, payée une fois

| Offre | Tablette du client | Tablette compacte | Tablette renforcée |
| --- | ---: | ---: | ---: |
| Essentiel | 0, à installer soi-même | Non proposé | Non proposé |
| Pro | 50 000 | 110 000 | 200 000 |
| Entreprise | Non proposé | 260 000 | 350 000 |

Pour Pro et Entreprise, le prix comprend l'installation et la formation sur place, plus la tablette choisie (60 000 la compacte, 150 000 la renforcée).

Essentiel comprend une borne, sur la tablette Android du client. S'il n'en a pas, il peut acheter une tablette seule (voir « Services en plus »).

## Un site de plus

| Offre | Installation | Par mois |
| --- | ---: | ---: |
| Pro | 100 000 | 15 000 |
| Entreprise | 80 000 | 25 000 |

La tablette compacte est comprise. Tablette renforcée : 90 000 de plus par site.

## Ce que contient chaque offre

| | Essentiel | Pro | Entreprise |
| --- | :-: | :-: | :-: |
| Employés, contrats, congés, planning, jours fériés | Oui | Oui | Oui |
| Feuilles de temps, retards, absences | Oui | Oui | Oui |
| Application employé et notifications | Oui | Oui | Oui |
| Export du registre en PDF et CSV | Oui | Oui | Oui |
| Borne : visage, PIN, QR code, badge NFC | 1 borne | Jusqu'à 4 | Selon le devis |
| Assistant IA | Non | Oui | Oui |
| Plusieurs sites | Non | Oui | Oui |
| Aide par e-mail | Sous 48 h ouvrées | Sous 24 h ouvrées | Sous 24 h ouvrées |
| Aide par téléphone | Non | Non | Oui |

## Services en plus

| Service | Prix |
| --- | ---: |
| Demi-journée de formation, hors déplacement | 75 000 |
| Tablette compacte seule | 75 000 |
| Tablette renforcée seule | 165 000 |
| Reprise de données existantes | Sur devis, à partir de 200 000 |
| Lien avec un autre logiciel | Sur devis, à partir de 150 000 |

## Exemples

| Cas | Installation | Par mois | Première année |
| --- | ---: | ---: | ---: |
| 45 employés, 2 sites, tablettes compactes (Pro) | 110 000 + 100 000 = 210 000 | 65 000 | **990 000** |
| 30 employés, 1 site, sa propre tablette (Pro) | 50 000 | 50 000 | **650 000** |
| 250 employés, 5 sites, tablettes renforcées (Entreprise) | 350 000 + 2 × 170 000 = 690 000 | 270 000 | **3 930 000** |

Essentiel a changé : l'ancienne grille prévoyait un pointage saisi à la main, sans borne, mais cet écran n'existe pas.

Le premier et le troisième cas étaient surévalués dans l'ancienne grille : la tablette des sites ajoutés y était comptée deux fois.

## À ne pas promettre

Ces points figuraient dans l'ancienne grille et n'existent pas encore :

- application employé publiée sur iPhone ;
- connecteurs Sage, Odoo ou Saari ;
- plusieurs webhooks, événements au choix, renvoi manuel ;
- clés d'API par client, OAuth2, quota d'appels garanti ;
- plusieurs sociétés dans un même compte ;
- disponibilité garantie de 99,5 % ;
- export en temps réel vers un entrepôt de données.

Le module « Préparation de la paie » est construit mais masqué. Ne jamais le vendre comme une paie : il ne calcule ni cotisations, ni impôt, ni bulletin. À éprouver chez un client avant de le proposer.

## À décider

1. **Entreprise** : trois sites compris, mais le prix d'installation ne couvre qu'une tablette. Préciser qui paie les deux autres.
2. **Premiers clients** : frais d'installation maintenus ou offerts après l'essai ?
3. **Assistant IA** : l'ancienne grille annonçait 5 000 tokens par mois, le logiciel en accorde 500 000 par entreprise. Fixer la limite et le prix du dépassement après avoir mesuré l'usage réel.
