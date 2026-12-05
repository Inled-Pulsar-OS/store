/** Lista pública de paquetes retirados por un administrador. */
import { bannedPackageIds } from '../_lib/db';
import { json } from '../_lib/http';
import type { HandlerContext } from '../_lib/types';

export async function onRequestGet({ env }: HandlerContext): Promise<Response> {
  return json(
    { packages: await bannedPackageIds(env) },
    200,
    { 'Cache-Control': 'public, max-age=60' },
  );
}
