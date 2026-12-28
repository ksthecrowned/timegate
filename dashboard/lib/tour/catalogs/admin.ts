import type { TourStep } from '../types'
import { dashboardTourSteps } from './dashboard'

export const adminTourSteps: TourStep[] = [
  {
    id: 'welcome',
    type: 'celebrate',
    module: 'Intro',
    title: 'Bienvenue — votre QG RH est prêt',
    description:
      'TimeGate centralise pointage, congés, planning et validation au même endroit. Cette visite vous montre où agir en premier pour passer de « compte créé » à « organisation opérationnelle ». Comptez quelques minutes — chaque étape explique l’écran sous vos yeux.',
  },
  ...dashboardTourSteps,
  {
    id: 'org-nav',
    type: 'navigate',
    module: 'Organisation',
    path: '/organization',
    element: '[data-tour="org-form"]',
    title: 'L’identité de votre entreprise',
    description:
      'Ce formulaire porte le nom, le logo, le fuseau horaire et les coordonnées de l’organisation. Ces informations apparaissent dans le dashboard, les exports et l’expérience employés. Prenez trente secondes pour vérifier que tout est exact — c’est la carte de visite TimeGate de votre marque.',
    side: 'left',
    align: 'start',
  },
  {
    id: 'org-save',
    type: 'requireSave',
    module: 'Organisation',
    path: '/organization',
    element: '[data-tour="org-form"]',
    required: true,
    title: 'Enregistrez pour ancrer votre marque',
    description:
      'Cliquez sur le bouton d’enregistrement du formulaire pour valider la fiche organisation. Tant que la sauvegarde n’est pas réussie, la visite attend ici — c’est volontaire : une org bien configurée évite les malentendus plus tard. Besoin de reporter ? Utilisez « Plus tard ».',
    side: 'left',
    align: 'start',
  },
  {
    id: 'employees-nav',
    type: 'navigate',
    module: 'Employés',
    path: '/employees',
    element: '[data-tour="employees-list"]',
    title: 'Votre équipe, centralisée',
    description:
      'La liste des employés est le cœur RH : identité, site, poste, statut. Filtrez, cherchez et ouvrez une fiche en un clic. C’est ici que vous construisez l’annuaire vivant de TimeGate — sans tableur parallèle.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'employees-new',
    type: 'awaitAction',
    module: 'Employés',
    path: '/employees',
    element: '[data-tour-action="employees-new"]',
    actionSelector: '[data-tour-action="employees-new"]',
    title: 'Ajoutez votre premier talent',
    description:
      'Le bouton « Ajouter un employé » ouvre le formulaire de création. Cliquez dessus pour voir le parcours d’onboarding d’un collaborateur (vous pourrez enregistrer plus tard). TimeGate lie ensuite pointage, congés et planning à cette fiche.',
    side: 'left',
    align: 'start',
  },
  {
    id: 'branches-nav',
    type: 'navigate',
    module: 'Sites',
    path: '/locations',
    element: '[data-tour="locations-list"]',
    title: 'Multi-sites sans friction',
    description:
      'Tous vos sites sont ici : ceux de l’entreprise, ceux de vos clients et les chantiers temporaires. Chaque borne et chaque employé dépend d’un site.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'locations-new',
    type: 'awaitAction',
    module: 'Sites',
    path: '/locations',
    element: '[data-tour-action="locations-new"]',
    actionSelector: '[data-tour-action="locations-new"]',
    title: 'Posez le décor',
    description:
      'Cliquez sur « Ajouter un site » pour ouvrir le formulaire (ville, fuseau, etc.). Vous n’êtes pas obligé de sauvegarder pendant la visite — l’essentiel est de savoir où naissent vos sites.',
    side: 'left',
    align: 'start',
  },
  {
    id: 'kiosks-nav',
    type: 'navigate',
    module: 'Bornes',
    path: '/kiosks',
    element: '[data-tour="kiosks-list"]',
    title: 'Le pointage, là où ça compte',
    description:
      'Les bornes sont les tablettes placées à l’entrée de vos sites. Depuis cette liste vous suivez leur état en ligne ou hors ligne et vous provisionnez de nouveaux appareils. C’est le pont entre le cloud TimeGate et la porte d’entrée.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'events-nav',
    type: 'navigate',
    module: 'Pointage',
    path: '/attendance/events',
    element: '[data-tour="attendance-events"]',
    title: 'Chaque passage, tracé',
    description:
      'Les événements de pointage listent entrées, sorties et anomalies à revoir. Filtrez par date ou statut pour auditer une journée. C’est la matière première des timesheets et des validations manager.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'inbox-nav',
    type: 'navigate',
    module: 'À traiter',
    path: '/manager/inbox',
    element: '[data-tour="manager-inbox"]',
    title: 'Zéro dossier qui traîne',
    description:
      '« À traiter » rassemble congés, réclamations et pointages à vérifier. Une liste vide en fin de journée, c’est une organisation sous contrôle.',
    side: 'bottom',
    align: 'start',
  },
  {
    id: 'done',
    type: 'celebrate',
    module: 'Fin',
    title: 'Vous êtes opérationnel',
    description:
      'Vous savez lire l’accueil, soigner la fiche org, ouvrir employés, sites, bornes, pointage et validations. Relancez « Visite guidée » quand vous voulez — et passez à l’action réelle : invitez votre équipe et branchez la première borne.',
  },
]
