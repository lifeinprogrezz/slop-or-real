// Takes a post apart: "N agents made money". Arithmetic on the numbers that the post states, never on invented ones.
//
// Margin. A post rounds its numbers, so a check breaks the claim only if it fails with every number moved in favour of the post:
// wins, losses and counts by 10 %, the win rate by 2 points, one more calendar day of trades, and the claimed gain by 20 %.
import { z } from 'zod';
import { priorAttempts } from './prior_attempts.ts';
import { normalCdf } from './stats.ts';
import { fit } from './text.ts';

const num = z.number().finite();
const count = z.number().int().min(1).max(1e9);
export const checkClaimInput = z.strictObject({
  mechanism: z.string().min(3).max(300).describe('How the money is said to be made, in plain English, with no names'),
  currency: z.string().regex(/^[A-Za-z]{2,8}$/).default('USD').describe('The currency of each field that ends in _usd. SOL if the post counts in SOL. Do not mix two'),
  start_usd: num.min(0).max(1e12).optional().describe('Money at the start, all bots together'),
  end_usd: num.min(0).max(1e12).optional().describe('Money at the end. If the post gives the amount that was added, subtract it. If it gives the amount that was taken out, add it back'),
  money_moved: z.enum(['yes', 'no', 'not_said']).default('not_said').describe('yes if money was added or taken out in the period and the post does not give the amount'),
  profit_usd: num.min(-1e12).max(1e12).optional().describe('Profit in USD that the post states. Do not compute it'),
  return_pct: num.min(-100).max(1e9).optional().describe('Gain in percent of the start money, as the post states it. Do not compute it. If the post says "3x", that is 200'),
  period_days: num.positive().max(36_500).optional().describe('Length of the period of the result. One night is 0.5'),
  n_trades: count.optional().describe('Trades in the period, all bots together'),
  win_rate_pct: num.min(0).max(100).optional().describe('Wins in percent of all trades. If the post gives the count of wins and losses, compute it from them'),
  avg_win_pct: num.min(0).max(1e6).optional().describe('Mean win in percent, as the post states it. A target is a mean win only if the post says that each win is that size'),
  avg_loss_pct: num.min(0).max(1e4).optional().describe('Mean loss in percent, as the post states it, as a positive number'),
  avg_win_usd: num.min(0).max(1e12).optional().describe('Mean win as an amount of money, if the post gives it so. Do not convert it to a percent'),
  avg_loss_usd: num.min(0).max(1e12).optional().describe('Mean loss as an amount of money, as a positive number'),
  win_loss_of: z.enum(['trade', 'all_money', 'not_said']).default('not_said').describe('Is the win and loss percent of the money in the trade, or of all the money. not_said if the post is not clear'),
  leverage: num.min(1).max(1000).optional().describe('Leverage that the post states: 10x is 10'),
  position_pct: num.positive().max(1e5).optional().describe('Share of all the money that is put up for each trade, before leverage'),
  max_trades_per_day: num.positive().max(1e7).optional().describe('Limit for all bots together. If the post gives it for each bot, multiply by the number of bots'),
  agents: count.max(1e6).optional().describe('How many bots or agents ran'),
  agents_result: z.enum(['sum', 'best', 'not_said']).default('not_said').describe('sum if the result is for all bots together, best if it is for the best one'),
  variants_tried: count.optional().describe('Rules or settings that were tried, the dropped ones too. 1 only if the post says that there was one. If each bot is one variant, give the count here and leave agents out'),
  fixed_monthly_usd: num.min(0).max(1e9).optional().describe('Model bills, data and servers'),
  costs: z.enum(['included', 'excluded', 'not_said']).default('not_said').describe('Are fees, slippage and bills in the result'),
  result_type: z.enum(['live_money', 'paper', 'backtest', 'not_said']).default('not_said'),
  evidence: z.array(z.enum(['wallet_or_tx', 'full_trade_list', 'code', 'screenshot', 'video'])).max(5).default([]).describe('What the post shows or links. full_trade_list is also a full public list or full broker statements'),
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
const times = (x: number) => (x > 1e6 ? 'more than 1,000,000' : n0(x, x < 10 ? 2 : 0));
const chance = (p: number) => (p > 0.99 ? 'more than 99%' : p >= 0.01 ? `${n0(p * 100, p < 0.1 ? 1 : 0)}%` : p >= 1e-6 ? `1 in ${n0(1 / p)}` : 'less than 1 in 1,000,000');
const plural = (n: number, w: string) => `${n0(n, 2)} ${w}${n === 1 ? '' : 's'}`;
const period = (d: number) => (d < 1 ? (d < 1 / 24 ? 'less than 1 hour' : plural(Math.round(d * 24), 'hour')) : plural(d, 'day'));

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
  return priorAttempts({ idea: mechanism }).attempts
    .filter((a) => [...words(`${a.idea} ${a.keywords.join(' ')}`)].filter((w) => asked.has(w)).length >= 3).slice(0, 3)
    .map(({ id, idea, rule_date, verdict, killed_by, source, caveat }) => ({ id, idea, rule_date, verdict, killed_by, source, caveat }));
}

export function checkClaim(raw: CheckClaimInput) {
  const i = checkClaimInput.parse(raw);
  const money = moneyIn(i.currency);
  const { start_usd: start, end_usd: end, profit_usd: profit, period_days: days, n_trades: n, max_trades_per_day: perDay } = i;
  const ret = i.return_pct === undefined ? undefined : i.return_pct / 100;
  const arithmetic: { id: string; text: string; formula: string; assumption: string; kind: 'arithmetic'; breaks_claim: boolean }[] = [];
  const breaks: string[] = []; // One sentence for the reply for each check that breaks the claim.
  const add = (id: string, text: string, formula: string, assumption: string, broken = false, short = '') => {
    arithmetic.push({ id, text, formula, assumption, kind: 'arithmetic', breaks_claim: broken });
    if (broken) breaks.push(short);
  };

  // The gain that the post claims, as a fraction of the start money. With more than one reading, the smallest one is tested.
  const onStart = !start ? undefined : profit !== undefined ? profit / start : end !== undefined && i.money_moved !== 'yes' ? end / start - 1 : undefined;
  const onAllPutIn = profit !== undefined && end !== undefined && end > profit ? profit / (end - profit) : undefined;
  const readings = [onStart, onAllPutIn, ret].filter((x) => x !== undefined);
  const gain = readings.length > 0 ? Math.min(...readings) : null;
  const winner = gain !== null ? gain > 0 : profit === undefined || profit > 0;
  const tooHigh = (most: number) => gain !== null && gain > 0 && gain * 0.8 > most;

  let moved = i.money_moved === 'yes', result = '';
  if (gain !== null) {
    const daily = days !== undefined && days > 1 && gain > -1 ? Math.expm1(Math.log1p(gain) / days) : null;
    const from = onStart !== undefined && gain === onStart ? `${money(start!)} to ${money(profit !== undefined ? start! + profit : end!)}`
      : onAllPutIn !== undefined && gain === onAllPutIn ? `${money(profit!)} on ${money(end! - profit!)} put in` : 'The result';
    result = `${from} is ${gain < -1 ? '' : `${times(1 + gain)} times the start money, `}${pct(gain)}${days === undefined ? '' : ` in ${period(days)}`}.`;
    add('result_multiple', result +
      (daily === null ? '' : ` That needs ${pct(daily)} each day, compounded.`), 'end / start, and (end / start)^(1 / days) - 1',
    readings.length > 1 ? 'The post gives more than one number for the result. The smallest is used.' : 'No money was added or taken out.');
  }
  if (start && end !== undefined && profit !== undefined && Math.abs(end - start - profit) > Math.max(0.05 * end, 0.25 * Math.abs(profit))) {
    moved = true;
    add('balance_and_profit', `${money(start)} plus a profit of ${money(profit)} is ${money(start + profit)}, not ${money(end)}.`, 'start + profit against end', 'Money that was added or taken out can explain it, so this does not break the claim.');
  }
  if (onStart !== undefined && ret !== undefined && !moved) {
    const slack = 0.5 * Math.abs(onStart) + 0.05, multipleAsPercent = Math.abs(ret - onStart - 1) <= 0.1 * (onStart + 1);
    const broken = ret > onStart + slack && !multipleAsPercent;
    if (ret < onStart - slack) moved = true;
    if (Math.abs(ret - onStart) > slack) {
      const text = `The USD numbers of the post give ${pct(onStart)}. The post says ${pct(ret)}.`;
      add('return_fits', text + (multipleAsPercent ? ' It seems to give the multiple as a percent.' : ''), 'profit / start against the stated return', 'The percent is on the start money and no money was taken out.', broken, text);
    }
  }

  const q = i.win_rate_pct === undefined ? undefined : i.win_rate_pct / 100;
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

  if (n !== undefined && cap !== undefined && n > capLoose!) {
    const text = `${plural(perDay!, 'trade')} a day for ${period(days!)} is ${n0(cap)}, or ${n0(Math.floor(capLoose!))} with a wide margin. The post counts ${n0(n)}.`;
    add('trade_count', text, 'trades a day x days', 'The limit is for all bots together.', true, text);
  }
  if (trades !== undefined && win !== undefined) {
    const most = gains(trades, 0, win, 0, stake).compounded;
    const source = n === undefined ? `${plural(perDay!, 'trade')} a day for ${period(days!)} is ${plural(trades, 'trade')}` : plural(trades, 'trade');
    const text = `${source}. If each one wins ${pct(win)} with ${inEach}, they make ${pct(most)}.`;
    const need = gain === null && profit !== undefined && profit > 0 && most > 0 ? ` A profit of ${money(profit)} then needs at least ${money(profit / most)} at the start.` : '';
    add('most_possible', text + (gain === null ? need : ` The claim is ${pct(gain)}.`), '(1 + stake x mean win)^trades - 1', `Every trade wins and the gains compound. ${stakeNote}`,
      tooHigh(Math.max(...stakesLoose.map((s) => gains(tradesLoose!, 0, 1.1 * win, 0, s).compounded))), gain === null ? '' : `${text} The claim is ${pct(gain)}.`);
  }
  let edge: number | null = null;
  if (q !== undefined && win !== undefined && loss !== undefined) {
    edge = q * win - (1 - q) * loss;
    // The same numbers, moved in favour of the post. Without a stake, the best stake up to all the money counts.
    const q2 = Math.min(1, q + 0.02), w2 = 1.1 * win, l2 = 0.9 * loss, e2 = q2 * w2 - (1 - q2) * l2;
    const stakes = i.position_pct !== undefined ? stakesLoose : [...stakesLoose, l2 > 0 && w2 > 0 ? Math.min(lever, Math.max(0, e2 / (w2 * l2))) : 1];
    const most = e2 <= 0 ? 0 : tradesLoose === undefined ? Infinity : Math.max(...stakes.flatMap((s) => Object.values(gains(tradesLoose * q2, tradesLoose * (1 - q2), w2, l2, s))));
    const text = `${n0(q * 100, 1)}% wins of ${pct(win)} and ${n0((1 - q) * 100, 1)}% losses of ${pct(-loss)} make ${pct(edge)} a trade on average`;
    let total = '';
    if (trades !== undefined) { const g = gains(trades * q, trades * (1 - q), win, loss, stake); total = `: ${pct(g.fixed)} over ${plural(trades, 'trade')} with ${inEach}, or ${pct(g.compounded)} compounded`; }
    const broken = most === 0 ? winner : tooHigh(most);
    const against = gain === null ? '' : ` The claim is ${pct(gain)}.`;
    add('stated_trades', `${text}${total}.${against}`, 'win rate x mean win - (1 - win rate) x mean loss', `Stakes are equal. ${stakeNote}`, broken,
      most === 0 ? `${text}. That is a loss, and the post claims a profit.` : `${text}${total}.${against}`);
  }

  const profitUsd = profit ?? (start && gain !== null ? start * gain : undefined);
  // The same checks for a post that gives the mean win and loss as money. No stake and no compounding is needed.
  const winAmt = i.avg_win_usd, lossAmt = i.avg_loss_usd ?? (q === 1 ? 0 : undefined);
  if (winAmt !== undefined && q !== undefined && lossAmt !== undefined) {
    const each = q * winAmt - (1 - q) * lossAmt, q2 = Math.min(1, q + 0.02), each2 = q2 * 1.1 * winAmt - (1 - q2) * 0.9 * lossAmt;
    if (edge === null) edge = each;
    const text = `${n0(q * 100, 1)}% wins of ${money(winAmt)} and ${n0((1 - q) * 100, 1)}% losses of ${money(lossAmt)} make ${money(each)} a trade on average` +
      `${trades === undefined ? '' : `, ${money(trades * each)} over ${plural(trades, 'trade')}`}.${profitUsd === undefined ? '' : ` The claim is ${money(profitUsd)}.`}`;
    const broken = each2 <= 0 ? winner : profitUsd !== undefined && profitUsd > 0 && tradesLoose !== undefined && 0.8 * profitUsd > tradesLoose * each2;
    add('stated_amounts', text, 'trades x (win rate x mean win - (1 - win rate) x mean loss)', 'The mean win and loss are for all the trades of the result.', broken, text);
  } else if (winAmt !== undefined && trades !== undefined) {
    const text = `${plural(trades, 'trade')} that each win ${money(winAmt)} make ${money(trades * winAmt)} at most.${profitUsd === undefined ? '' : ` The claim is ${money(profitUsd)}.`}`;
    add('most_amount', text, 'trades x mean win', 'Every trade wins.', profitUsd !== undefined && 0.8 * profitUsd > 1.1 * tradesLoose! * winAmt, text);
  }
  if (i.fixed_monthly_usd && days !== undefined && profitUsd !== undefined && profitUsd > 0) {
    const cost = (i.fixed_monthly_usd * days) / 30, inside = i.costs === 'included';
    const text = `The bills are ${money(cost)} for ${period(days)}. A profit of ${money(profitUsd)} leaves ${money(profitUsd - cost)}.`;
    add('fixed_cost', inside ? `The bills are ${money(cost)} for ${period(days)}, and the post says that they are in the ${money(profitUsd)}.` : text, 'monthly cost x days / 30 against the profit',
      inside ? 'The profit is after the bills.' : i.costs === 'excluded' ? 'The bills are counted for the days of the result only.' : 'The post does not say if the bills are in the profit, so this does not break the claim.',
      i.costs === 'excluded' && 0.8 * cost > profitUsd, text);
  }

  // Luck: a rule with no edge wins just often enough to pay for its losses.
  const absent = Object.entries({ n_trades: n, win_rate_pct: q, 'mean win': win || winAmt || undefined, 'mean loss': loss || lossAmt || undefined }).filter(([, v]) => v === undefined).map(([k]) => k);
  let luck = null, luckChance: number | null = null;
  if (absent.length === 0) {
    const [w, l] = win && loss ? [win, loss] : [winAmt!, lossAmt!];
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
  const neverLost = q === 1 && n !== undefined && (win ?? winAmt) !== undefined;
  const live = i.result_type === 'live_money', test = i.result_type === 'paper' || i.result_type === 'backtest';
  // Name only what the post leaves out. The author reads this. The win rate is named when the trade count is there, to keep the reply short.
  const lacks = (k: string) => absent.includes(k);
  const means = lacks('mean win') && lacks('mean loss') ? ['mean win and loss'] : ['mean win', 'mean loss'].filter(lacks);
  const lacking = [lacks('n_trades') ? 'trade count' : lacks('win_rate_pct') ? 'win rate' : '', ...means].filter(Boolean).join(', ');
  const asked = [lacks('n_trades') ? 'trade count' : '', lacks('win_rate_pct') ? 'win rate' : '', ...means].filter(Boolean).join(', ');
  const code = i.code_check === 'contradicts' ? ['The linked code does something else than the post says.']
    : i.code_check === 'cannot_trade' && !test ? ['The linked code cannot send a trade, so it did not make this result.'] : [];
  const proof = i.evidence.includes('wallet_or_tx') || i.evidence.includes('full_trade_list');
  const gaps = [
    live ? '' : test ? `live money (it is a ${i.result_type === 'paper' ? 'paper test' : 'backtest'})` : 'live money',
    proof ? '' : 'a wallet or full trade list',
    i.costs === 'included' ? '' : 'if costs are in it',
    i.variants_tried === undefined ? 'how many variants were tried' : '',
    neverLost ? 'a losing trade or what the open positions stand at' : absent.length > 0 ? lacking : luckChance! >= 0.05 ? 'more than luck' : '',
  ].filter(Boolean);
  const verdict = breaks.length + code.length > 0 ? 'contradicted' as const : gaps.length > 0 ? 'not_shown' as const : 'holds_so_far' as const;

  const questions = [
    moved ? 'Was money added or taken out during the period?' : '',
    live ? '' : test ? 'What did the same rule make with real money?' : 'Is this real money, a paper test or a backtest?',
    proof ? '' : 'Which wallet or full trade list shows the result, with the losses?',
    gain === null ? 'How much money was there at the start?' : '',
    i.variants_tried === undefined || (i.losers_shown !== 'yes' && (i.agents ?? i.variants_tried) > 1) ? 'How many bots and variants ran, and what did they all make together?' : '',
    i.costs === 'included' ? '' : 'Is the result after fees, slippage and the model bill?',
    neverLost ? 'Each closed trade won. What do the open positions stand at?' : absent.length > 0 ? `What were the ${asked}?` : '',
    days === undefined ? 'How long was the period?' : '',
  ].filter(Boolean);
  const sale = i.sells.length > 0 ? [`How much comes from the ${i.sells.join(', ')}, and how much from the strategy?`] : [];

  const luckLine = luck === null ? '' : `With no edge, ${luck.tries !== null && luck.tries > 1 ? `the best of ${n0(luck.tries)} tries` : 'one rule'} does this well with a chance of ${chance(luckChance!)}.`;
  const loses = edge !== null && edge < 0 && winner; // As written. Rounding can still explain it.
  const lead = loses ? `As written, the trades lose ${win !== undefined && loss !== undefined ? pct(-edge!).slice(1) : money(-edge!)} each on average.`
    : luckChance !== null && luckChance >= 0.05 ? luckLine
      : result !== '' ? result
        : profit !== undefined ? `${money(profit)}${days === undefined ? '' : ` in ${period(days)}`}, from how much money?` : '';
  const reply = short(verdict === 'contradicted' ? [...breaks.slice(0, 1), ...code, breaks.length > 0 ? 'Which number is wrong?' : 'What made it?']
    : verdict === 'not_shown' ? [lead, `Not shown: ${gaps.join(', ')}.`, 'That does not prove it wrong.']
      : ['This claim holds so far: live money, open evidence, costs counted.', luckLine, 'That says nothing about the next month.']);

  return {
    verdict,
    why: verdict === 'contradicted' ? [breaks.length > 0 ? 'The numbers of the post do not fit together, and rounding does not explain it.' : '', ...code].join(' ').trim() : verdict === 'not_shown' ? `${loses ? 'As written, the stated trades lose money. Rounding can explain that, so it is no proof.' : 'Nothing breaks.'} Not shown: ${gaps.join(', ')}. Missing evidence is not proof that the claim is wrong.`
      : 'Live money, open evidence, costs counted, a count of variants and more than luck on the numbers given. The post leaves nothing out that this check asks for, so report it as "holds so far", not as "not proven". ' +
        'What is left is to open the evidence that it gives. This is not a promise about the future.',
    arithmetic, luck,
    luck_reason: luck === null ? `Not computed. Missing or 0: ${absent.join(', ')}.` : null,
    missing: [...questions.slice(0, 5 - sale.length), ...sale],
    related_attempts: related(i.mechanism),
    reply,
    how_to_look: [
      i.evidence.includes('code') && i.code_check === 'not_checked' ? 'Open the linked code at the date of the post. Compare each rule with the post. Read it, do not run it. Then set code_check and call again.' : '',
      i.evidence.includes('wallet_or_tx') ? 'Look up the wallet in a public explorer: deposits, withdrawals, and each trade of the period.' : '',
      i.evidence.includes('full_trade_list') ? 'Compute the trade count, win rate, mean win and mean loss from the list. Compare them with the post.' : '',
      proof ? '' : 'Search the post and its replies for a wallet, a transaction or a trade list. A picture shows one chosen moment.',
      /liquidity|\blps?\b/i.test(i.mechanism) ? 'This is about liquidity: call lp_base_rates and stress_test too.' : '',
    ].filter(Boolean),
    not_checked: ['if the numbers in the post are true', 'what the links, wallet or code show', 'if the result can repeat'],
  };
}

/** Joins the sentences that fit into one post of 280 characters. */
function short(parts: string[]): string {
  let out = '';
  for (const p of parts) if (`${out} ${p}`.trim().length <= 280) out = `${out} ${p}`.trim();
  return out;
}

export function checkClaimText(r: ReturnType<typeof checkClaim>): string {
  return fit([
    `Verdict: ${r.verdict}. ${r.why}`,
    `Reply: ${r.reply}`,
    ...r.arithmetic.map((a) => `- ${a.breaks_claim ? 'BREAKS THE CLAIM. ' : ''}${a.text}${a.breaks_claim ? ` Assumes: ${a.assumption}` : ''}`),
    r.luck ? `Luck: ${r.luck.text}` : `Luck: ${r.luck_reason}`,
    r.missing.length > 0 ? `Ask: ${r.missing.join(' ')}` : '',
    ...r.related_attempts.map((a) => `- Tested before: ${a.idea}. Verdict: ${a.verdict}. ${a.killed_by} Source: ${a.source}.`),
    `Not checked: ${r.not_checked.join(', ')}.`,
    ...r.how_to_look.map((h) => `- Next: ${h}`),
  ].filter(Boolean));
}
