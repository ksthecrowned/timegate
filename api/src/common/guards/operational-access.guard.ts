import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PLATFORM_ADMIN } from '../constants/platform-admin';
import { EMPLOYEE_ACCESS_KEY } from '../decorators/employee-access.decorator';

/**
 * Routes de gestion d'une entreprise (employés, présence, congés…).
 * Refuse l'admin plateforme, et les comptes employés sauf `@EmployeeAccess()` :
 * l'app employé passe par `/employee/*`.
 */
@Injectable()
export class OperationalAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest();
    if (user?.kind === 'admin' || user?.role === PLATFORM_ADMIN) {
      throw new ForbiddenException('Un administrateur de la plateforme n’a pas accès aux données d’une organisation');
    }
    if (user?.role === 'EMPLOYEE') {
      const allowed = this.reflector.getAllAndOverride<boolean>(EMPLOYEE_ACCESS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (!allowed) throw new ForbiddenException('Accès réservé aux responsables');
    }
    return true;
  }
}
