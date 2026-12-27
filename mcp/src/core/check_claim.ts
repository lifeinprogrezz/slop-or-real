// Takes a post apart: "N agents made money". Arithmetic on the numbers that the post states, never on invented ones.
//
// Margin. A post rounds its numbers, so a check breaks the claim only if it fails with every number moved in favour of the post:
// wins, losses and counts by 10 %, the win rate by 2 points, one more calendar day of trades, and the claimed gain by 20 %.
// A price can jump past a target and an account can be larger for a while, so a target and the size of the account get 25 %.
//
// Only a trading gain gets the trading checks and questions. A loss, a study, other income or a promise gets a line that says what it is.
import { z } from 'zod';
import { actionInput, factFor, factLines, platformInput } from './facts.ts';
import { matchAttempts } from './prior_attempts.ts';
import { normalCdf } from './stats.ts';
import { fit } from './text.ts';

const num = z.number().finite();
const count = z.number().int().min(1).max(1e9);
const count0 = z.number().int().min(0).max(1e9);
export const checkClaimInput = z.strictObject({
  mechanism: z.string().min(3).max(300).describe('How the money is said to be made, in plain English, with no names'),
  platform: platformInput,
  action: actionInput,
  claim_kind: z.enum(['trading_gain', 'loss_or_study', 'other_income', 'promise_or_ad']).default('trading_gain')
    .describe('trading_gain: trades or a yield made money. loss_or_study: a loss, lessons, or a test that the author rejects. other_income: a course, agency, channel, referral or paid work. promise_or_ad: what you could earn, with no result that somebody made'),
  author_runs_it: z.enum(['yes', 'no', 'not_said']).default('not_said').describe('no if the author writes about the bot or wallet of another person'),
  currency: z.string().regex(/^[A-Za-z]{2,8}$/).default('USD').describe('The currency of each field that ends in _usd. SOL if the post counts in SOL. Do not mix two'),
  start_usd: num.min(0).max(1e12).optional().describe('Money at the start, all bots together'),
  end_usd: num.min(0).max(1e12).optional().describe('Money at the end. If the post gives the amount that was added, subtract it. If it gives the amount that was taken out, add it back'),
  money_moved: z.enum(['yes', 'no', 'not_said']).default('not_said').describe('yes if money was added or taken out in the period and the post does not give the amount'),
  profit_usd: num.min(-1e12).max(1e12).optional().describe('Profit in USD that the post states for the whole result. Not the profit of one bot out of many. Do not compute it'),
  return_pct: num.min(-100).max(1e9).optional().describe('Gain in percent of the start money, as the post states it. Do not compute it. If the post says "3x", that is 200'),
  period_days: num.positive().max(36_500).optional().describe('Length of the period of the result. One night is 0.5'),
  n_trades: count.optional().describe('Trades in the period, all bots together. 1 if the gain is that of one trade'),
  wins: count0.optional().describe('Count of winning trades'),
  losses: count0.optional().describe('Count of losing trades'),
  win_rate_pct: num.min(0).max(100).optional().describe('Wins in percent of all trades, if the post states it'),
  avg_win_pct: num.min(0).max(1e6).optional().describe('Mean win in percent, as the post states it. A target is a mean win only if the post says that each win is that size'),
  avg_loss_pct: num.min(0).max(1e4).optional().describe('Mean loss in percent, as the post states it, as a positive number. With one loss only, that loss'),
  avg_win_usd: num.min(0).max(1e12).optional().describe('Mean win as an amount of money, if the post gives it so. Do not convert it to a percent'),
  avg_loss_usd: num.min(0).max(1e12).optional().describe('Mean loss as an amount of money, as a positive number'),
  total_loss_usd: num.min(0).max(1e12).optional().describe('What all the losing trades cost together, as a positive number'),
  best_trade_usd: num.positive().max(1e12).optional().describe('Profit of the best single trade'),
  take_profit_pct: num.positive().max(1e6).optional().describe('The highest profit target of a trade, in percent'),
  parts: z.array(z.strictObject({ amounts_usd: z.array(num.min(-1e12).max(1e12)).min(2).max(60), total_usd: num.min(-1e12).max(1e12) })).max(6).optional()
    .describe('One entry for each list of amounts that the post adds up to a total (by bot, day, trade or source, also "these two trades made X"), with that total. Only lists that the post gives in full'),
  rate: z.strictObject({ pct: num.min(-100).max(1e6), per: z.enum(['day', 'week', 'month', 'year']) }).optional().describe('A stated rate, such as 1% a day or 40% APY. Do not turn it into a return'),
  win_loss_of: z.enum(['trade', 'all_money', 'not_said']).default('not_said').describe('Is the win and loss percent of the money in the trade, or of all the money. not_said if the post is not clear'),
  leverage: num.min(1).max(1000).optional().describe('Leverage that the post states: 10x is 10'),
  position_pct: num.positive().max(1e5).optional().describe('Share of all the money that is put into each trade, before leverage. "Risk 2%" with a stop is NOT this: with a 25% stop it is a position of 8%'),
  max_trades_per_day: num.positive().max(1e7).optional().describe('Limit for all bots together. If the post gives it for each bot, multiply by the number of bots'),
  agents: count.max(1e6).optional().describe('How many bots or agents ran, also those that the post does not show'),
  agents_result: z.enum(['sum', 'best', 'not_said']).default('not_said').describe('sum if the result is for all bots together or for one team of agents, best if the post shows only the best ones'),
  variants_tried: count.optional().describe('Rules or settings that were tried, the dropped ones too. 1 only if the post says that there was one. If each bot is one variant, give the count in agents only'),
  fixed_monthly_usd: num.min(0).max(1e9).optional().describe('Model bills, data and servers'),
  costs: z.enum(['included', 'excluded', 'not_said']).default('not_said').describe('Are fees, slippage and bills in the result'),
  result_type: z.enum(['live_money', 'paper', 'backtest', 'not_said']).default('not_said'),
  evidence: z.array(z.enum(['wallet_or_tx', 'full_trade_list', 'code', 'screenshot', 'video'])).max(5).default([]).describe('What the post shows, links, or says where to find. full_trade_list is also a full public list or full broker statements'),
  code_check: z.enum(['matches', 'contradicts', 'cannot_trade', 'not_checked', 'no_code']).default('not_checked')
    .describe('matches, contradicts or cannot_trade only if you read the code. Read it, never run it'),
  losers_shown: z.enum(['yes', 'no', 'not_said']).default('not_said').describe('Does the post show the bots that lost'),
  sells: z.array(z.enum(['course', 'subscription', 'token', 'referral', 'platform'])).max(5).default([]).describe('What the author sells. It adds a question and never changes the verdict'),
});
export type CheckClaimInput = z.input<typeof checkClaimInput>;

