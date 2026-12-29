import { readFileSync, readdirSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';

/**
 * I-054: on Vercel the backend died on startup with "DOMMatrix is not
 * defined". pdf-parse loads pdfjs-dist, which loads @napi-rs/canvas by a
 * computed name, so Vercel's file tracer never copied it into the Function.
 * vercel.json must include it (and its per-platform native package) by hand.
 */
describe('backend/vercel.json', () => {
  const root = join(__dirname, '..');
  const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as {
    functions: Record<string, { includeFiles?: string }>;
  };
  const includeFiles = config.functions['api/index.mjs']?.includeFiles ?? '';

  it('ships the compiled app and the Prisma schema', () => {
    expect(matchesGlob('dist/serverless.js', includeFiles)).toBe(true);
    expect(matchesGlob('prisma/schema.prisma', includeFiles)).toBe(true);
  });

  it('ships @napi-rs/canvas, which pdfjs-dist loads by a name the tracer cannot see', () => {
    expect(matchesGlob('node_modules/@napi-rs/canvas/index.js', includeFiles)).toBe(true);
    // The native binary lives in a per-platform package, e.g. canvas-linux-x64-gnu on Vercel.
    expect(matchesGlob('node_modules/@napi-rs/canvas-linux-x64-gnu/skia.linux-x64-gnu.node', includeFiles)).toBe(true);
    // Every @napi-rs package installed here is covered too.
    for (const name of readdirSync(join(root, 'node_modules/@napi-rs'))) {
      expect(matchesGlob(`node_modules/@napi-rs/${name}/package.json`, includeFiles)).toBe(true);
    }
  });
});
