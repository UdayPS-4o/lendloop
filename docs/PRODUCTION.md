# Taking LendLoop beyond one neighbourhood

**For one community, LendLoop is ready today.** [DEPLOY.md](DEPLOY.md) is the runbook: Vercel, a Convex production deployment, a Clerk production instance, and `deploy/` (n8n on Postgres behind Caddy) on one small server. This document is the plan for what changes when it's many communities, a team on call, and a compliance review.

The correctness mechanisms carry over unchanged: outbox, signatures, idempotency, policy, state machine, audit chain. What changes is **where things run, where the secrets live, who gets paged, and how much data we keep**.

| Area | One community today (DEPLOY.md) | At scale |
|---|---|---|
| App hosting | Vercel, production build, enforced CSP | Same, plus CSP nonces and an edge WAF |
| Backend | Convex production deployment, deployed by the Vercel build with a deploy key | CI-gated deploys, a staging deployment, least-privilege deploy keys |
| Auth | Clerk production instance on your domain; MFA recommended for admins | MFA required for admins; Clerk Organizations as communities |
| n8n | One container on Postgres behind Caddy (auto TLS). Only the two webhooks and `/healthz` are public; the editor is SSH-tunnel only. | Queue mode (main + workers + webhook processors), Redis, Postgres with PITR |
| Email | Any SMTP provider, with SPF, DKIM and DMARC | SES or Postmark, with bounce and complaint webhooks |
| Secrets | Generated `deploy/.env` (mode 600) + Convex env, a copy in a password manager | A secrets manager feeding both; scheduled rotation |
| Time | One IANA timezone per deployment (`LENDLOOP_TIMEZONE`) | A timezone per community |
| Alerts | Control room, plus Slack/Discord from both Convex and n8n | Paging (PagerDuty/Opsgenie) with severities |
| Audit | Hash chain, verified in-app | Hash chain + head anchored in WORM storage |
| Data rights | Export and delete in Settings; retention cron | Plus DPAs, records of processing, a restore-tested backup policy |
| Demo tooling | Off: `setup --prod` never sets `DEMO_MODE`, so `demo:*` and chaos refuse to run | Compiled out of production builds |

## Hosting and topology

Today's single-server version is `deploy/docker-compose.yml`: Caddy terminates TLS, caps webhook bodies at 64 KB, and answers 404 to anything that isn't one of the two LendLoop webhooks or `/healthz`. n8n runs on Postgres; its editor listens on the server's loopback only. At scale it becomes:

```
           Internet
              │
   ┌──────────┴──────────┐
   │  Vercel (Next.js)   │──── Clerk (prod instance, custom domain)
   └──────────┬──────────┘
              │ WebSocket + JWT
   ┌──────────┴──────────┐        HTTPS, bearer + HMAC
   │ Convex Cloud (prod) │──────────────────────────────┐
   └──────────▲──────────┘                              ▼
              │ HMAC (callbacks)          ┌───────────────────────────────┐
              │                           │ Reverse proxy (TLS, WAF,      │
              └───────────────────────────│ rate limits). Public:         │
                                          │ /webhook/* only               │
                                          ├───────────────────────────────┤
                                          │ n8n main (editor, SSO/VPN)    │
                                          │ n8n webhook processors ×2     │
                                          │ n8n workers ×N (queue mode)   │
                                          │ Postgres (PITR) · Redis       │
                                          └──────────────┬────────────────┘
                                                         ▼
                                                   SES / Postmark
```

- **n8n in queue mode** (`EXECUTIONS_MODE=queue`) with dedicated webhook processors. A burst of loan events or a long reminder run doesn't block the editor or other workflows, and workers scale horizontally. Postgres replaces SQLite (`DB_TYPE=postgresdb`). Redis carries the queue.
- **Only `/webhook/*` is public.** The editor and REST API are reachable only over SSO or a VPN (e.g. Cloudflare Access or Tailscale), with n8n's own user management and MFA as a second layer.
- **No IP allowlisting between Convex and n8n.** Convex's egress IPs aren't a stable contract. The bearer token and HMAC exist so the network doesn't have to be trusted. The proxy still rate-limits `/webhook/*` per IP, and caps body size at 64 KB to match Convex's own cap.
- **Images are pinned by digest**, not just by tag, and rebuilt on a schedule for security patches. Today they're pinned by tag in `deploy/docker-compose.yml`, and `N8N_IMAGE`, `POSTGRES_IMAGE` and `CADDY_IMAGE` in `deploy/.env` take a digest.

## Environments and delivery

