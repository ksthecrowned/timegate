import { TimeGateUserRole } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class InviteUserDto {
  @IsEmail()
  @MaxLength(140)
  email!: string;

  /** Un compte employé se crée depuis la fiche de l'employé. */
  @IsIn([TimeGateUserRole.ADMIN, TimeGateUserRole.MANAGER])
  role!: 'ADMIN' | 'MANAGER';

  /** Sites d'un responsable, capacité `scoped_managers`. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(140, { each: true })
  locationIds?: string[];
}

export class InvitationTokenDto {
  @IsString()
  @MinLength(32)
  @MaxLength(255)
  token!: string;
}

export class AcceptInvitationDto extends InvitationTokenDto {
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  lastName?: string;
}
