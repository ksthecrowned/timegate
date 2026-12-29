'use client'

import { DatePicker, type DatePickerProps } from '@/components/ui/DatePicker'
import { parseApiDate, toIsoDate } from '@/lib/date-utils'

type DateFieldProps = Omit<DatePickerProps, 'value' | 'onChange'> & {
  value?: string | null
  onChange?: (value: string) => void
  required?: boolean
}

export function DateField({ value, onChange, required, id, ...props }: DateFieldProps) {
  return (
    <div className="relative">
      <DatePicker
        {...props}
        id={id}
        value={parseApiDate(value) ?? null}
        onChange={(date) => onChange?.(date ? toIsoDate(date) : '')}
      />
      {required && (
        <input
          tabIndex={-1}
          required
          value={value ?? ''}
          onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
          aria-hidden
        />
      )}
    </div>
  )
}
