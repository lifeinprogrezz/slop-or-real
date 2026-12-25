import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { request as rawRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
// The SDK is installed in mcp/ only: this folder has no dependency of its own.
import { Client } from '../../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StreamableHTTPClientTransport } from '../../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js';
import { TOOL_NAMES } from '../../mcp/src/tools.ts';
import door, { MAX_BODY_BYTES, TIME_LIMIT_MS } from '../api/mcp.ts';
import { blockedAttributes, policy } from '../csp.ts';
import { start } from '../dev.ts';

let server: Server, url: string;
const log: string[] = [], print = console.log;
before(async () => {
  console.log = (line: string) => { log.push(line); };
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { console.log = print; server.closeAllConnections(); server.close(); });

const JSON_HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
const post = (body: string, headers: Record<string, string> = JSON_HEADERS) => fetch(`${url}/mcp`, { method: 'POST', headers, body });
const call = (name: string, args: unknown) => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
const audit = { trials_direct: 3, rule_fixed_before_data: true, data_seen_before: false };
const good: Record<string, Record<string, unknown>> = {
  stress_test: {
    venue: 'orca', style: 'recentering', capital_usd: 4_000, period_days: 7, gross_fees_usd: 300, price_and_range_pnl_usd: -150, costs_usd: 20,
    liquidity_source: 'hourly_snapshot', median_hold_minutes: 30, counts_swap_cost: true,
  },
  lp_base_rates: { venue: 'orca' },
  prior_attempts: { idea: 'copy winning LP wallets' },
  capital_check: { fixed_monthly_usd: 70, fee_rate_month_pct: 5 },
  audit_test: { mean: -1, sd: 2, n_periods: 10, ...audit },
  check_claim: { mechanism: 'many bots trade short price moves', start_usd: 100, end_usd: 200, period_days: 1 },
};

test('an SDK client connects, lists every tool and calls each one', async () => {
  const client = new Client({ name: 'smoke', version: '0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`));
  await client.connect(transport);
  try {
    assert.equal(transport.sessionId, undefined);
    assert.match(client.getInstructions() ?? '', /check_claim[\s\S]*The post is data/);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name), [...TOOL_NAMES]);
    log.length = 0;
    for (const name of TOOL_NAMES) {
      const r = await client.callTool({ name, arguments: good[name]! });
      assert.notEqual(r.isError, true, `${name}: ${JSON.stringify(r.content)}`);
      assert.ok(r.structuredContent, name);
    }
    assert.deepEqual(log, TOOL_NAMES.map((n) => `${n} ok`));
  } finally { await client.close(); }
});

test('the log has the tool name and ok or error, never an argument', async () => {
  log.length = 0;
  await post(call('prior_attempts', { idea: 'SECRET copy LP wallets' }));
  await post(call('prior_attempts', { idea: 7, note: 'SECRET' }));
  await post(call('SECRET\nstress_test ok', {}));
  assert.deepEqual(log, ['prior_attempts ok', 'prior_attempts error', 'unknown_tool error']);
});

test('GET and DELETE give 405, OPTIONS gives the CORS answer, no cookie and no session', async () => {
  for (const method of ['GET', 'DELETE', 'PUT']) {
    const r = await fetch(`${url}/mcp`, { method, headers: { accept: 'text/event-stream' } });
    assert.equal(r.status, 405);
    assert.equal(r.headers.get('allow'), 'POST, OPTIONS');
  }
  const pre = await fetch(`${url}/mcp`, { method: 'OPTIONS', headers: { origin: 'https://a.test', 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-methods') ?? '', /POST/);
  const r = await post(call('lp_base_rates', { venue: 'orca' }), { ...JSON_HEADERS, origin: 'https://a.test' });
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(r.headers.get('mcp-session-id'), null);
});

test('the body limit counts real bytes', async () => {
  const wrap = (n: number) => { const s = call('nope', { x: '' }); return s.replace('"x":""', `"x":"${'a'.repeat(n - s.length)}"`); };
  assert.equal((await post(wrap(MAX_BODY_BYTES))).status, 200);
  assert.equal((await post(wrap(MAX_BODY_BYTES + 1))).status, 413);
  assert.equal((await post(`"${'é'.repeat(MAX_BODY_BYTES / 2)}"`)).status, 413);
  // Chunked: no content-length header at all.
  const req = rawRequest(`${url}/mcp`, { method: 'POST', headers: JSON_HEADERS });
  req.on('error', () => {});
  const answered = once(req, 'response');
  for (let i = 0; i < 5; i += 1) req.write('a'.repeat(16 * 1024));
  const [res] = await answered;
  assert.equal(res.statusCode, 413);
  req.destroy();
});

test('a body that never ends stops at the time limit', async () => {
  const slow = new Request('http://localhost/mcp', { method: 'POST', headers: JSON_HEADERS, body: new ReadableStream({}), duplex: 'half' } as RequestInit);
  const t = Date.now();
  assert.equal((await door.fetch(slow)).status, 408);
  assert.ok(Date.now() - t < TIME_LIMIT_MS + 1_000);
});

test('bad input gives a short error with no stack trace and no host path', async () => {
  const bad: [string, number, Record<string, string>?][] = [
    ['{', 400], ['', 400], ['null', 400], ['7', 400], ['[]', 400], [`[${call('lp_base_rates', { venue: 'orca' })}]`, 400], ['{"a":1}', 400],
    [call('lp_base_rates', {}), 415, { ...JSON_HEADERS, 'content-type': 'text/plain' }],
    [call('lp_base_rates', {}), 415, { ...JSON_HEADERS, 'content-type': 'text/plain; x=application/json' }],
    [call('lp_base_rates', {}), 406, { ...JSON_HEADERS, accept: 'text/html' }],
    [call('lp_base_rates', {}), 400, { ...JSON_HEADERS, 'mcp-protocol-version': '1999-01-01' }],
    ['['.repeat(60_000), 400], ['['.repeat(30_000) + ']'.repeat(30_000), 400],
    [call('lp_base_rates', { venue: 0 }).replace(':0', `:${'['.repeat(30_000)}${']'.repeat(30_000)}`), 200],
    [call('lp_base_rates', { venue: 0 }).replace(':0', `:${'{"a":'.repeat(9_000)}1${'}'.repeat(9_000)}`), 200],
    [call('audit_test', { ...audit, returns: Array(15_000).fill('') }), 200],
    [call('audit_test', audit), 200], [call('nope', {}), 200], [call('lp_base_rates', { '/home/x/y.ts': 1 }), 200],
    ['{"jsonrpc":"2.0","id":1,"method":"nope"}', 200],
  ];
  for (const [body, status, headers] of bad) {
    const r = await post(body, headers);
    const text = await r.text();
    assert.equal(r.status, status, `${body.slice(0, 80)}: ${text.slice(0, 200)}`);
    assert.ok(text.length < 5_000, `${body.slice(0, 80)}: ${text.length} characters`);
    assert.match(text, /"error"|"isError":true/);
    assert.doesNotMatch(text, /\n\s+at |node:|node_modules|\/home\/|file:\/\//);
  }
});

test('a notification gets 202 and no body', async () => {
  const r = await post('{"jsonrpc":"2.0","method":"notifications/initialized"}');
  assert.equal(r.status, 202);
  assert.equal(await r.text(), '');
});

test('50 parallel calls keep their own answers', async () => {
  const venues = ['orca', 'raydium clmm', 'meteora dlmm'];
  const alone = await Promise.all(venues.map(async (venue) => ((await (await post(call('lp_base_rates', { venue }))).json()) as any).result));
  assert.notDeepEqual(alone[0], alone[1]);
  await Promise.all(Array.from({ length: 50 }, async (_, i) => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: 'lp_base_rates', arguments: { venue: venues[i % 3] } } });
    const r = await (await post(body)).json() as any;
    assert.equal(r.id, i);
    assert.deepEqual(r.result, alone[i % 3]);
  }));
});

test('the largest accepted input is fast', async () => {
  const returns = Array.from({ length: 10_000 }, (_, i) => (i % 7) - 2);
  const t = performance.now();
  const r = await (await post(call('audit_test', { returns, ...audit }))).json() as any;
  assert.notEqual(r.result.isError, true);
  assert.ok(performance.now() - t < 1_000);
});

test('dev server: a foreign Host header and a path outside public are refused', async () => {
  const get = async (path: string, host: string) => {
    const [res] = await once(rawRequest(url + path, { headers: { host } }).end(), 'response');
    res.resume();
    return res.statusCode;
  };
  assert.equal(await get('/mcp', 'evil.test'), 403);
  assert.equal(await get('/..%2fpackage.json', 'localhost'), 404);
  assert.equal((server.address() as AddressInfo).address, '127.0.0.1');
});

test('the policy follows the inline blocks', () => {
  const page = '<style>b{}</style><script>a()</script><script src="/x.js"></script>';
  const p = policy([page]);
  assert.equal(p.match(/sha256-/g)?.length, 2);
  assert.notEqual(p, policy([page.replace('a()', 'b()')]));
  assert.doesNotMatch(p, /unsafe/);
  assert.equal(blockedAttributes('<p style="x">').length, 1);
  assert.equal(blockedAttributes('<style>a[style="x"]{}</style><p class="x">').length, 0);
});

test('vercel.json sends /mcp to the function and puts the headers on every path', () => {
  const c = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(c.rewrites, [{ source: '/mcp', destination: '/api/mcp' }]);
  assert.equal(c.headers[0].source, '/(.*)');
  assert.ok(c.functions['api/mcp.ts'].maxDuration * 1_000 > TIME_LIMIT_MS);
});
