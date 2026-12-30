import { Module } from '@nestjs/common';
import { HolidayListsController } from './holiday-lists.controller';
import { HolidaysController } from './holidays.controller';
import { HolidayCalendarService } from './holiday-calendar.service';
import { WorkCalendarService } from './work-calendar.service';
import { HolidaysService } from './holidays.service';

@Module({
  controllers: [HolidaysController, HolidayListsController],
  providers: [HolidaysService, HolidayCalendarService, WorkCalendarService],
  exports: [HolidaysService, HolidayCalendarService, WorkCalendarService],
})
export class HolidaysModule {}