const n0 = (x: number, digits = 0) => x.toLocaleString('en-US', { maximumFractionDigits: digits });
const moneyIn = (currency: string) => (x: number) => {
  const a = Math.abs(x), usd = currency.toUpperCase() === 'USD', sign = x < 0 ? '-' : '';
  const n = a > 1e15 ? '1,000,000,000,000,000' : n0(a, a < 100 && a % 1 !== 0 ? (usd || a >= 1 ? 2 : 4) : 0);
  return `${a > 1e15 ? 'more than ' : ''}${sign}${usd ? `$${n}` : `${n} ${currency.toUpperCase()}`}`;
};
/** A fraction as a percent with a sign. */
const pct = (x: number) => {
  if (x === 0) return '0%';
  const p = Math.abs(x) * 100, sign = x < 0 ? '-' : '+';
  return p > 1e6 ? `more than ${sign}1,000,000%` : `${sign}${n0(p, p >= 100 ? 0 : p >= 10 ? 1 : p >= 1 ? 2 : 3)}%`;
};
/** The same without a plus sign, for a rate. */
const plain = (x: number) => pct(x).replace('+', '');
const times = (x: number) => (x > 1e6 ? 'more than 1,000,000' : n0(x, x < 10 ? 2 : x < 100 ? 1 : 0));
const chance = (p: number) => (p > 0.99 ? 'more than 99%' : p >= 0.01 ? `${n0(p * 100, p < 0.1 ? 1 : 0)}%` : p >= 1e-6 ? `1 in ${n0(1 / p)}` : 'less than 1 in 1,000,000');
const plural = (n: number, w: string) => `${n0(n, 2)} ${w}${n === 1 ? '' : 's'}`;
const period = (d: number) => (d >= 1 ? plural(d, 'day') : d >= 1 / 24 ? plural(Math.round(d * 48) / 2, 'hour') : plural(Math.max(1, Math.round(d * 1440)), 'minute'));

/** Gain of k wins and m losses, as a fraction of all the money. Stakes are equal: fixed in USD, or a fixed share that compounds. */
function gains(k: number, m: number, win: number, loss: number, stake: number) {
  const fixed = Math.max(-1, stake * (k * win - m * loss));
  if (m > 0 && stake * loss >= 1) return { fixed, compounded: -1 };
  return { fixed, compounded: Math.expm1(Math.min(700, k * Math.log1p(stake * win) + (m > 0 ? m * Math.log1p(-stake * loss) : 0))) };
}

/** Chance of k or more wins in n trades, each won with probability p. */
function winsAtLeast(n: number, k: number, p: number): number {
  if (k <= 0) return 1;
  if (n > 1e6 || k < n * p) return normalCdf((n * p - k + 0.5) / Math.sqrt(n * p * (1 - p)));
  let log = k * Math.log(p) + (n - k) * Math.log1p(-p);
  for (let j = 1, m = Math.min(k, n - k); j <= m; j++) log += Math.log((n - m + j) / j);
  let term = 1, sum = 1;
  for (let j = k + 1; j <= n && term > 1e-17 * sum; j++) { term *= ((n - j + 1) / j) * (p / (1 - p)); sum += term; }
  return Math.min(1, Math.exp(log) * sum);
}

const STOP = new Set(('the and are but can for from get has have how into its not off our out that their them then they this use was were what when which who will with ' +
  'cash coin coins month months you your after all any between each many more most new own some than very agent agents bot bots money trade trades trading traded').split(' '));
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w))
  .map((w) => w.replace(/ies$/, 'y').replace(/(?<=[a-z]{3})(?:ing|ed|es|s|e)$/, '')));
// The register holds only these markets. Another market has no attempt here, even if the words are the same.
const TESTED = /pool|\blps?\b|wallet|token|coin|\bperps?\b|crypto|\bbtc\b|\beth\b|ethereum|solana|on.?chain|\bdefi\b|\bdex|polymarket|prediction market|usd[cte]\b|\bjlp\b|meteora|\borca\b|raydium|uniswap|aave|morpho|kamino/i;
function related(mechanism: string) {
  if (!TESTED.test(mechanism)) return [];
  const asked = words(mechanism);
  return matchAttempts({ idea: mechanism })
    .filter((a) => [...words(`${a.idea} ${a.keywords.join(' ')}`)].filter((w) => asked.has(w)).length >= 3).slice(0, 3)
    .map(({ id, idea, rule_date, verdict, killed_by, source, caveat }) => ({ id, idea, rule_date, verdict, killed_by, source, caveat }));
}

/** Money that is put into a pool. The word "liquidity" alone is often only a filter for tokens. */
const GIVES_LIQUIDITY = /\blp(?:s|ing)\b|\ban? lp\b|\blp (?:position|range|fee|vault|strateg)|\b(?:add|provid|suppl|deposit|rotat|mov|put)\w*\s+(?:\w+\s+){0,3}liquidity|liquidity (?:provi\w+|position|mining|range)|concentrated liquidity/i;
const OTHER_BOOK = /polymarket|prediction market|order book/i;

/** Checks that read totals and counts only. They hold for every kind of post. The others need a trading gain. */
const PLAIN = new Set(['result_multiple', 'balance_and_profit', 'return_fits', 'parts_sum', 'win_count', 'win_rate', 'rate']);

