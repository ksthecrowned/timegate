# Domaine timegatehr.app

Acheté chez Cloudflare le 28 décembre 2026. Au 30 décembre 2026, le site répond sur `https://www.timegatehr.app` et sur `https://timegate-one.vercel.app`. `api.` et `console.` ne répondent pas encore : l'API reste sur `https://timegate.onrender.com`.

## Adresses

| Adresse | Rôle | Hébergeur |
| --- | --- | --- |
| `www.timegatehr.app` | Site public et dashboard (adresse principale) | Vercel, projet dashboard |
| `timegatehr.app` | Redirige vers `www.timegatehr.app` | Vercel, projet dashboard |
| `api.timegatehr.app` | API, borne, app employé | Render, service `timegate-api` |
| `console.timegatehr.app` | Console plateforme, usage interne | Vercel, projet console |

`.app` n'accepte que le HTTPS. Vercel et Render créent les certificats eux-mêmes.

## Mise en service, dans l'ordre

1. [ ] Vercel : ajouter `timegatehr.app` et `www.timegatehr.app` au dashboard, `console.timegatehr.app` à la console.
2. [ ] Render : ajouter `api.timegatehr.app` au service.
3. [ ] Cloudflare, DNS : recopier les enregistrements affichés par Vercel et Render, en **DNS only** (nuage gris).
4. [ ] Vérifier que `https://api.timegatehr.app/health` répond.
5. [ ] Render : régler `CORS_ORIGIN`, `DASHBOARD_URL` et `MAIL_FROM` (valeurs plus bas).
6. [ ] Vercel : régler les variables du dashboard et de la console, puis redéployer.
7. [ ] Se connecter au dashboard et à la console sur les nouvelles adresses.
8. [ ] Passer la borne et l'app employé sur la nouvelle API, puis les reconstruire.

Garder l'adresse Render active : les apps déjà installées l'utilisent.

## Variables de production

| Où | Variable | Valeur |
| --- | --- | --- |
| Render | `CORS_ORIGIN` | `https://www.timegatehr.app,https://console.timegatehr.app,https://timegate-one.vercel.app` (ajouter aussi l'ancienne adresse de la console) |
| Render | `DASHBOARD_URL` | `https://www.timegatehr.app` (liens des invitations et du rapport hebdomadaire) |
| Render | `MAIL_FROM` | `"TimeGate" <no-reply@timegatehr.app>` |
| Vercel, dashboard | `NEXT_PUBLIC_SITE_URL` | `https://www.timegatehr.app` |
| Vercel, dashboard et console | `NEXT_PUBLIC_TIMEGATE_API_URL` | `https://api.timegatehr.app/api/v1` |
| Vercel, dashboard et console | `AUTH_URL` | Seulement si elle existe déjà : l'adresse de l'app concernée |
| Borne | `EXPO_PUBLIC_TIMEGATE_API_URL` | `https://api.timegatehr.app/api/v1` |
| App employé | `EXPO_PUBLIC_API_URL` | `https://api.timegatehr.app/api/v1` |

## E-mails

Avant d'envoyer depuis `no-reply@timegatehr.app` :

- [ ] Déclarer le domaine chez le service d'envoi (celui de `MAIL_HOST`) et ajouter ses enregistrements SPF et DKIM dans Cloudflare.
- [ ] Ajouter un enregistrement DMARC.
- [ ] S'envoyer un code de réinitialisation et vérifier qu'il n'arrive pas dans les indésirables.
