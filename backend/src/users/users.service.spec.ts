import { localOwnerEmail, UsersService } from './users.service.js';

// LOCAL_OWNER_EMAIL (D-047): that Google account signs in as the built-in
// local user, so sign-in on or off shows the same data.
function setup() {
  const prisma = {
    user: {
      upsert: vi.fn(async (args: { where: { email: string } }) => ({ id: 'u-new', email: args.where.email })),
      update: vi.fn(async () => ({ id: 'local', email: 'local@applymate.local' })),
    },
  };
  return { prisma, users: new UsersService(prisma as never) };
}

describe('UsersService.signIn and LOCAL_OWNER_EMAIL', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads the setting trimmed and in lower case, empty when unset', () => {
    expect(localOwnerEmail({ LOCAL_OWNER_EMAIL: '  Me@Example.com ' })).toBe('me@example.com');
    expect(localOwnerEmail({})).toBe('');
  });

  it('the owner signs in as the local user, keeping their own email for the session', async () => {
    vi.stubEnv('LOCAL_OWNER_EMAIL', 'Owner@Example.com');
    const { prisma, users } = setup();
    await expect(users.signIn('owner@example.com', 'Owner')).resolves.toEqual({ id: 'local', email: 'owner@example.com' });
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'local' } }));
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('everyone else gets their own account, as before', async () => {
    vi.stubEnv('LOCAL_OWNER_EMAIL', 'owner@example.com');
    const { prisma, users } = setup();
    await expect(users.signIn('friend@example.com')).resolves.toEqual({ id: 'u-new', email: 'friend@example.com' });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('without the setting nobody becomes the local user', async () => {
    vi.stubEnv('LOCAL_OWNER_EMAIL', '');
    const { users } = setup();
    await expect(users.signIn('local@applymate.local')).resolves.toMatchObject({ id: 'u-new' });
  });
});