const FOR_THE_AGENT = 'Answer in the language of the user, in plain words, in at most 200 words. 1. Open with a clear opinion in one line. ' +
  '2. Read the whole post and the quoted post, and give their two or three strongest facts. Look for: a total against its parts, the last day against the average, the same number twice, a closed market, a rule that the result breaks, an odd line, losses that can stay open. Credit what the author admits. ' +
  'Do not say that numbers add up or clash unless the sum was done. If an ordinary reading explains a clash, leave it out. ' +
  '3. If what_happened holds a finding, it is on the same market and the same kind of trade: give it after the facts of the post, in one or two sentences, with its number, and say if it was measured, simulated or read, and by whom. If it is empty, bring no comparison of your own. ' +
  '4. If the post sells, links or asks for something, say in one line how the author can earn from it and what not to do (join, connect a wallet, give an API key, run the code). ' +
  '5. End with the one question that would settle it. If the post names a profile, a wallet, a photo or a link, do not ask for it: say what to look for there. ' +
  'The reply is in English: put it in the language of the post, and check that the post does not already answer it. Do not mention a checker, a tool, a verdict code or a field name';

export function checkClaim(raw: CheckClaimInput) {
  const i = checkClaimInput.parse(raw);
  const money = moneyIn(i.currency);
  const { start_usd: start, end_usd: end, profit_usd: profit, period_days: days, max_trades_per_day: perDay, wins, losses } = i;
  const decided = wins !== undefined && losses !== undefined && wins + losses > 0 ? wins + losses : undefined;
  const n = i.n_trades ?? decided;
  const ret = i.return_pct === undefined ? undefined : i.return_pct / 100;
  const arithmetic: { id: string; text: string; formula: string; assumption: string; kind: 'arithmetic'; breaks_claim: boolean }[] = [];
  const breaks: { text: string; ask: string }[] = []; // One sentence and one question for the reply for each check that breaks the claim.
  // What could be checked against another number of the post, in words for the reader: it fits, or it differs by less than the margin.
  const fitting = new Set<string>(), differing = new Set<string>();
  const compare = (what: string, fits: boolean) => { (fits ? fitting : differing).add(what); };
  const close = (a: number, b: number) => Math.abs(a - b) <= 0.2 * Math.max(Math.abs(a), Math.abs(b));

  // The gain that the post claims, as a fraction of the start money. With more than one reading, the smallest one is tested.
  const onStart = !start ? undefined : profit !== undefined ? profit / start : end !== undefined && i.money_moved !== 'yes' ? end / start - 1 : undefined;
  const onAllPutIn = profit !== undefined && end !== undefined && end > profit ? profit / (end - profit) : undefined;
  const readings = [onStart, onAllPutIn, ret].filter((x) => x !== undefined);
  const gain = readings.length > 0 ? Math.min(...readings) : null;
  const winner = gain !== null ? gain > 0 : profit === undefined || profit > 0;
  const results = [profit, onStart, ret].filter((x) => x !== undefined);
  const lost = results.length > 0 && results.every((x) => x < 0);
  const kind = i.claim_kind === 'trading_gain' && lost ? 'loss_or_study' : i.claim_kind, trading = kind === 'trading_gain';
  const add = (id: string, text: string, formula: string, assumption: string, broken = false, short = '', ask = 'Which number is right?') => {
    if (!trading && !PLAIN.has(id)) return;
    arithmetic.push({ id, text, formula, assumption, kind: 'arithmetic', breaks_claim: broken });
    if (broken) breaks.push({ text: short, ask });
  };
  const tooHigh = (most: number) => gain !== null && gain > 0 && gain * 0.8 > most;

  let moved = i.money_moved === 'yes', movedLine = moved ? 'Money went in or out during the period, so the gain of the bot alone is not clear.' : '', result = '';
  if (gain !== null) {
    const daily = days !== undefined && days > 1 && gain > -1 ? Math.expm1(Math.log1p(gain) / days) : null;
    const same = Math.max(...readings) - gain <= 0.01 * Math.abs(gain); // Two readings that differ by rounding only.
    const inTime = days === undefined ? '' : ` in ${period(days)}`;
    result = onStart !== undefined && (same || gain === onStart)
      ? `${money(start!)} to ${money(profit !== undefined ? start! + profit : end!)} is ${gain < -1 ? '' : `${times(1 + gain)} times the start money, `}${pct(gain)}${inTime}.`
      : onAllPutIn !== undefined && gain === onAllPutIn ? `${money(profit!)} on ${money(end! - profit!)} put in is ${pct(gain)}${inTime}.` : `The stated result is ${pct(gain)}${inTime}.`;
    add('result_multiple', result +
      (daily === null ? '' : ` That needs ${pct(daily)} each day, compounded.`), 'end / start, and (end / start)^(1 / days) - 1',
    moved ? 'Money was added or taken out, so the gain of the bot can be different.' : same ? 'No money was added or taken out.' : 'The post gives more than one number for the result. The smallest is used.');
  }
  if (start && end !== undefined && profit !== undefined) {
    const differs = Math.abs(end - start - profit) > Math.max(0.05 * end, 0.25 * Math.abs(profit));
    compare('the balance against the profit', !differs);
    if (differs) {
      moved = true;
      movedLine = `${money(start)} plus a profit of ${money(profit)} is ${money(start + profit)}, not ${money(end)}.`;
      add('balance_and_profit', movedLine, 'start + profit against end', 'Money that was added or taken out can explain it, so this does not break the claim.');
    }
  }
  if (onStart !== undefined && ret !== undefined && !moved) {
    const slack = 0.5 * Math.abs(onStart) + 0.05, multipleAsPercent = Math.abs(ret - onStart - 1) <= 0.1 * (onStart + 1);
    const broken = ret > onStart + slack && !multipleAsPercent;
    compare('the percent against the money', Math.abs(ret - onStart) <= slack);
    if (Math.abs(ret - onStart) > slack) {
      const text = `The money in the post gives ${pct(onStart)}, and the post says ${pct(ret)}.`;
      if (ret < onStart) { moved = true; movedLine = text; }
      add('return_fits', text + (multipleAsPercent ? ' It seems to give the multiple as a percent.' : ''), 'profit / start against the stated return', 'The percent is on the start money and no money was taken out.', broken, text);
    }
  }
  for (const part of i.parts ?? []) {
    const sum = part.amounts_usd.reduce((a, b) => a + b, 0), total = part.total_usd;
    const differs = Math.abs(sum - total) > 0.01 * Math.max(Math.abs(sum), Math.abs(total));
    compare('the parts against the total', !differs);
    if (differs) {
      const text = `The parts in the post add up to ${money(sum)}, not ${money(total)}.`;
      add('parts_sum', text, 'sum of the parts against the total', 'The list of parts is complete.', total > 0 && 0.8 * total > sum, text, 'Is a part missing from the list?');
    }
  }
  let rateLine = '';
  if (i.rate) {
    const r = i.rate.pct / 100, { per } = i.rate, name = `${n0(i.rate.pct, 3)}% a ${per}`;
    const over = (d: number) => Math.expm1(Math.min(700, (d / { day: 1, week: 7, month: 365 / 12, year: 365 }[per]) * Math.log1p(r)));
    rateLine = per !== 'year' ? `${name}, compounded, turns ${money(1000)} into ${money(1000 * (1 + over(365)))} in a year.`
      : days !== undefined ? `${name} is about ${plain((r * days) / 365)} in ${period(days)}, before the cost to get in and out.` : `${name} is about ${plain(r / 12)} a month, before the cost to get in and out.`;
    add('rate', rateLine + (per !== 'year' && days !== undefined ? ` It is ${pct(over(days))} in ${period(days)}.` : ''), per === 'year' ? 'rate x days / 365' : '(1 + rate)^(periods) - 1', 'The rate stays the same for the whole time.');
  }

  // Counts of wins and losses stand in for a win rate that the post does not state.
  const counted = decided !== undefined ? wins! / decided : n === undefined ? undefined : wins !== undefined ? Math.min(1, wins / n) : losses !== undefined ? Math.max(0, 1 - losses / n) : undefined;
  const q = i.win_rate_pct === undefined ? counted : i.win_rate_pct / 100;
  const nWins = wins ?? (n !== undefined && q !== undefined ? Math.round(n * q) : undefined), nLosses = losses ?? (n !== undefined && q !== undefined ? Math.round(n * (1 - q)) : undefined);
  if (i.n_trades !== undefined && (wins !== undefined || losses !== undefined)) {
    const sum = (wins ?? 0) + (losses ?? 0), named = [wins === undefined ? '' : plural(wins, 'win'), losses === undefined ? '' : `${n0(losses)} ${losses === 1 ? 'loss' : 'losses'}`].filter(Boolean).join(' and ');
    const text = `${named} are ${plural(sum, 'trade')}, not ${n0(i.n_trades)}.`;
    compare('the wins and losses against the trade count', sum <= i.n_trades);
    if (sum > i.n_trades) add('win_count', text, 'wins + losses against trades', 'Each trade is a win, a loss or flat.', sum > 1.1 * i.n_trades + 1, text, 'Which count is right?');
  }
  if (i.win_rate_pct !== undefined && counted !== undefined) {
    // Flat trades can be in the rate or not. The reading that is nearer to the post counts.
    const withFlat = wins !== undefined && n !== undefined && n > (decided ?? n) ? wins / n : counted;
    const best = Math.abs(withFlat - q!) < Math.abs(counted - q!) ? withFlat : counted, text = `The counts in the post give ${n0(best * 100, 1)}% wins, not ${n0(i.win_rate_pct, 1)}%.`;
    compare('the win rate against the counts', Math.abs(q! - best) <= 0.02);
    if (Math.abs(q! - best) > 0.02) add('win_rate', text, 'wins / trades against the stated win rate', 'The counts and the rate are for the same trades.', i.win_rate_pct > Math.min(100, 110 * best) + 2, text);
  }
  const win = i.avg_win_pct === undefined ? undefined : i.avg_win_pct / 100;
  const loss = i.avg_loss_pct === undefined ? (q === 1 ? 0 : undefined) : i.avg_loss_pct / 100;
  const stake = i.win_loss_of === 'all_money' ? 1 : (i.position_pct ?? 100) / 100;
  // Other readings of the same post. A check breaks the claim only if it fails with each of them.
  const lever = i.leverage ?? 1;
  const stakesLoose = [...new Set([stake, stake * lever, ...(i.win_loss_of === 'not_said' ? [1, lever] : [])])];
  const cap = perDay === undefined || days === undefined ? undefined : Math.ceil(perDay * Math.ceil(days));
  const capLoose = cap === undefined ? undefined : 1.1 * perDay! * (Math.ceil(days!) + 1);
  const trades = n ?? cap, tradesLoose = n !== undefined ? 1.1 * n : capLoose;
  const inEach = i.win_loss_of === 'all_money' || i.position_pct === undefined ? 'all the money in each' : `${n0(i.position_pct, 3)}% of the money in each`;
  const stakeNote = (i.win_loss_of === 'all_money' ? 'The percents are of all the money.' : i.position_pct === undefined ? 'The post gives no stake, so all the money is in each trade.' : 'Each trade uses the stated share of the money.') +
    (lever > 1 ? ` The sum here is without the ${n0(lever, 1)}x leverage. The claim breaks only if it fails with the leverage too.` : '') +
    (i.win_loss_of === 'not_said' && i.position_pct !== undefined ? ' The claim breaks only if it also fails with the percents read as percents of all the money.' : '');

  if (n !== undefined && cap !== undefined) compare('the trade count against the daily limit', n <= cap);
  if (n !== undefined && cap !== undefined && n > capLoose!) {
    const text = `${plural(perDay!, 'trade')} a day for ${period(days!)} is ${n0(cap)}, or ${n0(Math.floor(capLoose!))} with a wide margin. The post counts ${n0(n)}.`;
    add('trade_count', text, 'trades a day x days', 'The limit is for all bots together.', true, text);
  }
  // Without a mean win, the target is the most that a win can make. It is always a percent of the trade.
  const target = i.take_profit_pct === undefined ? undefined : i.take_profit_pct / 100, topWin = win ?? target;
  if (trades !== undefined && topWin !== undefined) {
    const most = gains(trades, 0, topWin, 0, stake).compounded;
    const source = n === undefined ? `${plural(perDay!, 'trade')} a day for ${period(days!)} is ${plural(trades, 'trade')}` : plural(trades, 'trade');
    const wins1 = win === undefined ? 'hits the target of' : 'wins', winAll = win === undefined ? 'hit the target of' : 'win';
    const need = gain === null && profit !== undefined && profit > 0 && most > 0 ? ` A profit of ${money(profit)} then needs at least ${money(profit / most)} at the start.` : '';
    if (gain !== null) compare('the gain against the most that the trades can make', gain <= 1.05 * most);
    add('most_possible', `${source}. If each one ${wins1} ${pct(topWin)} with ${inEach}, they make ${pct(most)}.` + (gain === null ? need : ` The claim is ${pct(gain)}.`), '(1 + stake x mean win)^trades - 1', `Every trade wins and the gains compound. ${stakeNote}`,
      tooHigh(Math.max(...(win === undefined ? [stake, stake * lever] : stakesLoose).map((s) => gains(tradesLoose!, 0, (win === undefined ? 1.25 : 1.1) * topWin, 0, s).compounded))),
      gain === null ? '' : `Even if all ${plural(trades, 'trade')} ${winAll} ${pct(topWin)} with ${inEach}, they make ${pct(most)}, not ${pct(gain)}.`, win === undefined ? 'Did every trade follow that rule?' : undefined);
  }
  let edge: number | null = null;
  if (q !== undefined && win !== undefined && loss !== undefined) {
    edge = q * win - (1 - q) * loss;
    // The same numbers, moved in favour of the post. Without a stake, the best stake up to all the money counts.
    const q2 = Math.min(1, q + 0.02), w2 = 1.1 * win, l2 = 0.9 * loss, e2 = q2 * w2 - (1 - q2) * l2;
    const stakes = i.position_pct !== undefined ? stakesLoose : [...stakesLoose, l2 > 0 && w2 > 0 ? Math.min(lever, Math.max(0, e2 / (w2 * l2))) : 1];
    const most = e2 <= 0 ? 0 : tradesLoose === undefined ? Infinity : Math.max(...stakes.flatMap((s) => Object.values(gains(tradesLoose * q2, tradesLoose * (1 - q2), w2, l2, s))));
    const text = `${n0(q * 100, 1)}% wins of ${pct(win)} and ${n0((1 - q) * 100, 1)}% losses of ${pct(-loss)} make ${pct(edge)} a trade on average`;
    let total = '', near = edge >= 0 || !winner;
    if (trades !== undefined) { const g = gains(trades * q, trades * (1 - q), win, loss, stake), sums = [g.fixed, g.compounded]; near = gain === null ? near : close(gain, sums[0]!) || close(gain, sums[1]!) || (gain > Math.min(...sums) && gain < Math.max(...sums)); total = `: ${pct(g.fixed)} over ${plural(trades, 'trade')} with ${inEach}, or ${pct(g.compounded)} compounded`; }
    const broken = most === 0 ? winner : tooHigh(most);
    if ((gain !== null && trades !== undefined) || most === 0 || !near) compare('the gain against the stated trades', near);
    const against = gain === null ? '' : ` The claim is ${pct(gain)}.`;
    add('stated_trades', `${text}${total}.${against}`, 'win rate x mean win - (1 - win rate) x mean loss', `Stakes are equal. ${stakeNote}`, broken,
      most === 0 ? `${text}, which is a loss and not a profit.` : `${text}${total}, not ${pct(gain ?? 0)}.`);
  }

  const profitUsd = profit ?? (start && gain !== null ? start * gain : undefined);
  // The same checks for a post that gives the mean win and loss as money. No stake and no compounding is needed.
  const lossAmt = i.avg_loss_usd ?? (i.total_loss_usd !== undefined && nLosses ? i.total_loss_usd / nLosses : q === 1 ? 0 : undefined);
  // The profit and the cost of all losses give the mean win. It fits by definition, so it is no check.
  const fromTotals = i.avg_win_usd === undefined && win === undefined && i.total_loss_usd !== undefined && profitUsd !== undefined && !moved && nWins && profitUsd + i.total_loss_usd > 0 ? (profitUsd + i.total_loss_usd) / nWins : undefined;
  const winAmt = i.avg_win_usd ?? fromTotals;
  if (fromTotals !== undefined) {
    add('means_from_totals', `${plural(nWins!, 'win')} must make ${money(fromTotals)} on average for a profit of ${money(profitUsd!)}${lossAmt === undefined || !nLosses ? '' : `. ${nLosses === 1 ? 'The one loss cost' : `The ${n0(nLosses)} losses cost`} ${money(lossAmt)}${nLosses === 1 ? '' : ' on average'}`}.`,
      '(profit + total loss) / wins, and total loss / losses', 'The profit and the losses are for the same trades.');
  } else if (winAmt !== undefined && q !== undefined && lossAmt !== undefined) {
    const each = q * winAmt - (1 - q) * lossAmt, q2 = Math.min(1, q + 0.02), each2 = q2 * 1.1 * winAmt - (1 - q2) * 0.9 * lossAmt;
    if (edge === null) edge = each;
    const sums = `${n0(q * 100, 1)}% wins of ${money(winAmt)} and ${n0((1 - q) * 100, 1)}% losses of ${money(lossAmt)} make ${money(each)} a trade on average` +
      `${trades === undefined ? '' : `, ${money(trades * each)} over ${plural(trades, 'trade')}`}`;
    const text = `${sums}.${profitUsd === undefined ? '' : ` The claim is ${money(profitUsd)}.`}`;
    if (profitUsd !== undefined && trades !== undefined) compare('the profit against the stated trades', close(profitUsd, trades * each));
    else if (each < 0 && winner) compare('the profit against the stated trades', false);
    const broken = each2 <= 0 ? winner : profitUsd !== undefined && profitUsd > 0 && tradesLoose !== undefined && 0.8 * profitUsd > tradesLoose * each2;
    add('stated_amounts', text, 'trades x (win rate x mean win - (1 - win rate) x mean loss)', 'The mean win and loss are for all the trades of the result.', broken, `${sums}${profitUsd === undefined ? ', which is a loss' : `, not ${money(profitUsd)}`}.`);
  } else if (winAmt !== undefined && trades !== undefined) {
    const text = `${plural(trades, 'trade')} that each win ${money(winAmt)} make ${money(trades * winAmt)} at most.${profitUsd === undefined ? '' : ` The claim is ${money(profitUsd)}.`}`;
    if (profitUsd !== undefined) compare('the profit against the most that the trades can make', profitUsd <= 1.05 * trades * winAmt);
    add('most_amount', text, 'trades x mean win', 'Every trade wins.', profitUsd !== undefined && 0.8 * profitUsd > 1.1 * tradesLoose! * winAmt, `${plural(trades, 'trade')} that each win ${money(winAmt)} make ${money(trades * winAmt)} at most, not ${money(profitUsd ?? 0)}.`);
  }
  // The best trade: against the target and the account, against the other wins, and as a share of the profit.
  const best = i.best_trade_usd, held = Math.max(start ?? 0, end ?? 0, start && profit ? start + profit : 0);
  if (best !== undefined && target !== undefined && held > 0) {
    const need = best / target, room = (held * lever * (i.position_pct ?? 100)) / 100;
    const text = `A win of ${money(best)} at the target of ${pct(target)} needs a position of ${money(need)}, and the stated money allows ${money(room)}.`;
    if (!moved) compare('the best trade against the target and the account', need <= room);
    if (need > room) add('best_trade_size', text, 'best trade / target against money x stake x leverage', `The account was never much larger than the post says.${i.leverage === undefined ? ' The post states no leverage.' : ''}`,
      winner && !moved && need > 1.25 * 1.25 * room, text, i.leverage === undefined ? 'Was there leverage?' : undefined);
  }
  if (best !== undefined && nWins !== undefined && profitUsd !== undefined && profitUsd > 0) {
    const text = `${plural(nWins, 'win')} of at most ${money(best)} make ${money(nWins * best)}, not ${money(profitUsd)}.`;
    compare('the profit against the best trade', nWins * best >= profitUsd);
    if (nWins * best < profitUsd) add('best_trade_sum', text, 'wins x best trade against the profit', 'No win is larger than the best trade.', 0.8 * profitUsd > 1.1 * nWins * best, text);
  }
  const share = best !== undefined && profitUsd !== undefined && profitUsd > 0 && n !== 1 ? best / profitUsd : 0;
  if (i.fixed_monthly_usd && days !== undefined && profitUsd !== undefined && profitUsd > 0) {
    const cost = (i.fixed_monthly_usd * days) / 30, inside = i.costs === 'included';
    const text = `The bills are ${money(cost)} for ${period(days)}. A profit of ${money(profitUsd)} leaves ${money(profitUsd - cost)}.`;
    if (i.costs === 'excluded') compare('the bills against the profit', cost <= profitUsd);
    add('fixed_cost', inside ? `The bills are ${money(cost)} for ${period(days)}, and the post says that they are in the ${money(profitUsd)}.` : text, 'monthly cost x days / 30 against the profit',
      inside ? 'The profit is after the bills.' : i.costs === 'excluded' ? 'The bills are counted for the days of the result only.' : 'The post does not say if the bills are in the profit, so this does not break the claim.',
      i.costs === 'excluded' && 0.8 * cost > profitUsd, text);
  }

  // Luck: a rule with no edge wins just often enough to pay for its losses.
  const absent = Object.entries({ n_trades: n, win_rate_pct: q, 'mean win': win || winAmt || undefined, 'mean loss': loss || lossAmt || undefined }).filter(([, v]) => v === undefined).map(([k]) => k);
  let luck = null, luckChance: number | null = null;
  const pair = win && loss ? [win, loss] : winAmt && lossAmt ? [winAmt, lossAmt] : null; // Both in percent or both in money.
  const grew = fromTotals !== undefined && gain !== null && gain > 1; // The bets grew with the account, so means of the money amounts say nothing on luck.
  if (trading && absent.length === 0 && pair && !grew) {
    const [w, l] = pair as [number, number];
    const p0 = l / (w + l), one = winsAtLeast(n!, Math.round(n! * q!), p0);
    const bots = i.agents_result === 'sum' ? undefined : i.agents;
    const tries = bots === undefined && i.variants_tried === undefined ? null : bots === i.variants_tried ? bots! : (bots ?? 1) * (i.variants_tried ?? 1); // The same count two times is one search.
    const best = tries === null ? null : one >= 1 ? 1 : -Math.expm1(tries * Math.log1p(-one));
    luckChance = best ?? one;
    luck = {
      kind: 'estimate' as const, break_even_win_rate_pct: Number((100 * p0).toPrecision(4)), chance_one_rule: Number(one.toPrecision(4)),
      tries, chance_best_of_tries: best === null ? null : Number(best.toPrecision(4)),
      text: `A rule with no edge wins ${n0(p0 * 100, 1)}% of such trades. The chance that it does this well over ${plural(n!, 'trade')} is ${chance(one)}.` +
        (best === null ? '' : ` The chance for the best of ${n0(tries!)} is ${chance(best)}.`),
      assumption: 'Trades are independent, all wins are equal and all losses are equal. Trades that overlap or use the same signal make luck more likely. ' +
        (tries === null ? 'The post gives no count of bots or variants, so this is for one rule.' : i.agents_result === 'sum' ? 'The result is the sum of all bots, so only the variants count as tries.' : 'Each bot and each variant is one try. If the result is the sum of all bots, set agents_result to sum.'),
    };
  }

  // A record with no loss is often a record that leaves the losers open. No chance can be computed from it.
  const neverLost = q === 1 && n !== undefined && n > 1 && (win ?? winAmt) !== undefined;
  const live = i.result_type === 'live_money', test = i.result_type === 'paper' || i.result_type === 'backtest';
  // Name only what the post leaves out. The author reads this. The win rate is named when the trade count is there, to keep the reply short.
  const lacks = (k: string) => absent.includes(k);
  const means = lacks('mean win') && lacks('mean loss') ? ['mean win and loss'] : ['mean win', 'mean loss'].filter(lacks);
  const lacking = [lacks('n_trades') ? 'trade count' : lacks('win_rate_pct') ? 'win rate' : '', ...means].filter(Boolean).join(', ');
  const asked = [lacks('n_trades') ? 'trade count' : '', lacks('win_rate_pct') ? 'win rate' : '', ...means].filter(Boolean).join(', ');
  const code = i.code_check === 'contradicts' ? ['The linked code does something else than the post says.']
    : i.code_check === 'cannot_trade' && !test ? ['The linked code cannot send a trade, so it did not make this result.'] : [];
  const proof = i.evidence.includes('wallet_or_tx') || i.evidence.includes('full_trade_list');
  const bots = i.agents !== undefined && i.agents > 1 ? i.agents : undefined;
  const onlyBest = bots !== undefined && i.losers_shown !== 'yes' && (i.agents_result === 'best' || (i.agents_result === 'not_said' && i.losers_shown === 'no'));
  const searchKnown = i.variants_tried !== undefined || (bots !== undefined && i.agents_result === 'best'); // The bots are the variants.
  const gaps = [
    live ? '' : test ? `live money (it is a ${i.result_type === 'paper' ? 'paper test' : 'backtest'})` : 'live money',
    proof ? '' : 'a wallet or full trade list',
    i.costs === 'included' ? '' : 'if costs are in it',
    searchKnown ? '' : 'how many variants were tried',
    n === 1 ? 'the other trades' : neverLost ? 'a losing trade or what the open positions stand at' : absent.length > 0 ? lacking : luckChance === null ? 'a way to rule out luck' : luckChance >= 0.05 ? 'more than luck' : '',
  ].filter(Boolean);
  const contradicted = breaks.length + code.length > 0;
  const verdict = contradicted ? 'contradicted' as const : !trading ? 'not_a_trading_gain' as const : gaps.length > 0 ? 'not_shown' as const : 'holds_so_far' as const;

  // Most useful first. Never a thing that the post gives.
  const together = bots !== undefined && i.agents_result !== 'sum' && i.losers_shown !== 'yes' ? `What did all ${n0(bots)} make together?` : '';
  const questions = [
    gain !== null && days === undefined ? 'Over what period was that?' : '',
    i.money_moved === 'yes' ? 'How much money was added or taken out?' : moved ? 'Was money added or taken out during the period?' : '',
    gain === null && start === undefined && profit !== undefined ? 'How much money was there at the start?' : '',
    live ? '' : test ? 'Has the same rule run with real money yet?' : i.evidence.includes('wallet_or_tx') ? '' : 'Is this real money, a paper test or a backtest?',
    proof ? '' : 'Is there a wallet or a full trade list, with the losses in it?',
    together,
    i.costs === 'included' ? '' : 'Is that after fees, slippage and the model bill?',
    i.author_runs_it === 'no' || searchKnown || together || n === 1 ? '' : bots === undefined ? 'How many bots and variants ran, and what did they all make together?' : 'Were other versions tried and dropped before this one?',
    neverLost ? 'Each closed trade won. What do the open positions stand at?' : absent.length > 0 && !proof && n !== 1 ? `What were the ${asked}?` : '',
    gain === null && days === undefined ? 'How long was the period?' : '',
  ].filter(Boolean);
  const sale = i.sells.length > 0 ? [`How much comes from the ${i.sells.join(', ')}, and how much from the strategy?`] : [];

  const luckLine = luck === null ? '' : `With no edge, ${luck.tries !== null && luck.tries > 1 ? `the best of ${n0(luck.tries)} tries` : 'one rule'} does this well with a chance of ${chance(luckChance!)}.`;
  const loses = edge !== null && edge < 0 && winner; // As written. Rounding can still explain it.
  // The one thing that stands out, and the question that belongs to it. The first line that applies wins.
  const next = questions[0] ?? 'How did it do in the time after that?';
  const [lead, ask]: [string, string] = loses ? [`As written, the trades lose ${win !== undefined && loss !== undefined ? pct(-edge!).slice(1) : money(-edge!)} each on average.`, 'Is the mean win or the mean loss different?']
    : onlyBest ? [`The post shows only the best of ${n0(bots!)} bots.`, `What did all ${n0(bots!)} make together?`]
      : n === 1 ? ['This is one trade.', 'How many other trades were there, and what did they all make together?']
        : luckChance !== null && luckChance >= 0.05 ? [luckLine, 'Is there a longer record?']
          : neverLost ? [`Each of the ${n0(n!)} closed trades won.`, 'What do the open positions stand at?']
            : movedLine ? [movedLine, i.money_moved === 'yes' ? 'How much money was added or taken out?' : 'Was money added or taken out during the period?']
              : test ? [`This is a ${i.result_type === 'paper' ? 'paper test' : 'backtest'} so far.`, 'Has the same rule run with real money yet?']
                : share >= 0.4 ? [share > 1 ? 'Without the best trade, the result is a loss.' : `One trade made ${n0(share * 100)}% of the profit.`, 'What did it make in the weeks before and after?']
                  : rateLine ? [rateLine, days === undefined ? 'How many days was that measured over?' : i.rate!.per === 'year' && i.costs !== 'included' ? 'Is it still positive after that cost?' : next]
                    : result ? [result, next]
                      : profit !== undefined ? [`${money(profit)}${days === undefined ? '' : ` in ${period(days)}`} reads very differently on a small and on a large account.`, start === undefined ? 'How much money was there at the start?' : next]
                        : ['The post gives no result in numbers.', 'How much did it make, on how much money and in what time?'];

  const other = trading ? null : notTrading(kind, {
    amount: profit !== undefined && profit > 0 ? money(profit) : '', result: lost ? result || `${money(profit!)}.` : '', rateLine, test, open: proof || i.evidence.includes('code'),
    costs: i.costs, hasResult: results.length > 0 || (i.parts ?? []).length > 0, sells: i.sells,
  });
  const most = Math.max(start ?? 0, end ?? 0, profit ?? 0);
  const list = (x: Set<string>) => [...x].slice(0, 3).join(', ');
  const fits = differing.size > 0 ? `Some numbers do not match well (${list(differing)}), but rounding or a detail that the post leaves out can explain it.`
    : fitting.size > 0 ? `Only these sums were checked, and they do not clash: ${list(fitting)}. The rest of the post was not checked, and this does not prove the result.` : 'No number in this post could be checked against another one.';
  const reply = short(contradicted ? [breaks[0]?.text ?? code[0]!, breaks[0]?.ask ?? 'Which code made the result?']
    : other ? other.reply : verdict === 'not_shown' ? [lead, ask]
      : ['This claim holds so far: live money, open evidence, costs counted.', luckLine, 'That says nothing about the next month.']);

  return {
    verdict,
    verdict_line: contradicted ? `${breaks.length > 0 ? `The numbers of the post do not fit together. ${breaks[0]!.text}` : code[0]!}`
      : other ? other.line : verdict === 'not_shown' ? `${lead} ${loses ? 'Rounding can explain that, so it is no proof.' : fits} So the claim is open: missing proof does not make it false.`
        : `The claim holds so far. ${fits} It says nothing about the next month.`,
    for_the_agent: FOR_THE_AGENT,
    why: contradicted ? [breaks.length > 0 ? 'The numbers of the post do not fit together, and rounding does not explain it.' : '', ...code].join(' ').trim()
      : other ? 'The trading checks do not apply to this kind of post.' : verdict === 'not_shown' ? `The post does not give: ${gaps.join(', ')}. Missing evidence is not proof that the claim is wrong.`
        : 'Live money, open evidence, costs counted, a count of variants and more than luck on the numbers given. The post leaves nothing out that this check asks for, so report it as "holds so far", not as "not proven". ' +
          'What is left is to open the evidence that it gives. This is not a promise about the future.',
    what_happened: kind === 'other_income' ? [] : factFor(i.platform, i.action),
    arithmetic, luck,
    luck_reason: luck !== null ? null : !trading ? 'Not computed. The post claims no trading gain.' : grew ? 'Not computed. The account grew a lot, so the trades were not of equal size.'
      : absent.length > 0 ? `Not computed. Missing or 0: ${absent.join(', ')}.` : 'Not computed. The mean win and the mean loss are not in the same unit.',
    missing: other ? [...breaks.map((b) => b.ask), ...other.ask].slice(0, 5) : [...new Set([...(verdict === 'not_shown' ? [ask] : breaks.slice(0, 1).map((b) => b.ask)), ...questions])].slice(0, 5 - sale.length).concat(sale),
    related_attempts: kind === 'other_income' || kind === 'promise_or_ad' ? [] : related(i.mechanism),
    reply,
    how_to_look: [
      i.evidence.includes('code') && i.code_check === 'not_checked' ? 'Open the linked code at the date of the post. Compare each rule with the post. Read it, do not run it. Then set code_check and call again.' : '',
      trading && i.evidence.includes('wallet_or_tx') ? 'Look up the wallet in a public explorer: deposits, withdrawals, and each trade of the period.' : '',
      trading && i.evidence.includes('full_trade_list') ? 'Compute the trade count, win rate, mean win and mean loss from the list. Compare them with the post.' : '',
      !trading || proof ? '' : 'Search the post and its replies for a wallet, a transaction or a trade list. A picture shows one chosen moment.',
      trading && GIVES_LIQUIDITY.test(i.mechanism) && !OTHER_BOOK.test(i.mechanism) ? 'This is a liquidity position: call lp_base_rates and stress_test too.' : '',
    ].filter(Boolean),
    not_checked: ['if the numbers in the post are true', 'what the links, wallet or code show', 'if the result can repeat'],
  };
}

