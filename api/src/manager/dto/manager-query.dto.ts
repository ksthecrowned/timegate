import { IsDateString, IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class ManagerTeamTodayQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsDateString()
  date?: string;
}

export const MANAGER_INBOX_TYPES = [
  'ATTENDANCE_EVENT',
  'TIMESHEET_DAY',
  'LEAVE',
  'SHIFT_SWAP',
  'PUNCH_CLAIM',
] as const;

export type ManagerInboxType = (typeof MANAGER_INBOX_TYPES)[number];

export class ManagerInboxQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsDateString()
  date?: string;

  /** Filtre serveur par type (onglets inbox). Sans valeur = fusion tous types. */
  @IsOptional()
  @IsIn(MANAGER_INBOX_TYPES)
  type?: ManagerInboxType;
}
