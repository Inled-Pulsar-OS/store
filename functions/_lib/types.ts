/** Tipos mínimos de Pages Functions, sin depender de paquetes externos. */

export interface D1Result<T> {
  results: T[];
  success: boolean;
}

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
}

export interface Env {
  DB: D1Database;
  STORE_ORIGIN?: string;
  LEGACY_ORIGIN?: string;
  COOKIE_DOMAIN?: string;
  ICCCOUNT_REDIRECT_URI?: string;
  ICCCOUNT_ISSUER?: string;
  ICCCOUNT_CLIENT_ID?: string;
  ICCCOUNT_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  AUDIT_CALLBACK_SECRET?: string;
  ADMIN_EMAILS?: string;
}

export interface User {
  id: string;
  iccount_sub: string;
  name: string | null;
  email: string | null;
  picture: string | null;
  banned_at: number | null;
  ban_reason: string | null;
  created_at: number;
  last_login_at: number;
}

export interface PackageRow {
  id: string;
  user_id: string | null;
  banned_at: number | null;
  ban_reason: string | null;
  created_at: number;
  updated_at: number;
}

export interface ApiTokenRow {
  id: string;
  user_id: string;
  name: string;
  token_prefix: string;
  token_hash: string;
  scopes: string;
  allowed_packages: string | null;
  expires_at: number | null;
  last_used_at: number | null;
  revoked_at: number | null;
  created_at: number;
}

export interface SubmissionRow {
  id: string;
  user_id: string;
  status: 'queued' | 'auditing' | 'approved' | 'rejected' | 'error';
  kind: 'new' | 'update' | 'details';
  events: string | null;
  slug: string;
  name: string;
  version: string;
  type: string;
  summary: string;
  description: string | null;
  readme: string | null;
  repo_url: string;
  asset_url: string;
  icon_url: string | null;
  developer: string | null;
  license: string | null;
  notes: string | null;
  source_url: string | null;
  sha256: string | null;
  size: number | null;
  release_url: string | null;
  report: string | null;
  error: string | null;
  created_at: number;
  updated_at: number;
}

export interface ProfileRow {
  user_id: string;
  handle: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  created_at: number;
  updated_at: number;
}

export interface HandlerContext {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
  waitUntil(promise: Promise<unknown>): void;
}

export type Handler = (context: HandlerContext) => Promise<Response> | Response;
