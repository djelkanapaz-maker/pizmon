import type { NextRequest } from 'next/server';

/**
 * The address the visitor actually used (a company's own domain, paskol.app, …), from the request's Host header.
 * `request.nextUrl.origin` can report the server's configured host instead, which would send people across domains
 * (and away from their session cookie).
 */
export function visitorOrigin(request: NextRequest) {
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0].trim();
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return request.nextUrl.origin;
  const proto = (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '')).split(',')[0].trim();
  return `${proto === 'http' ? 'http' : 'https'}://${host}`;
}
