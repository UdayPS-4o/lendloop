// Runs after the per-reminder branch has finished (executionOrder v1 runs
// branches top to bottom). Always posts a run summary — even for "0 overdue"
// — because Convex uses it as a dead-man's switch for this workflow.
const safeAll = (name) => {
  try { return $(name).all(); } catch (e) { return []; }
};
const claim = $('Claim overdue loans').first().json;
const settled = safeAll('Sign write-back').map((i) => i.json.status);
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
