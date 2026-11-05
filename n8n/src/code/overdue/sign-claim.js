// Ask Convex to lease today's overdue reminders to *this* execution.
// runId = execution id, so a retried claim returns the same lease set.
const body = JSON.stringify({ runId: String($execution.id) });
return [{
  json: {
    body,
    signature: sign($env.LENDLOOP_CALLBACK_SIGNING_KEYS, 'convex:overdue-claim', body),
    startedAt: Date.now(),
  },
}];
