import type { TimeGateLocation, TimeGateLocationType } from '@/lib/timegate/locations'

export const SITE_TYPES: Record<TimeGateLocationType, { label: string; hint: string }> = {
  BRANCH_SITE: {
    label: 'Site de l’entreprise',
    hint: 'Un siège, une agence, un dépôt. Vos employés et vos bornes y sont rattachés.',
  },
  CLIENT_SITE: {
    label: 'Site client',
    hint: 'Un lieu qui appartient à un client, où vous envoyez des équipes.',
  },
  TEMPORARY: {
    label: 'Site temporaire',
    hint: 'Un chantier ou un événement, à archiver une fois terminé.',
  },
}

/** Un site de l'entreprise a une fiche plus complète (ville, contact, siège). */
export function siteHref(site: Pick<TimeGateLocation, 'id' | 'type' | 'branchId'>): string {
  return site.type === 'BRANCH_SITE' && site.branchId ? `/branches/${site.branchId}` : `/locations/${site.id}`
}
