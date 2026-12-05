/**
 * Middleware solo para `astro dev`: ejecuta los handlers reales de
 * `functions/` sobre SQLite local (node:sqlite). En producción los ejecuta
 * Cloudflare Pages con D1; el código es el mismo.
 */
import fs from 'node:fs';
import path from 'node:path';

function readDevVars() {
  const file = '.dev.vars';
  const values = {};
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      values[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
  return values;
}

async function createDatabase() {
  const { DatabaseSync } = await import('node:sqlite');
  const dir = path.resolve('.wrangler');
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'dev-store.sqlite'));
  const migrations = fs.readdirSync('migrations').filter((name) => name.endsWith('.sql')).sort();
  for (const migration of migrations) {
    const sql = fs.readFileSync(path.join('migrations', migration), 'utf8');
    for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
      try {
        db.exec(statement);
      } catch (error) {
        if (!String(error.message).includes('duplicate column')) throw error;
      }
    }
  }

  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      let params = [];
      const bound = {
        bind(...values) {
          params = values;
          return bound;
        },
        async first() {
          return statement.get(...params) ?? null;
        },
        async all() {
          return { results: statement.all(...params), success: true };
        },
        async run() {
          statement.run(...params);
          return { success: true };
        },
      };
      return bound;
    },
    async batch(statements) {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  };
}

const FILES = [
  { path: '/api/health', file: 'functions/api/health.ts' },
  { path: '/api/auth/me', file: 'functions/api/auth/me.ts' },
  { path: '/api/profile', file: 'functions/api/profile.ts' },
  { path: '/api/submissions', file: 'functions/api/submissions/index.ts' },
  { path: '/api/internal/bundle', file: 'functions/api/internal/bundle.ts' },
  { path: '/api/internal/audit', file: 'functions/api/internal/audit.ts' },
  { path: '/auth/login', file: 'functions/auth/login.ts' },
  { path: '/auth/callback', file: 'functions/auth/callback.ts' },
  { path: '/auth/logout', file: 'functions/auth/logout.ts' },
];

export function devApi() {
  return {
    name: 'pulsar-dev-api',
    apply: 'serve',
    configureServer(server) {
      let env = null;
      let db = null;

      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
        const isApi = url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/');
        if (!isApi) return next();

        try {
          if (!db) db = await createDatabase();
          if (!env) {
            env = { ...readDevVars(), ...process.env, DB: db };
          }
          // En local el redirect de iccount debe ser http://localhost:PORT/auth/callback
          // y las cookies no pueden llevar Secure.
          env.STORE_ORIGIN = url.origin;

          let file = FILES.find((entry) => entry.path === url.pathname)?.file;
          let params = {};
          const submission = url.pathname.match(/^\/api\/submissions\/([0-9a-f-]{36})$/i);
          if (submission) {
            file = 'functions/api/submissions/[id].ts';
            params = { id: submission[1] };
          }
          const profile = url.pathname.match(/^\/api\/profiles\/([^/]+)$/);
          if (profile) {
            file = 'functions/api/profiles/[handle].ts';
            params = { handle: decodeURIComponent(profile[1]) };
          }
          if (!file) return next();

          const module = await server.ssrLoadModule(path.resolve(file));
          const method = (request.method || 'GET').toUpperCase();
          const suffix = method.charAt(0) + method.slice(1).toLowerCase();
          const handler = module[`onRequest${suffix}`];
          if (!handler) {
            response.statusCode = 405;
            response.end(JSON.stringify({ error: 'Method not allowed' }));
            return;
          }

          const chunks = [];
          for await (const chunk of request) chunks.push(chunk);
          const body = Buffer.concat(chunks);
          const apiRequest = new Request(url, {
            method,
            headers: request.headers,
            body: ['GET', 'HEAD'].includes(method) ? undefined : body,
          });

          const result = await handler({
            request: apiRequest,
            env,
            params,
            waitUntil() {},
          });

          response.statusCode = result.status;
          result.headers.forEach((value, key) => response.setHeader(key, value));
          response.end(Buffer.from(await result.arrayBuffer()));
        } catch (error) {
          console.error('[dev-api]', error);
          if (!response.headersSent) {
            response.statusCode = 500;
            response.setHeader('Content-Type', 'application/json');
          }
          response.end(JSON.stringify({ error: 'Local API error' }));
        }
      });
    },
  };
}
