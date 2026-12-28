import type { TourStep } from '../types'

/** Shared home walkthrough — each spotlight explains the visible UI. */
export const dashboardTourSteps: TourStep[] = [
  {
    id: 'dash-header',
    type: 'spotlight',
    module: 'Accueil',
    element: '[data-tour="home-header"]',
    title: 'La journée en un écran',
    description:
      'Ici se trouve le titre de la page et les actions du jour : relancer le tour guidé ou actualiser les indicateurs. C’est la tête de pont de votre QG RH — tout ce qui suit descend de cette vue. Prenez l’habitude d’ouvrir TimeGate ici chaque matin.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'dash-today',
    type: 'spotlight',
    module: 'Accueil',
    element: '[data-tour="home-today"]',
    title: 'Le pouls de votre organisation',
    description:
      'Ce bandeau résume la journée : présents, absents, congés, retards, et ce qui attend une validation. Chaque tuile filtre la liste. À côté : ce qui attend votre décision, la présence par site et les bornes hors ligne. C’est votre point de départ pour savoir où concentrer votre attention.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'dash-kpis',
    type: 'spotlight',
    module: 'Accueil',
    element: '[data-tour="home-kpis"]',
    title: 'Les chiffres qui comptent',
    description:
      'Ces cartes KPI condensent la santé de votre organisation : heures faites sur heures prévues, absences et retards des 30 derniers jours. Un clic ouvre le module concerné. Elles vous donnent une lecture stratégique sans ouvrir dix menus.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'dash-analytics',
    type: 'spotlight',
    module: 'Accueil',
    element: '[data-tour="home-analytics"]',
    title: 'La tendance, pas seulement l’instant',
    description:
      'Les graphiques montrent l’évolution récente (présences, retards, planning vs réalisé). Lisez-les pour anticiper les pics d’absences ou les écarts de couverture. Si aucun graphique n’est encore disponible, cette étape est simplement ignorée.',
    side: 'top',
    align: 'start',
  },
]
