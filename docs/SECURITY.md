# LendLoop: security, privacy and threat model

This covers what LendLoop protects, who it protects it from, and where each control lives in the code. The [README](../README.md#security-and-data-minimisation) has the short version.

## 1. What we protect

| Asset | Why it matters |
|---|---|
| Members' contact details (email, full name) | Doxxing and spam; neighbours shouldn't be able to harvest each other |
| Who borrows what, when | Reveals when someone's away from home, or that they own a pressure washer worth stealing |
| Loan state (approved / returned) | Disputes between neighbours; must not be forgeable |
| Loan chats and pickup notes | "The key's under the mat", "we're away until the 14th" |
| Who's a member | The door: approvals, suspensions and the invite link decide who can see the board at all |
| Integration secrets (signing keys, webhook token, SMTP password, `N8N_ENCRYPTION_KEY`) | Anyone who has them can send email as LendLoop or rewrite reminder state |
| Admin powers | Removing listings, suspending people, letting people in, badges, seeing all loans |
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
| Calling a function while signed out | Every public function is built from `userQuery`/`userMutation`/`adminQuery`/`adminMutation`. The exceptions are `tools.listPublic` (name + category only), `community.publicInfo` (name, tagline, rules, and the organisers' contact address if they set one) and `users.me` (returns `null` when signed out). Two more check the identity themselves instead of using a wrapper: `users.ensureCurrent` (creates your own record from the Clerk token) and the `opsActions.runRemindersNow` action (active admins only). | `convex/lib/functions.ts` |
| Using the board without being let in | `userQuery`/`userMutation` require an *active* member, so someone who's new, waiting, turned down, suspended or gone gets `NOT_A_MEMBER` from every board function, not just a hidden page. | `convex/lib/functions.ts`, `tests/community.test.ts` |
| Guessing the invite code | 16 characters from a 31-symbol alphabet (about 79 bits), generated with rejection sampling, compared in constant time, and join attempts, wrong codes included, are limited to 10 an hour per account. Rotating the code revokes every old link at once. | `convex/lib/community.ts`, `users.join` |
| Reading or changing someone else's loan or listing (IDOR) | Per-resource check in one pure policy table. "Doesn't exist" and "not yours" both return `NOT_FOUND`, so ids can't be probed. | `convex/lib/policy.ts`, `tests/policy.test.ts`, `tests/convex.test.ts` |
| Privilege escalation | The app can only *promote*: an admin can make an active member an admin (audited). Nothing in the app demotes, so a hijacked admin session can't lock the real admins out; that takes `internal.users.setRole` and a deploy key. `ADMIN_EMAILS` only trusts addresses Clerk has verified. Admins can't act *as* users (approve, edit), can't badge themselves, and can't suspend themselves or each other. | `convex/members.ts`, `convex/users.ts`, `convex/lib/policy.ts` |
| Illegal state changes (approve a returned loan, return a pending one) | Explicit state machine; any transition not listed is rejected whoever asks. The UI renders the server's capability list instead of re-deriving it. | `convex/lib/loanMachine.ts`, `loans.capabilities` |
| Double-booking via a race | Convex mutations are serialisable. Approval re-checks overlaps and auto-declines clashing requests in the same transaction. | `loans.approve` |
| Mass assignment or junk fields | Every function declares strict `args` validators; length limits on every text field. | `convex/lib/validators.ts`, `LIMITS` in `convex/lib/domain.ts` |
| Reading someone else's chat or pickup note | A loan's chat is visible only to its lender and borrower; admins can't read it either. The pickup note shows only to the owner, and to the borrower once the request is approved. Both answer `NOT_FOUND` otherwise. | `policy.readMessages`, `policy.viewPickupNote` |
| Uploading something that isn't a photo, or a huge one | The browser resizes to WebP, which also drops EXIF and GPS. The server doesn't trust that: type and size come from storage metadata when the photo is attached (JPEG, PNG or WebP, at most 2 MB). Rejected and never-attached uploads are swept once they're a day old, and a replaced or removed photo is deleted at once. | `tools.setPhoto`, `monitoring.prune` |
| Spam (listing, request, chat and report floods) | Fixed-window rate limits per user: 10 listings, 15 requests, 40 messages, 30 photo uploads and 10 join attempts an hour; 10 reports a day. Booking limits: no past dates, ≤ 30 days, ≤ 180 days ahead. | `convex/lib/rateLimit.ts` |
| XSS | React escaping; the only `dangerouslySetInnerHTML` is the front page's fixed JSON-LD block, which holds no user input. The CSP is derived from the real Clerk and Convex hosts, enforced in production with `object-src 'none'` and `base-uri 'self'`. | `next.config.ts` |
| Clickjacking | `frame-ancestors 'none'` + `X-Frame-Options: DENY` | `next.config.ts` |
| CSRF | Not applicable to data: Convex calls carry a bearer JWT over a WebSocket, not ambient cookies. `form-action 'self'` covers the rest. | — |
| Scraping members' details | Other users appear as "Priya S." with no email. Admins see masked emails (`p••••a@example.com`). The public page has no ids and no owners. | `convex/lib/people.ts` |

### Convex → n8n

| Threat | Mitigation |
|---|---|
| Someone discovers the webhook URL and posts fake events (phishing emails "from" LendLoop) | **Two independent checks.** (1) The n8n Webhook node requires a bearer token held as an n8n credential, so a request without it is rejected before an execution exists. (2) The first Code node verifies the HMAC. An attacker needs both secrets. |
| Tampering in transit | HMAC-SHA256 over the **raw** body (`rawBody: true`); verification runs before anything is parsed. |
| Replay of a captured event | Timestamp in the MAC, ±300 s window; n8n also drops redelivered `eventId`s. |
| Replaying a signature against a different endpoint | The audience (`n8n:loan-events`, `n8n:overdue-run`, `convex:overdue-claim`, `convex:duesoon-claim`, …) is inside the MAC. |
| Key compromise | Keys have ids. Rotate by prepending a new key (`npm run setup -- --rotate`), then drop the old one. Each direction has its own keyring. |
| A misconfigured or forged event loops forever | A 401 from n8n is a permanent failure: dead-lettered immediately, an alert opens, and an admin decides whether to replay. |

### n8n → Convex

| Threat | Mitigation | Where |
|---|---|---|
| Forged write-back ("reminder sent", "notification confirmed") | Same v1 signature with a *different* keyring (`N8N_CALLBACK_SIGNING_KEYS`) and one audience per route | `convex/http.ts` |
| Large or malformed bodies | 64 KB cap, checked against the declared length before reading and the real size after; strict zod schemas with unknown fields rejected (`400`) | `convex/http.ts` |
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
| Editor exposed to the network | Ports bound to `127.0.0.1`. On the production server, Caddy forwards only the two LendLoop webhook paths and `/healthz`, caps their bodies at 64 KB, and answers 404 to everything else, the editor and REST API included. Admins reach the editor through an SSH tunnel. The live demo runs behind Dokploy's Traefik instead, which routes the same paths but doesn't add the 64 KB cap. | `docker-compose.yml`, `deploy/` |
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
- Privileged actions are recorded in a **hash-chained audit log**: each entry stores `hash = sha256(canonicalJson(entry))`, and the entry includes the previous entry's hash. `/admin/audit` re-verifies the first 10,000 entries (it says so when there are more) and points at the first broken row, which catches edits, deletions from the middle, and edits where the attacker recomputed the row's hash. (It can't catch the *newest* rows being deleted, and someone with full database write access could rewrite the *entire* chain from a point onwards. Anchoring the head externally closes that; see [PRODUCTION.md](PRODUCTION.md#audit-integrity).)
- Failure injection (the chaos switch) and the `demo:*` helpers refuse to run unless `DEMO_MODE=true`. Demo helpers are also internal-only, so they need a deploy key.

### Supply chain and repository

- `npm ci` from the lockfile in CI; Docker images are pinned (`n8nio/n8n:2.46.6`, `axllent/mailpit:v1.33`, `postgres:17-alpine`, `caddy:2.10-alpine`), and each can be overridden with a digest.
- `.env*` (except examples, so `n8n/.env` and `deploy/.env` too), `.convex/`, `.clerk/` and `*.pem` are git-ignored. `npm run setup` writes the env file with mode 600, hands values to the Convex CLI on stdin (never in the process list), and never prints a secret: `--dry-run` shows key ids and lengths only.

## 4. Data inventory and retention

Contact details (name, email) live in exactly one table, `users`. Free text people write lives with the thing it's about, behind the same policy. Everything else holds ids.

| Table | Personal data | Who can read it | Retention |
|---|---|---|---|
| `users` | name, email, avatar URL (from Clerk), area ("Elm St, north end"), join note, the reason an admin gave, email preferences | The user. Neighbours see "First L." and the area; admins see a masked email and the join note. | Life of the account; erased on account deletion |
| `community` | A contact email for the admins (meant to be a shared inbox) | Shown to people turned down or suspended | Until changed |
| `tools` | Description, photo, pickup note (written by the owner) | Members; the pickup note only to the owner and an approved borrower; the public page shows name + category only | While listed. A removed listing loses its photo and pickup note at once; the row stays for loan history. |
| `loans` | Request message, decision note | Owner and borrower. Admins see the loan, but not these notes | Kept as the lending record (next: anonymise after 24 months) |
| `loanMessages` | The chat between lender and borrower | Those two only | 180 days after the loan closes; your own messages go when you delete your account |
| `reports` | The reason (a fixed list) and an optional note | The reporter and admins | Kept for moderation history; the note is erased if the reporter deletes their account |
| `_storage` | Listing photos (re-encoded, no EXIF/GPS) | Members, via unguessable URLs | Deleted with the listing or on replacement; never-attached uploads swept after a day |
| `outbox`, `deliveryAttempts` | None: ids, status codes, latency, a truncated error | Admins | Attempts pruned after 30 days |
| `reminders`, `workflowRuns` | None: ids, dates, counts | Admins (and the loan's parties see the timeline) | Kept with the loan |
| `workflowFailures` | None: email addresses are scrubbed by n8n before sending | Admins | Until acknowledged; next: prune 90 days after |
| `securityEvents` | None: kind, endpoint, per-minute count | Admins | 30 days |
| `alerts`, `settings` | None | Admins | Small, bounded |
| `rateLimits` | None: `name:userId` keys | Nobody (internal) | 1 day |
| `auditLog` | **None by design**: actor id, role, action, target id, numeric/enum details. Never free text or emails. | Admins | Never pruned; it is the record |

Retention runs daily at 03:17 UTC (`monitoring.prune`, in batches).

### What leaves Convex, and to whom

| Processor | What it receives | Why |
|---|---|---|
| **Clerk** | Sign-in identity (email, name, OAuth profile) | Authentication. Clerk is the source; we keep a copy of name and email. |
| **n8n** | Per notification: recipient first name + email, actor first name, community name, tool name, dates, a link, event and trace ids. Per reminder: borrower first name + email, tool name, due date, days overdue, loan URL, idempotency key. | Composing and sending the email. Nothing is stored after a successful execution. |
| **Slack / Discord** (optional) | Alert text: the alert kind and counts, and a link to the admin page | Telling an admin something's wrong |
| **SMTP provider** | The rendered email | Delivery |

Never sent: surnames, the counterparty's email, request messages, decline notes, chat messages, join notes, report notes, pickup notes, areas, phone numbers. `tests/convex.test.ts` asserts the outbound payload carries no free text and no actor email. `convex/lib/events.ts` holds the whole contract, and its type is the documentation.

### Data-subject requests

Both are self-service in **Settings**, so nobody has to email an admin:

- **Export** (`account.exportData`) downloads a JSON file: profile, listings, loans in both directions with dates and status, the messages you wrote, and the reports you filed. Counterparts appear as "First L.", never with contact details. Rate-limited to 5 an hour.
- **Delete** (`account.deleteAccount`, confirmed by typing DELETE) waits until no tool is out in either direction, and refuses for the last admin and for anyone suspended (so deleting and rejoining can't undo a suspension; an organiser handles that request). Then it takes the listings down, cancels upcoming requests (the other person is told), deletes the messages you wrote, erases name, email, area, avatar, join note, reasons and report notes, and leaves the user row as "Former neighbour", so the other side's loan history and the audit chain still hold. With `CLERK_SECRET_KEY` set, the Clerk sign-in is deleted too. The audit entry records counts only.

`tests/community.test.ts` covers both, including that an export never contains anyone else's email.

## 5. Key management runbook

| Secret | Lives in | Rotate how |
|---|---|---|
| Both signing keyrings: `N8N_EVENTS_SIGNING_KEYS` ⇄ `LENDLOOP_EVENTS_SIGNING_KEYS` and `N8N_CALLBACK_SIGNING_KEYS` ⇄ `LENDLOOP_CALLBACK_SIGNING_KEYS` | Convex env / n8n env | Three steps, no rejected signature at any point (below) |
| `N8N_WEBHOOK_TOKEN` / `LENDLOOP_WEBHOOK_TOKEN` | Convex env / n8n credential | Remove the line from `n8n/.env` (`deploy/.env` in production), re-run setup, then `docker compose up -d n8n`. Events sent between the two get `401`, are dead-lettered, and are replayed from the control room. Production: accept two tokens during the switch. |
| `N8N_ENCRYPTION_KEY` | n8n env | Not rotated by setup. Changing it makes existing n8n credentials unreadable; re-provisioning them from env on restart recovers. |
| SMTP password | n8n env → n8n credential | At the provider, then update the env file and `docker compose up -d n8n`. |
| Clerk keys | `.env.local` / hosting env | Clerk dashboard |

**Rotating the signing keys**

```bash
npm run setup -- --rotate
```

Step 1. A new key goes at the front of both keyrings. Convex accepts n8n's new callback key at once, but keeps *signing* events with the old key, because n8n doesn't know the new one yet.

```bash
docker compose up -d n8n
```

Step 2. n8n is recreated with the new env, so it now signs with the new key and accepts both. (`docker compose restart` would keep the container's old environment, and with it the old keys.) Run setup again so Convex switches to signing with the new key:

```bash
npm run setup
```

Step 3. A few minutes later, once anything in flight has drained, retire the old key:

```bash
npm run setup -- --drop-old-keys
```

```bash
docker compose up -d n8n
```

In production, add `--prod` and the same URL flags to each setup run, and copy `deploy/.env` to the server before each `docker compose up -d n8n` ([DEPLOY.md](DEPLOY.md#rotating-keys)).

At every point, each side accepts whatever key the other side is signing with. The control room's **Wiring** panel shows which key *ids* are live on each side (never the secrets), so a half-finished rotation is visible at a glance.

## 6. Known gaps and residual risk

- **Clock skew.** Signatures fail if n8n's and Convex's clocks drift by more than 5 minutes. NTP on the n8n host is assumed, and failures show up as `stale` in the control room.
- **No WAF or edge rate limiting** in front of n8n's public webhooks locally. In production, put the reverse proxy's rate limits in front. The bearer check is cheap, but it still uses an n8n worker.
- **Email verification** is Clerk's sign-up setting. The app checks `email_verified` itself only where it grants power: an `ADMIN_EMAILS` address becomes admin only if Clerk says it's verified.
- **Admin MFA** is a Clerk setting and should be required for admins in production.
- **The audit chain** catches tampering but doesn't prevent it without an external anchor (planned).
- **Single tenant.** One neighbourhood per deployment; multi-tenancy is in [PRODUCTION.md](PRODUCTION.md#scale-and-multi-tenancy).
