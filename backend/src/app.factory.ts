import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { corsOrigins } from './common/cors.js';

/** The configured app, shared by `node dist/main` (a server) and the Vercel function (D-043). */
export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // JSON up to 4 MB: a Video Q&A frame from the browser is one JPEG (D-044).
  // Vercel refuses anything over 4.5 MB before it gets here.
  app.useBodyParser('json', { limit: '4mb' });
  // Behind the Next /api proxy or Caddy: trust X-Forwarded-* only from local
  // and private-network proxies, so request.ip is the real visitor (rate limit).
  // On Vercel the platform sets them, so the first hop is trusted there.
  app.set('trust proxy', process.env.VERCEL ? 1 : 'loopback, linklocal, uniquelocal');
  app.enableCors({
    origin: corsOrigins(),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  return app;
}
