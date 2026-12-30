import { Module } from '@nestjs/common';
import { ManagerScopeModule } from '../manager/manager-scope.module';
import { TrustedDevicesController } from './trusted-devices.controller';
import { TrustedDevicesService } from './trusted-devices.service';
import { TrustedDeviceGuard } from './trusted-devices.guard';

@Module({
  imports: [ManagerScopeModule],
  controllers: [TrustedDevicesController],
  providers: [TrustedDevicesService, TrustedDeviceGuard],
  exports: [TrustedDevicesService, TrustedDeviceGuard],
})
export class TrustedDevicesModule {}
