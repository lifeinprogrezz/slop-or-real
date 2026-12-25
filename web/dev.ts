// Local server for a person who wants to try the page and /mcp together. Not for the public internet.
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { extname, join, sep } from 'node:path';
import { Readable } from 'node:stream';
import door from './api/mcp.ts';

const PUBLIC = join(import.meta.dirname, 'public');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
interface Config { headers: { headers: { key: string; value: string }[] }[] }

async function answer(req: IncomingMessage): Promise<Response> {
  // Another name in the Host header is a web page that points its own name at this machine.
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return new Response('Wrong host', { status: 403 });
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/mcp') {
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req) as ReadableStream;
    return door.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body, duplex: 'half' } as RequestInit));
  }
  try {
    const path = join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!path.startsWith(PUBLIC + sep)) throw new Error('outside');
    return new Response(await readFile(path), { headers: { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' } });
  } catch { return new Response('Not found', { status: 404 }); }
}

export async function start(port: number): Promise<Server> {
  const server = createServer(async (req, res) => {
    try {
      const r = await answer(req);
      // The same headers as the deploy, read each time, so that a policy that breaks the page shows here first.
      const config = JSON.parse(await readFile(join(import.meta.dirname, 'vercel.json'), 'utf8')) as Config;
      for (const h of config.headers.flatMap((x) => x.headers)) if (h.key !== 'Strict-Transport-Security') res.setHeader(h.key, h.value);
      r.headers.forEach((value, key) => res.setHeader(key, value));
      if (!req.complete) res.setHeader('connection', 'close');
      res.writeHead(r.status).end(Buffer.from(await r.arrayBuffer()));
    } catch { res.writeHead(500).end(); }
  });
  return new Promise((resolve, reject) => { server.once('error', reject).listen(port, '127.0.0.1', () => resolve(server)); });
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  await start(port);
  console.log(`Page: http://localhost:${port}   MCP: http://localhost:${port}/mcp`);
}
