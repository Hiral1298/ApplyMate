import { Body, Controller, Get, Put } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../users/current-user.js';
import { PROFILE_OPTIONS } from './profile.js';
import { ProfileService } from './profile.service.js';

@Controller('profile')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  /** The user's profile and the choices the form offers. */
  @Get()
  async get(@CurrentUser() user: AuthUser) {
    return { ...(await this.profiles.get(user.id)), options: PROFILE_OPTIONS };
  }

  @Put()
  async update(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return { ...(await this.profiles.update(user.id, body)), options: PROFILE_OPTIONS };
  }
}
