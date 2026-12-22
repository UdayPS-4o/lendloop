# Running LendLoop for your neighbourhood

This is the runbook for putting LendLoop in front of real neighbours: your own domain, real sign-in, real email, reminders that go out every morning. You'll need to be comfortable in a terminal. Budget about an hour, most of it waiting for DNS.

You end up with:

| Piece | Runs on | What it costs a small community |
|---|---|---|
| The app (Next.js) | Vercel | Free tier |
| Database, backend, file storage | Convex Cloud, production deployment | Free tier |
| Sign-in | Clerk, production instance | Free tier |
| Automation: n8n, Postgres, Caddy for TLS | One small Linux server you rent (1 vCPU, 2 GB RAM) | A few dollars a month |
| Email delivery | Any SMTP provider | Free tier at neighbourhood volumes |

Check each provider's current plan terms yourself: they change, and some free tiers are for non-commercial use only (a neighbourhood library is non-commercial).

The names used below. Swap in your own throughout:

| Placeholder | Example | Used for |
|---|---|---|
| App domain | `tools.example.org` | What neighbours type in |
| n8n host | `n8n.tools.example.org` | Webhooks only. Nobody visits it. |
| Convex site URL | `https://happy-otter-123.convex.site` | Where n8n calls back into Convex |
| Timezone | `Europe/London` | When "today" starts, when tools are overdue, when reminders go out |
| Your email | `you@example.org` | Becomes the first admin |

---

