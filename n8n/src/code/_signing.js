// ── LendLoop signature v1 (shared prelude, injected by n8n/src/build.ts) ──
// Mirrors convex/lib/signing.ts exactly; tests/n8n-code.test.ts proves the
// two implementations agree. Keys come from env vars, never from this file.
const crypto = require('crypto');
const MAX_SKEW_SECONDS = 300;
function parseKeyring(raw) {
  if (!raw) throw new Error('Signing keyring env var is not set');
  return String(raw).split(',').map((entry) => {
    const i = entry.indexOf(':');
    return { kid: entry.slice(0, i).trim(), secret: entry.slice(i + 1).trim() };
  });
}
function signingString(t, audience, body) {
  return 'lendloop-v1\n' + t + '\n' + audience + '\n' + body;
}
function hmacHex(secret, message) {
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}
function sign(keyringRaw, audience, body) {
  const key = parseKeyring(keyringRaw)[0];
  const t = Math.floor(Date.now() / 1000);
  return 't=' + t + ',kid=' + key.kid + ',v1=' + hmacHex(key.secret, signingString(t, audience, body));
}
function verify(header, keyringRaw, audience, body) {
  if (!header) return { ok: false, reason: 'missing' };
  const parts = {};
  for (const piece of String(header).split(',')) {
    const i = piece.indexOf('=');
    if (i <= 0) return { ok: false, reason: 'malformed' };
    parts[piece.slice(0, i).trim()] = piece.slice(i + 1).trim();
  }
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.kid || !/^[0-9a-f]{64}$/.test(parts.v1 || '')) {
    return { ok: false, reason: 'malformed' };
  }
  if (Math.abs(Math.floor(Date.now() / 1000) - t) > MAX_SKEW_SECONDS) return { ok: false, reason: 'stale' };
  const key = parseKeyring(keyringRaw).find((k) => k.kid === parts.kid);
  if (!key) return { ok: false, reason: 'unknown_key' };
  const expected = Buffer.from(hmacHex(key.secret, signingString(t, audience, body)), 'hex');
  const given = Buffer.from(parts.v1, 'hex');
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    return { ok: false, reason: 'bad_signature' };
  }
  return { ok: true, kid: key.kid };
}
function maskEmail(email) {
  if (!email) return null;
  const [local, domain] = String(email).split('@');
  return (local || '').slice(0, 1) + '••••@' + (domain || '');
}
// ── end prelude ──
