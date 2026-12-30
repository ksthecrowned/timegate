import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { HolidaysModule } from '../holidays/holidays.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { LeavesController } from './leaves.controller';
import { LeaveBalanceCronService } from './leave-balance-cron.service';
import { LeaveBalancesService } from './leave-balances.service';
import { LeavesService } from './leaves.service';

@Module({
  imports: [AttendanceModule, HolidaysModule, NotificationsModule],
  controllers: [LeavesController],
  providers: [LeavesService, LeaveBalancesService, LeaveBalanceCronService],
  exports: [LeavesService, LeaveBalancesService],
})
export class LeavesModule {}
