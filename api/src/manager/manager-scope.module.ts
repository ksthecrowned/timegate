import { Global, Module } from '@nestjs/common';
import { SaasModule } from '../saas/saas.module';
import { ManagerScopeService } from './manager-scope.service';

/** Global : chaque liste (présence, congés, employés…) doit pouvoir se limiter aux sites du responsable. */
@Global()
@Module({
  imports: [SaasModule],
  providers: [ManagerScopeService],
  exports: [ManagerScopeService],
})
export class ManagerScopeModule {}
