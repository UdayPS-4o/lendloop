const payload = { ...$json, executionId: String($execution.id) };
const body = JSON.stringify(payload);
return { json: { status: $json.status, body, signature: sign($env.LENDLOOP_CALLBACK_SIGNING_KEYS, 'convex:reminders', body) } };
