// Whole-point ledger. Example amounts are exact multiples of $200, so nothing rounds.
// Brim Rewards Terms: 1 point per CAD $2 of Net Purchases (p. 2); 100 points redeem for $1 (p. 3).
export const SOURCE = 'https://static.brimfinancial.com/brim/pdf_files/2024_ROC_Brim_Rewards_Terms_and_Conditions_EN-upd.pdf';
export const pointsFor = cents => cents / 200;
export const creditCentsFor = points => points;

/** Replay deliveries in order. checkIds:false is the deliberately naive copy used for comparison. */
export function replay(events, { checkIds = true } = {}) {
  const seen = new Set(), earned = new Map(), steps = [];
  let balance = 0;
  for (const e of events) {
    const duplicate = seen.has(e.id), applied = !(checkIds && duplicate), before = balance;
    if (applied) {
      if (e.type === 'purchase.posted') { earned.set(e.id, pointsFor(e.amountCents)); balance += earned.get(e.id); }
      else if (e.type === 'points.redeemed') balance -= e.points;
      else if (e.type === 'purchase.returned') {
        if (!earned.has(e.purchaseId)) throw new Error('Return for unknown purchase: ' + e.purchaseId);
        balance -= earned.get(e.purchaseId);
      } else throw new Error('Unknown event type: ' + e.type);
    }
    seen.add(e.id); steps.push({ id: e.id, type: e.type, duplicate, applied, change: balance - before, balance });
  }
  return { balance, spendable: Math.max(0, balance), steps };
}

/** Deterministic export: same events in, same bytes out. No timestamps. */
export function exportRun(events) {
  const brief = r => ({ balance: r.balance, spendable: r.spendable, balances: r.steps.map(s => s.balance) });
  return { example: 'Ballast', fictional: true, note: 'Invented events. Not Brim data, not a Brim API format, and no claim about Brim software.',
    rules: { pointsPerCad: 0.5, pointsPerDollarRedeemed: 100, source: SOURCE, pages: [2, 3] },
    deliveries: events, expected: { withIdCheck: brief(replay(events)), withoutIdCheck: brief(replay(events, { checkIds: false })) } };
}
