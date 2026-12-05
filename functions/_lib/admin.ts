/** Administración: lista de correos autorizados, sin valores en el código. */
import type { Env, User } from './types';

/** Correos con permisos de superusuario, separados por comas en ADMIN_EMAILS. */
export function adminEmails(env: Env): string[] {
  return String(env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdmin(env: Env, user: User | null | undefined): boolean {
  if (!user?.email) return false;
  return adminEmails(env).includes(String(user.email).trim().toLowerCase());
}

/** Handle canónico: minúsculas, sin acentos y con guiones. */
export function normalizeHandle(value: unknown): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
