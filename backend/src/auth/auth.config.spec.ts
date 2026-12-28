import { AuthConfigError, authSettings, mayUse } from './auth.config.js';
import { PendingLogins, RateLimiter } from './pending-logins.js';

const settings = (env: Record<string, string>) => authSettings({ get: (key: string) => env[key] });

describe('authSettings', () => {
  it('is on by default and not usable until Google and the allow-list are set', () => {
    expect(settings({})).toMatchObject({ mode: 'google', configured: false, cookieSecure: false, sessionCookie: 'applymate_session' });
    expect(settings({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }).configured).toBe(false);
    const ready = settings({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', ALLOWED_EMAILS: ' Me@Example.com , other@example.com ' });
    expect(ready.configured).toBe(true);
    expect([...ready.allowedEmails]).toEqual(['me@example.com', 'other@example.com']);
  });
  it('signs up only allowed emails unless SIGNUP_MODE=open; open needs no allow-list', () => {
    const google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' };
    expect(settings(google)).toMatchObject({ signupMode: 'allowlist', configured: false });
    expect(settings({ ...google, SIGNUP_MODE: '' }).signupMode).toBe('allowlist');
    expect(settings({ ...google, SIGNUP_MODE: ' Open ' })).toMatchObject({ signupMode: 'open', configured: true });
    expect(settings({ SIGNUP_MODE: 'open' }).configured).toBe(false); // still needs the Google client
    expect(() => settings({ SIGNUP_MODE: 'everyone' })).toThrow(AuthConfigError);
  });
  it('decides who may use ApplyMate: allow-list, open, and blocked in both', () => {
    const list = settings({ ALLOWED_EMAILS: 'me@example.com', BLOCKED_EMAILS: ' Spam@Example.com ' });
    expect([mayUse(list, 'me@example.com'), mayUse(list, 'ME@example.com'), mayUse(list, 'other@example.com')]).toEqual([true, true, false]);
    const open = settings({ SIGNUP_MODE: 'open', BLOCKED_EMAILS: 'spam@example.com,me@example.com' });
    expect([mayUse(open, 'anyone@example.com'), mayUse(open, 'spam@example.com'), mayUse(open, 'Me@Example.com')]).toEqual([true, false, false]);
  });
  it('refuses AUTH_MODE=off in production, and unknown modes', () => {
    expect(() => settings({ AUTH_MODE: 'off', NODE_ENV: 'production' })).toThrow(AuthConfigError);
    expect(() => settings({ AUTH_MODE: 'none' })).toThrow(AuthConfigError);
    expect(settings({ AUTH_MODE: 'off' }).mode).toBe('off');
  });
  it('uses Secure __Host- cookies on https', () => {
    const https = settings({ PUBLIC_URL: 'https://applymate.example.com/' });
    expect(https).toMatchObject({ cookieSecure: true, sessionCookie: '__Host-applymate_session', loginCookie: '__Host-applymate_login', redirectUri: 'https://applymate.example.com/api/auth/google/callback' });
  });
});

describe('PendingLogins and RateLimiter', () => {
  it('lets each sign-in be used once and only for 10 minutes', () => {
    const pending = new PendingLogins();
    pending.add('s1', { nonce: 'n', verifier: 'v', next: '/' }, 0);
    expect(pending.take('s1', 1000)).toMatchObject({ nonce: 'n' });
    expect(pending.take('s1', 1000)).toBeNull();
    pending.add('s2', { nonce: 'n', verifier: 'v', next: '/' }, 0);
    expect(pending.take('s2', 10 * 60 * 1000 + 1)).toBeNull();
  });
  it('limits sign-in steps per address', () => {
    const limiter = new RateLimiter(2, 1000);
    expect([limiter.allow('ip', 0), limiter.allow('ip', 1), limiter.allow('ip', 2), limiter.allow('other', 2), limiter.allow('ip', 1001)]).toEqual([true, true, false, true, true]);
  });
});
