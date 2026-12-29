import { IsOptional, Matches, ValidateIf } from 'class-validator';

export class SetKioskPinDto {
  /** Vide ou absent : le code est supprimé. */
  @IsOptional()
  @ValidateIf((_o, v) => v != null && v !== '')
  @Matches(/^\d{4,6}$/, { message: 'Le PIN doit contenir de 4 à 6 chiffres' })
  pin?: string | null;
}
