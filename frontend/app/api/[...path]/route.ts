import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import * as zlib from 'node:zlib';
import type { Transform } from 'node:stream';
import { backendUrl } from '../../lib/api';

/**
 * Same-origin /api/* → backend (decisions D-031 and D-033).
 *
 * A Next rewrite cannot do this: it copies every request body into memory and
 * cuts it at 10 MB (proxyClientMaxBodySize), so a 1 GB screen recording would
 * break (issue I-042), and it stops waiting after 30 s. This handler streams
 * both ways with node:http, never follows redirects (sign-in needs them), has
 * no time limit (Refresh takes 6-8 minutes) and stops the backend call when the
 * browser goes away. In Docker, Caddy sends /api to the backend before Next.
 */

// Hop-by-hop headers belong to one connection and are never forwarded.
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host']);

/**
 * The backend is asked for plain bytes, but if an answer still comes
 * compressed, unpack it here: the browser must never get bytes whose label was
 * lost on the way (I-055). Unknown encodings are passed on unchanged.
 */
function decoder(encoding: string | undefined): Transform | null {
  switch ((encoding ?? '').trim().toLowerCase()) {
    case 'gzip': case 'x-gzip': return zlib.createGunzip();
    case 'deflate': return zlib.createInflate();
    case 'br': return zlib.createBrotliDecompress();
    // In Node 22.15+ (Vercel runs 26); older type definitions do not list it yet.
    case 'zstd': return (zlib as unknown as { createZstdDecompress?: () => Transform }).createZstdDecompress?.() ?? null;
    default: return null;
  }
}

function forward(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  // The backend path is everything after /api, kept exactly as sent.
  const target = new URL(`${backendUrl()}${incoming.pathname.slice('/api'.length) || '/'}${incoming.search}`);

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => { if (!HOP_BY_HOP.has(key)) headers[key] = value; });
  const host = request.headers.get('host');
  if (host) headers['x-forwarded-host'] = host;
  headers['x-forwarded-proto'] = incoming.protocol.replace(':', '');
  // Ask for plain bytes (I-055). With the browser's Accept-Encoding, Vercel
  // sends the backend's answer as brotli and the browser could not read it.
  // Vercel (or Caddy in Docker) compresses once on the way to the browser.
  headers['accept-encoding'] = 'identity';

  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve) => {
    const upstream = send(target, { method: request.method, headers }, (res: IncomingMessage) => {
      const unpack = decoder(res.headers['content-encoding'] as string | undefined);
      const out = new Headers();
      for (const [key, value] of Object.entries(res.headers)) {
        // content-length is dropped too (I-055): on Vercel, Next compresses the
        // body but kept the backend's length and lost the gzip label, so the
        // browser read gzip bytes as JSON. Next sets the framing itself.
        if (value === undefined || HOP_BY_HOP.has(key) || key === 'content-length') continue;
        if (unpack && key === 'content-encoding') continue;
        for (const item of Array.isArray(value) ? value : [value]) out.append(key, item);
      }
      const status = res.statusCode ?? 502;
      const empty = request.method === 'HEAD' || status === 204 || status === 304;
      if (empty) res.resume();
      const body = unpack ? res.on('error', (error) => unpack.destroy(error)).pipe(unpack) : res;
      resolve(new Response(empty ? null : (Readable.toWeb(body) as ReadableStream<Uint8Array>), { status, statusText: res.statusMessage, headers: out }));
    });
    upstream.setTimeout(0);
    upstream.on('error', () => {
      if (request.signal.aborted) return;
      resolve(new Response('The ApplyMate backend is not reachable. Start it, then retry.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }));
    });
    // The browser left (page closed, request cancelled): stop the backend call too.
    request.signal.addEventListener('abort', () => upstream.destroy(), { once: true });

    if (request.body && request.method !== 'GET' && request.method !== 'HEAD') {
      Readable.fromWeb(request.body as import('node:stream/web').ReadableStream).on('error', () => upstream.destroy()).pipe(upstream);
    } else {
      upstream.end();
    }
  });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE, forward as HEAD, forward as OPTIONS };

/** On Vercel this forwarder is a Function too: give it the backend's 300 s (D-045). */
export const maxDuration = 300;
