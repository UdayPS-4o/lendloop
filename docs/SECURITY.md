# LendLoop: security, privacy and threat model

This covers what LendLoop protects, who it protects it from, and where each control lives in the code. The [README](../README.md#security-and-data-minimisation) has the short version.

## 1. What we protect

| Asset | Why it matters |
|---|---|
| Members' contact details (email, full name) | Doxxing and spam; neighbours shouldn't be able to harvest each other |
| Who borrows what, when | Reveals when someone's away from home, or that they own a pressure washer worth stealing |
| Loan state (approved / returned) | Disputes between neighbours; must not be forgeable |
| Integration secrets (signing keys, webhook token, SMTP password, `N8N_ENCRYPTION_KEY`) | Anyone who has them can send email as LendLoop or rewrite reminder state |
| Admin powers | Removing listings, badges, seeing all loans |
| The audit trail | It's how we answer "who did this?", so it has to hold up when someone wants it not to |

## 2. Trust boundaries

```
 Browser ──(Clerk JWT, WebSocket)──▶ Convex functions ──(bearer + HMAC)──▶ n8n webhooks
                                         ▲                                    │
                                         └──── HMAC (separate keyring) ───────┘
                                                                              │
                                                               SMTP provider ─┴─▶ inboxes
```

1. **Browser → Convex.** Untrusted input. The JWT is issued by Clerk and verified by Convex (`convex/auth.config.ts`, audience `convex`).
2. **Convex → n8n.** n8n must believe an event only if Convex sent it.
3. **n8n → Convex.** Convex must believe a write-back only if n8n sent it, and only for the endpoint it was meant for.
4. **n8n → email.** Anything that reaches an inbox has left our control for good.

Next.js is *not* a trust boundary. `proxy.ts` only redirects signed-out visitors, and there are no server routes holding data. Every read and write goes to Convex, which authenticates and authorises on its own.

## 3. Threats and mitigations

### Browser → Convex

| Threat | Mitigation | Where |
|---|---|---|
| Calling a function while signed out | Every public function is built from `userQuery`/`userMutation`/`adminQuery`/`adminMutation`. The only exception is `tools.listPublic`, which returns name + category only. | `convex/lib/functions.ts` |
| Reading or changing someone else's loan or listing (IDOR) | Per-resource check in one pure policy table. "Doesn't exist" and "not yours" both return `NOT_FOUND`, so ids can't be probed. | `convex/lib/policy.ts`, `tests/policy.test.ts`, `tests/convex.test.ts` |
| Privilege escalation | Roles can't be changed from the app at all: only `internal.users.setRole`, which needs a deploy key. Admins can't act *as* users (approve, edit) and can't badge themselves. | `convex/users.ts`, `policy.setTrustedLender` |
| Illegal state changes (approve a returned loan, return a pending one) | Explicit state machine; any transition not listed is rejected whoever asks. The UI renders the server's capability list instead of re-deriving it. | `convex/lib/loanMachine.ts`, `loans.capabilities` |
| Double-booking via a race | Convex mutations are serialisable. Approval re-checks overlaps and auto-declines clashing requests in the same transaction. | `loans.approve` |
| Mass assignment or junk fields | Every function declares strict `args` validators; length limits on every text field. | `convex/lib/validators.ts`, `LIMITS` in `convex/lib/domain.ts` |
| Spam (listing floods, request floods) | Fixed-window rate limits per user: 10 listings per hour, 15 requests per hour. Booking limits: no past dates, ≤ 30 days, ≤ 180 days ahead. | `convex/lib/rateLimit.ts`, `loans.request` |
| XSS | React escaping; no `dangerouslySetInnerHTML` anywhere. The CSP is derived from the real Clerk and Convex hosts, enforced in production with `object-src 'none'` and `base-uri 'self'`. | `next.config.ts` |
| Clickjacking | `frame-ancestors 'none'` + `X-Frame-Options: DENY` | `next.config.ts` |
| CSRF | Not applicable to data: Convex calls carry a bearer JWT over a WebSocket, not ambient cookies. `form-action 'self'` covers the rest. | — |
| Scraping members' details | Other users appear as "Priya S." with no email. Admins see masked emails (`p••••a@example.com`). The public page has no ids and no owners. | `convex/lib/people.ts` |

### Convex → n8n

| Threat | Mitigation |
|---|---|
| Someone discovers the webhook URL and posts fake events (phishing emails "from" LendLoop) | **Two independent checks.** (1) The n8n Webhook node requires a bearer token held as an n8n credential, so a request without it is rejected before an execution exists. (2) The first Code node verifies the HMAC. An attacker needs both secrets. |
| Tampering in transit | HMAC-SHA256 over the **raw** body (`rawBody: true`); verification runs before anything is parsed. |
| Replay of a captured event | Timestamp in the MAC, ±300 s window; n8n also drops redelivered `eventId`s. |
| Replaying a signature against a different endpoint | The audience (`n8n:loan-events`, `n8n:overdue-run`) is inside the MAC. |
| Key compromise | Keys have ids. Rotate by prepending a new key (`npm run setup -- --rotate`), then drop the old one. Each direction has its own keyring. |
| A misconfigured or forged event loops forever | A 401 from n8n is a permanent failure: dead-lettered immediately, an alert opens, and an admin decides whether to replay. |

### n8n → Convex

| Threat | Mitigation | Where |
|---|---|---|
| Forged write-back ("reminder sent", "notification confirmed") | Same v1 signature with a *different* keyring (`N8N_CALLBACK_SIGNING_KEYS`) and one audience per route | `convex/http.ts` |
| Large or malformed bodies | 64 KB cap before reading; strict zod schemas with unknown fields rejected (`400`) | `convex/http.ts` |
| Replay or duplicate delivery | Every handler is idempotent. Reminders settle once (`sent` is terminal), and a contradicting late write gets `409`. Receipts and failures are keyed on the event or execution id. | `convex/integrations.ts` |
| Probing the endpoints | Rejections return a generic `401`. The reason (`missing`, `malformed`, `stale`, `unknown_key`, `bad_signature`) is counted in per-minute buckets, so a flood can't flood the database, and 10 or more in an hour opens an alert. | `integrations.recordSecurityEvent`, `monitoring.check` |
| Leaking secrets through errors | A missing or invalid keyring returns `503 integration_not_configured` and logs server-side. Signatures are never echoed. | `convex/http.ts` |

### n8n itself

| Threat | Mitigation | Where |
|---|---|---|
| Secrets in workflow JSON | Workflows read `$env` and reference credentials by id. `npm run n8n:lint` fails CI on hex blobs, bearer literals, keyring literals, private keys and Slack/Discord webhook URLs. | `scripts/lint-workflows.ts` |
| Credentials at rest | Rendered from env at container start into a `umask 077` temp dir, imported into n8n's encrypted store (`N8N_ENCRYPTION_KEY`), temp file deleted. | `n8n/bootstrap/` |
| Execution data holding personal data | Successful executions aren't saved (`saveDataSuccessExecution: none`, enforced by the linter). Failed ones are pruned after 7 days. Error reports sent to Convex have emails scrubbed and are length-capped. | `docker-compose.yml`, `n8n/src/code/errors/build-report.js` |
| Code nodes as a way out | Only `require('crypto')` is allowed (`NODE_FUNCTION_ALLOW_BUILTIN=crypto`, no external modules). The linter bans `fetch` / `$http` / `helpers.httpRequest`, so all network I/O goes through HTTP Request nodes with retries and timeouts. Task runner timeout is 60 s. | `docker-compose.yml`, linter |
| Someone edits a workflow in the UI and drops the signature check | The repo is the source of truth: workflows are re-imported on every start. CI checks the exports match the sources (`n8n:check`) and the security policy (`n8n:lint`): webhooks must use header auth, raw body and respond-after-verify, and the first node after a webhook must call `verify(`. | `n8n/src/build.ts`, linter |
| Editor exposed to the network | Ports bound to `127.0.0.1` locally. In production only `/webhook/*` is public; the editor sits behind SSO/VPN (see [PRODUCTION.md](PRODUCTION.md)). | `docker-compose.yml` |
| Phone-home | Diagnostics, version notifications, templates, personalisation, the MCP registry and promotions modules are all disabled. | `docker-compose.yml` |

### Email

| Threat | Mitigation |
|---|---|
| HTML injection via a tool name ("<a href=evil>") | Every interpolated value is HTML-escaped; the plain-text part is built separately. |
| Header injection via a tool name with CR/LF | Subject and header values are collapsed to one line and capped at 140 characters. |
| Links to attacker sites | Only `http(s)` links are used, and they come from Convex's signed payload (`APP_URL`); anything else falls back to the app URL. |
| Emails as a data leak | Emails are *pointers, not copies* (section 4). Request messages and decline notes never leave Convex. |

### Insiders and admins

- Admins moderate, they don't impersonate. They can't approve, edit or return on anyone's behalf.
- Admins see masked emails. A real support need should be a separate, audited reveal action, which isn't built yet.
- Privileged actions are recorded in a **hash-chained audit log**: each entry stores `hash = sha256(canonicalJson(entry))`, and the entry includes the previous entry's hash. `/admin/audit` re-verifies the whole chain and points at the first broken row, which catches edits, deletions, and edits where the attacker recomputed the row's hash. (Someone with full database write access could rewrite the *entire* chain from a point onwards. Anchoring the head externally closes that; see [PRODUCTION.md](PRODUCTION.md#audit-integrity).)
- Failure injection (the chaos switch) and the `demo:*` helpers refuse to run unless `DEMO_MODE=true`. Demo helpers are also internal-only, so they need a deploy key.

### Supply chain and repository

- `npm ci` from the lockfile in CI; Docker images are pinned (`n8nio/n8n:2.46.6`, `axllent/mailpit:v1.33`).
- `.env*` (except examples), `n8n/.env`, `.convex/`, `.clerk/` and `*.pem` are git-ignored. `npm run setup` writes `n8n/.env` with mode 600 and never prints a secret: `--dry-run` shows key ids and lengths only.

## 4. Data inventory and retention

Personal data lives in exactly one table, `users`. Everything else holds ids.

| Table | Personal data | Who can read it | Retention |
|---|---|---|---|
| `users` | name, email, avatar URL (synced from Clerk on sign-in) | The user. Others see "First L."; admins see a masked email. | Life of the account (production: deleted on account deletion, see GDPR below) |
| `tools` | Free-text description written by the owner | Signed-in users; public page shows name + category only | Kept while listed. Removed listings stay for loan history. |
| `loans` | Request message, decision note (free text) | Owner, borrower, admins | Kept as the lending record (production: anonymise after 24 months) |
| `outbox`, `deliveryAttempts` | None: ids, status codes, latency, a truncated error | Admins | Attempts pruned after 30 days |
| `reminders`, `workflowRuns` | None: ids, dates, counts | Admins (and the loan's parties see the timeline) | Kept with the loan |
| `workflowFailures` | None: email addresses are scrubbed by n8n before sending | Admins | Until acknowledged; production: prune 90 days after |
| `securityEvents` | None: kind, endpoint, per-minute count | Admins | 30 days |
| `alerts`, `settings` | None | Admins | Small, bounded |
| `rateLimits` | None: `name:userId` keys | Nobody (internal) | 1 day |
| `auditLog` | **None by design**: actor id, role, action, target id, numeric/enum details. Never free text or emails. | Admins | Never pruned; it is the record |

Retention runs daily at 03:17 UTC (`monitoring.prune`, in batches).

### What leaves Convex, and to whom

| Processor | What it receives | Why |
|---|---|---|
| **Clerk** | Sign-in identity (email, name, OAuth profile) | Authentication. Clerk is the source; we keep a copy of name and email. |
| **n8n** | Per notification: recipient first name + email, actor first name, tool name, dates, loan URL, event and trace ids. Per reminder: borrower first name + email, tool name, due date, days overdue, loan URL, idempotency key. | Composing and sending the email. Nothing is stored after a successful execution. |
| **SMTP provider** | The rendered email | Delivery |

Never sent: surnames, the counterparty's email, request messages, decline notes, phone numbers, addresses. `tests/convex.test.ts` asserts the outbound payload carries no free text and no actor email. `convex/lib/events.ts` holds the whole contract, and its type is the documentation.

### Data-subject requests (production)

Because PII is in one table, **export** is "the `users` row + their tools and loans", and **erasure** is "delete the `users` row, replace the name in loans with 'Former member', drop free-text fields". The audit log keeps working because it only ever held ids. Both are small internal mutations; they aren't built yet. See [PRODUCTION.md](PRODUCTION.md#privacy-and-compliance).

## 5. Key management runbook

| Secret | Lives in | Rotate how |
|---|---|---|
| Both signing keyrings: `N8N_EVENTS_SIGNING_KEYS` ⇄ `LENDLOOP_EVENTS_SIGNING_KEYS` and `N8N_CALLBACK_SIGNING_KEYS` ⇄ `LENDLOOP_CALLBACK_SIGNING_KEYS` | Convex env / n8n env | Three steps, no rejected signature at any point (below) |
| `N8N_WEBHOOK_TOKEN` / `LENDLOOP_WEBHOOK_TOKEN` | Convex env / n8n credential | Remove the line from `n8n/.env`, re-run setup, restart n8n. Events sent between the two get `401`, are dead-lettered, and are replayed from the control room. Production: accept two tokens during the switch. |
| `N8N_ENCRYPTION_KEY` | n8n env | Not rotated by setup. Changing it makes existing n8n credentials unreadable; re-provisioning them from env on restart recovers. |
| SMTP password | n8n env → n8n credential | At the provider, then update env and restart. |
| Clerk keys | `.env.local` / hosting env | Clerk dashboard |

**Rotating the signing keys**

```bash
npm run setup -- --rotate
```

Step 1. A new key goes at the front of both keyrings. Convex accepts n8n's new callback key at once, but keeps *signing* events with the old key, because n8n doesn't know the new one yet.

```bash
docker compose restart n8n
```

Step 2. n8n now signs with the new key and accepts both. Run setup again so Convex switches to signing with the new key:

```bash
npm run setup
```

Step 3. A few minutes later, once anything in flight has drained, retire the old key:

```bash
npm run setup -- --drop-old-keys
```

```bash
docker compose restart n8n
```

At every point, each side accepts whatever key the other side is signing with. The control room's **Wiring** panel shows which key *ids* are live on each side (never the secrets), so a half-finished rotation is visible at a glance.

## 6. Known gaps and residual risk

- **Clock skew.** Signatures fail if n8n's and Convex's clocks drift by more than 5 minutes. NTP on the n8n host is assumed, and failures show up as `stale` in the control room.
- **No WAF or edge rate limiting** in front of n8n's public webhooks locally. In production, put the reverse proxy's rate limits in front. The bearer check is cheap, but it still uses an n8n worker.
- **Email verification** is delegated to Clerk's sign-up settings; the app doesn't re-check `email_verified`.
- **Admin MFA** is a Clerk setting and should be required for admins in production.
- **The audit chain** catches tampering but doesn't prevent it without an external anchor (planned).
- **Single tenant.** One neighbourhood per deployment; multi-tenancy is in [PRODUCTION.md](PRODUCTION.md#scale-and-multi-tenancy).
