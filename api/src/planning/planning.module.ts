import { Module } from '@nestjs/common';
import { HolidaysModule } from '../holidays/holidays.module';
import { PlanningController } from './planning.controller';
import { PlanningService } from './planning.service';

@Module({
  imports: [HolidaysModule],
  controllers: [PlanningController],
  providers: [PlanningService],
})
export class PlanningModule {}
