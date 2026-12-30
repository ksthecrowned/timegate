'use client'

import ReactSelect, { type Props as ReactSelectProps, type ClassNamesConfig } from 'react-select'

import { SelectSearch, type SelectSearchProps } from '@/components/ui/SelectSearch'

import { useContext, useId } from 'react'

import { DialogContainer } from '@/components/ui/dialog-container'

import { HintTooltip } from '@/components/ui/HintTooltip'

import type { SelectOption } from '@/components/ui/select-search-types'



export type { SelectOption } from '@/components/ui/select-search-types'

export { SelectSearch }

export type { SelectSearchProps }



/** Mêmes couleurs que SelectSearch, en clair comme en sombre. */
function multiSelectClassNames(error?: boolean): ClassNamesConfig<SelectOption, true> {
  const border = error ? 'border-red-400' : 'border-slate-200 dark:border-border-dark'
  const message = () => 'py-2 px-4 text-sm text-slate-500 dark:text-slate-400'
  return {
    control: ({ isFocused, isDisabled }) =>
      `min-h-[46px] rounded-lg border bg-surface px-3 py-1.5 text-sm dark:bg-surface-dark ${border} ${
        isFocused ? 'ring-2 ring-primary dark:ring-1 dark:ring-neutral-600' : ''
      } ${isDisabled ? 'opacity-50' : ''}`,
    valueContainer: () => 'gap-1.5',
    input: () => 'text-slate-800 dark:text-slate-200',
    placeholder: () => 'text-slate-500 dark:text-slate-400',
    multiValue: () =>
      'items-center rounded-full border border-primary/25 bg-primary/10 dark:border-primary/50 dark:bg-primary/25',
    multiValueLabel: () => 'py-0.5 pl-2.5 pr-1 text-xs font-semibold text-primary dark:text-blue-100',
    multiValueRemove: () =>
      'rounded-full px-1 text-primary hover:bg-primary hover:text-white dark:text-blue-100',
    indicatorsContainer: () => 'gap-1 self-center',
    clearIndicator: () => 'cursor-pointer text-slate-400 hover:text-primary dark:hover:text-slate-200',
    dropdownIndicator: () => 'cursor-pointer text-slate-500 dark:text-slate-400',
    menu: () =>
      'my-2 rounded-lg border text-sm border-slate-200 bg-surface-card shadow-lg dark:border-border-dark dark:bg-surface-card-dark',
    menuList: () => 'p-1',
    option: ({ isFocused }) =>
      `cursor-pointer rounded-lg px-4 py-2 text-slate-800 dark:text-slate-200 ${
        isFocused ? 'bg-slate-100 dark:bg-border-dark' : ''
      }`,
    loadingMessage: message,
    noOptionsMessage: message,
  }
}

interface MultiSelectProps extends Omit<ReactSelectProps<SelectOption, true>, 'isMulti' | 'options'> {

  options: SelectOption[]

  error?: boolean

  placeholder?: string

  isLoading?: boolean

}



export function MultiSelect({

  options,

  error,

  placeholder = 'Rechercher ou sélectionner...',

  isLoading,

  instanceId,

  ...props

}: MultiSelectProps) {

  const fallbackId = useId()
  const dialog = useContext(DialogContainer)

  return (

    <ReactSelect<SelectOption, true>

      instanceId={instanceId ?? fallbackId}

      isMulti

      options={options}

      placeholder={placeholder}

      isSearchable

      isClearable

      isLoading={isLoading}

      loadingMessage={() => 'Chargement...'}

      noOptionsMessage={() => 'Aucun résultat'}

      unstyled

      classNames={multiSelectClassNames(error)}

      styles={{ menuPortal: (base) => ({ ...base, zIndex: 9999 }) }}

      classNamePrefix="rs"

      menuPortalTarget={dialog ?? (typeof document !== 'undefined' ? document.body : undefined)}

      menuPosition="fixed"

      {...props}

    />

  )

}



/** @deprecated Utiliser SelectSearch */

export const SingleSelect = SelectSearch



// ─────────────────────────────────────────────────────────────────────────────



interface FormFieldProps {

  label: React.ReactNode

  required?: boolean

  error?: string

  hint?: string

  children: React.ReactNode

}



export function FormField({ label, required, error, hint, children }: FormFieldProps) {

  return (

    <div>

      <label className="mb-2 block text-sm font-medium dark:text-white">

        <span className="inline-flex items-center gap-1.5">

          {label}

          {required && <span className="text-rose-500">*</span>}

          {hint && !error ? <HintTooltip text={hint} /> : null}

        </span>

      </label>

      {children}

      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}

    </div>

  )

}



const inputClass =

  'py-3 px-4 block w-full border border-slate-200/80 rounded-lg text-sm bg-surface focus:border-primary focus:ring-primary disabled:opacity-50 disabled:pointer-events-none dark:bg-surface-dark dark:border-border-dark dark:text-slate-200 dark:placeholder-slate-500 dark:focus:ring-neutral-600'



interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {

  error?: boolean

}

export function Input({ error, className = '', ...props }: InputProps) {

  return (

    <input

      {...props}

      className={`${inputClass} ${error ? 'border-red-400 focus:border-red-400 focus:ring-red-400' : ''} ${className}`}

    />

  )

}



interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {

  error?: boolean

}

export function Select({ error, className = '', children, ...props }: SelectProps) {

  return (

    <select {...props} className={`${inputClass} ${error ? 'border-red-400' : ''} ${className}`}>

      {children}

    </select>

  )

}



interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {

  error?: boolean

}

export function Textarea({ error, className = '', ...props }: TextareaProps) {

  return (

    <textarea

      {...props}

      className={`${inputClass} resize-none ${error ? 'border-red-400' : ''} ${className}`}

    />

  )

}



export { DatePicker } from '@/components/ui/DatePicker'

export type { DatePickerProps } from '@/components/ui/DatePicker'

export { DateField } from '@/components/ui/DateField'

export { NumberInput } from '@/components/ui/NumberInput'

export type { NumberInputProps } from '@/components/ui/NumberInput'

export { Switcher, SwitcherField, SwitcherGroup, Checkbox } from '@/components/ui/Switcher'

export type {
  SwitcherProps,
  SwitcherFieldProps,
  SwitcherGroupProps,
  SwitcherGroupOption,
} from '@/components/ui/Switcher'

export { default as FileUpload } from '@/components/ui/FileUpload'

export type { FileUploadProps, FileUploadItem, UploadHandler } from '@/components/ui/FileUpload'
