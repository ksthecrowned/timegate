import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { TimeGateUserRole } from '@prisma/client';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { DocIdPipe } from '../common/pipes/doc-id.pipe';
import { AcceptInvitationDto, InvitationTokenDto, InviteUserDto } from './dto/invitation.dto';
import { InvitationsService } from './invitations.service';

@Controller('auth/invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Roles(TimeGateUserRole.ADMIN)
  @Get()
  list(@CurrentUser() user: JwtUser) {
    return this.invitations.list(user);
  }

  @Roles(TimeGateUserRole.ADMIN)
  @Post()
  invite(@CurrentUser() user: JwtUser, @Body() dto: InviteUserDto) {
    return this.invitations.invite(user, dto);
  }

  @Public()
  @Post('lookup')
  @HttpCode(200)
  lookup(@Body() dto: InvitationTokenDto) {
    return this.invitations.lookup(dto.token);
  }

  @Public()
  @Post('accept')
  accept(@Body() dto: AcceptInvitationDto) {
    return this.invitations.accept(dto);
  }

  @Roles(TimeGateUserRole.ADMIN)
  @Post(':id/resend')
  @HttpCode(200)
  resend(@CurrentUser() user: JwtUser, @Param('id', DocIdPipe) id: string) {
    return this.invitations.resend(user, id);
  }

  @Roles(TimeGateUserRole.ADMIN)
  @Delete(':id')
  cancel(@CurrentUser() user: JwtUser, @Param('id', DocIdPipe) id: string) {
    return this.invitations.cancel(user, id);
  }
}
