import 'dotenv/config';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';

/**
 * Local dev middleware so `npm run dev` serves the exact same Vercel Web API routes
 * under `/api/**` (using `server.ssrLoadModule`) with zero extra dev server required.
 */
function localVercelApiPlugin(): Plugin {
  return {
    name: 'iupod-local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url || '';
        if (!rawUrl.startsWith('/api/')) {
          return next();
        }

        const cleanPath = rawUrl.split('?')[0].replace(/^\/+/, '').replace(/\/+$/, '');
        const modulePath = path.resolve(process.cwd(), `${cleanPath}.ts`);
        if (!fs.existsSync(modulePath)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: `API route not found: /${cleanPath}` }));
          return;
        }

        try {
          const mod = await server.ssrLoadModule(modulePath);
          const method = (req.method || 'GET').toUpperCase();
          const handler = mod[method];
          if (typeof handler !== 'function') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Method ${method} not allowed.` }));
            return;
          }

          const chunks: Buffer[] = [];
          if (method !== 'GET' && method !== 'HEAD') {
            await new Promise<void>((resolve, reject) => {
              req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
              req.on('end', () => resolve());
              req.on('error', reject);
            });
          }

          const host = req.headers.host || 'localhost:3000';
          const fullUrl = `http://${host}${rawUrl}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) headers.append(k, item);
            } else if (typeof v === 'string') {
              headers.set(k, v);
            }
          }

          const webReq = new Request(fullUrl, {
            method,
            headers,
            body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
          });

          const webRes: Response = await handler(webReq);
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => {
            if (key.toLowerCase() === 'set-cookie') return;
            res.setHeader(key, value);
          });
          const getSetCookie = (webRes.headers as any).getSetCookie;
          if (typeof getSetCookie === 'function') {
            const setCookies: string[] = getSetCookie.call(webRes.headers);
            if (setCookies.length > 0) res.setHeader('Set-Cookie', setCookies);
          } else {
            const sc = webRes.headers.get('set-cookie');
            if (sc) res.setHeader('Set-Cookie', sc);
          }

          const arrayBuf = await webRes.arrayBuffer();
          res.end(Buffer.from(arrayBuf));
        } catch (err: any) {
          console.error('[local-vercel-api] error:', err);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Internal API error.' }));
        }
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), localVercelApiPlugin()],
    resolve: {
      alias: {
        '@': path.resolve('.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('@aivangogh/ph-address')) return 'vendor-ph-address';
              if (id.includes('three')) return 'vendor-three';
              if (id.includes('motion')) return 'vendor-motion';
              if (id.includes('@supabase')) return 'vendor-supabase';
              if (id.includes('lucide-react')) return 'vendor-icons';
              if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
            }
            if (id.includes('dailyAlmanacH1') || id.includes('dailyAlmanacH2')) {
              return 'data-almanac';
            }
            if (id.includes('iloiloMapPaths')) {
              return 'data-iloilo-map';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
