import { IsBoolean } from 'class-validator';

export class RespondShiftSwapDto {
  @IsBoolean()
  accept!: boolean;
}
