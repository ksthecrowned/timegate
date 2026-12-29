import { IsIn } from 'class-validator';

export class DecideLeaveDto {
  @IsIn(['APPROVED', 'REJECTED'], { message: 'Décision attendue : accepter ou refuser' })
  status!: 'APPROVED' | 'REJECTED';
}
