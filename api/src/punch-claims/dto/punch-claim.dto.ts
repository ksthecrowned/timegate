import { TimeGatePunchClaimStatus, TimeGatePunchClaimType } from '@prisma/client';
import { IsDateString, IsEnum, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class CreatePunchClaimDto {
  @IsDateString()
  workDate!: string;

  @IsEnum(TimeGatePunchClaimType)
  type!: TimeGatePunchClaimType;

  @IsString()
  @MaxLength(1000)
  reason!: string;
}

export class FindPunchClaimsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(TimeGatePunchClaimStatus)
  status?: TimeGatePunchClaimStatus;

  @IsOptional()
  @IsString()
  employeeId?: string;
}

export class ReviewPunchClaimDto {
  @IsIn(['APPROVED', 'REJECTED'])
  status!: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNote?: string;

  /** Heure réelle du passage, à l'heure du site (HH:mm). */
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Heure attendue au format HH:mm' })
  punchTime?: string;

  /** Passage à corriger pour une réclamation « Autre » (sinon : le départ). */
  @IsOptional()
  @IsIn(['CHECK_IN', 'CHECK_OUT'])
  punchType?: 'CHECK_IN' | 'CHECK_OUT';
}
