/**
 * Catálogo Pulsar Repo v1 en `/index.json`.
 *
 * Se genera en el build a partir de `index.json` (la misma fuente que usa el
 * repositorio de GitHub), para que AppInstall y los formularios lo lean como
 * JSON y no como la portada HTML.
 */
import fs from 'node:fs';
import path from 'node:path';

export const prerender = true;

export async function GET(): Promise<Response> {
  const file = path.join(process.cwd(), 'index.json');
  return new Response(fs.readFileSync(file, 'utf8'), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
