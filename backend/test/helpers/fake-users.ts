type UserRow = { id: string; email: string; name: string | null; lastLoginAt: Date | null; createdAt: Date; roles: string[]; seniority: string; workModes: string[]; onboardedAt: Date | null };
type UserWhere = { id?: string; email?: string };

/** An in-memory `users` table for full-app tests (UsersService upserts the local user at start-up, sign-in upserts by email). */
export function fakeUsers() {
  const users: UserRow[] = [];
  let next = 1;
  const find = (where: UserWhere) => users.find((row) => (where.id !== undefined ? row.id === where.id : row.email === where.email));
  return {
    users,
    user: {
      upsert: async ({ where, create, update }: { where: UserWhere; create: Partial<UserRow>; update: Partial<UserRow> }) => {
        const existing = find(where);
        if (existing) return Object.assign(existing, update);
        // Same defaults as the users table (profile not set up yet).
        const row: UserRow = { id: `u${next++}`, name: null, lastLoginAt: null, createdAt: new Date(), email: '', roles: [], seniority: 'mid', workModes: ['india'], onboardedAt: null, ...create };
        users.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: UserWhere }) => find(where) ?? null,
      update: async ({ where, data }: { where: UserWhere; data: Partial<UserRow> }) => Object.assign(find(where)!, data),
      deleteMany: async ({ where }: { where: { id: string } }) => {
        const before = users.length;
        for (let i = users.length - 1; i >= 0; i -= 1) if (users[i].id === where.id) users.splice(i, 1);
        return { count: before - users.length };
      },
    },
  };
}
