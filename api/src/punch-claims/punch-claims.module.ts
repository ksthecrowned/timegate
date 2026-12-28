import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { TimesheetsModule } from '../timesheets/timesheets.module';
import { PunchClaimsController } from './punch-claims.controller';
import { PunchClaimsService } from './punch-claims.service';

@Module({
  imports: [AttendanceModule, TimesheetsModule],
  controllers: [PunchClaimsController],
  providers: [PunchClaimsService],
  exports: [PunchClaimsService],
})
export class PunchClaimsModule {}
