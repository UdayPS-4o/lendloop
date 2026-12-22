<img src="app/icon.svg" width="64" height="64" alt="">

# LendLoop

**Borrow what you need. Lend what you don't.** A tool-lending board for one neighbourhood: list the drill that lives in your garage, borrow a ladder for Saturday, and get a friendly nudge when something's overdue.

Next.js 16 (App Router) · Clerk · Convex · n8n (Docker) · TypeScript end to end.

**Running it for your own street?** [docs/DEPLOY.md](docs/DEPLOY.md) takes you from nothing to a live library your neighbours can join in about an hour, on free tiers plus one small server.

![The board: every tool with its availability, filterable by category](docs/screenshots/board.png)

---

## For reviewers

Live: https://lendloop.udayps.com

Nothing to install for a first look:

1. **Signed out**, the front page shows tool names, categories and how many are out. Nothing else leaves the backend.
2. **Sign in** with Google or any email, accept the house rules, and you're on the board. If the community is set to approve newcomers, you'll see a waiting screen until an admin lets you in.
3. **See both sides of a loan.** You can't borrow your own tool, so use two accounts (a second browser profile works). List a tool with the first, request it with the second, then approve it, chat, and mark it returned. Both windows update live.
4. **The admin side** (moderation, all loans, Trusted Lender, the automation control room, the audit log) needs the `admin` role, which no one can give themselves. Reviewers get an admin login and a member login by email; anyone else is welcome to ask me for access. On your own copy, `npm run setup -- --admin-email=you@example.com` does it.
5. **Emails** from the live demo go to a private test inbox (Mailpit), not to real addresses. The loan's timeline shows each one being sent and confirmed. Run it locally to read them.