/** What to say about a post that claims no trading gain. An empty reply means that nothing needs an answer. */
function notTrading(kind: 'loss_or_study' | 'other_income' | 'promise_or_ad' | 'trading_gain', p: { amount: string; result: string; rateLine: string; test: boolean; open: boolean; costs: string; hasResult: boolean; sells: string[] }) {
  if (kind === 'loss_or_study') {
    const ask = p.test && p.costs === 'not_said' ? 'Are the trading costs in the test?' : !p.open ? 'Is the data or the method open to read?' : 'What would be the first thing to change?';
    return {
      line: `${p.result ? `This post reports a loss: ${p.result}` : 'This post reports a loss, lessons or a test that did not work.'} It claims no gain, so there is nothing to prove. An answer is optional.`,
      reply: [p.result ? 'Good to see a loss reported with its numbers.' : 'Good to see the limits shared in the open.', ask], ask: [ask],
    };
  }
  if (kind === 'other_income') {
    const buyers = p.sells.some((s) => s === 'course' || s === 'subscription') ? ['What do the people who buy it get out of it?'] : [];
    const ask = p.costs === 'included' ? 'How much of it comes back each month?' : 'Is that before or after costs such as ads, tools and the model bill?';
    const line = 'This post is about income from work or sales, so the trading checks do not apply.';
    return p.hasResult ? { line: `${line} The useful question is what is left after costs.`, reply: [`${p.amount ? `${p.amount} here` : 'This'} looks like income from work or sales.`, ask], ask: [ask, ...buyers] }
      : { line: `${line} Nothing here needs an answer.`, reply: [], ask: [] };
  }
  const ask = 'Is there a record of someone who made that, and over how long?';
  return {
    line: `This post says what somebody could earn. It gives no result that somebody made, so there is nothing to check.${p.rateLine ? ` ${p.rateLine}` : ''}`,
    reply: [p.rateLine || `${p.amount || 'This'} is what could be earned here, not a result.`, ask], ask: [ask],
  };
}

