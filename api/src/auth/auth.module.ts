import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { SubscriptionStateGuard } from '../common/guards/subscription-state.guard';
import { SaasModule } from '../saas/saas.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { KioskPinLockService } from './kiosk-pin-lock.service';
import { LoginLockService } from './login-lock.service';
import { MailService } from './mail.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { FaceModule } from '../face/face.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AttendanceModule } from '../attendance/attendance.module';
import { TrustedDevicesModule } from '../trusted-devices/trusted-devices.module';
import { KiosksModule } from '../kiosks/kiosks.module';
import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';
import { CloudflareR2Service } from '../storage/cloudflare-r2.service';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    FaceModule,
    AttendanceModule,
    TrustedDevicesModule,
    NotificationsModule,
    KiosksModule,
    SaasModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN') ?? '8h' },
      }),
    }),
  ],
  controllers: [AuthController, InvitationsController],
  providers: [
    AuthService,
    InvitationsService,
    KioskPinLockService,
    LoginLockService,
    MailService,
    CloudflareR2Service,
    JwtStrategy,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: SubscriptionStateGuard },
  ],
  exports: [AuthService, MailService],
})
export class AuthModule {}
