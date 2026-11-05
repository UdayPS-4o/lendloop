// The email node exhausted its retries. Record the failure against this
// reminder (visible on the loan in the app) instead of failing silently.
const r = $('Compose reminder').item.json;
const err = $json.error && ($json.error.message || $json.error.description);
return { json: { idempotencyKey: r.idempotencyKey, status: 'failed', channel: r.channel, error: String(err || 'Email delivery failed').slice(0, 300) } };
