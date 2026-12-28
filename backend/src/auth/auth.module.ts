import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { corsOrigins } from '../common/cors.js';
import { authSettings } from './auth.config.js';
import { AuthController } from './auth.controller.js';
import { AUTH_SETTINGS, AuthGuard } from './auth.guard.js';
import { SessionsService } from './sessions.service.js';
import { UsersService } from '../users/users.service.js';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    SessionsService,
    UsersService,
    { provide: AUTH_SETTINGS, inject: [ConfigService], useFactory: (config: ConfigService) => authSettings(config) },
    { provide: 'ALLOWED_ORIGINS', useFactory: () => corsOrigins() },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AUTH_SETTINGS, UsersService],
})
export class AuthModule {}