/** Joins the sentences that fit into one post of 280 characters. */
function short(parts: string[]): string {
  let out = '';
  for (const p of parts) if (`${out} ${p}`.trim().length <= 280) out = `${out} ${p}`.trim();
  return out;
}

/** The text for a client that shows no structured answer. One block for each kind of fact, most useful first: `fit` drops the last ones if the text gets long. */
export function checkClaimText(r: ReturnType<typeof checkClaim>): string {
  return fit([
    `For the agent: ${r.for_the_agent}`,
    `For the user: ${r.verdict_line}`,
    ...factLines(r.what_happened),
    r.reply ? `Reply: ${r.reply}` : 'No reply is needed.',
    `Verdict code: ${r.verdict}. ${r.why}`,
    ...r.arithmetic.map((a) => `- ${a.breaks_claim ? 'BREAKS THE CLAIM. ' : ''}${a.text}${a.breaks_claim ? ` Assumes: ${a.assumption}` : ''}`),
    r.luck ? `Luck: ${r.luck.text}` : r.verdict === 'not_a_trading_gain' ? '' : `Luck: ${r.luck_reason}`,
    r.missing.length > 0 ? `Worth asking: ${r.missing.join(' ')}` : '',
    ...r.related_attempts.map((a) => `- We tested a close idea: ${a.idea}. Verdict: ${a.verdict}. ${a.killed_by} Source: ${a.source}.`),
    `Not checked: ${r.not_checked.join(', ')}.`,
    ...r.how_to_look.map((h) => `- Next: ${h}`),
  ].filter(Boolean), 600);
}
