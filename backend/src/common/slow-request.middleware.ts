import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export const SLOW_REQUEST_MS = 1000;

/**
 * One log line for each request that is slow (over 1 s), fails with a
 * server error, or is cancelled by the browser before the answer is sent.
 * Logs method, path (no query string) and time only: never bodies.
 */
@Injectable()
export class SlowRequestMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction) {
    const started = performance.now();
    const path = (req.originalUrl ?? req.url).split('?')[0];
    let logged = false;
    const report = (outcome: string) => {
      if (logged) return;
      logged = true;
      const ms = Math.round(performance.now() - started);
      const line = `${req.method} ${path} ${outcome} ${ms}ms`;
      if (outcome === 'cancelled by client' || outcome.startsWith('5')) this.logger.warn(line);
      else if (ms >= SLOW_REQUEST_MS) this.logger.log(`slow: ${line}`);
    };
    res.on('finish', () => report(String(res.statusCode)));
    res.on('close', () => { if (!res.writableFinished) report('cancelled by client'); });
    next();
  }
}
