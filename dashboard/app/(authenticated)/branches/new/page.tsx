import { redirect } from 'next/navigation'

/** Ancienne adresse : les branches et les lieux de pointage sont réunis dans « Sites ». */
export default function LegacyBranchesPage() {
  redirect('/locations/new')
}
