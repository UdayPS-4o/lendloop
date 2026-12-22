// Runs after the per-reminder branch has finished (executionOrder v1 runs
// branches top to bottom). Always posts a run summary — even for "0 overdue"
// — because Convex uses it as a dead-man's switch for this workflow.
// "Sign write-back" runs once per path that reaches it (emailed, no address on
// file, failed), and .all() alone returns only the last run. Count every run,
// or a failed email could hide behind a later success.
const settledRows = () => {
  const rows = new Map();
  for (let run = 0; run < 50; run++) {
    let items;
    try { items = $('Sign write-back').all(0, run); } catch (e) { break; }
    if (!items || items.length === 0) break;
    for (const i of items) rows.set(i.json.body, i.json.status);
  }
  return [...rows.values()];
};
const claim = $('Claim overdue loans').first().json;
const settled = settledRows();
const summary = {
  executionId: String($execution.id),
  workflow: 'overdue-reminders',
  startedAt: $('Sign claim').first().json.startedAt,
  finishedAt: Date.now(),
  claimed: Array.isArray(claim.items) ? claim.items.length : 0,
  sent: settled.filter((s) => s === 'sent').length,
  failed: settled.filter((s) => s === 'failed').length,
};
const body = JSON.stringify(summary);
return [{ json: { ...summary, body, signature: sign($env.LENDLOOP_CALLBACK_SIGNING_KEYS, 'convex:runs', body) } }];