- [What's in the box](#whats-in-the-box)
- [Quick start](#quick-start)
- [A five-minute tour](#a-five-minute-tour)
- [Architecture](#architecture)
- [Roles and permissions](#roles-and-permissions)
- [The n8n integration](#the-n8n-integration)
- [Security and data minimisation](#security-and-data-minimisation)
- [Environment variables](#environment-variables)
- [Testing and CI](#testing-and-ci)
- [Running it for real, and at scale](#running-it-for-real-and-at-scale)
- [Trade-offs and known limits](#trade-offs-and-known-limits)

Deep dives: [docs/DEPLOY.md](docs/DEPLOY.md) (runbook for a real community) · [docs/SECURITY.md](docs/SECURITY.md) (threat model, data inventory) · [docs/PRODUCTION.md](docs/PRODUCTION.md) (the plan beyond one neighbourhood).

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
| Extra: a once-per-loan "due back tomorrow" heads-up that borrowers can switch off | `n8n/workflows/due-soon-reminders.json`, `convex/integrations.ts › claimDueSoon`, Settings → Emails |
| HMAC both ways, secrets only in env / n8n credentials | `convex/lib/signing.ts` ⇄ `n8n/src/code/_signing.js`, `n8n/bootstrap/` |
| Idempotent write-backs, retries, error workflow | reminder leases keyed `reminder:<loanId>:<date>`, outbox retries, `n8n/workflows/error-handler.json` |
| Bonus: automation activity per loan | `AutomationLine` on every loan card + the loan timeline (`app/(app)/loans/[loanId]`) |

![Public page: live, read-only, name and category only](docs/screenshots/landing.png)

**What a real community needs on day one.** The brief stops at "users and admins". Running a library for actual neighbours needs a door, some rules and a way to sort things out:

- **A door with a doorman.** New sign-ups accept the house rules and wait in an approval queue, or walk straight in if the admins choose *Anyone can join*. An invite link skips the queue and can be replaced the moment it leaks. Turned-down and suspended people see the admin's reason (required for a suspension) and the community's contact address, never a blank screen.
- **First admin without a database console.** `ADMIN_EMAILS` makes a *verified* address an admin at first sign-in. Admins can appoint co-admins in the app; removing one takes the deploy key, so a hijacked admin session can't lock the real admins out.
- **Agreeing on the pickup.** Each loan has a private chat between lender and borrower (admins can't read it) and a pickup note on the listing that only an approved borrower sees ("side gate, it's on the left shelf"). New-message emails carry a link, never the message.
- **Photos** on listings. They're resized to WebP in the browser, which also strips EXIF and GPS, then the server checks type and size from storage metadata.
- **Trust you can see.** Neighbour profiles show times lent, times borrowed and on-time returns, plus the admin-granted *Trusted lender* badge.
- **Sorting things out.** Anyone can report a listing or a neighbour. Admins work a reports queue, remove listings with a reason, and suspend people. Suspension takes their listings down and cancels bookings that haven't started; loans already out stay open, so tools still come home.
- **People's data stays theirs.** Each person picks which emails they get, downloads everything held about them as JSON, or deletes their account. Deletion erases the personal data, keeps the other person's loan history intact as "Former neighbour", and deletes the Clerk sign-in too (when `CLERK_SECRET_KEY` is set on Convex).
- **A clock that matches the street.** `LENDLOOP_TIMEZONE` decides when "today" starts, when a tool is overdue and when the 09:00 reminders go out. n8n and Convex are set from the same value.
- **Retention on a schedule.** Delivery logs and security events go after 30 days, loan chats 180 days after the loan ends, photo uploads never attached to a listing once they're a day old. The audit log stays.
- **Installable.** A web app manifest and icons, so it lives on a phone's home screen. Plain-language privacy and house-rules pages.
- **A production stack in the repo.** `deploy/` runs n8n on Postgres behind Caddy with automatic TLS. Only the two webhooks and `/healthz` are public; the editor is reachable through an SSH tunnel only. `npm run setup -- --prod` generates every secret for it. Convex sends its own alerts to Slack or Discord, so even "n8n has gone quiet" reaches a person.

![The join queue: a newcomer's area and note, with Let them in or Turn down](docs/screenshots/people.png)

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
- **99 tests** covering:
  - the permission matrix
  - the state machine
  - signing in both directions, *including the actual n8n Code nodes*
  - RBAC through real Convex functions
  - membership, invites, suspension and co-admins
  - loan chats, reports, data export and deletion, retention
  - outbox retry and dead-lettering
  - reminder lease idempotency
  - chat alerts
  - audit tamper detection

![Admin control room with n8n switched off: four notifications waiting and retrying](docs/screenshots/control-room.png)

*Taken with n8n switched off, to show what an outage looks like: the loans went through, and their notifications wait and retry. The three reminders were sent through `scripts/n8n-sim.ts`.*

## Quick start

You'll need Node 22+, Docker, and a free Clerk application (use your own keys; none are committed).

```bash
npm install
```

**1. Convex.** Logs in (or picks a local deployment) and writes `.env.local`. The first push stops with an error saying `CLERK_JWT_ISSUER_DOMAIN` isn't set. That's expected: leave it running, and step 2 fixes it from a second terminal.

```bash
npx convex dev
```

**2. Clerk.** In the [Clerk dashboard](https://dashboard.clerk.com):
- Under **API keys**, copy the publishable and secret keys into `.env.local` (see [`.env.example`](.env.example)).
- Under **Sessions → Customize session token**, add these claims next to the `aud` one the Convex integration (below) puts there. Without them nobody can become the first admin, because LendLoop only trusts an address Clerk has verified:

  ```json
  {
    "name": "{{user.full_name}}",
    "email": "{{user.primary_email_address}}",
    "email_verified": "{{user.email_verified}}"
  }
  ```

- Under **Integrations → Convex**, activate the integration and copy the **Frontend API URL**. Then:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
```

**3. Wire Convex ⇄ n8n.** This generates every secret, writes `n8n/.env` and sets the matching Convex env vars. `--admin-email` makes that address the first admin when it signs in:

```bash
npm run setup -- --admin-email=you@example.com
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

Sign in once with the address you gave `--admin-email`, so your user exists as an admin. Then seed a neighbourhood: a community name and house rules, five neighbours with tools, loans in every state, a chat, and someone waiting at the door. Seeding is demo mode only (`DEMO_MODE=true`, which setup turns on for local deployments) and only runs on an empty deployment.

```bash
npx convex run demo:seed '{"you":"you@example.com"}'
```

Forgot `--admin-email`? Run `npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'`.

1. **Board** (`/board`). Filter by category. An *On loan* stamp marks a tool that's out, and the card says when it's due back.
2. **Borrow something.** Open a tool and pick a range on the calendar. Booked days are struck out, and the 30-day and 180-days-ahead limits are enforced on both client and server. Send the request, and the lender's email shows up in Mailpit a second later.
   ![Requesting a date range](docs/screenshots/tool.png)
3. **Incoming** (`/incoming`). Approve one of the seeded requests. Overlapping pending requests are auto-declined *in the same transaction*, and every affected borrower is notified.
   ![Incoming requests](docs/screenshots/incoming.png)
4. **Loan detail.** The timeline merges loan history with automation activity: notifications sent, confirmed by n8n, and reminders. The `ref` matches the footer of the email.
   ![Loan page: the tag, the private pickup note, the chat between the two of them, and the timeline with an overdue reminder written back](docs/screenshots/loan-timeline.png) (Taken with `scripts/n8n-sim.ts` standing in for n8n, hence "via simulator" and the retrying notifications.)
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
8. **Let someone in.** Admin → **People** has a newcomer waiting, with their note. Approve them and they get a welcome email. Admin → **Community** changes the name, the house rules (with a preview) and who can join, and makes the invite link.
9. **Talk about the pickup.** Open one of your loans and use the chat. The other person gets a "new message" email with a link, not the text, and you see *Seen* once they've read it.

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
    DB[("members · tools · loans · chats<br/>outbox · reminders · audit")]
    OB["outbox delivery<br/>leases · backoff · sweeper"]
    H["HTTP actions<br/>/integrations/n8n/*"]
    M["crons<br/>health · retention<br/>chat alerts"]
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
    N3["Due-tomorrow heads-up<br/>daily 09:05"]
  end
  MP[("SMTP · Mailpit locally")]

  OB -- "signed event (bearer + HMAC)" --> N1
  N1 -- "signed receipt" --> H
  N2 <-- "signed claim → leased reminders<br/>signed write-backs + run summary" --> H
  N3 <-- "same signed claim and write-back" --> H
  NE -- "signed, redacted failure" --> H
  N1 --> MP
  N2 --> MP
  N3 --> MP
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

On failure, the outbox retries with jittered exponential backoff: about 5s, 10s, 20s and up, capped at 15 min, for 10 attempts in all. That rides out a 20–35 minute n8n outage (a restart, an upgrade) before anything dead-letters. A permanent 4xx (other than 408/409/425/429) goes straight to dead letters. A one-minute sweeper recovers any delivery whose action died mid-flight.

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
  join/ guidelines/ privacy/  invite landing, house rules, privacy notice
  (app)/                   signed-in shell: board, tools/[id], listings, requests, incoming,
                           loans/[id] (timeline + chat), neighbours/[id], settings
  (app)/admin/             people (join queue), reports, community, loans, listings, audit,
                           automation (control room)
components/              UI (shadow-board tags, loan cards & actions, membership gate, admin)
convex/
  schema.ts                data model (PII lives only in `users`)
  tools.ts loans.ts        user-facing functions
  messages.ts reports.ts   loan chat; reporting a listing or a neighbour
  account.ts users.ts      sign-in, profiles, notification settings, export, delete
  members.ts community.ts  join queue, suspension, co-admins; name, rules, invite link
  admin.ts ops.ts          admin functions (moderation, control room, replay, chaos, audit)
  alertActions.ts          alerts to Slack/Discord, straight from Convex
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
deploy/                  production n8n: compose (Caddy + n8n + Postgres), Caddyfile
tests/                   vitest: policy, signing, audit chain, Convex integration, community, n8n Code nodes
docs/                    DEPLOY.md, SECURITY.md, PRODUCTION.md, screenshots
```

## Roles and permissions

There are two roles, `user` and `admin`, and a membership status on top: only *active* members can use the board, and everyone else signed in sees the membership gate (join, waiting, turned down, suspended). Convex functions are built from wrappers that check the caller first (`convex/lib/functions.ts`): `viewer*` for anyone signed in, `user*` for active members, `admin*` for admins. The few that aren't are deliberate and listed in [SECURITY.md](docs/SECURITY.md). Per-resource authorization is a call into the single policy table (`convex/lib/policy.ts`), and `tests/policy.test.ts` pins the full matrix.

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
| Message on a loan | ✓ | ✓ | ✗ | ✗ *(private to the two of them)* |
| See the pickup note | ✓ | ✓ *(once approved)* | | |
| Read the request note and the reason for a decision | ✓ | ✓ | ✗ | ✗ *(sees the loan, not the notes)* |
| Report a listing or a neighbour | ✓ | ✓ | ✓ | ✓ |
| Approve / turn down newcomers, suspend / reinstate | | | | ✓ *(not themself or other admins)* |
| Community name, rules, join policy, invite link | | | | ✓ |
| Control room, replay, chaos, audit log | | | | ✓ |
| Appoint an admin | | | | ✓ *(active members only, audited)* |
| Remove an admin | deploy key only (`npx convex run users:setRole`) | | | |

Design choices worth calling out:

- **Least privilege for admins.** Admins moderate but can't act *as* a user, so a compromised admin account can't approve loans or rewrite listings.
- **No existence oracle.** "Doesn't exist" and "not yours" both return `NOT_FOUND`, so ids can't be probed.
- **Capabilities come from the server.** The UI renders `loan.actions` computed by the same policy and state machine. Buttons never offer something the backend would refuse, and the logic isn't duplicated on the client.
- **The `/admin` layout check is UX only.** The boundary is `adminQuery`. Similarly `proxy.ts` (Next 16's middleware) only redirects signed-out visitors; it's not what protects data.

## The n8n integration

Four workflows. Their sources are in `n8n/src`, and `npm run n8n:build` exports them to `n8n/workflows/*.json`.

| Workflow | Trigger | What it does |
|---|---|---|
| **Loan event notifications** (`LendLoopNotify01`) | Webhook `POST /webhook/lendloop-loan-events` (bearer token + HMAC) | verify → 202/401 → dedupe on `eventId` → compose (escaped HTML + text) → email → signed receipt back to Convex |
| **Overdue reminders** (`LendLoopOverdue1`) | Schedule, daily 09:00 (`GENERIC_TIMEZONE`), plus a signed run-now webhook | signed claim → one item per reminder → dedupe on `key#attempt` → email → signed write-back (sent/failed) → signed run summary → fail the execution if any reminder failed |
| **Due-tomorrow heads-up** (`LendLoopDueSoon01`) | Schedule, daily 09:05 (`GENERIC_TIMEZONE`) | signed claim (Convex leaves out anyone who opted out in Settings → Emails, so n8n never sees their address) → one item per loan → dedupe → email → signed write-back → signed run summary. Same lease design as the overdue run, keyed `duesoon:<loanId>:<date>` |
| **Error handler** (`LendLoopErrors01`) | Error trigger, set as `errorWorkflow` on the others | builds a *redacted* report (email addresses scrubbed, length-capped) → signed POST to Convex → optional Slack/Discord alert |

### Signature scheme (both directions)

```
x-lendloop-signature: t=1730721600,kid=k20261104a1b2,v1=<hex HMAC-SHA256>
MAC input:            "lendloop-v1\n" + t + "\n" + audience + "\n" + rawBody
```

- **Over the raw body**: webhooks run with `rawBody: true`, and Convex verifies before parsing.
- **Timestamped**: ±300 s skew, which bounds replay. Receivers are idempotent anyway.
- **Audience-bound**: each endpoint has its own audience (`n8n:loan-events`, `n8n:overdue-run`, `convex:overdue-claim`, `convex:duesoon-claim`, `convex:reminders`, `convex:receipts`, `convex:failures`, `convex:runs`).
- **Keyrings with key ids**: `kid:secret,kid:secret`. The first key signs and all keys verify, so rotation needs no downtime (`npm run setup -- --rotate`; three-step runbook in [SECURITY.md](docs/SECURITY.md#5-key-management-runbook)). Secrets must be at least 32 characters, and comparison is constant-time.
- **Separate secrets per direction**: `EVENTS` (Convex → n8n) and `CALLBACK` (n8n → Convex). One leaked key forges one direction only. The n8n server has to hold both, so if that whole server is compromised, rotate both.
- **Defence in depth on the n8n side**: the webhook node also requires a bearer token stored as an n8n *credential*, so junk traffic dies before an execution is even created.

Convex's inbound routes each do the same four things: cap the body at 64 KB, verify, validate with a **strict** zod schema (unknown fields → 400), then call one idempotent internal mutation. A failure returns a generic error. The specific reason (stale, bad signature, unknown kid, wrong audience) is recorded as a per-minute bucketed security event, so a flood can't flood the database.

### Delivery guarantees

| Property | How |
|---|---|
| No lost or phantom notifications | Outbox row inserted in the same transaction as the loan change |
| At-least-once delivery, effectively once | Leased delivery + retries; n8n's *Remove Duplicates* on `eventId` |
| Bounded retries | 10 attempts, equal-jitter exponential backoff (5 s → 15 min cap), permanent 4xx → dead letter immediately |
| Crash safety | 60 s delivery lease + 1-minute sweeper cron |
| Proof of delivery | Signed receipt per sent email; alert if a delivered event has no receipt after 10 min |
| Idempotent reminders | Natural key `reminder:<loanId>:<YYYY-MM-DD>` (`duesoon:…` for the heads-up), 15-min claim lease, `sent` is terminal, conflicting write-backs get `409` |
| "Is the automation even running?" | Each run posts a summary; dead-man's switch alerts after 26 h of silence, and Convex posts that alert to chat itself, not through n8n |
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
| Chat messages, join notes, report notes | ✗ | ✗ | same: a "new message" email links to the loan |

Membership emails ("someone wants to join" to admins, "you're in" to the newcomer) carry the same fields minus the tool and dates.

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
| `NEXT_PUBLIC_SITE_URL` | Optional. This copy's public address, for canonical links, share cards and the sitemap |

**Convex deployment env** (`npx convex env set …`; setup writes all but the first)

| Var | Purpose |
|---|---|
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL. Convex trusts JWTs from it for audience `convex`. |
| `N8N_BASE_URL` | Where Convex reaches n8n (`http://127.0.0.1:5678` locally) |
| `N8N_WEBHOOK_TOKEN` | Bearer token for n8n webhooks |
| `N8N_EVENTS_SIGNING_KEYS` | Keyring Convex signs outbound events with |
| `N8N_CALLBACK_SIGNING_KEYS` | Keyring Convex verifies n8n's callbacks with |
| `APP_URL` | Base URL used for links in emails |
| `LENDLOOP_TIMEZONE` | The community's IANA timezone: when "today" starts and tools are overdue. Setup sets n8n's `GENERIC_TIMEZONE` to the same value. |
| `ADMIN_EMAILS` | Comma-separated addresses that become admin at sign-in, if Clerk has verified them (`--admin-email`) |
| `CLERK_SECRET_KEY` | Optional. Lets account deletion remove the Clerk sign-in as well. Set it by hand. |
| `ALERT_WEBHOOK_URL` | Optional. Slack/Discord webhook for Convex's own alerts; setup copies it from `LENDLOOP_ALERT_WEBHOOK_URL`. |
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
| `GENERIC_TIMEZONE`, `TZ` | When the 09:00 reminder run fires. Same zone as Convex `LENDLOOP_TIMEZONE`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | Provisioned as the *LendLoop SMTP* credential. Defaults point at Mailpit. |

**`deploy/.env`** (production n8n server; `npm run setup -- --prod` writes it): everything above, plus `N8N_DOMAIN` (the public webhook host), `ACME_EMAIL` (Let's Encrypt) and `POSTGRES_PASSWORD`. See [docs/DEPLOY.md](docs/DEPLOY.md).

## Testing and CI

```bash
npm run verify
```

`verify` runs typecheck, eslint, 99 tests, the workflow-sync check and the workflow policy lint.

| Suite | What it proves |
|---|---|
| `tests/policy.test.ts` | The permission matrix above, row by row; only the documented state transitions exist |
| `tests/signing.test.ts` | Accepts valid signatures; rejects missing, malformed, tampered, wrong-audience, stale (both directions) and retired-key ones; rotation; weak keyrings refused |
| `tests/convex.test.ts` | Real Convex functions via `convex-test`, covering:<ul><li>public endpoint leaks nothing</li><li>RBAC returns `NOT_FOUND`/`FORBIDDEN`</li><li>admin moderation and the no-self-badge rule</li><li>booking validation and overlap auto-decline</li><li>outbound payload is signed and has no free text</li><li>503 → retry, 401 → dead letter</li><li>forged/unsigned inbound is counted and rejected</li><li>strict validation</li><li>reminder lease + idempotent settle + 409</li><li>failure injection refused outside demo deployments</li><li>audit tamper detection</li></ul> |
| `tests/community.test.ts` | Membership end to end: join policies, invite links (and expired ones), the approval queue, suspension side effects, co-admins (and no demotion), the first-visit `null`, loan chats and who can read them, reports, data export, account deletion (and what survives it), retention |
| `tests/n8n-code.test.ts` | Runs the **generated workflow Code nodes** against Convex's signer and verifier in both directions, plus email escaping and header-injection checks |
| `tests/audit.test.ts` | Hash chain catches edits, edits with a recomputed hash, and deletions |

CI (`.github/workflows/ci.yml`) runs `verify`, validates the local and production compose files and the production Caddyfile, and does a production `next build`.

To poke the live endpoints without n8n, use the simulator. It signs with the same code the backend verifies with:

```bash
npx tsx scripts/n8n-sim.ts attack
```

It targets local Convex and picks up the signing key `npm run setup` wrote to `n8n/.env`. For another deployment, set `CONVEX_SITE_URL` and `N8N_CALLBACK_SIGNING_KEYS`. Attack mode sends one valid request, then tampered, stale, wrong-audience and unsigned ones. Only the first is accepted; the rest get 401. The valid one is a real claim, so any overdue loan it finds is held for 15 minutes before n8n can remind that borrower.

## Running it for real, and at scale

**One neighbourhood, today.** [docs/DEPLOY.md](docs/DEPLOY.md) is the runbook. The app goes on Vercel, the backend on a Convex production deployment and sign-in on a Clerk production instance, with n8n, Postgres and Caddy on one small server from `deploy/`. `npm run setup -- --prod` generates and places every secret. The runbook covers DNS, SMTP with SPF and DKIM, first-admin sign-in, checking both email paths end to end, backups (`npx convex export`), upgrades, key rotation and troubleshooting. The production compose stack has been brought up and probed locally: TLS, the public paths, a signed event accepted, tampered and unsigned ones refused, oversized bodies refused.

**Beyond one neighbourhood** ([docs/PRODUCTION.md](docs/PRODUCTION.md) has the full plan):

- **n8n** in queue mode with Redis and workers, the editor behind SSO.
- **Secrets** in a secrets manager (or n8n external secrets) instead of an env file, rotated on a schedule with the existing keyring mechanism.
- **Email**: bounce and complaint webhooks feeding back into delivery receipts, and a one-click unsubscribe header on reminders.
- **Observability**: the `traceId` already runs end to end. Ship it with structured logs into OpenTelemetry, and page someone on-call instead of posting to a chat.
- **Audit**: anchor the chain head in WORM storage (S3 Object Lock), so someone with database access can't rewrite history and recompute the hashes.
- **Multi-tenancy**: `communityId` on every table, enforced in the same wrappers, so one deployment serves many streets.

## Trade-offs and known limits

- **One community and one timezone per deployment.** That's right for a street; a platform for many needs the multi-tenancy above.
- **Pull, not push, for reminders.** n8n asks Convex who's overdue instead of Convex scheduling emails. The brief asked for it, it keeps n8n stateless, and the claim lease makes it safe. The cost is up to a day of latency, which is fine for reminders.
- **Admins see masked emails only.** If support needs to contact someone, that should be a deliberate, audited "reveal" action, not a default.
- **Loan chats aren't end-to-end encrypted.** They're private to the two people by policy (admins can't read them through the app) and deleted 180 days after the loan ends, but whoever holds the deploy key can read the database.
- **Removing an admin takes the deploy key.** It's deliberate: a hijacked admin session can't lock the real admins out. The cost is one command for a rare event.
- **The chaos switch and demo helpers are in the codebase**, gated by `DEMO_MODE` (which production setup never sets) and admin-only. A stricter build would compile them out.
- **Real Clerk sign-in isn't covered by the test suite.** The Convex tests sign in with identities carrying the same claims as Clerk's JWT (`email`, `email_verified`, `name`). Step 7 of [DEPLOY.md](docs/DEPLOY.md#7-open-the-doors) is the check against real Clerk before you invite anyone.
