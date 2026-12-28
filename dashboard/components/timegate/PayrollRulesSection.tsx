'use client'

import { SettingsFormSection } from '@/components/organization/SettingsFormSection'
import { FormField, Input } from '@/components/ui/FormField'
import type { PayrollRules } from '@/lib/timegate/tenant-settings'

type NumberKey = Exclude<keyof PayrollRules, 'nightStart' | 'nightEnd'>

/** Majorations de la préparation de la paie. Un champ vide n'est pas un zéro : il reste signalé. */
export default function PayrollRulesSection({
  value,
  onChange,
}: {
  value: PayrollRules
  onChange: (next: PayrollRules) => void
}) {
  const number = (key: NumberKey, max: number, placeholder = 'Non réglé') => (
    <Input
      type="number"
      min={0}
      max={max}
      step="any"
      placeholder={placeholder}
      value={value[key] ?? ''}
      onChange={(e) =>
        onChange({ ...value, [key]: e.target.value === '' ? null : Number(e.target.value) })
      }
    />
  )

  return (
    <div id="paie" className="scroll-mt-24 lg:col-span-2">
      <SettingsFormSection
        title="Préparation de la paie"
        hint="Les taux viennent du code du travail et de votre convention collective : demandez-les à votre comptable. Un taux laissé vide est signalé, et les heures sont payées au taux normal."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField
            label="Heures par mois"
            hint="Salaire du contrat ÷ ces heures = taux horaire. 173,33 pour 40 h par semaine."
          >
            {number('payrollMonthlyHours', 400, '173.33')}
          </FormField>
          <FormField
            label="1er palier (heures par semaine)"
            hint="Ex. 5 : les 5 premières heures sup de la semaine ont leur propre taux. Vide = un seul taux."
          >
            {number('overtimeFirstHours', 80, 'Aucun')}
          </FormField>
          <FormField label="Majoration du 1er palier (%)">
            {number('overtimeFirstPercent', 500)}
          </FormField>
          <FormField label="Heures sup au-delà (%)">{number('overtimeNextPercent', 500)}</FormField>
          <FormField label="Jour de repos travaillé (%)" hint="Heures payées en plus du salaire du mois.">
            {number('restDayPercent', 500)}
          </FormField>
          <FormField label="Jour férié travaillé (%)" hint="Heures payées en plus du salaire du mois.">
            {number('holidayPercent', 500)}
          </FormField>
          <FormField label="Heures de nuit (%)" hint="S’ajoute aux autres majorations.">
            {number('nightPercent', 500)}
          </FormField>
          <div>
            <FormField label="Début de la nuit" hint="Après un changement, recalculez les feuilles de temps du mois.">
              <Input
                type="time"
                required
                value={value.nightStart ?? '22:00'}
                onChange={(e) => onChange({ ...value, nightStart: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Fin de la nuit">
            <Input
              type="time"
              required
              value={value.nightEnd ?? '05:00'}
              onChange={(e) => onChange({ ...value, nightEnd: e.target.value })}
            />
          </FormField>
        </div>
      </SettingsFormSection>
    </div>
  )
}