- [1. Convex production deployment](#1-convex-production-deployment)
- [2. Clerk production instance](#2-clerk-production-instance)
- [3. The n8n server](#3-the-n8n-server)
- [4. Wire it together](#4-wire-it-together)
- [5. Start n8n](#5-start-n8n)
- [6. Deploy the app](#6-deploy-the-app)
- [7. Open the doors](#7-open-the-doors)
- [Day to day](#day-to-day)
- [Backups](#backups)
- [Upgrades](#upgrades)
- [Rotating keys](#rotating-keys)
- [Troubleshooting](#troubleshooting)

## 1. Convex production deployment

From your clone of the repo, with `npm install` done and `npx convex dev` run at least once (that links the folder to a Convex project):

```bash
npx convex deploy
```

This creates the production deployment and pushes the schema and functions. In the [Convex dashboard](https://dashboard.convex.dev), open the **production** deployment and note two things from **Settings → URL & Deploy Key**:

- the **HTTP Actions URL**, `https://<name>.convex.site`. This is your Convex site URL.
- a new **production deploy key**, for Vercel in step 6. Treat it like a password.

## 2. Clerk production instance

In the [Clerk dashboard](https://dashboard.clerk.com), switch your application to **Production** and follow Clerk's domain setup for `tools.example.org`. Clerk gives you DNS records (CNAMEs for its frontend API, accounts and email). Add them at your DNS provider and wait until Clerk shows them as verified.

Then:

1. **User & authentication**: turn on email sign-in, plus Google if you want it. Keep email verification on. LendLoop makes an `ADMIN_EMAILS` address an admin only if Clerk says it's verified.
2. **Integrations → Convex**: activate it and copy the **Frontend API URL** (`https://clerk.tools.example.org`).
3. Tell Convex to trust it:

```bash
npx convex env set --prod CLERK_JWT_ISSUER_DOMAIN https://clerk.tools.example.org
```

4. **API keys**: keep the `pk_live_…` and `sk_live_…` keys to hand for step 6. Convex needs the secret key too, so that deleting an account also deletes the person's Clerk sign-in. Without the value on the command line, the CLI asks for it without echoing, and it stays out of your shell history:

```bash
npx convex env set --prod CLERK_SECRET_KEY
```

5. Recommended: **Multi-factor** on, and use it on your own admin account.

## 3. The n8n server

Rent a small server: Ubuntu 24.04 LTS, 1 vCPU and 2 GB RAM is plenty. Then:

**DNS.** Point an `A` record (and `AAAA` if the server has IPv6) for `n8n.tools.example.org` at the server's address.

**Firewall.** Inbound 22, 80 and 443 only. Caddy needs 80 and 443 to get its certificate.

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw allow 443/udp && sudo ufw enable
```

Docker publishes ports past ufw, which is why the compose file binds everything except Caddy to `127.0.0.1`.

**Docker.** Install Docker Engine and the compose plugin, following [Docker's guide for Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Then turn on automatic security updates:

```bash
sudo apt-get install -y unattended-upgrades
```

**The code.** n8n's workflows and bootstrap scripts come from the repo, so clone it on the server. Upgrades are then a `git pull`.

```bash
sudo git clone https://github.com/<you>/lendloop.git /opt/lendloop && sudo chown -R "$USER" /opt/lendloop
```

## 4. Wire it together

Back on your own machine, where you're logged in to Convex:

```bash
npm run setup -- --prod --app-url=https://tools.example.org --n8n-url=https://n8n.tools.example.org --convex-site-url=https://happy-otter-123.convex.site --timezone=Europe/London --admin-email=you@example.org
```

This:

- generates every secret: the webhook token, both signing keyrings, n8n's encryption key and the Postgres password.
- sets these on the Convex **production** deployment: `N8N_BASE_URL`, `N8N_WEBHOOK_TOKEN`, `N8N_EVENTS_SIGNING_KEYS`, `N8N_CALLBACK_SIGNING_KEYS`, `APP_URL`, `LENDLOOP_TIMEZONE` and `ADMIN_EMAILS`. Values go to the Convex CLI on stdin, so they never appear in the process list.
- writes `deploy/.env` (mode 600, git-ignored) for the server. It holds the same secrets plus the server settings.
- never sets `DEMO_MODE`, so the chaos switch and demo helpers stay off.

Run it again with the same flags whenever you like. It keeps existing secrets.

Now open `deploy/.env` and fill in email:

| Var | What to put |
|---|---|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | From your email provider's SMTP settings |
| `SMTP_SECURE` | `false` for port 587 (STARTTLS), `true` for port 465 |
| `LENDLOOP_MAIL_FROM` | Setup suggests `LendLoop <no-reply@tools.example.org>`. Use an address on a domain you've verified with the provider. |
| `LENDLOOP_ALERT_WEBHOOK_URL` | Optional, recommended. A Slack or Discord incoming webhook, so problems reach you as chat messages and not only on the Automation page. |

Verify the sending domain with your provider: add the SPF and DKIM records it gives you, and a DMARC record (`v=DMARC1; p=none; rua=mailto:you@example.org` is a fine start). Without them, reminders land in spam.

If you set the alert webhook, run the setup command once more with the same flags. It copies the URL to Convex as well. n8n posts its own workflow failures, and Convex posts everything else, including "n8n has gone quiet", which n8n can't report about itself.

**Keep a copy of `deploy/.env` in your password manager.** It's the only thing you can't recreate: it holds n8n's encryption key and the keyrings, and setup reads it again when you rotate keys.

## 5. Start n8n

Copy the env file to the server and start the stack:

```bash
scp deploy/.env server:/opt/lendloop/deploy/.env
```

```bash
ssh server 'chmod 600 /opt/lendloop/deploy/.env && cd /opt/lendloop/deploy && docker compose up -d --wait'
```

On every start, n8n imports the three workflows from the repo, renders its credentials (webhook token, SMTP) from the env file, and publishes the workflows. Caddy fetches a Let's Encrypt certificate for `n8n.tools.example.org` on its first request, which can take up to a minute.

Check it from your machine:

```bash
curl -s https://n8n.tools.example.org/healthz
```

That should print `{"status":"ok"}`. Two more checks: a webhook without its token is refused, and everything else on the host is hidden.

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://n8n.tools.example.org/webhook/lendloop-loan-events
```

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://n8n.tools.example.org/
```

Expect `403` and `404`.

**The n8n editor** is never exposed publicly; it listens on the server's loopback only. You don't need it to run LendLoop (the workflows are already live), but create the owner account now so you can look at failed executions later:

```bash
ssh -N -L 5678:127.0.0.1:5678 server
```

Leave that running and open <http://localhost:5678>.

## 6. Deploy the app

In [Vercel](https://vercel.com), import the repository. Then, under **Settings**:

- **Build command**: `npx convex deploy --cmd 'npm run build'`. Each production build deploys the Convex functions first, then builds Next.js with `NEXT_PUBLIC_CONVEX_URL` pointed at production. The app and the backend can't drift apart.
- **Environment variables** (Production):

| Var | Value |
|---|---|
| `CONVEX_DEPLOY_KEY` | The production deploy key from step 1 |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_…` |
| `CLERK_SECRET_KEY` | `sk_live_…` |
| `NEXT_PUBLIC_SITE_URL` | `https://tools.example.org` (canonical links, share cards, sitemap) |

- **Domains**: add `tools.example.org` and the DNS record Vercel asks for.

Deploy. The Content-Security-Policy is built from the Clerk and Convex hosts in these variables, so if you change one, redeploy.

## 7. Open the doors

1. **Become the admin.** Sign in at `https://tools.example.org` with the address you gave `--admin-email`. You go straight to the board, with **Admin** in the menu. There's no join screen for you.
2. **Make it yours.** Admin → **Community**: the library's name and tagline, your house rules (one per line; everyone accepts them when they join), a contact email (use a shared inbox), and who can join: *Admins approve* or *Anyone can join*.
3. **Prove email works.** In a private window, sign up with a second address and ask to join. You get a "someone wants to join" email. Approve them under Admin → **People** and they get a welcome email. On Admin → **Automation**, both events should reach *confirmed*: n8n accepted them and reported back that the email went out.
4. **Prove the daily run works.** Admin → **Automation** → **Run reminders now**. A run appears under reminder runs, even with nothing overdue. That proves n8n can call back into Convex. From now on it runs at 09:00 in your timezone.
5. **Get a co-admin.** Ask someone you trust to join, then **Make admin** on People. Two admins means requests don't wait when you're away. Admins can appoint admins but not remove them. On purpose, removing one takes the deploy key:

   ```bash
   npx convex run --prod users:setRole '{"email":"them@example.org","role":"user"}'
   ```

   If their address is in `ADMIN_EMAILS`, take it out too (`npx convex env set --prod ADMIN_EMAILS …`), or they're made admin again at their next sign-in.
6. **Invite people.** Admin → **Community** → **Create a link**. Anyone with the link skips the approval queue, so share it where your neighbours are (the street WhatsApp, a flyer through doors), not on a public page. If it leaks, **Make a new link** and the old one stops working at once.

## Day to day

Nothing needs a cron job or a babysitter:

| What | When | Where |
|---|---|---|
| Notification delivery, with retries and backoff | Within seconds of each change; sweeper every minute | Convex |
| Overdue reminders | 09:00 daily in your timezone | n8n pulls the list from Convex, emails, writes back |
| Health checks, plus the dead-man's switch if no reminder run has reported in 26 h | Every 15 minutes | Convex, shown on Automation, and in chat if `LENDLOOP_ALERT_WEBHOOK_URL` is set |
| Retention: delivery logs and security events after 30 days, loan chats 180 days after the loan ends, abandoned photo uploads | 03:17 UTC daily | Convex |
| n8n execution history pruned after 7 days | Continuously | n8n |

**When something's wrong**, Admin → Automation shows it: a red health check, a dead letter (an email that failed every retry; fix the cause, then replay it), or a failure reported by n8n's error workflow. People who are reported show up on Admin → **Reports** with a badge in the admin tabs.

## Backups

**Convex holds everything that matters**: members, tools, loans, chats, photos, the audit log. Export it weekly:

```bash
npx convex export --prod --include-file-storage --path backups/lendloop-$(date +%F).zip
```

The zip contains personal data (names, emails, chats), so keep it encrypted, keep only a few, and delete old ones. To restore into an empty or replacement production deployment:

```bash
npx convex import --prod --replace-all backups/lendloop-2026-11-01.zip
```

**The n8n server is disposable.** Postgres only holds n8n's own login and recent execution history. Workflows come from the repo and credentials from `deploy/.env` on every start. If the server dies, rent a new one, repeat steps 3 and 5 with your saved `deploy/.env`, and move the DNS record.

## Upgrades

**App and backend.** Push to the production branch. Vercel runs `convex deploy` (which refuses schema changes that don't match existing data) and then the Next.js build.

**n8n server.**

```bash
ssh server 'cd /opt/lendloop && git pull && cd deploy && docker compose up -d --wait'
```

The bootstrap re-imports the workflows from the repo, so workflow changes ship with `git pull`. The n8n, Postgres and Caddy versions are pinned in `deploy/docker-compose.yml`. Bump them on purpose, after reading n8n's release notes. To pin by digest, set `N8N_IMAGE=docker.n8n.io/n8nio/n8n@sha256:…` in `deploy/.env`.

## Rotating keys

Rotate the signing keys once a year, or at once if `deploy/.env` may have leaked. Three steps, and no signature is rejected at any point. Use the same flags as step 4 each time (`…` below):

```bash
npm run setup -- --prod … --rotate
```

```bash
scp deploy/.env server:/opt/lendloop/deploy/.env && ssh server 'cd /opt/lendloop/deploy && docker compose up -d n8n'
```

```bash
npm run setup -- --prod …
```

Then, a few minutes later:

```bash
npm run setup -- --prod … --drop-old-keys
```

```bash
scp deploy/.env server:/opt/lendloop/deploy/.env && ssh server 'cd /opt/lendloop/deploy && docker compose up -d n8n'
```

Use `docker compose up -d n8n`, not `restart`: `restart` keeps the container's old environment, old keys included. Admin → Automation → **Wiring** shows which key ids each side has live (never the secrets), so a half-finished rotation is easy to spot. [SECURITY.md](SECURITY.md#5-key-management-runbook) explains why each step is safe, and how to rotate the other secrets.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| You sign in with your admin address and see the join screen | `ADMIN_EMAILS` isn't set on the **production** deployment, the address doesn't match, or the email isn't verified in Clerk. Check `npx convex env get --prod ADMIN_EMAILS`, then sign out and back in. |
| Everyone gets "not signed in" errors after signing in | `CLERK_JWT_ISSUER_DOMAIN` on production doesn't match the Clerk **production** Frontend API URL, or the Clerk Convex integration isn't active. |
| The page loads unstyled or sign-in is blank | Open the browser console. A CSP violation means the build ran without the right `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`; set it and redeploy. |
| Events sit in *retrying* on Automation, then dead-letter | Convex can't reach n8n. Check `curl https://n8n.tools.example.org/healthz`, then `docker compose logs caddy n8n` on the server. A `401` in the delivery log means the token or keys differ between Convex and `deploy/.env`: re-run setup with the same flags and `docker compose up -d n8n`. |
| Events reach *accepted* but never *confirmed* | n8n took the event but couldn't send the email, or couldn't report back. Look for the n8n error workflow's report on Automation, or check the SMTP settings in `deploy/.env`. |
| Signatures rejected as `stale` | The server's clock has drifted. `timedatectl` should say `System clock synchronized: yes`. |
| Caddy has no certificate | DNS doesn't point at the server yet, or ports 80/443 are blocked. `docker compose logs caddy` says which. |
| Reminders went out at the wrong hour | The timezone. Run setup again with `--timezone=…`, then copy `deploy/.env` and run `docker compose up -d n8n`. Convex and n8n must agree. |
