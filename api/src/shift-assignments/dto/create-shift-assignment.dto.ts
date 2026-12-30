import { IsBoolean, IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateShiftAssignmentDto {
  @IsString()
  @MaxLength(140)
  employeeId!: string;

  @IsString()
  @MaxLength(140)
  shiftTypeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  shiftLocationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  locationId?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  /** Remplace ce qui s'applique déjà à cette période, au lieu de refuser le doublon (planning). */
  @IsOptional()
  @IsBoolean()
  replaceOverlaps?: boolean;
}
