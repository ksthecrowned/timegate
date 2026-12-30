import {
  TimeGateAttendanceEventSource,
  TimeGateAttendanceEventStatus,
  TimeGateAttendanceEventType,
} from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class FindAttendanceEventsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(TimeGateAttendanceEventStatus)
  status?: TimeGateAttendanceEventStatus;

  @IsOptional()
  @IsEnum(TimeGateAttendanceEventType)
  type?: TimeGateAttendanceEventType;

  @IsOptional()
  @IsEnum(TimeGateAttendanceEventSource)
  source?: TimeGateAttendanceEventSource;

  /** Employé, borne ou site. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsIn(['occurredAt'])
  sort?: 'occurredAt';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}
