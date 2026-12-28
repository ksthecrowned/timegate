import { http } from '@/lib/http'
import type { SystemConfig, TenantAttendanceSettings } from '@/lib/timegate/types'

export type PayrollRules = Pick<
  SystemConfig,
  | 'payrollMonthlyHours'
  | 'overtimeFirstHours'
  | 'overtimeFirstPercent'
  | 'overtimeNextPercent'
  | 'nightPercent'
  | 'restDayPercent'
  | 'holidayPercent'
  | 'nightStart'
  | 'nightEnd'
>

export type TenantAttendanceSettingsPayload = PayrollRules & {
  defaultShiftTypeId?: string | null
  timesheetRoundingMinutes?: number
  overtimeAlertThresholdMinutes?: number
  minMinutesBetweenShifts?: number
  defaultFaceEnabled?: boolean
  defaultNfcEnabled?: boolean
  defaultQrEnabled?: boolean
  notificationUnclosedReminderDelayMinutes?: number
  notificationReviewReminderMinAgeMinutes?: number
  allowOfflineSync?: boolean
  offlineSyncMaxAgeMinutes?: number
  faceLogPhotoRetentionDays?: number
  webhookEnabled?: boolean
  webhookUrl?: string | null
  webhookSecret?: string | null
  defaultBreakWindowStart?: string | null
  defaultBreakWindowEnd?: string | null
  allowCheckInAfterBreakStart?: boolean
  minConfidence?: number
  lateThreshold?: number
}

export type TenantSystemConfigPayload = Pick<
  SystemConfig,
  'minConfidence' | 'lateThreshold'
>

export function getTenantAttendanceSettings(): Promise<TenantAttendanceSettings> {
  return http.get<TenantAttendanceSettings>('/system-config/tenant')
}

export function updateTenantAttendanceSettings(
  payload: TenantAttendanceSettingsPayload,
): Promise<TenantAttendanceSettings> {
  return http.patch<TenantAttendanceSettings>('/system-config/tenant', payload)
}

export function getTenantSystemConfig(): Promise<SystemConfig> {
  return http.get<SystemConfig>('/system-config/tenant')
}

export function updateTenantSystemConfig(
  payload: TenantSystemConfigPayload,
): Promise<SystemConfig> {
  return http.patch<SystemConfig>('/system-config/tenant', payload)
}
