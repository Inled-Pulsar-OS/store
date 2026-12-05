/** Sesión propia de la tienda: cookie HttpOnly firmada con HMAC-SHA256. */

import { cookieDomain, getCookie, isSecure, serializeCookie, siteOrigin } from './http';
import { signJson, verifyJson } from './crypto';
import type { Env, User } from './types';

export const SESSION_COOKIE = 'pulsar_session';
export const STATE_COOKIE = 'pulsar_oauth';
const SESSION_TTL = 7 * 24 * 60 * 60;

export interface SessionPayload {
  sub: string;
  name?: string;
  email?: string;
  picture?: string;
  iat: number;
  exp: number;
}

export function sessionSecret(env: Env): string {
  const secret = String(env.SESSION_SECRET || '');
  return secret.length >= 32 ? secret : '';
}

export async function createSessionCookie(
  user: User,
  env: Env,
  request: Request,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: user.iccount_sub,
    name: user.name || undefined,
    email: user.email || undefined,
    picture: user.picture || undefined,
    iat: now,
    exp: now + SESSION_TTL,
  };
  const token = await signJson(payload, sessionSecret(env));
  return serializeCookie(SESSION_COOKIE, token, {
    maxAge: SESSION_TTL,
    secure: isSecure(request),
    sameSite: 'Lax',
    domain: cookieDomain(env),
  });
}

export async function readSession(request: Request, env: Env): Promise<SessionPayload | null> {
  const secret = sessionSecret(env);
  if (!secret) return null;
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const payload = await verifyJson<SessionPayload>(token, secret);
  if (!payload || typeof payload.sub !== 'string') return null;
  if (!Number.isFinite(payload.exp) || payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

export function clearSessionCookie(request: Request, env: Env): string {
  return serializeCookie(SESSION_COOKIE, '', {
    maxAge: 0,
    secure: isSecure(request),
    domain: cookieDomain(env),
  });
}

export interface StatePayload {
  state: string;
  verifier: string;
  next: string;
  origin?: string;
  exp: number;
}

export async function createStateCookie(
  payload: StatePayload,
  env: Env,
  request: Request,
): Promise<string> {
  const token = await signJson(payload, sessionSecret(env));
  return serializeCookie(STATE_COOKIE, token, {
    maxAge: 10 * 60,
    secure: isSecure(request),
    sameSite: 'Lax',
    domain: cookieDomain(env),
  });
}

export async function readState(request: Request, env: Env): Promise<StatePayload | null> {
  const secret = sessionSecret(env);
  if (!secret) return null;
  const token = getCookie(request, STATE_COOKIE);
  if (!token) return null;
  const payload = await verifyJson<StatePayload>(token, secret);
  if (!payload || typeof payload.state !== 'string' || typeof payload.verifier !== 'string') return null;
  if (!Number.isFinite(payload.exp) || payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

export function clearStateCookie(request: Request, env: Env): string {
  return serializeCookie(STATE_COOKIE, '', {
    maxAge: 0,
    secure: isSecure(request),
    domain: cookieDomain(env),
  });
}

/** Origen de vuelta tras el callback; nunca acepta un dominio ajeno. */
export function returnOrigin(value: unknown, request: Request, env: Env): string {
  const configured = siteOrigin(request, env);
  const legacy = String(env.LEGACY_ORIGIN || '').trim().replace(/\/$/, '');
  const allowed = new Set([configured, legacy].filter(Boolean));
  const candidate = typeof value === 'string' ? value.trim().replace(/\/$/, '') : '';
  if (candidate && allowed.has(candidate)) return candidate;
  return configured;
}

/** Solo rutas internas: evita redirecciones abiertas. */
export function safeNext(value: unknown): string {
  const next = typeof value === 'string' ? value : '';
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/account';
  return next;
}
