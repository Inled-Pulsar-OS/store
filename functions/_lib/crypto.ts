/** Utilidades Web Crypto: base64url, HMAC-SHA256 y SHA-256. */

const encoder = new TextEncoder();

export function base64url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(value: string): Uint8Array {
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalised + '='.repeat((4 - (normalised.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function hmac(secret: string, data: string): Promise<string> {
  const key = await hmacKey(secret);
  return base64url(await crypto.subtle.sign('HMAC', key, encoder.encode(data)));
}

export async function verifyHmac(secret: string, data: string, signature: string): Promise<boolean> {
  const key = await hmacKey(secret);
  let raw: Uint8Array;
  try {
    raw = fromBase64url(signature);
  } catch {
    return false;
  }
  return crypto.subtle.verify('HMAC', key, raw, encoder.encode(data));
}

export async function sha256(value: string | ArrayBuffer): Promise<string> {
  const data = typeof value === 'string' ? encoder.encode(value) : value;
  return base64url(await crypto.subtle.digest('SHA-256', data));
}

/** Token compacto `payload.firma`; el payload es JSON en base64url. */
export async function signJson(payload: unknown, secret: string): Promise<string> {
  const encoded = base64url(encoder.encode(JSON.stringify(payload)));
  return `${encoded}.${await hmac(secret, encoded)}`;
}

export async function verifyJson<T = Record<string, unknown>>(
  token: string,
  secret: string,
): Promise<T | null> {
  const [encoded, signature] = String(token || '').split('.');
  if (!encoded || !signature) return null;
  if (!(await verifyHmac(secret, encoded, signature))) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64url(encoded)));
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as T;
  } catch {
    return null;
  }
}
