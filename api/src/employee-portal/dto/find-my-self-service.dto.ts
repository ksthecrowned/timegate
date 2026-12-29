import { TimeGateTimesheetDayStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { LegacyLeaveStatus } from '../../leaves/dto/create-leave.dto';

export class FindMyTimesheetsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(TimeGateTimesheetDayStatus)
  status?: TimeGateTimesheetDayStatus;
}

export class FindColleaguesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(140)
  q?: string;
}

export class FindMyLeavesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(({ value }) => String(value).toUpperCase())
  @IsEnum(LegacyLeaveStatus)
  status?: LegacyLeaveStatus;
}
