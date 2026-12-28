import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export const ANOMALY_KINDS = ['ATTENDANCE_EVENT', 'PUNCH_CLAIM', 'TIMESHEET_DAY'] as const;
export type AnomalyKind = (typeof ANOMALY_KINDS)[number];

export const ANOMALY_STATUSES = ['OPEN', 'RESOLVED'] as const;
export type AnomalyStatus = (typeof ANOMALY_STATUSES)[number];

export class FindAnomaliesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(ANOMALY_STATUSES)
  status?: AnomalyStatus;

  @IsOptional()
  @IsIn(ANOMALY_KINDS)
  kind?: AnomalyKind;
}

export class ResolveAnomalyDto {
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  /** Réclamation : heure réelle du passage (HH:mm), à l'heure du site. */
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Heure attendue au format HH:mm' })
  punchTime?: string;

  @IsOptional()
  @IsIn(['CHECK_IN', 'CHECK_OUT'])
  punchType?: 'CHECK_IN' | 'CHECK_OUT';
}
