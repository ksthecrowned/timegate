import { createContext } from 'react'

/**
 * Popup ouverte autour du champ. Une popup native masque tout ce qui est hors d'elle :
 * les listes déroulantes doivent s'y afficher, et non dans `body`.
 */
export const DialogContainer = createContext<HTMLElement | null>(null)
