import type { LeaveCountMode } from '@/lib/timegate/leave-count-mode'
import { http } from '@/lib/http'
import type { PaginatedResponse } from '@/lib/http/types'
import type { Employee, EmployeeCompensationSummary } from '@/lib/timegate/types'

export type EmployeeQuery = {
  page?: number
  limit?: number
  branchId?: string
  search?: string
  isActive?: boolean
}

export type EmployeePayload = {
  firstName: string
  lastName: string
  email?: string | null
  phone?: string | null
  whatsappPhone?: string
  birthDate?: string | null
  hireDate?: string | null
  gender?: string | null
  nationality?: string | null
  maritalStatus?: string | null
  addressLine1?: string | null
  addressLine2?: string | null
  cityId?: string | null
  countryId?: string | null
  province?: string | null
  postalCode?: string | null
  emergencyContactName?: string | null
  emergencyContactPhone?: string | null
  nationalIdNumber?: string | null
  passportNumber?: string | null
  branchId?: string
  defaultShiftId?: string
  departmentId?: string | null
  designationId?: string | null
  employmentTypeId?: string | null
  holidayListId?: string | null
  payGroupId?: string
  payDueDayOverride?: number | null
  isActive?: boolean
}

export function listEmployees(params?: EmployeeQuery): Promise<PaginatedResponse<Employee>> {
  return http.get<PaginatedResponse<Employee>>('/employees', { params })
}

export function getEmployee(id: string): Promise<Employee> {
  return http.get<Employee>(`/employees/${id}`)
}

/** Mappe un employé API vers les valeurs du formulaire (édition). */
export function employeeToFormValues(employee: Employee): EmployeePayload {
  return {
    firstName: employee.firstName,
    lastName: employee.lastName,
    email: employee.email ?? '',
    phone: employee.phone ?? '',
    hireDate: employee.hireDate ?? undefined,
    birthDate: employee.birthDate ?? undefined,
    gender: employee.gender ?? '',
    nationality: employee.nationality ?? '',
    maritalStatus: employee.maritalStatus ?? '',
    addressLine1: employee.addressLine1 ?? '',
    addressLine2: employee.addressLine2 ?? '',
    cityId: employee.cityId ?? '',
    countryId: employee.countryId ?? '',
    province: employee.province ?? '',
    postalCode: employee.postalCode ?? '',
    emergencyContactName: employee.emergencyContactName ?? '',
    emergencyContactPhone: employee.emergencyContactPhone ?? '',
    nationalIdNumber: employee.nationalIdNumber ?? '',
    passportNumber: employee.passportNumber ?? '',
    branchId: employee.branchId ?? '',
    defaultShiftId: employee.defaultShiftId ?? undefined,
    departmentId: employee.departmentId ?? '',
    designationId: employee.designationId ?? '',
    employmentTypeId: employee.employmentTypeId ?? '',
    holidayListId: employee.holidayListId ?? '',
    payGroupId: employee.payGroupId ?? '',
    payDueDayOverride: employee.payDueDayOverride ?? null,
    isActive: employee.isActive,
  }
}

export function createEmployee(body: EmployeePayload): Promise<Employee> {
  return http.post<Employee>('/employees', body)
}

export function updateEmployee(id: string, body: Partial<EmployeePayload>): Promise<Employee> {
  return http.patch<Employee>(`/employees/${id}`, body)
}

export function deleteEmployee(id: string): Promise<{ id: string; deleted: boolean }> {
  return http.delete<{ id: string; deleted: boolean }>(`/employees/${id}`)
}

export type BulkImportResult = {
  created: number
  failed: number
  employees: Array<{ row: number; id: string; firstName: string; lastName: string }>
  errors: Array<{ row: number; message: string }>
}

export function bulkCreateEmployees(employees: EmployeePayload[]): Promise<BulkImportResult> {
  return http.post<BulkImportResult>('/employees/bulk', { employees })
}

export type LeaveBalance = {
  leaveTypeId: string
  leaveTypeName: string
  countMode?: LeaveCountMode
  year: number
  allocated: number | null
  used: number
  remaining: number | null
  unlimited: boolean
}

export type EmployeeLeaveBalances = {
  employeeId: string
  year: number
  balances: LeaveBalance[]
}

export function getEmployeeLeaveBalances(id: string, year?: number): Promise<EmployeeLeaveBalances> {
  return http.get<EmployeeLeaveBalances>(`/employees/${id}/leave-balances`, {
    params: year ? { year } : undefined,
  })
}

/** Jours accordés à cet employé pour l'année : reprise d'un solde, ancienneté… */
export function setLeaveAllocation(
  id: string,
  body: { leaveTypeId: string; year: number; allocatedDays: number },
): Promise<unknown> {
  return http.post(`/employees/${id}/leave-allocations`, body)
}

export function getEmployeeCompensationSummary(
  id: string,
): Promise<EmployeeCompensationSummary> {
  return http.get<EmployeeCompensationSummary>(`/employees/${id}/compensation-summary`)
}
