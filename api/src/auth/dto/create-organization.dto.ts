import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  /** Déduit du nom s'il est absent. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  sku?: string;
}
