import { AttendanceStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export const ATTENDANCE_DAY_SORTS = [
  'date',
  'arrival',
  'departure',
  'workedMinutes',
  'lateMinutes',
  'overtimeMinutes',
] as const;

export type AttendanceDaySort = (typeof ATTENDANCE_DAY_SORTS)[number];

export class FindAttendanceDaysQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(AttendanceStatus)
  status?: AttendanceStatus;

  @IsOptional()
  @IsDateString()
  date?: string;

  /** Employé, horaire ou site. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsIn(ATTENDANCE_DAY_SORTS)
  sort?: AttendanceDaySort;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}
