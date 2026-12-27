import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { wordCount } from '../src/core/text.ts';
import { loadTool, TOOL_NAMES } from '../src/tools.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const stress = {
  venue: 'orca', style: 'recentering', capital_usd: 4_000, period_days: 7, gross_fees_usd: 300,
  price_and_range_pnl_usd: -150, costs_usd: 20, liquidity_source: 'hourly_snapshot', median_hold_minutes: 30, counts_swap_cost: true,
};
const calls: Record<string, [Record<string, unknown>, (s: any) => void]> = {
  stress_test: [stress, (s) => { assert.equal(s.claimed_net_usd, 130); assert.ok(Math.abs(s.net_after_lines_usd.low + 39.2) < 0.02); }],
  lp_base_rates: [{ venue: 'orca' }, (s) => assert.equal(s.cell.share_below_holding_pct, 44.1)],
  prior_attempts: [{ idea: 'copy winning LP wallets' }, (s) => assert.ok(s.attempts.length > 0)],
  // 70 USD ÷ 5 % = 1,400
  capital_check: [{ fixed_monthly_usd: 70, fee_rate_month_pct: 5 }, (s) => { assert.equal(s.break_even_position_usd, 1400); assert.ok(s.source); }],
  // The mean is under 0, so the verdict does not depend on any statistic.
  audit_test: [{ mean: -1, sd: 2, n_periods: 10, trials_direct: 3, rule_fixed_before_data: true, data_seen_before: false },
    (s) => { assert.equal(s.verdict, 'below_hurdle'); assert.ok(s.source); }],
  // 10 wins of 1 %: 1.01^10 = 1.105. The claim is 34 times.
  check_claim: [{ mechanism: 'bots trade on their own', start_usd: 500, end_usd: 17_000, n_trades: 10, avg_win_pct: 1 },
    (s) => { assert.equal(s.verdict, 'contradicted'); assert.ok(s.source && s.as_of && s.scope); }],
};

test('stdio: the server lists six tools and answers each call', async () => {
  const client = new Client({ name: 'smoke', version: '0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path('../src/server.ts')], stderr: 'pipe' }));
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['audit_test', 'capital_check', 'check_claim', 'lp_base_rates', 'prior_attempts', 'stress_test']);
    for (const t of tools) {
      assert.equal(t.annotations?.readOnlyHint, true);
      assert.ok(Object.keys(t.inputSchema.properties ?? {}).length > 0, `${t.name}: the client sees no inputs`);
    }
    for (const name of TOOL_NAMES) {
      const [args, check] = calls[name]!;
      const r = await client.callTool({ name, arguments: args });
      const text = (r.content as { text: string }[])[0]?.text ?? '';
      assert.notEqual(r.isError, true, `${name}: ${text}`);
      assert.ok(text.length > 0 && wordCount(text) < 610, `${name}: ${wordCount(text)} words`);
      check(r.structuredContent);
    }
    const bad = await client.callTool({ name: 'stress_test', arguments: { ...stress, capital_usd: -1 } });
    assert.equal(bad.isError, true);
    const throws = await client.callTool({ name: 'audit_test', arguments: { trials_direct: 1, rule_fixed_before_data: true, data_seen_before: false } });
    assert.equal(throws.isError, true);
    assert.match(JSON.stringify(throws.content), /Give returns/);
  } finally {
    await client.close();
  }
});

test('a missing module gives a clear message', async () => {
  const t = await loadTool('capital_check', async () => { throw Object.assign(new Error('x'), { code: 'ERR_MODULE_NOT_FOUND' }); });
  const r = t.call({});
  assert.equal(r.ok, false);
  assert.match(r.text, /capital_check is not installed/);
});

test('CLI and server share one core', () => {
  const out = execFileSync(process.execPath, [path('../src/cli.ts'), 'stress_test', JSON.stringify(stress)], { encoding: 'utf8' });
  assert.equal(JSON.parse(out).claimed_net_usd, 130);
  const bad = spawnSync(process.execPath, [path('../src/cli.ts'), 'nope', '{}'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /stress_test/);
});
