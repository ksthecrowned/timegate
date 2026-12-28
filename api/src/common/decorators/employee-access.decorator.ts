import { SetMetadata } from '@nestjs/common';

export const EMPLOYEE_ACCESS_KEY = 'employeeAccess';

/**
 * Ouvre une route de gestion aux comptes EMPLOYEE (refusés par défaut dans `OperationalAccessGuard`).
 * Le service doit alors limiter lui-même les résultats à l'employé connecté.
 */
export const EmployeeAccess = () => SetMetadata(EMPLOYEE_ACCESS_KEY, true);