- **Three isolated environments** (dev, staging, prod), each with its own Convex deployment, Clerk instance, n8n instance and keys. Nothing is shared, so a staging key can't sign a prod event.
- **CI/CD** (GitHub Actions):
  1. `npm run verify`: typecheck, lint, tests, workflow sync, workflow policy lint.
  2. `npx convex deploy` with a deploy key held as a protected environment secret.
  3. Deploy Next.js.
  4. Build an n8n image with `n8n/workflows/*.json` and the bootstrap baked in, then roll it out.
- **Workflows stay code.** The repo remains the source of truth: the bootstrap imports and publishes on start, so prod runs exactly what CI linted. People prototype in a dev n8n, re-export, and the PR is reviewed like any code. (n8n's Git-based source control is an alternative on the Enterprise plan. Either way, nobody edits prod workflows by hand.)
- **Production guards.** `DEMO_MODE` is unset, so `demo:*` and the chaos switch refuse to run. The CSP is enforced. `CLERK_JWT_ISSUER_DOMAIN` points at the prod Clerk instance.

## Secrets

- **One source of truth.** AWS Secrets Manager, Doppler or 1Password (or GCP Secret Manager). CI pushes values into Convex env (`npx convex env set`) and into the n8n deployment's environment. On n8n Enterprise, use **external secrets** so credentials reference the vault directly. No `.env` files on servers.
- **Rotation on a schedule** (every 90 days, and immediately on suspicion), automating the existing three-step keyring runbook ([SECURITY.md §5](SECURITY.md#5-key-management-runbook)). The control room's Wiring panel already shows which key ids are live on each side, so a stuck rotation is visible.
- **Webhook token: accept two at once** during a switch (a small change to the n8n credential, or move the check to the reverse proxy), so token rotation is also zero-downtime.
- **`N8N_ENCRYPTION_KEY`** is backed up separately from the database backups. Without it, a restored n8n can't decrypt its credentials (re-provisioning from env on start recovers, but it's the slow path).
- **Least privilege for deploy keys.** CI's Convex deploy key is limited to the prod deployment. Humans use preview deployments.

## Email

- **Provider.** SES or Postmark with a dedicated sending subdomain (`mail.lendloop.example`). Use SPF, DKIM (2048-bit) and DMARC, starting at `p=quarantine` and moving to `p=reject` once reports are clean. Add MTA-STS and TLS-RPT for inbound policy, and BIMI if the brand wants it.
- **Bounces and complaints.** Provider webhooks go to a new signed Convex endpoint. Mark the address undeliverable, suppress further sends, and show the member a banner asking them to fix their email.
- **Receipts mean more.** Today a receipt means "n8n handed it to SMTP". With provider events, the loan timeline can show *delivered* or *bounced*, and the "notified but no receipt" alert becomes a true delivery SLO.
- **Preferences.** Per-person notification settings exist (requests, updates, messages). Next: a one-click `List-Unsubscribe` header (RFC 8058), so people can opt out from the email itself.

## Time and timezones

Loans use calendar dates, which is right: "until Friday" shouldn't move. "Today" is computed in the deployment's timezone (`LENDLOOP_TIMEZONE`) for booking validation, overdue detection and the date picker, and n8n's 09:00 schedule runs in the same zone (`GENERIC_TIMEZONE`, set by setup from the same value).

For many communities:

- Store an IANA timezone per community, and compute "today" in it.
- Run the n8n schedule hourly. The claim endpoint returns only loans in communities where it's currently 09:00. The reminder key already includes the local date, so idempotency is unchanged.

## Reliability and scale

- **Claim pagination.** The claim returns at most 100 reminders per call. The workflow should loop until it gets an empty batch (the lease already makes repeated claims safe). Process the batches with bounded parallelism in n8n workers, respecting the email provider's send rate.
- **Board pagination.** `tools.browse` reads up to 200 listings. Switch it to `paginate()` with the existing `by_status_category` index and search index. The admin loan list and audit log already paginate; admin people and listings (capped at 500) should too.
- **Outbox at volume.** The sweeper and delivery are index-driven and lease-based already. At high volume, batch several events per request (n8n can split them), and add a per-recipient digest for bursts such as several requests on one tool in a minute.
- **Load test** the two n8n webhooks and the claim endpoint (k6) before launch. Target a notification p95 under 60 s end to end, and reminder runs finishing inside their 15-minute lease.
- **Backups and DR.** Scheduled Convex exports to object storage (and Convex's own backups), Postgres PITR for n8n, and a quarterly restore drill. Targets: RPO 1 h, RTO 4 h. The outbox makes recovery forgiving: anything not confirmed is redelivered, and n8n dedupes it.

## Observability and on-call

- **One trace id, end to end.** Every event already carries a `traceId`. It's shown on the loan timeline, the email footer and the admin console. Use it as the correlation id in structured logs on all three hops.
- **Logs and metrics.**
  - Convex log streams go to Datadog or Axiom.
  - n8n exposes Prometheus metrics (`N8N_METRICS=true`) and execution logs.
  - Next.js uses OpenTelemetry (`instrumentation.ts`).
- **Paging.** The `alerts` table is already the single place problems are raised: dead letters, missing receipts, missed reminder runs (the dead-man's switch), signature failures, and n8n failures. Newly opened alerts are already posted to Slack or Discord by a Convex action (`convex/alertActions.ts`), independent of n8n. For paging, point that action at PagerDuty or Opsgenie's events API with severity and dedupe keys, and resolve the incident when the alert resolves.
- **SLOs.**
  - 99% of notifications confirmed within 5 minutes.
  - The reminder run reports by 09:30 local every day.
  - Zero signature failures from our own n8n (any non-zero count means a misconfiguration or an attack).

## Security hardening

The current controls are in [SECURITY.md](SECURITY.md). For production:

- **Clerk.**
  - Require MFA for admins.
  - Turn on bot protection and leaked-password checks.
  - Set short session lifetimes for admins.
  - Consider modelling the admin role as a Clerk organisation role synced to Convex, so revoking it in one place revokes it everywhere. Admins can appoint admins in the app today; removing one stays out of the app on purpose.
- **An audited "reveal contact" action** for support. Admins see masked emails today; a justified reveal is recorded in the audit chain.
- **CSP nonces.** Next.js middleware nonces for scripts, to drop `'unsafe-inline'` from `script-src`.
- **An edge WAF and rate limits** in front of both Next.js and n8n's webhooks.
- **Dependency and image scanning** (Dependabot or Renovate, `npm audit` in CI, Trivy for images), plus secret scanning on the repo.
- **An external penetration test** before launch, focused on the Convex functions (authorisation) and the integration endpoints.

## Audit integrity

The hash chain catches edits and deletions, but someone with full database write access could rewrite history *from some point onwards* and recompute every hash. Close that with an external anchor:

- An hourly cron writes `{seq, hash, at}` of the chain head to **S3 Object Lock** (compliance mode) or a public transparency log.
- `verifyAudit` also checks that the chain still passes through every anchored `(seq, hash)`. A rewrite then has to forge an object the database admin can't modify.
- Stream audit entries to the SIEM as well, for alerting on sensitive actions such as role changes and bulk replays.

## Privacy and compliance

- **Data-subject rights: done.** In Settings, each person can:
  - **export** everything held about them as JSON (profile, listings, loans, their messages, reports they filed), with nobody else's contact details in it
  - **delete their account**: listings come down, upcoming requests are cancelled (the other person is told), and name, email, area, photo, their messages and notes on their reports are erased. Loan rows stay, as "Former neighbour", so the other person's history still makes sense and the audit chain still verifies. With `CLERK_SECRET_KEY` set, the Clerk sign-in is deleted too. It's blocked while a tool is physically out, and for the last admin.
- **Retention**, enforced by the daily retention cron:
  - delivery attempts and security events: 30 days (done)
  - rate-limit windows: 1 day (done)
  - loan chats: 180 days after the loan ends (done)
  - photo uploads never attached to a listing: swept once they're a day old (done); a removed listing's photo and pickup note are deleted with it (done)
  - n8n executions: failures only, 7 days (done)
  - next: acknowledged workflow failures after 90 days, terminal outbox rows after 90 days, loans anonymised after 24 months
- **Processors and contracts.** DPAs with Clerk, Convex, the email provider and the hosting providers. Pick the Convex region for data residency. Keep records of processing, and a privacy notice that spells out the "pointers, not copies" email policy.
- **No analytics or tracking cookies.** Clerk's session cookies are strictly necessary. If analytics are added later, use a privacy-preserving, cookieless tool.

## Scale and multi-tenancy

One deployment serves one neighbourhood today. For many communities:

- Add a `communityId` to `tools`, `loans`, `outbox` and `reminders`, prefix every index with it, and add membership (with a per-community role) to the policy's `Actor`. The authn wrappers resolve the active community, so handlers can't forget to scope. Clerk Organizations map naturally to communities.
- Community admins moderate their own community (the reports queue, suspension and approvals already work this way for one). Platform admins are a separate, rarely used role.

## Product follow-ups

Built since the first version: photos, the per-loan chat and private pickup note, reports and moderation, neighbour profiles with on-time returns, notification settings, data export and account deletion. Next in line:

- **A waitlist** for busy tools, notified when a range frees up.
- **Lender-set rules**: max days, a deposit note, "trusted borrowers only".
- **Return condition notes**, with a photo, so disputes have something to go on.
- **An audited "reveal contact"** for admins who need to reach someone outside the app.
