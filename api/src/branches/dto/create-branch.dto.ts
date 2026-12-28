import { IsTimeZone, ValidateIf, IsBoolean, IsEmail, IsInt, IsNumber, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateBranchDto {
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  branchCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  /** Vide = fuseau de l'entreprise. */
  @ValidateIf((_, value) => value != null && value !== '')
  @IsTimeZone({ message: 'Fuseau horaire inconnu' })
  timezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  cityId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  countryId?: string;

  @IsOptional()
  @IsNumber()
  latitude?: number;

  @IsOptional()
  @IsNumber()
  longitude?: number;

  @IsOptional()
  @IsInt()
  checkinRadius?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(140)
  email?: string;

  @IsOptional()
  @IsBoolean()
  isHeadOffice?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
