# LendLoop

**Borrow what you need. Lend what you don't.** A tool-lending board for one neighbourhood: list the drill that lives in your garage, borrow a ladder for Saturday, and get a friendly nudge when something's overdue.

Next.js 16 (App Router) · Clerk · Convex · n8n (Docker) · TypeScript end to end.

![The board: every tool hangs on a peg; a dashed outline means it's out on loan](docs/screenshots/board.png)

---

- [What's in the box](#whats-in-the-box)
- [Quick start](#quick-start)
- [A five-minute tour](#a-five-minute-tour)
- [Architecture](#architecture)
- [Roles and permissions](#roles-and-permissions)
- [The n8n integration](#the-n8n-integration)
- [Security and data minimisation](#security-and-data-minimisation)
- [Environment variables](#environment-variables)
- [Testing and CI](#testing-and-ci)
- [What I'd change for production](#what-id-change-for-production)
- [Trade-offs and known limits](#trade-offs-and-known-limits)

Deep dives: [docs/SECURITY.md](docs/SECURITY.md) (threat model, data inventory) · [docs/PRODUCTION.md](docs/PRODUCTION.md) (production plan).

## What's in the box

**The brief, done properly**

| Asked for | Where it lives |
|---|---|
| Public page: name, tagline, read-only tool list (name + category only), sign-in | `app/page.tsx`, `convex/tools.ts › listPublic` (returns *only* `name`, `category` and an on-loan count; no ids, no owners) |
| List a tool, request a date range, approve/decline, mark returned | `convex/tools.ts`, `convex/loans.ts`, state machine in `convex/lib/loanMachine.ts` |
| All tools with availability + category filter, My listings, My requests, Incoming | `app/(app)/board`, `listings`, `requests`, `incoming` |
| Admin: remove any listing, view all loans, mark Trusted Lender | `app/(app)/admin/*`, `convex/admin.ts` |
| RBAC enforced in Convex | `convex/lib/functions.ts` (authn wrappers) + `convex/lib/policy.ts` (one pure policy table) |
| n8n: request-notification webhook | `n8n/workflows/loan-event-notifications.json` |
| n8n: daily overdue workflow that fetches from Convex, emails, writes status back | `n8n/workflows/overdue-reminders.json` |
| HMAC both ways, secrets only in env / n8n credentials | `convex/lib/signing.ts` ⇄ `n8n/src/code/_signing.js`, `n8n/bootstrap/` |
| Idempotent write-backs, retries, error workflow | reminder leases keyed `reminder:<loanId>:<date>`, outbox retries, `n8n/workflows/error-handler.json` |
| Bonus: automation activity per loan | `AutomationLine` on every loan card + the loan timeline (`app/(app)/loans/[loanId]`) |

![Public page: live, read-only, name and category only](docs/screenshots/landing.png)

**Beyond the brief.** The brief says "minimal", so the extras are mostly ones you'd hit in week two of running this for real.

- **Transactional outbox.** A loan change and its notification commit in the same Convex transaction. A notification can't get lost when the change commits, and can't go out when the change rolls back. Delivery runs on leases with jittered backoff, a sweeper and a dead-letter queue.
- **Delivery receipts.** n8n confirms each email it actually sent. The app can tell "n8n accepted the event" apart from "the person was told", and a health check raises an alert when a delivered event still has no receipt after 10 minutes.
- **An admin control room** (`/admin`) that shows the integration working, live:
  - each event's path through the pipeline (queued → in flight → retrying → accepted → confirmed)
  - p50/p95 latency
  - dead letters with replay and dismiss
  - reminder runs, and failures reported by the n8n error workflow
  - which key ids are live, and rejected-signature counts
- **A chaos switch** that injects network failures or corrupt signatures for a few minutes. You can *watch* retries, backoff, dead-lettering and replay happen instead of taking them on faith. It's time-boxed so it can't be left on, and it refuses to run outside demo deployments.
- **Signatures that resist replay and cross-endpoint reuse.** Each signature carries a timestamp and the name of the endpoint it's for. Keys have ids, so they rotate with zero downtime.
- **A hash-chained audit log.** Every privileged action is recorded, and editing or deleting history is detected and shown in the UI.
- **Data minimisation as a contract.** Emails are *pointers, not copies*. n8n gets first names, the recipient's email address, a tool name, dates and a link back, and nothing else. The test suite pins this.
- **One-command wiring** (`npm run setup`): it generates every secret, writes `n8n/.env` (mode 600) and configures Convex. `--rotate` rotates keys with no downtime.
- **A workflow policy linter in CI.** If a workflow edited in the n8n UI and re-exported drops a security property (signature check, retries, error workflow, no literal secrets…), the build fails.
- **63 tests** covering:
  - the permission matrix
  - the state machine
  - signing in both directions, *including the actual n8n Code nodes*
  - RBAC through real Convex functions
  - outbox retry and dead-lettering
  - reminder lease idempotency
  - audit tamper detection

![Admin control room](docs/screenshots/control-room.png)

## Quick start

You'll need Node 22+, Docker, and a free Clerk application (use your own keys; none are committed).

```bash
npm install
```

**1. Convex.** Logs in (or picks a local deployment) and writes `.env.local`. Leave it running in a second terminal, or stop it once it has deployed.

```bash
npx convex dev
```

**2. Clerk.** In the [Clerk dashboard](https://dashboard.clerk.com):
- Under **API keys**, copy the publishable and secret keys into `.env.local` (see [`.env.example`](.env.example)).
- Under **Integrations → Convex**, activate the integration and copy the **Frontend API URL**. Then:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
```

**3. Wire Convex ⇄ n8n.** This generates every secret, writes `n8n/.env` and sets the matching Convex env vars:

```bash
npm run setup
```

**4. Start n8n and Mailpit.** n8n imports and publishes the workflows and credentials on start.

```bash
docker compose up -d
```

**5. Run the app** (Next.js and `convex dev` together):

```bash
npm run dev
```

| | URL |
|---|---|
| App | http://localhost:3000 |
| n8n | http://localhost:5678. Create the local owner account on first visit. The workflows are already active. |
| Mailpit, where every email lands | http://localhost:8025 |

> **Convex cloud instead of local?** Convex's servers can't reach `localhost:5678`. Expose n8n through a tunnel and run `npm run setup -- --n8n-url=https://<tunnel-host>`. With a *local* Convex deployment (`npx convex dev --local` or the anonymous mode), everything stays on your machine and setup also enables the demo helpers below.

## A five-minute tour

Sign in once so your user exists, then seed some neighbours. Seeding is demo mode only (`DEMO_MODE=true`, which setup turns on for local deployments) and only runs on an empty deployment.

```bash
npx convex run demo:seed '{"you":"you@example.com"}'
```

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

Role changes are deliberately **not** an app action: they take a deploy key, so no UI bug can escalate privileges.

1. **Board** (`/board`). Filter by category. A dashed outline marks a tool that's out on loan; each card says when it's due back.
2. **Borrow something.** Open a tool and pick a range on the calendar. Booked days are struck out, and the 30-day and 180-days-ahead limits are enforced on both client and server. Send the request, and the lender's email shows up in Mailpit a second later.
   ![Requesting a date range](docs/screenshots/tool.png)
3. **Incoming** (`/incoming`). Approve one of the seeded requests. Overlapping pending requests are auto-declined *in the same transaction*, and every affected borrower is notified.
   ![Incoming requests](docs/screenshots/incoming.png)
4. **Loan detail.** The timeline merges loan history with automation activity: notifications sent, confirmed by n8n, and reminders. The `ref` matches the footer of the email.
   ![Loan timeline](docs/screenshots/loan-timeline.png)
5. **Overdue reminders.** The seed made you a day late returning a lawn aerator. In `/admin`, press **Run reminders now** (or wait for 09:00). The reminder lands in Mailpit and the run shows up in the control room. Press it again and nothing is sent twice. To make another loan overdue:

   ```bash
   npx convex run demo:makeOverdue '{"borrower":"you@example.com"}'
   ```

6. **Break it on purpose.** In the control room's chaos panel, set a 60% failure rate and request a tool. Watch the delivery retry with backoff and get through. Tick *corrupt signatures* and n8n rejects the event (401): it goes straight to dead letters (a permanent failure isn't retried) and raises an alert. Turn chaos off and press **Replay**.
7. **Tamper with history.** This simulates someone editing the database directly:

   ```bash
   npx convex run demo:tamperAudit '{"seq":3}'
   ```

   `/admin/audit` now flags the exact row where the chain breaks.
   ![Audit log with a broken chain](docs/screenshots/audit.png)

## Architecture

```mermaid
flowchart TB
  UI["Next.js app<br/>App Router · React 19"]
  Clerk[("Clerk")]
  UI -- sign in --> Clerk
  UI -- "Clerk JWT · live queries over WebSocket" --> Q

  subgraph Convex
    direction LR
    Q["queries / mutations<br/>authn wrappers + policy"]
    DB[("users · tools · loans<br/>outbox · reminders · audit")]
    OB["outbox delivery<br/>leases · backoff · sweeper"]
    H["HTTP actions<br/>/integrations/n8n/*"]
    M["crons<br/>health · retention"]
    Q <--> DB
    Q -- same transaction --> OB
    H <--> DB
    M --> DB
  end

  subgraph n8n ["n8n (Docker)"]
    direction LR
    NE["Error handler"]
    N2["Overdue reminders<br/>daily 09:00"]
    N1["Loan event<br/>notifications"]
  end
  MP[("SMTP · Mailpit locally")]

  OB -- "signed event (bearer + HMAC)" --> N1
  N1 -- "signed receipt" --> H
  N2 <-- "signed claim → leased reminders<br/>signed write-backs + run summary" --> H
  NE -- "signed, redacted failure" --> H
  N1 --> MP
  N2 --> MP
```

**Why it's shaped like this**

- **Convex owns state and the rules; n8n owns delivery.** n8n never decides *who* should be reminded. It asks Convex, which answers from a transactionally consistent view. It never writes loan state either, only the outcome of the delivery it was given.
- **Every integration hop is signed and named.** The HMAC covers the endpoint's audience, so a valid receipt can't be replayed as a write-back, nor a claim as a run summary.
- **Live UI comes for free.** Convex queries are reactive, so approving a loan updates the borrower's "My requests" page and the admin control room without polling.

### Request → notification (outbox)

```mermaid
sequenceDiagram
  autonumber
  participant B as Borrower
  participant C as Convex
  participant N as n8n
  participant L as Lender inbox
  B->>C: loans.request(toolId, dates)
  Note over C: one transaction — insert loan, outbox row, audit entry, schedule delivery
  C->>N: POST /webhook/lendloop-loan-events<br/>Authorization: Bearer … · x-lendloop-signature: t,kid,v1
  N->>N: verify HMAC (audience n8n:loan-events, ±5 min)
  N-->>C: 202 Accepted   (401 if invalid → dead letter)
  N->>N: drop redelivered eventId
  N->>L: email "Wen would like to borrow your Socket set" + link
  N->>C: POST /integrations/n8n/receipts (signed)
  Note over C: outbox row confirmed, loan timeline shows "Lender notified"
```

On failure, the outbox retries with jittered exponential backoff: about 5s, 10s, 20s and up, capped at 15 min, for 6 attempts in all. A permanent 4xx (other than 408/409/425/429) goes straight to dead letters. A one-minute sweeper recovers any delivery whose action died mid-flight.

### Daily overdue run (pull, lease, write back)

```mermaid
sequenceDiagram
  autonumber
  participant S as n8n schedule (09:00)
  participant C as Convex
  participant E as Borrower inbox
  S->>C: POST /integrations/n8n/overdue/claim {runId} (signed)
  Note over C: each approved loan past its end date gets a reminder row<br/>keyed reminder:loanId:date, leased for 15 min<br/>(skipped if already sent today or leased by another run)
  C-->>S: items [{idempotencyKey, attempt, borrower{firstName,email}, tool, dueDate, daysOverdue, loanUrl}]
  loop each item
    S->>E: reminder email
    S->>C: POST /integrations/n8n/reminders {idempotencyKey, status: sent|failed} (signed)
    Note over C: settles once — sent is terminal, a late failed gets 409
  end
  S->>C: POST /integrations/n8n/runs {claimed, sent, failed} (signed)
  Note over C: feeds the dead-man's switch (alert if no run in 26h)
```

Running the workflow twice, retrying a node, or running two executions at once all converge on the same state: at most one reminder per loan per day. Admins can also trigger a run from the control room. That goes through a second, signed webhook (`n8n:overdue-run` audience), not the n8n UI.

### Repo map

```
app/                     Next.js routes
  page.tsx, landing.tsx    public page (live, read-only board preview)
  (app)/                   signed-in shell: board, tools/[id], listings, requests, incoming, loans/[id]
  (app)/admin/             control room, all loans, people, listings, audit
components/              UI (shadow-board tags, loan cards & actions, admin control room)
convex/
  schema.ts                data model (PII lives only in `users`)
  tools.ts loans.ts        user-facing functions
  admin.ts ops.ts          admin functions (moderation, control room, replay, chaos, audit)
  outbox.ts                outbound delivery: lease → POST → retry/dead-letter, sweeper
  http.ts integrations.ts  inbound n8n endpoints: verify → validate → idempotent mutation
  monitoring.ts crons.ts   health checks, dead-man's switch, retention
  lib/policy.ts            THE permission table (pure, unit-tested)
  lib/loanMachine.ts       loan state machine
  lib/signing.ts           HMAC v1: sign / verify / keyrings
  lib/events.ts            event payload: the whole contract with n8n
  lib/audit.ts             hash-chained audit log
n8n/
  src/code/*.js            Code-node sources (one file per node, linted & tested)
  src/build.ts             generates workflows/*.json from the sources (CI checks they're in sync)
  workflows/*.json         the exported workflows (deliverable)
  bootstrap/               container entrypoint: credentials from env → import → publish
scripts/
  setup.ts                 one-command secrets + wiring (+ rotation)
  lint-workflows.ts        security/reliability policy for exported workflows
  n8n-sim.ts               play n8n against Convex from the CLI (incl. attack mode)
tests/                   vitest: policy, signing, audit chain, Convex integration, n8n Code nodes
docs/                    SECURITY.md, PRODUCTION.md, screenshots
```

## Roles and permissions

There are two roles, `user` and `admin`. Every public Convex function is built from `userQuery`/`userMutation` or `adminQuery`/`adminMutation` (`convex/lib/functions.ts`), so authentication can't be forgotten. Per-resource authorization is a call into the single policy table (`convex/lib/policy.ts`), and `tests/policy.test.ts` pins the full matrix.

| Action | Owner | Borrower | Other user | Admin |
|---|:-:|:-:|:-:|:-:|
| See the public list (name + category) | ✓ | ✓ | ✓ | ✓ (and signed-out visitors) |
| List a tool | ✓ | ✓ | ✓ | ✓ |
| Edit / retire own listing | ✓ | | | ✗ *(moderates, doesn't edit)* |
| Remove any listing (with a reason, audited) | | | | ✓ |
| Request a loan | ✗ *(own tool)* | ✓ | ✓ | ✓ |
| Approve / decline | ✓ | | | ✗ *(can't act as the owner)* |
| Mark returned | ✓ | | | ✗ |
| Cancel (pending, or approved before it starts) | | ✓ | | ✗ |
| View a loan | ✓ | ✓ | ✗ → `NOT_FOUND` | ✓ |
| View all loans | | | | ✓ |
| Grant / revoke Trusted Lender | | | | ✓ *(not to themself)* |
| Control room, replay, chaos, audit log | | | | ✓ |
| Change roles | deploy key only (`npx convex run users:setRole`) | | | |

Design choices worth calling out:

- **Least privilege for admins.** Admins moderate but can't act *as* a user, so a compromised admin account can't approve loans or rewrite listings.
- **No existence oracle.** "Doesn't exist" and "not yours" both return `NOT_FOUND`, so ids can't be probed.
- **Capabilities come from the server.** The UI renders `loan.actions` computed by the same policy and state machine. Buttons never offer something the backend would refuse, and the logic isn't duplicated on the client.
- **The `/admin` layout check is UX only.** The boundary is `adminQuery`. Similarly `proxy.ts` (Next 16's middleware) only redirects signed-out visitors; it's not what protects data.

## The n8n integration

Three workflows. Their sources are in `n8n/src`, and `npm run n8n:build` exports them to `n8n/workflows/*.json`.

| Workflow | Trigger | What it does |
|---|---|---|
| **Loan event notifications** (`LendLoopNotify01`) | Webhook `POST /webhook/lendloop-loan-events` (bearer token + HMAC) | verify → 202/401 → dedupe on `eventId` → compose (escaped HTML + text) → email → signed receipt back to Convex |
| **Overdue reminders** (`LendLoopOverdue1`) | Schedule, daily 09:00 (`GENERIC_TIMEZONE`), plus a signed run-now webhook | signed claim → one item per reminder → dedupe on `key#attempt` → email → signed write-back (sent/failed) → signed run summary → fail the execution if any reminder failed |
| **Error handler** (`LendLoopErrors01`) | Error trigger, set as `errorWorkflow` on the others | builds a *redacted* report (email addresses scrubbed, length-capped) → signed POST to Convex → optional Slack/Discord alert |

### Signature scheme (both directions)

```
x-lendloop-signature: t=1730721600,kid=k20261104a1b2,v1=<hex HMAC-SHA256>
MAC input:            "lendloop-v1\n" + t + "\n" + audience + "\n" + rawBody
```

- **Over the raw body**: webhooks run with `rawBody: true`, and Convex verifies before parsing.
- **Timestamped**: ±300 s skew, which bounds replay. Receivers are idempotent anyway.
- **Audience-bound**: each endpoint has its own audience (`n8n:loan-events`, `n8n:overdue-run`, `convex:overdue-claim`, `convex:reminders`, `convex:receipts`, `convex:failures`, `convex:runs`).
- **Keyrings with key ids**: `kid:secret,kid:secret`. The first key signs and all keys verify, so rotation needs no downtime (`npm run setup -- --rotate`; three-step runbook in [SECURITY.md](docs/SECURITY.md#5-key-management-runbook)). Secrets must be at least 32 characters, and comparison is constant-time.
- **Separate secrets per direction**: `EVENTS` (Convex → n8n) and `CALLBACK` (n8n → Convex). A leaked n8n-side key can't forge events *into* n8n, and the other way round.
- **Defence in depth on the n8n side**: the webhook node also requires a bearer token stored as an n8n *credential*, so junk traffic dies before an execution is even created.

Convex's inbound routes each do the same four things: cap the body at 64 KB, verify, validate with a **strict** zod schema (unknown fields → 400), then call one idempotent internal mutation. A failure returns a generic error. The specific reason (stale, bad signature, unknown kid, wrong audience) is recorded as a per-minute bucketed security event, so a flood can't flood the database.

### Delivery guarantees

| Property | How |
|---|---|
| No lost or phantom notifications | Outbox row inserted in the same transaction as the loan change |
| At-least-once delivery, effectively once | Leased delivery + retries; n8n's *Remove Duplicates* on `eventId` |
| Bounded retries | 6 attempts, equal-jitter exponential backoff (5 s → 15 min cap), permanent 4xx → dead letter immediately |
| Crash safety | 60 s delivery lease + 1-minute sweeper cron |
| Proof of delivery | Signed receipt per sent email; alert if a delivered event has no receipt after 10 min |
| Idempotent reminders | Natural key `reminder:<loanId>:<YYYY-MM-DD>`, 15-min claim lease, `sent` is terminal, conflicting write-backs get `409` |
| "Is the automation even running?" | Each run posts a summary; dead-man's switch alerts after 26 h of silence |
| Failures go somewhere | Error workflow → redacted report → control room "Failures" (acknowledge to clear) + optional chat alert |
| Safe to re-import | The bootstrap re-imports and publishes workflows from the repo on every start (`LENDLOOP_SKIP_WORKFLOW_IMPORT=true` keeps UI edits) |

## Security and data minimisation

The full threat model, data inventory and retention table are in **[docs/SECURITY.md](docs/SECURITY.md)**. The essentials:

**What leaves Convex.** This is all of it. The event payload is built at send time from ids (`convex/lib/events.ts`), and the outbox table stores ids, not personal data.

| Field sent to n8n | Loan events | Overdue claim | Why it's needed |
|---|:-:|:-:|---|
| Recipient first name | ✓ | ✓ | Greeting |
| Recipient email | ✓ | ✓ | Delivery |
| Actor first name ("Wen wants to borrow…") | ✓ | | Context |
| Tool name, start/end date | ✓ | ✓ (due date, days overdue) | Context |
| Loan URL, event id, trace id | ✓ | ✓ (idempotency key) | Link back, dedupe, support reference |
| Surnames, counterparty email, phone, address | ✗ | ✗ | not needed |
| Request message, decline note | ✗ | ✗ | free text stays behind auth: emails are *pointers, not copies* |

- **Secrets** live only in env vars and n8n credentials. The credentials are rendered from env at container start, imported into n8n's encrypted store, and the temp file is deleted. `n8n/.env` is generated with mode 600 and git-ignored. Workflows reference `$env`. `npm run n8n:lint` fails CI on anything that looks like a literal secret.
- **n8n is held on a short leash**:
  - successful executions aren't saved (they contain email addresses)
  - failed executions are pruned after 7 days
  - Code nodes may only `require('crypto')` and can't make HTTP calls; that goes through HTTP Request nodes with retries and timeouts
  - telemetry and phone-home modules are off
  - ports are bound to `127.0.0.1`
- **Emails are built defensively.** HTML is escaped. Subject and header values are collapsed to one line, so there's no header injection. Non-`http(s)` links (`javascript:`…) fall back to the app URL.
- **Users see only what they need.** The public list is name + category only. Other users appear as first name + last initial ("Priya S."), and emails use first names only. Admins see *masked* emails (`a••••e@example.com`).
- **Browser hardening.** The CSP is derived from the actual Clerk and Convex hosts, enforced in production and report-only in dev. Also set: HSTS, `frame-ancestors 'none'`, nosniff, a strict Referrer-Policy and Permissions-Policy.
- **Abuse limits.** Rate limits of 10 listings per hour and 15 requests per hour, with length limits on every text field. Booking rules are validated server-side: no past dates, at most 30 days, at most 180 days ahead, no overlap with approved loans.
- **Accountability.** Every privileged action goes into an append-only, SHA-256 hash-chained audit log that `/admin/audit` verifies end to end. It records actors and ids, never personal data.

## Environment variables

`npm run setup` handles everything except Clerk. If you can't run it, do it by hand from `.env.example` and `n8n/.env.example`.

**`.env.local`** (Next.js; `npx convex dev` writes the Convex lines)

| Var | Purpose |
|---|---|
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` | Which Convex deployment to use |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk application keys |

**Convex deployment env** (`npx convex env set …`; setup writes all but the first)

| Var | Purpose |
|---|---|
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL. Convex trusts JWTs from it for audience `convex`. |
| `N8N_BASE_URL` | Where Convex reaches n8n (`http://127.0.0.1:5678` locally) |
| `N8N_WEBHOOK_TOKEN` | Bearer token for n8n webhooks |
| `N8N_EVENTS_SIGNING_KEYS` | Keyring Convex signs outbound events with |
| `N8N_CALLBACK_SIGNING_KEYS` | Keyring Convex verifies n8n's callbacks with |
| `APP_URL` | Base URL used for links in emails |
| `DEMO_MODE` | `true` enables `demo:*` helpers and the chaos panel. Local deployments only; leave it unset in production. |

**`n8n/.env`** (Docker; generated, git-ignored, mode 600)

| Var | Purpose |
|---|---|
| `N8N_ENCRYPTION_KEY` | Encrypts n8n's credential store. Generated once and never rotated by setup. |
| `LENDLOOP_EVENTS_SIGNING_KEYS` | Same value as Convex `N8N_EVENTS_SIGNING_KEYS` (n8n verifies) |
| `LENDLOOP_CALLBACK_SIGNING_KEYS` | Same value as Convex `N8N_CALLBACK_SIGNING_KEYS` (n8n signs) |
| `LENDLOOP_WEBHOOK_TOKEN` | Same value as Convex `N8N_WEBHOOK_TOKEN`; provisioned as the *LendLoop webhook token* credential |
| `LENDLOOP_CONVEX_SITE_URL` | Where n8n reaches Convex HTTP actions (`http://host.docker.internal:3211` for local Convex, `https://<deployment>.convex.site` for cloud) |
| `LENDLOOP_APP_URL`, `LENDLOOP_MAIL_FROM` | Email links and sender |
| `LENDLOOP_ALERT_WEBHOOK_URL` | Optional Slack/Discord incoming webhook for failure alerts |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | Provisioned as the *LendLoop SMTP* credential. Defaults point at Mailpit. |

## Testing and CI

```bash
npm run verify
```

`verify` runs typecheck, eslint, 63 tests, the workflow-sync check and the workflow policy lint.

| Suite | What it proves |
|---|---|
| `tests/policy.test.ts` | The permission matrix above, row by row; only the documented state transitions exist |
| `tests/signing.test.ts` | Accepts valid signatures; rejects missing, malformed, tampered, wrong-audience, stale (both directions) and retired-key ones; rotation; weak keyrings refused |
| `tests/convex.test.ts` | Real Convex functions via `convex-test`, covering:<ul><li>public endpoint leaks nothing</li><li>RBAC returns `NOT_FOUND`/`FORBIDDEN`</li><li>admin moderation and the no-self-badge rule</li><li>booking validation and overlap auto-decline</li><li>outbound payload is signed and has no free text</li><li>503 → retry, 401 → dead letter</li><li>forged/unsigned inbound is counted and rejected</li><li>strict validation</li><li>reminder lease + idempotent settle + 409</li><li>failure injection refused outside demo deployments</li><li>audit tamper detection</li></ul> |
| `tests/n8n-code.test.ts` | Runs the **generated workflow Code nodes** against Convex's signer and verifier in both directions, plus email escaping and header-injection checks |
| `tests/audit.test.ts` | Hash chain catches edits, edits with a recomputed hash, and deletions |

CI (`.github/workflows/ci.yml`) runs `verify`, validates `docker-compose.yml` and does a production `next build`.

To poke the live endpoints without n8n, use the simulator. It signs with the same code the backend verifies with:

```bash
npx tsx scripts/n8n-sim.ts attack
```

Attack mode sends one valid request, then tampered, stale, wrong-audience and unsigned ones. Only the first is accepted; the rest get 401.

## What I'd change for production

[docs/PRODUCTION.md](docs/PRODUCTION.md) has the full plan. The headlines:

- **Hosting**:
  - Vercel for Next.js, Convex Cloud (prod deployment, deploy keys in CI)
  - n8n in **queue mode** with Postgres and Redis behind a TLS reverse proxy, exposing only `/webhook/*` publicly and the editor behind SSO/VPN
- **Secrets**: a secrets manager (or n8n external secrets) instead of `.env`; scheduled key rotation with the existing keyring mechanism; separate keys per environment.
- **Email**: a real provider (SES or Postmark) with SPF, DKIM and DMARC, plus bounce and complaint webhooks that feed back into `receiptAt`. Add an unsubscribe for reminders.
- **Time**: per-community timezones. "Today" and the 09:00 run are UTC now.
- **Observability**: structured logs and traces (the `traceId` is already end-to-end) into OpenTelemetry/Datadog. Alerts page on-call instead of only showing in the control room.
- **Audit**: anchor the chain head periodically in WORM storage (S3 Object Lock), so even an attacker with database access can't rewrite history and recompute the hashes.
- **Privacy**: GDPR export and delete (the PII lives in one table, so this is small), a DPA with the email provider, and a documented retention schedule.
- **Scale**: pagination everywhere (the admin loan list and audit log already paginate), batched claims, and multi-tenancy (`communityId` on every table, enforced in the same wrappers).

## Trade-offs and known limits

- **Dates are calendar dates in UTC.** It's simple and timezone-proof for "until Friday", but a community in UTC−8 sees "today" flip at 4 pm. Per-community timezones are the fix (see above).
- **Pull, not push, for reminders.** n8n asks Convex who's overdue instead of Convex scheduling emails. The brief asked for it, and it keeps n8n stateless and the claim lease makes it safe. The cost is up to a day of latency, which is fine for reminders.
- **Admins see masked emails only.** If support needs to contact someone, that should be a deliberate, audited "reveal" action, not a default.
- **The chaos switch and demo helpers exist in the codebase** but are gated by `DEMO_MODE` and admin-only. In production I'd compile them out or keep them for staging only.
- **No image uploads.** Photos of tools would be the next feature, and they'd go through Convex file storage with type and size checks and EXIF stripping (location data).
