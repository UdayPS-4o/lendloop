// Ask Convex to lease tomorrow's "due back" heads-ups to *this* execution.
// runId = execution id, so a retried claim returns the same lease set.
// Convex has already left out anyone who opted out of this email.
const body = JSON.stringify({ runId: String($execution.id) });
return [{
  json: {
    body,
    signature: sign($env.LENDLOOP_CALLBACK_SIGNING_KEYS, 'convex:duesoon-claim', body),
    startedAt: Date.now(),
  },
}];
