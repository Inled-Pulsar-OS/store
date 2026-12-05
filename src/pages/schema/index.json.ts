/** Catálogo plano antiguo en `/schema/index.json`, para clientes previos a v1. */
import fs from 'node:fs';
import path from 'node:path';

export const prerender = true;

export async function GET(): Promise<Response> {
  const file = path.join(process.cwd(), 'schema', 'index.json');
  return new Response(fs.readFileSync(file, 'utf8'), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
