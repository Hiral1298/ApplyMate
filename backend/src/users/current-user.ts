import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';

/** The signed-in person (decision D-038). Every service call that reads or writes their data gets this id. */
export interface AuthUser {
  id: string;
  email: string;
}

/** Owner of everything on a single-computer setup (AUTH_MODE=off); created by the users migration. */
export const LOCAL_USER: AuthUser = { id: 'local', email: 'local@applymate.local' };

export type RequestWithUser = { authUser?: AuthUser };

/** `@CurrentUser() user: AuthUser` in a controller. The auth guard sets it for every non-public route. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthUser => {
  const user = context.switchToHttp().getRequest<RequestWithUser>().authUser;
  // Only reachable if a route is @Public() but still asks for a user.
  if (!user) throw new UnauthorizedException('Sign in to use ApplyMate.');
  return user;
});
