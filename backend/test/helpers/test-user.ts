import type { INestApplication } from '@nestjs/common';
import { LOCAL_USER, type RequestWithUser } from '../../src/users/current-user.js';

/** Send `x-test-user: user-b` to act as another person in a module test. */
export const TEST_USER_HEADER = 'x-test-user';

/**
 * Tests that load one module have no global auth guard. This does what the
 * guard does with AUTH_MODE=off (sets the request's user, `local` by default),
 * so `@CurrentUser()` works and tests can switch users to check isolation.
 * Test code only: the app itself never reads this header.
 */
export function actAsUsers(app: INestApplication): void {
  app.use((req: RequestWithUser & { headers: Record<string, string | string[] | undefined> }, _res: unknown, next: () => void) => {
    const id = req.headers[TEST_USER_HEADER];
    req.authUser = typeof id === 'string' && id ? { id, email: `${id}@test.example` } : LOCAL_USER;
    next();
  });
}
