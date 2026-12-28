/**
 * Pages allowed to call the API. Comma-separated CORS_ORIGINS overrides it.
 * The default covers both names of the dev server: browsers treat
 * localhost and 127.0.0.1 as different sites (issue I-034).
 */
export function corsOrigins(env: string | undefined = process.env.CORS_ORIGINS): string[] {
  return (env ?? 'http://localhost:3001,http://127.0.0.1:3001').split(',').map((origin) => origin.trim()).filter(Boolean);
}
