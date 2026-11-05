// "Run now" trigger from the LendLoop admin control room. Same verification
// as every other inbound call: raw-body HMAC, audience-bound, time-boxed.
const headers = $input.first().json.headers || {};
let raw;
try {
  raw = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8');
} catch (e) {
  return [{ json: { valid: false, reason: 'no_raw_body' } }];
}
const result = verify(headers['x-lendloop-signature'], $env.LENDLOOP_EVENTS_SIGNING_KEYS, 'n8n:overdue-run', raw);
if (!result.ok) console.warn(JSON.stringify({ level: 'warn', msg: 'rejected run request', reason: result.reason }));
return [{ json: { valid: result.ok, reason: result.ok ? null : result.reason, trigger: 'manual' } }];
