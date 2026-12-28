import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { HolidaysModule } from '../holidays/holidays.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TimesheetsController } from './timesheets.controller';
import { TimesheetAutoCalcService } from './timesheet-auto-calc.service';
import { TimesheetsService } from './timesheets.service';

@Module({
  imports: [HolidaysModule, AttendanceModule, NotificationsModule],
  controllers: [TimesheetsController],
  providers: [TimesheetsService, TimesheetAutoCalcService],
  exports: [TimesheetsService],
})
export class TimesheetsModule {}
