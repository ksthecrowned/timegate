import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

/** Connexion au dashboard et installation d'une borne. */
export class CompanyLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  /** Seulement quand le même e-mail et le même mot de passe ouvrent plusieurs entreprises. */
  @IsOptional()
  @IsString()
  companyId?: string;

  /** Envoyé par les bornes installées avant le retrait du code entreprise. */
  @IsOptional()
  @IsString()
  sku?: string;
}
