# TimeGate, application employé

Application Expo : arrivée du jour, heures, planning, congés, pointage par QR code, fin de pause et réclamations.

```bash
bun install
bun run start      # ou : bun run android
bun test
```

| Variable | Rôle |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Adresse de l'API, par exemple `http://192.168.1.10:4001/api/v1` |
| `EXPO_PUBLIC_TIMEGATE_MODULES` | Modules masqués à réactiver : `payroll,messages,shift_swaps` |

## Repères

- Écrans dans `app/`, composants dans `components/`, appels à l'API dans `lib/api.ts`.
- Utiliser `Text` et `TextInput` de `@/components/ui/Text`, jamais ceux de `react-native` : ils portent la police de la marque.
- Couleurs dans `constants/theme.ts`. Un fond bleu sous un texte blanc prend `Brand.primary`, dans les deux thèmes.
- Icônes, écran de démarrage et polices demandent une nouvelle compilation native.

Contexte : [`docs/ecosystem/projects/employee-app.md`](../docs/ecosystem/projects/employee-app.md).
