/** Respuestas JSON, cookies y cabeceras de seguridad comunes. */

import type { Env } from './types';

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cache-Control': 'no-store',
};

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...headers,
    },
  });
}

export function fail(status: number, message: string, headers: Record<string, string> = {}): Response {
  return json({ error: message }, status, headers);
}

export function redirect(location: string, status = 302, headers: Record<string, string> = {}): Response {
  return new Response(null, {
    status,
    headers: { Location: location, ...SECURITY_HEADERS, ...headers },
  });
}

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get('cookie') || '';
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

export function getCookie(request: Request, name: string): string {
  return parseCookies(request)[name] || '';
}

interface CookieOptions {
  maxAge: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  path?: string;
  domain?: string;
}

export function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path || '/'}`,
    `Max-Age=${options.maxAge}`,
    `SameSite=${options.sameSite || 'Lax'}`,
  ];
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

export function isSecure(request: Request): boolean {
  return new URL(request.url).protocol === 'https:';
}

/** Dominio compartido entre 3pp.inled.es y store-os.inled.es (solo producción). */
export function cookieDomain(env: Env): string {
  return String(env.COOKIE_DOMAIN || '').trim();
}

/** Origen público de la tienda (debe coincidir con el registrado en iccount). */
export function siteOrigin(request: Request, env: Env): string {
  const configured = String(env.STORE_ORIGIN || '').trim().replace(/\/$/, '');
  return configured || new URL(request.url).origin;
}

/**
 * Las mutaciones exigen mismo origen. Las cookies de sesión ya son SameSite=Lax,
 * esto añade defensa en profundidad contra CSRF y contra llamadas desde otros
 * sitios con la cookie del navegador.
 */
export function checkSameOrigin(request: Request, env: Env): Response | null {
  const origin = request.headers.get('origin')?.replace(/\/$/, '') || '';
  const allowed = new Set([
    siteOrigin(request, env),
    new URL(request.url).origin,
    String(env.LEGACY_ORIGIN || '').trim().replace(/\/$/, ''),
  ]);
  if (origin && allowed.has(origin)) return null;
  // Navegadores antiguos/sin Origin: exige la cabecera Fetch Metadata.
  if (!origin && request.headers.get('sec-fetch-site') === 'same-origin') return null;
  return fail(403, 'Origin not allowed.');
}

export function readString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}
