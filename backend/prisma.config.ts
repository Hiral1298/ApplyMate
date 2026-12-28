import { defineConfig, env } from 'prisma/config';

// Prisma 7 no longer reads .env by itself. Load it when present; in Docker
// the variables come from the environment instead.
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file: use the environment as it is
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
});
