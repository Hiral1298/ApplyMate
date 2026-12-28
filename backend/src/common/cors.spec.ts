import { describe, expect, it } from 'vitest';
import { corsOrigins } from './cors.js';

describe('corsOrigins', () => {
  it('allows the dev server by both localhost and 127.0.0.1', () => {
    expect(corsOrigins(undefined)).toEqual(['http://localhost:3001', 'http://127.0.0.1:3001']);
  });
  it('uses CORS_ORIGINS when set, trimming blanks', () => {
    expect(corsOrigins(' http://a.test:1 , ,http://b.test:2')).toEqual(['http://a.test:1', 'http://b.test:2']);
  });
});
