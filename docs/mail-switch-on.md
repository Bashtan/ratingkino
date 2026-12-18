# Switching email on

The code ships switched off. Until every step for a kind is done, its signup form isn't shown, the API answers
`503 {"error":"off"}` and the jobs send nothing. Run commands in the repository root.

## 0. With the normal release (email still off), in this order

1. Database first. `DELETE /api/me` (delete my account) now also clears `mail_subs`, so it fails without the table.
   ```
   npx wrangler d1 migrations apply findfilm-users-preview --env preview --remote
   npx wrangler d1 migrations apply findfilm-users --remote
   ```
2. The site: `./deploy.sh --branch main`
3. The worker (after the site, because it requests the new /og/v3/ cards):
   `npx wrangler deploy --config sync-worker.toml --env=""`
   Its output must list 12 schedules, including `0 15 * * FRI` and `0 16 * * FRI` written exactly so.
   If Cloudflare shows them any other way, the worker logs `[cron] no job for "..."`.
4. The worker's manual trigger `/sync-now` answers 404 until it has a key of its own (the schedules don't need it):
   ```
   openssl rand -hex 32 | tee /dev/tty | npx wrangler secret put SYNC_KEY --config sync-worker.toml --env=""
   curl -H "X-Sync-Key: <that key>" 'https://<the worker>/sync-now?phase=rx'
   ```
   Keep the key in your password manager; Cloudflare doesn't show it again.

## 1. Addresses that receive

findfilm.ai has no MX record today, so nothing sent to it arrives.
- Cloudflare dashboard > findfilm.ai > Email > Email Routing: turn it on and route `support@findfilm.ai` and
  `hello@findfilm.ai` to your inbox. Emails are from hello@, and replies go to support@.

## 2. Resend

1. Create an account at https://resend.com (you do this part; it includes accepting their terms).
2. Domains > Add domain > `findfilm.ai`. Pick a region (EU or US). Leave open and click tracking **off**: the
   privacy page says we don't track.
3. Add the records Resend shows, in Cloudflare > DNS, as "DNS only" (grey cloud). Copy the values from Resend; they look like this:

   | Type | Name | Value | Priority |
   |---|---|---|---|
   | TXT | `resend._domainkey` | `p=...` (long key) | |
   | MX | `send` | `feedback-smtp.<region>.amazonses.com` | 10 |
   | TXT | `send` | `v=spf1 include:amazonses.com ~all` | |

   They sit on `send.` and `resend._domainkey.`, so they don't clash with Email Routing's records on the main name.
4. Add DMARC (there is none today): TXT, name `_dmarc`, value `v=DMARC1; p=none; rua=mailto:support@findfilm.ai`.
   After a few clean weeks, change `p=none` to `p=quarantine`.
5. Wait until Resend shows the domain as Verified.
6. API Keys > Create: permission **Sending access**, domain `findfilm.ai`. It is shown once.

## 3. Secrets, on both projects

Paste the key when asked; don't put it in a file or on the command line.
Run them in the repository root. The worker's commands name `sync-worker.toml`: there, wrangler reads `wrangler.toml` (the Pages project) and refuses `--name ratingkino-sync`.
```
npx wrangler pages secret put RESEND_API_KEY --project-name ratingkino
npx wrangler secret put RESEND_API_KEY --config sync-worker.toml --env=""
```
`MAIL_SECRET` signs the links. It must be the same on both, and 32 characters or more (shorter counts as missing). This makes one without showing it:
```
S=$(openssl rand -hex 32)
printf %s "$S" | npx wrangler pages secret put MAIL_SECRET --project-name ratingkino
printf %s "$S" | npx wrangler secret put MAIL_SECRET --config sync-worker.toml --env=""
unset S
```
Secrets on the Pages project only take effect with the next `./deploy.sh --branch main`. Before every run the worker asks the live site to
read one of its links; if it can't, nothing is sent and the worker logs `[mail] nothing sent: the site answers ...`.

Don't change it later without need: links in emails already sent, unsubscribe included, would stop working.

## 4. Alerts ("Tell me when it's streaming")

1. The privacy page must describe the email signups first (what is kept, 48 hours, 12 months, Resend).
2. In **both** `wrangler.toml` and `sync-worker.toml`, under the top `[vars]`: `MAIL_ALERTS = "on"`.
3. `./deploy.sh --branch main`, then `npx wrangler deploy --config sync-worker.toml --env=""`.
4. https://findfilm.ai/api/mail/config should say `"alerts":true` (browsers keep the answer five minutes, and an open tab for its session).
5. Test with your own Gmail address: ask for a film, open the email, press Confirm, then use Unsubscribe. In Gmail,
   "Show original" should say PASS for SPF, DKIM and DMARC.
   To watch: `npx wrangler pages deployment tail --project-name ratingkino` and `npx wrangler tail --config sync-worker.toml --env=""`.

Alerts go out daily at 14:00 UTC; 15:00 only finishes batches interrupted by a crash.

## 5. The Friday digest

1. `MAIL_POSTAL`, a secret on both projects: the postal address printed at the bottom of every digest. Use a business
   address, PO box or mail service, not your home. Type it on one line; `\n` starts a new line in the email.
   ```
   npx wrangler pages secret put MAIL_POSTAL --project-name ratingkino
   npx wrangler secret put MAIL_POSTAL --config sync-worker.toml --env=""
   ```
   It isn't in the repository, but every digest reader sees it. Without it the digest stays off.
2. `MAIL_DIGEST = "on"` in both files, then deploy both as in step 4.
3. Sign up yourself before Friday. It goes out at 15:00 UTC; 16:00 sends whatever the first run didn't finish.

## Limits to know

- Confirmations: at most 60 a day for the whole site (a UTC day, like Resend's), so that a stranger's script can't use up
  the 100 that the alerts need. When they are gone the form says "Something went wrong on our side. Wait a minute, then send it again." and nothing
  is stored. On Pro, raise it: `MAIL_CONFIRMS_PER_DAY = "500"` under `[vars]` in **both** files, then deploy both (the sweep
  in the worker sends confirmations too).
- Per connection 20 signups a day. Per email address 3 confirmations a day, one a day for the same film, and no more
  once 3 of them in 30 days were never confirmed. The form says ok all the same, so that it can't be used to find out who signed
  up. Testing with your own address, press Confirm each time, and take another film.
- Resend Free: 100 emails a day and 3,000 a month, confirmations included. The digest is sent through the batch API, which
  counts here. Move to Pro ($20 a month, 50,000, no daily limit) before about 80 digest readers. Over the limit,
  readers left over get nothing that week.
- While on Free: a batch that doesn't fit in what is left of the day's 100 is probably refused whole, so alerts for a title many
  people wait for can slip by a day or more. Pro removes this.
- Resend can close an account above 4% bounces or 0.08% complaints. Look at the dashboard weekly at first.
- An address that bounces or complains is suppressed by Resend by itself.

## Switching off

Set the switch to `"off"` in both files and deploy both. Unsubscribe links keep working while `MAIL_SECRET` exists,
and the 48-hour and 12-month deletions keep running.
