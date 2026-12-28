import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './app.factory.js';

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

let ready: Promise<Handler> | null = null;

/**
 * The backend as one Vercel Function (D-043): the app is made once per
 * function instance and reused by later requests. RUN_MODE is serverless
 * there (VERCEL is set), so nothing runs in the background.
 */
export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  ready ??= createApp().then(async (app) => {
    await app.init();
    return app.getHttpAdapter().getInstance() as Handler;
  }).catch((error: unknown) => {
    ready = null; // the next request tries again (e.g. the database was waking up)
    throw error;
  });
  const express = await ready;
  express(request, response);
}
