// Verify the HMAC signature over the *raw* request body before trusting a
// single byte of it. The raw body (binary) is dropped from the output so it
// is not carried through — or stored with — the rest of the execution.
const item = $input.first();
const headers = item.json.headers || {};
let raw;
try {
  raw = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8');
} catch (e) {
  return [{ json: { valid: false, reason: 'no_raw_body' } }];
}

const result = verify(headers['x-lendloop-signature'], $env.LENDLOOP_EVENTS_SIGNING_KEYS, 'n8n:loan-events', raw);
if (!result.ok) {
  console.warn(JSON.stringify({ level: 'warn', msg: 'rejected loan event', reason: result.reason }));
  return [{ json: { valid: false, reason: result.reason } }];
}

let event;
try {
  event = JSON.parse(raw);
} catch (e) {
  return [{ json: { valid: false, reason: 'invalid_json' } }];
}
const LOAN = ['loan.requested', 'loan.approved', 'loan.declined', 'loan.cancelled', 'loan.returned', 'loan.message'];
const MEMBER = ['member.requested', 'member.approved'];
const wellFormed =
  event && event.version === 1 && typeof event.eventId === 'string' && event.recipient &&
  typeof event.url === 'string' &&
  (LOAN.includes(event.type) ? !!(event.tool && event.loan) : MEMBER.includes(event.type));
if (!wellFormed) return [{ json: { valid: false, reason: 'invalid_payload' } }];

return [{ json: { valid: true, eventId: event.eventId, event, keyId: result.kid } }];
