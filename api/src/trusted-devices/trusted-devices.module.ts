import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { TrustedDevicesController } from './trusted-devices.controller';
import { TrustedDevicesService } from './trusted-devices.service';
import { TrustedDeviceGuard } from './trusted-devices.guard';

@Module({
  imports: [NotificationsModule],
  controllers: [TrustedDevicesController],
  providers: [TrustedDevicesService, TrustedDeviceGuard],
  exports: [TrustedDevicesService, TrustedDeviceGuard],
})
export class TrustedDevicesModule {}
