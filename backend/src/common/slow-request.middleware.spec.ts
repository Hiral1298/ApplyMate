import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import { SlowRequestMiddleware } from './slow-request.middleware.js';

function fakeResponse() {
  const res = new EventEmitter() as EventEmitter & { statusCode: number; writableFinished: boolean };
  res.statusCode = 200;
  res.writableFinished = false;
  return res;
}

describe('SlowRequestMiddleware', () => {
  afterEach(() => vi.useRealTimers());

  function run(path: string, finish: (res: ReturnType<typeof fakeResponse>) => void, elapsedMs = 0) {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const now = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValue(elapsedMs);
    const res = fakeResponse();
    const next = vi.fn();
    new SlowRequestMiddleware().use({ method: 'GET', originalUrl: path } as never, res as never, next);
    expect(next).toHaveBeenCalledOnce();
    finish(res);
    const result = { log: log.mock.calls.map((c) => c[0]), warn: warn.mock.calls.map((c) => c[0]) };
    log.mockRestore(); warn.mockRestore(); now.mockRestore();
    return result;
  }

  it('stays quiet for fast, successful requests', () => {
    expect(run('/jobs?date=today', (res) => { res.writableFinished = true; res.emit('finish'); res.emit('close'); }, 40)).toEqual({ log: [], warn: [] });
  });

  it('logs slow requests without the query string', () => {
    expect(run('/jobs?date=7d&role=node', (res) => { res.writableFinished = true; res.emit('finish'); }, 1500).log).toEqual(['slow: GET /jobs 200 1500ms']);
  });

  it('warns on server errors and on requests the browser cancelled', () => {
    expect(run('/jobs', (res) => { res.statusCode = 500; res.writableFinished = true; res.emit('finish'); }, 20).warn).toEqual(['GET /jobs 500 20ms']);
    expect(run('/jobs/abc/score', (res) => res.emit('close'), 30_000).warn).toEqual(['GET /jobs/abc/score cancelled by client 30000ms']);
  });
});
