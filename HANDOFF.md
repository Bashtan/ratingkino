# RatingKino — Handoff

---

## ⚡ Most Recent Session (2026-12-18) — The Redesign of Both Layouts, Live

On `main` (fast-forwarded from branch `redesign`, deleted locally and on GitHub afterwards) and live on https://findfilm.ai since 2026-12-18: Pages production `c01337ab` from `8b0b7b2` (`/build.json` = `20261218T090006Z-8b0b7b2`), worker `ratingkino-sync` version `827a751d` (12 schedules), D1 migration 0004 applied to `findfilm-users-preview` and then `findfilm-users`. Checked live: every page 200 (`/.dev.vars`, `/sync-worker.js`, `/docs/…` only get the home page as a fallback), `/api/mail/config` = `{"alerts":false,"digest":false}`, `/sync-now` without the key → 404, both layouts in en/uk/ar at 1440 and 390 with no console errors and no sideways scroll.

**Still open after the deploy:** **findfilm.ai has no MX record** (still none on 2026-12-18 after the deploy; `SYNC_KEY` is set and verified). The owner reported Email Routing live, but `dig MX findfilm.ai @dee.ns.cloudflare.com` answered nothing, so mail to support@ and hello@ isn't delivered. The owner chose to deploy anyway. Usually the last step in Email > Email Routing ("Add records and enable") is missing.

**Deploy order (followed 2026-12-18; step 4 done by the owner, step 5 still open):**
1. D1 migration `migrations/users/0004_mail.sql`: preview first, then production.
2. Pages: `./deploy.sh --branch main`.
3. Worker: `npx wrangler deploy --config sync-worker.toml --env=""` (must list 12 schedules). This also fixes the nightly trailer reactions, which are failing live (0 made, 40 failed).
4. Worker secret `SYNC_KEY`, set by the owner: `openssl rand -hex 32 | tee /dev/tty | npx wrangler secret put SYNC_KEY --config sync-worker.toml --env=""`. Without it `/sync-now` answers 404 to everyone; the schedules don't need it.
5. Email Routing for support@findfilm.ai and hello@findfilm.ai.

Without 0004, `DELETE /api/me` fails ("no such table: mail_subs"). If the site goes before the worker, the AI limits' rows in `rate_limits` pile up until the worker's `sweepMail()` runs. Mail stays off until `RESEND_API_KEY` and `MAIL_SECRET` are set (plus `MAIL_POSTAL` for the digest) and the domain is verified. Every step, with the exact commands: **`docs/mail-switch-on.md`** (not published).

| Commit | Feature |
|--------|---------|
| `71d46a2` | **One design for Classic and Cinematic.** `assets/ff-ui.css` (tokens `--ff-*`, `.fx-btn`, `.fx-icbtn`, `.fx-chip`, `.fx-field`, `.fx-d`, `.fx-n`, `.fx-vh`); self-hosted fonts in `assets/fonts/`; grain `assets/grain.png`. Classic is left-aligned and info-first, Cinematic centred and image-first. Classic film details open in the right-hand drawer (bottom sheet on phones). Trust footer `assets/foot.css` + pages `about/`, `ratings/`, `privacy/`, `affiliates/`, `contact/`. |
| `71d46a2` | **Shared modules.** `FFLayers`/`FFLazy` (`assets/layers.js`, Esc and Back close the top layer), `FFHero` (`hero.js`, pause button `.fxh-hold`, `ff_hero_paused`), `FFTonight` (`tonight.js`, `FOCUS` table for phone crops from `tools/vibe/tonight-focus.mjs`, `BY_HAND` entries), `FFDial`, `FFScore` (`score.js`, `explained()`), `FFRoulette` (replaces Random), `FFShareCard`, `FFMail`, `FFInputs`, `FFBot`, `FFWatchlist`, `FFClosest`, `FFTitles` (`localize`, `odd`, `needs`, `info`), `FFStore`. |
| `71d46a2` | **Per-language files.** `assets/i18n.js` = English + loader `window.FFI18n = { has, load, until, handOver }`; `assets/i18n-{es,fr,zh,ar,uk,de,sv,no}.js`; `FF_LANG_FILES` in both heads; the saved language's file is written before the stylesheets; `data-i18n-first`; a first visit waits ≤2.5 s for the geo-lang file. `FFI18n.load()` gives up after 8 s. `FFI18n.until(lang)` reads Retry-After from any 429 (fetch is observed once in i18n.js) and both `t()`s then say `acct.tooManyToday` with the time. `assets/pages-i18n-<lang>.js` for the text pages. 156 unused keys moved to `tools/i18n-unused.json` (not published). |
| `71d46a2` | **Speed.** Skeletons in the markup (Tonight's Three, shelves, Cinematic tiles): CLS 0.000–0.012 (live 0.2–0.45). Nine shared scripts preloaded in the head and run just before the page script. `sw.js` `ff-v4`: `pageKey`, `keptPage`, `keepOne` (deletes the same path with another `?v=`), film addresses kept as '/'. |
| `71d46a2` | **Limits and guards (server).** `functions/_lib/limit.js` `tooMany(kind, …)`: ai/typed 60 per 10 min and 400 a day, small models 120/1,200, `/api/pitch` 20 a day, per connection (IPv4, or IPv6 /64), key = HMAC of the connection with a secret derived from `TMDB_KEY`. The day is checked first and counted last. 429 `{"error":"limit"}` + Retry-After; D1 down or slow → requests pass; nothing counted on localhost. `foreign()` → 403 for a POST from another site's page. `functions/_lib/music.js` (Spotify/YouTube only, redirects checked, 2 MB / 8 s / 5 hops). `functions/_lib/fit.js` (AI take on `@cf/deepseek-ai/deepseek-v4.1-flash-1214`, backup Llama 3.3 70B, cache `fit:v5`). `functions/_lib/titles.js` (`GET /api/titles`). `/sync-now` needs header `X-Sync-Key` (worker secret `SYNC_KEY`). |
| `71d46a2` | **Mail, switched off.** `functions/_lib/mail.js`, `mail-text.js`, `functions/api/mail/`, `assets/mail.*`. Notify Me (alerts) and the Friday Digest. Vars `MAIL_ALERTS="off"`, `MAIL_DIGEST="off"`, `MAIL_FROM`; secrets `RESEND_API_KEY`, `MAIL_SECRET`, `MAIL_POSTAL` (digest only), on both the Pages project and `ratingkino-sync`. Site cap 60 confirmations/day, 12 per 10 min and 20 a day per connection, 3 a day per mailbox. `sweepMail()` deletes old `rate_limits` rows on its own, before the mail batch. |
| `71d46a2` | **Search.** `/api/is-title` → `{title, tv}`; `/api/title-search` adds `other`; `/api/search` folds titles and sorts by votes; non-English pages also ask TMDB in en-US (`_englishTitles`, `_rowIn`, `_readable`). Cache keys `tsr:v2`, `vbs:v7`, `ais:v3`, `reddit:reviews:v2:<type>:<id>`. Typo repair and the nightly trailer reactions ask for JSON in words (Llama 3.3 70B returns empty lists in json_schema mode for those prompts). |
| `71d46a2` | **The owner's calls of 2026-12-18.** (1) A title search skips country and minimum rating **remembered from an earlier visit**: `_appliedFilters(loose)` is what `fetchPage`, `_searchFiltersOn`, `_loosenFilters` and `updateFilterCount` read. Filters changed on this visit (`_filtersTouched`) still apply to title searches; browsing still uses the remembered ones; the badge counts only what shapes the grid. (2) **⌘K (Ctrl+K off Apple) is the only search shortcut**, no `/` (WCAG 2.1.4): Classic `_onApple`, Cinematic `isApple`; non-Latin layouts match on `e.code === 'KeyK'`; `aria-keyshortcuts` on the fields; Classic still answers while its own `searchSuggestions` list is open. (3) **Classic phones show "Watch FindFilm on" once**, the band before the footer: `#ffsFeed` and the `.ffs` strip CSS are gone (`assets/ff-bot-sm.webp` is now unused). |

**Classic names worth grepping:** `announce`, `#srStatus`, `a.skip` → `#results`, `div#films.page-col`, `_sessionTab`, `_titleWords`, `_clearWords`, `_searchPage`, `_searchTitles`, `_appliedFilters`, `_fromCountry`, `_searchFiltersOn`, `_namesWhat` (asked in "By title" mode too), `_aiAsking` (the empty grid's recovery waits for the AI panel's same question), `_orderGrid`, `_gridCols`, `_evenRows`, `_anyShelf`, `_aiTitle`, `_aiFilm`, `_filmById`, `_errWords`, `_wlRow`, `_wlToggle`, `_wlRestore`, `_wlRetry`, `_wlName` (bookmark names stay fixed, `aria-pressed` carries the state), `retryLastFetch` (focus back to the button or `#results`), `closeMobSearch` (focus to `#searchGo`), `initIOSPrompt`/`_iosAfterFilm` (the iPhone Home Screen sheet waits for a closed film or a second visit), `cutLatin`. **Cinematic:** `relabelQV`, `showState` (focus after Try again), `#resultsTitle[tabindex=-1]`, `#kbdHint`. **tonight.js:** `markEnglish`.

**Tests:** `tools/{account-sync,account,arcs,guard,i18n,mail,move,og,search,store,sync,titles}-test.mjs` (all pass), `node tools/hash-assets.mjs --check` (any other argument exits 2). Browser checks (headless Chrome, not committed): 90 pages (2 layouts × 9 languages × 5 sizes) with 0 findings; the scripted journeys of both layouts pass (one Cinematic check can fail when the local KV holds a 6-hour vibe answer without Groundhog Day: AI variance, not code). Not tested in Safari, Firefox or on a real iPhone.

**Owner decisions (2026-12-17/18):** Ukrainian uses "ти". The postal address comes only from the `MAIL_POSTAL` secret, never the repo. The AI take stays on DeepSeek V4.1 Flash (~$0.0004 a note, named on About). Watchmode's used-up quota: accept the gaps for now. The 60-per-10-minutes AI limit stays per connection; watch real 429s after launch before changing it.

**Post-launch cleanup (owner: don't delay launch for these):** AI reasons, tags and Taste DNA still in English; `pitch/` and `tv/` English-only; ~1.4 MB of unused images still published (now including `ff-bot-sm.webp`); 5 unused i18n keys; the Arabic dual-form button name; Cinematic's first paint 36–70 ms behind live with a saved language; maybe cache vibe answers only when they look right; Amazon/Hulu links US-only; translated Amazon/NordVPN/TMDB notices; Cloudflare rate rules, Turnstile and the Resend plan before mail goes on; the privacy page's "30 days in backups" claim and Axiom logging.

---

## Session (2026-12-17) — Photo Search Works Again

All commits on `main`, live on https://findfilm.ai (Pages production `d92f2d30` from `c183d2d`, `/build.json` = `20261217T153049Z-c183d2d`).

| Commit | Feature |
|--------|---------|
| `c183d2d` | **Photo search works again** (`handleVibeCheck` in `functions/api/[[path]].js`). Cloudflare retired `@cf/llava-hf/llava-1.5-7b-hf`, so every photo sent to `/api/vibe-check` came back as a 502 on production. Now `@cf/moondream/moondream3.1-9B-A2B` with `task: 'query'`, the photo as a base64 data URI, `reasoning: false`. Two things its docs don't say: it streams unless `stream: false` is sent, and the binding wraps the answer (`vResp.result.answer`). `vibeSource` (the "The AI saw" line) is now the first clause, cut between words. Confirmed on production before (502) and after: three stills, each 200 with six fitting films in 9–11 s; a Spotify link still works. |

The redesign (the session above, branch `redesign`) carries this same photo fix.

---

## Session (2026-11-10) — The Top Bar Can't Widen the Page on Phones

All commits on `main`, all live on https://findfilm.ai (Pages production `fc58e2b5` from `f3bc9c4`). The ratingkino.com move is still switched off (`LIVE = false`).

| Commit | Feature |
|--------|---------|
| `f3bc9c4` | **Language menu and film sheet no longer run off the right edge.** One root cause: on a phone, content wider than the screen stretches the layout viewport (`innerWidth` > screen, `visualViewport.scale` stays 1), so every `position: fixed` / full-width element (`.lang-menu`, `#overlay .modal`, `.m-close`, `.provider-chip`) extends past the edge. Offenders and fixes: `.header-inner` row at 441–529px and 769–824px → `.lang-btn-name` hidden by `@media (max-width: 540px), (min-width: 769px) and (max-width: 860px)`; `.header-inner` at 281–309px → `.logo { display: none }` below 320px in `assets/layout-switch.css` (`?v=6bb2c8ef`, both layouts, so `.ffl` stays on the same pixels); `.filter-row-1` at ≤291px → `flex-wrap: wrap` in the 430px block; `.vibe-chips` at 769–895px → base `flex-wrap: wrap`. Guards: `header { overflow-x: clip }` (clip, not hidden, so `.lang-menu` still hangs below the bar), `.lang-menu { max-width: calc(100vw - 20px) }`, and in the ≤768px block `.provider-chip { max-width: 100% }` + `.provider-chip-name { white-space: normal; min-width: 0 }`. |

**Verified in true Android phone emulation (CDP `Emulation.setDeviceMetricsOverride` with `mobile: true`, throwaway profile, real domain).** A resized desktop window does not show this bug. Fresh loads matter: after a resize Chrome zooms out to fit and hides it. 160 combinations of width, language and layout on production (468 locally, all 9 languages, 280–1280px): `innerWidth` equals the screen, menu fully on screen, smallest gap 8px (441px only), `.ffl` identical in both layouts. Film sheet: `.m-close` 11px from the edge at every phone width. A 320px element forced into `.header-btns` leaves the page at 412px. Not tested on a physical foldable.

**Keep in mind when adding anything to the top row:** it has room for about 319px (≤350), 447px (≤440 without wordmark), 529px with the longest language name. Add a control only after re-checking those widths.

**Still open:** the owner's flicker answers (their last template had unselected placeholders) and the signed-in `?move=1` result, both needed before `LIVE = true`.

---

## Session (2026-11-09g) — Phase 3, Stage 6: Deployed Switched Off

All commits on `main`. **Live, switched off:** Pages production `23d5d2dd` from `4f1c92a`, sync Worker version `e606b909`. `LIVE = false` in `assets/move.js`, so only a browser that opened `https://ratingkino.com/?move=1` moves. `0003_transfers.sql` is applied to production.

| Commit | Feature |
|--------|---------|
| `3da1be4` | **Installed apps wait for the switch too (`assets/move.js`).** The standalone branch (`offerFromInstalledApp()`) ran before the `LIVE` check, so apps installed from ratingkino.com showed the note and uploaded their data on the first deploy (Pages `425607d1`, live for a few minutes). Now `if (!LIVE && get(FLAG_KEY) !== '1') return;` comes first. `tools/move-test.mjs` is at 23 cases. |
| `2bc46a4` | **Expired transfers are deleted within the minute.** `sweepTransfers(env)` in `sync-worker.js` on a new `* * * * *` cron (`sync-worker.toml`, now with a `USERS` D1 binding, production and `[env.preview]`). `TTL_MS` is 8 minutes in `functions/_lib/transfer.js`, `KEEP_CODE_MS` 6 in `assets/move.js`, so a code nobody claims is gone inside the ten minutes on `/privacy/`. `send()` still sweeps too. `tools/move-test.mjs` is at 25 cases. Confirmed in production with `wrangler d1 insights`: the cleanup query ran 10 times in 9 minutes. `wrangler tail` showed no events for it, so don't rely on tail to check this cron. |
| `4f1c92a` | **The move notes show text, not keys (`assets/move.js`).** It loads before `i18n.js`, so `say()` at script time always missed and the notes read `move.moved` / `move.open`. `note(textKey, buttonKey, action)` now looks the text up inside `place()`. The harness in `tools/move-test.mjs` loads translations after `move.js`, as the pages do. Confirmed in a real Chrome app window in Ukrainian and English. |

**Tested on the real domains, 2026-11-09:** no flag = stays on ratingkino.com with no `/api/transfer` call. `/?movie=157336&move=1` with old-format `rk_watchlist_v2` = moved to findfilm.ai, film sheet open, watchlist and Pitch vote carried, `rk_tmdb` not copied, code gone from the address. A code claims once (200, then 404). Wrong-domain and foreign-origin requests get 403.

**Open: owner reports flicker in Chrome on macOS (2026-11-10 update). Not reproduced, not fixed.** The owner's recording (Chrome app window from findfilm.ai, Classic, about 2010×1145 on an external 4K monitor, Chrome 156 with Skia Graphite on an Apple M5) shows a painting failure, not a redirect: cards, posters and the search bar vanish and return in changing groups as the pointer moves, while `.mc-rating` badges and `.card-hover-overlay` stay drawn. A normal tab does it too, per the owner. The recording shows no "moved" note, and `move.js` does nothing on findfilm.ai without `#transfer=`. Not reproduced in a throwaway Chrome profile on the T27hv-20 external monitor at the same size: about 4,700 screencast frames with pointer movement and wheel scrolling had no blank frames, and removing card blur, animations or the hover scale made no measurable difference. One screenshot 1.5 s after a scroll jump showed the same blank row, so it may be a load-time moment. Classic has 311 elements with `backdrop-filter`, 238 of them `.card-wl-btn` and `.card-hover-overlay`, which is a cheap thing to cut but isn't proven to be the cause. Waiting on the owner: Incognito on the same monitor, MacBook screen versus external, and which ✕ stops it.

**Not testable while switched off:** the iPhone Home Screen app. Its storage is separate from Safari's and it has no address bar, so `?move=1` can't reach it. Test `offerFromInstalledApp()` in the simulator at switch-on. Android and desktop installed apps share storage with the browser, so the flag reaches them.

---

## Session (2026-11-09f) — Phase 3, Stage 6: The Move From ratingkino.com

Committed on `main`, **NOT deployed.** Production is Pages `203ed0b3` from `ab63978`. `0003_transfers.sql` is applied to local and preview but **not** to production: apply it before deploying this (`npx wrangler d1 migrations apply findfilm-users --remote`).

| Commit | Feature |
|--------|---------|
| `d24aafb` | **`assets/move.js`**: on the old domain `pack()` + `leave()` (POST the guest's data, then `location.replace` to the same page on findfilm.ai with `#transfer=<code>`; nothing saved = plain redirect; a failed POST stays put; unregisters the old service worker); installed apps get `offerFromInstalledApp()` (no redirect; a note that opens the browser, code prepared in advance and refreshed every 8 min). On arrival `arrive()` claims the code and `bringIn()` merges: `FFStore.mergeIn()` (newest change wins, marked unsent), richer taste wins, settings only if absent before arrival. `cleanItems` / `cleanValue` / `cleanTaste` / `cleanRated` and the `EXTRAS` rules check every value. A referrer other than the old domain gets a confirmation note first. **`LIVE = false`**: only `?move=1` (`ff_flag_move`) moves a browser; installed-app note shows regardless. **`functions/_lib/transfer.js`**: `POST /api/transfer` (old domain only), `POST /api/transfer/claim` (new domain only, one `DELETE … RETURNING`, so once only); `0003_transfers.sql` (`code_hash`, `payload`, `expires_at`, 10 min). `old.localhost` stands in for the old domain locally. i18n `move.*`. Classic's review date is now escaped. Privacy page gained a sentence about the transfer. |

**Tested:** `node --no-warnings tools/move-test.mjs` (22 cases). Real browser, two origins (`old.localhost:8283` → `localhost:8283`) with old-format data and a deep link: watchlist merged, review, taste, language, Pitch voter id carried, film opened, code out of the address, API key not copied.

**Not moved:** `rk_tmdb`, `rk_omdb` (a visitor's own keys), `/pitch/*` and `/tv/*` pages (they go with the 301).

**To launch:** apply the migration, deploy, test on the real domain with `https://ratingkino.com/?move=1` and from an app installed from ratingkino.com, then `LIVE = true` in `assets/move.js`. **About 3 months later:** deploy `redirect-worker/` (true 301) and remove `OLD_DOMAIN` from `account-ui.js`, the old-domain half of `move.js`, and `old.localhost`.

---

## Session (2026-11-09e) — Phase 3, Stage 4: Google Sign-In Is Public

**Public since 2026-11-09:** Pages production **`203ed0b3`** from `ab63978` (`/build.json` = `20261109T122658Z-ab63978`). Passed by the owner on desktop, Android and the installed iPhone app, syncing between them.

| Commit | Feature |
|--------|---------|
| `88abed1` | **`assets/account-ui.js` + `.css` (`FFAccountUI`: `setup({t, host, lang}) · relabel · enabled`)**: the strip (`.ffa-strip`, in Classic's `#acctStrip` in the watchlist drawer and Cinematic's `#acctStrip` on the watchlist view), the sheet (`.ffa-back`, `.ffa-sheet`: `openSignIn()`, `openAccount()`, `askDelete()`), `.ffa-note` (`maybeNudge()`: once, after the 5th saved film, `ff_acct_nudged`). Google's script (`loadGoogle()`) loads only when the sheet opens; `drawGoogleButton()` gets a new nonce per attempt (`/api/auth/nonce` also returns the client id); `gotCredential()` → `POST /api/auth/google` → `FFAccount.adopt()`. **`PUBLIC = false`**: off for everyone until the privacy wording is checked; `?auth=1` / `?auth=0` set `ff_flag_auth` for one browser. Footer links `[data-ffa-link]` follow the same switch. i18n `acct.*` (25 keys, 9 languages, my translations). **`privacy/` added to `PUBLIC` in `deploy.sh`**, draft comment removed, dated 9 November 2026. |
| `32960b8` | **Footer switch for the installed iPhone app**, which has no address bar for `?auth=1`: seven quick taps on `.site-footer` / `.foot` set `ff_flag_auth` and reload. Only while `PUBLIC` is false. |
| `8a66a6b` | **Footer switch fixed for iOS.** It only ever reloaded, and depended on `click`, which iOS doesn't send for a tap on plain text. Now `touchend` + `click` (deduplicated), and the 7th tap sets `flagOn` (held in memory for the visit), repaints and opens the sign-in sheet with no reload. `.site-footer, .foot { touch-action: manipulation }` stops double-tap zoom. |
| `f95056f` | **Sign-in is public.** `PUBLIC = true` in `assets/account-ui.js`, kept as the off switch (false hides it all again; `?auth=1` then turns it on for one browser). The footer test switch and `.site-footer, .foot { touch-action }` are removed. |
| `ab63978` | **No sign-in offer on ratingkino.com.** `OLD_DOMAIN` makes `enabled()` false there: the server refuses sign-in on that host, so the button only produced "couldn't reach Google". Remove with Stage 6. |

**Tested locally:** flag off shows nothing and doesn't load Google; the real Google button renders in the sheet (desktop and 375px bottom sheet); a rejected token keeps the sheet open, says so and draws a fresh button; with a throwaway session: strip, account sheet, delete confirmation, sign-out; the reminder appears at the 5th film only, once; Cinematic's strip shows only on the watchlist view.

**Real Google sign-in confirmed by the owner on desktop and Android (2026-11-09), syncing between them; production database showed 1 account, 2 sessions, 7 items.** The installed iPhone app passed too: Google's panel closed, signed in, desktop films synced. So `ux_mode: 'redirect'` isn't needed. **Google Cloud, owner:** add `http://localhost` as well as `http://localhost:8283` to Authorized JavaScript origins for local tests; set the OAuth consent screen to In production with `https://findfilm.ai/privacy/`.

**iOS note:** iOS sends no `click` for a tap on plain text (not on a link or button), so a gesture on plain text needs `touchend`. iPhone simulators work here now (`xcode-select` points to Xcode); a Home Screen install in the simulator reproduces standalone mode.

**Not built:** the Apple button (Stage 5); the server route exists.

---

## Session (2026-11-09d) — Phase 3, Stage 3: Merge and Sync

Live: Pages production **`a814baa4`** from `98d3520` (`/build.json` = `20261109T101018Z-98d3520`), with `0002_sync.sql` applied to production first. Guests make no account calls (checked live).

| Commit | Feature |
|--------|---------|
| `323ee17` | **`POST /api/me/sync`** `{since, items:[{c,k,v,a,u,d}]}` → `{items, cursor, more, rejected}`, routed in `handleMe()`. **`functions/_lib/sync.js`**: `RULES` (allow-list: `watchlist`, `reviews`, `prefs`, `profile`, each with a key pattern and size cap), `cleanItems()`, `mergeItems()` (one D1 batch: `INSERT … SELECT … json_each(?2) … ON CONFLICT … WHERE excluded.updated_at > items.updated_at`, then `users.seq += n`), `changesSince()`, `syncRequest()`, `SYNC` limits (2,000 items/request, 5,000/page, 20,000/person, 1.5 MB body; 300 syncs/10 min). **`0002_sync.sql`**: `items` (`user_id`, `collection`, `item_key`, `value`, `added_at`, `updated_at`, `deleted_at`, `seq`), `users.seq`. `overLimit()` now takes a key and limit. `tools/fake-d1.mjs` shared by the tests. |
| `7b86f58` | **Browser half.** **`assets/account.js` (`FFAccount`: `user · ready · adopt · syncNow · signOut · deleteAccount · onChange`)**: `exchange()` (first sync sends everything from `since: 0`; chunks of 2,000 / 1.2 MB, earlier chunks with `PUSH_ONLY`), `run()` (Web Locks `ff-sync`, retry backoff), `schedule()` (3 s after a change), `flush()` (keepalive on page hide), `checkSession()` (**only if `meta.signedIn`, so guests make no calls**), `profileItems()` / `applyProfile()` (`u` = interaction count, the richer profile wins). **`FFStore`**: items carry `dirty` until sent; `outgoing`, `markSent`, `applyRemote`, `onLocalChange`, `onRemoteChange`, `meta` / `setMeta` (`ff_store_meta`: `signedIn`, `owner`, `cursor`, `tasteSent`), `clearAll` (personal data only; language, layout, API keys stay). **`watchlist.js`**: repaints on remote changes; `absorbOld()` is skipped once an account owns the list. `sync.js`: `CLOCK_SLACK_MS` (5 s), because capping exactly at the server's clock could make a quick second change tie, and a tie doesn't overwrite. |

**Changed from the roadmap, simpler:** one endpoint (the first sign-in is `since: 0` with everything) instead of import + sync; one `items` table mirroring `FFStore` instead of one per kind; no `imports` table, because newest-wins makes any retry harmless.

**Why a counter, not dates, for "what's new":** `updated_at` comes from device clocks; `seq` is assigned by the server, per row. The cursor is the last row returned, never `users.seq`, so a change committed at the same moment can't be skipped.

**Tested:** `node --no-warnings tools/sync-test.mjs` (20 cases). On real D1 through the deployed preview with a throwaway user: first sync, replay changes nothing, newer removal, older and undated saves can't undo it, `rk_tmdb` refused, 2,000 items in 476 ms, 2,003 pulled in 279 ms, deletion cascades, nothing left behind.

**Browser half tested:** `node --no-warnings tools/account-sync-test.mjs` (23 cases: several simulated devices running the real scripts against the real routes and schema). In a real browser on localhost with a throwaway session: guest made no account calls, first sign-in uploaded everything, another device's removal repainted the badge, a save went up by itself, Cinematic read the same account, sign-out cleared personal data and kept the layout. Preview re-run on real D1 clean.

**Inert until Stage 4:** nothing calls `FFAccount.adopt()` yet, so no visitor can reach this. **A real Google token is still untested.**

---

## Session (2026-11-09c) — Phase 3, Stage 2: Accounts Backend

Live: Pages production **`ff56abdd`** from `cb10adf` (`/build.json` = `20261109T094002Z-cb10adf`), which also activated Cloudflare Web Analytics (beacon confirmed in both layouts). Routes are live but nothing links to them. Preview: https://auth.ratingkino.pages.dev (its own database).

| Commit | Feature |
|--------|---------|
| `7d317ce` | **New D1 `findfilm-users`** (`0ddde35c…`) and **`findfilm-users-preview`** (`5fa01963…`), binding **`USERS`**, `migrations_dir = "migrations/users"`. `0001_accounts.sql`: `users`, `identities` (`provider`, `subject`), `sessions` (`token_hash`), `rate_limits`; foreign keys cascade from `users`. **`functions/_lib/account.js`**: `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID` (empty = Apple off), `verifyIdToken()` (jose 6.2.13, RS256 only, `iss`, `aud`, `exp`, nonce), `findOrCreateUser()`, `signIn()`, `currentSession()`, `overLimit()` (20 per 10 min per hashed IP, in D1), `handleAuth()`, `handleMe()`. Routes in their own files, so no CORS: **`GET /api/auth/nonce`, `POST /api/auth/google`, `POST /api/auth/apple`, `POST /api/auth/logout`, `GET /api/me`, `DELETE /api/me`**. Cookie `__Host-ff_session` (`ff_session` on localhost), HttpOnly, Secure, SameSite=Lax, 60 days, renewed at most daily. State-changing requests need a same-origin `Origin`. Hosts: findfilm.ai, localhost, `*.ratingkino.pages.dev`; ratingkino.com is refused. |

**Tested:** `node --no-warnings tools/account-test.mjs` (32 cases; `node:sqlite` stand-in for D1, foreign keys on). On real D1 (preview): cascade delete, `ON CONFLICT … RETURNING`. Over HTTP, locally and on the preview: guest, nonce cookie flags, other-site and no-`Origin` POSTs 403, rubbish token 401, Apple 404, main API unaffected. A token with Google's real key id and a forged signature fails at `ERR_JWS_SIGNATURE_VERIFICATION_FAILED`, so Google's keys are fetched and imported in the Workers runtime.

**Not tested: a real Google-signed token.** It needs a person to sign in, which comes with the Stage 4 button.

**To apply a new migration:** `npx wrangler d1 migrations apply findfilm-users-preview --env preview --remote`, then `npx wrangler d1 migrations apply findfilm-users --remote` (and `--local` for `wrangler pages dev`). After changing `wrangler.toml` bindings, restart the local server. Data tables in Stage 3 must use `REFERENCES users(id) ON DELETE CASCADE`.

---

## Session (2026-11-09b) — Phase 3, Stage 1: The Guest Data Store

All commits on `main`, live on https://findfilm.ai since 2026-11-09: Pages production **`73e2d623`** from `071879a` (`/build.json` = `20261109T092401Z-071879a`; `./deploy.sh`: 18/18 sensitive paths unpublished, custom domains clean). Dates on guest data accumulate from this deploy.

| Commit | Feature |
|--------|---------|
| `2e916c1` | **`assets/store.js` (`FFStore`)**: `list · get · put · remove · seed · exists · reviewsFor · addReview · pref · setPref`. localStorage `ff_store_<watchlist\|reviews\|prefs>`: `{key: {value, addedAt, updatedAt, deletedAt}}`; a removal stays as a tombstone. **`assets/watchlist.js`**: same `FFWatchlist` API on the store; `absorbOld()` imports `rk_watchlist_v2` undated (`updatedAt` 1, `addedAt` = its order) and afterwards treats differences as an old tab's changes; `saveOldCopy()` keeps writing the old key for rollback. **Ratings:** `FFStore.addReview` / `reviewsFor` (new ones carry `type`; old ones `type: null`, shown on either); `getReviews()` delegates, `saveReviews()` deleted, `rk_rev_<id>` still written; `tonight.js`'s `rated()` reads the store. **Filters:** `_rememberFilters()` / `_applyRememberedFilters()` keep only country and minimum rating, and only when chosen in the drawer. `_filtersTouched` (saved as `touched` in `ff_session`) stops remembered values hiding the home page and Tonight's Three: `_browseFilter` counts them only after a change on this visit. The logo returns to the remembered values; the drawer's Reset forgets them. **First-visit quiz removed:** `#fvOverlay`, `.fv-*`, `initFirstVisit`, `dismissFirstVisit`, `startOnboardFromIntro`, `onboard.sub/personalize/browseNow`; `welcomeFirstVisit()` keeps the mascot's tip. `_applySuggestion` no longer needs `CACHE_MOVIES`. |
| `064dd65` | **Draft `privacy/index.html`**: not published (`privacy` isn't in `deploy.sh`'s `PUBLIC`). Written for the Google launch; see the comment at its top. |
| `071879a` | **Google Analytics removed** (owner, 2026-11-09: no cookie banner on a first visit). The `gtag` tag in both layouts, `select_content` in `openMovie()` (and its `listName` parameter, `renderMiniCard`'s `opts.listName`), `layout_switch`, `social_click`, `mascot_click`, `mascot_egg`, and the `data-ffs` / `data-ffs-place` attributes that only fed them. Privacy draft updated. `llms.txt`'s "no third-party analytics" is now true. |

**Tested:** `node tools/store-test.mjs` (18 cases: import, order, tombstones, old tabs, two tabs, clock moved back, junk, blocked and full storage). In the browser with old-format data: nothing lost, ratings keep their dates, new rating via the real panel, Cinematic reads the same list, brand-new visitor sees no overlay, filters across a new session with Tonight's Three still showing.

**Phase 3 decisions (owner, 2026-11-09):** remember only country and minimum rating. Google Client ID `166585102182-p96f9a6e963b7dace3u0dum14bqav6kk.apps.googleusercontent.com` (public; origins findfilm.ai, ratingkino.com, localhost:8283). No Apple membership yet: build for it, deploy Google only. Privacy page: owner FindFilm.ai, contact support@findfilm.ai.

**Not built:** recent searches: the site has no such feature (owner agreed).

**Cloudflare Web Analytics is not on yet:** the live HTML has no beacon. Owner to enable it: Workers & Pages → ratingkino → Metrics → Web Analytics → Enable; Cloudflare adds the snippet on the next deploy. It reports page views, not custom events, so per-feature numbers are gone.

---

## Session (2026-11-09) — Tonight's Three; Music Search in the Phone Search Panel

All commits on `main`, live on https://findfilm.ai since 2026-11-09: Pages production **`ecdd7444`** from `9ffe813` (`/build.json` = `20261109T075056Z-9ffe813`; `./deploy.sh`: 18/18 sensitive paths unpublished, custom domains clean). Owner is testing on a real phone.

| Commit | Feature |
|--------|---------|
| `7055509` | **Tonight's Three.** New **`POST /api/tonight`** `{genres?, day?}` → `{day, personal, sets}` (`handleTonight()`, `_tonightStream()`); four sets of `{safe, surprise, comfort}`. No language model at request time: **`functions/_lib/tonight.js`** (`tonightQueries`, `tonightFilter`, `tonightCandidates`, `tonightSets`; `LADDER` relaxes each role's rules, `FEELS` / `SURPRISES` / `COMFORTS` rotate daily, `DRAW` 24 shuffled by a day seed). `why` = the `f` line written at ingest. Films streamable in the visitor's country go first. KV `t3:v2:<day>:<taste>:<country>`, 36h. `?debug=1` skips KV and takes any day. **Shared UI `assets/tonight.js` + `.css`:** `FFTonight.mount(host, {t, lang, onOpen, onPersonal, onEmpty, genreId})` → `{load, refresh, relabel, shownIds}`; `.ff3-*`; localStorage `ff_t3_shuffle`; skips films with `rk_rev_<id>`; non-English pages get title and plot from `/api/tmdb/movie/<id>`. **Classic:** `#rowTonight` / `#tonightThree` replace `#rowForYou` (the Personalize and Taste DNA buttons stay, hint removed); `window._ffTonight`; `renderForYouRow`, `scoredForProfile`, `genRecommendReason` deleted. **Cinematic:** `#tonightWrap` above `.results-head`, home view on Movies only (`startView`, `tonightOff`). i18n `t3.*` (9 languages, my translations); `feed.forYou`, `onboard.refineSub` removed. **Phones:** `.ss-music` in `#searchSuggestions` opens `openVibeCheck('music')`; the panel now shows on phones with only that button (`.ss-label`, `.ss-pills` hidden). |
| `9ffe813` | **Tonight's Three content guard.** `NOT_A_MOVIE_NIGHT` in `functions/_lib/tonight.js`: no stand-up or concert specials (a Ricky Gervais special was the first live Surprise), no child-abuse or sexual-violence subjects on the front page. KV key → `t3:v2`. |

**Tested:** `tools/vibe/tonight-bench.mjs` (10 tastes × 14 days through the real index): always 4 sets, no film twice in a run, floors held; a daily visitor gets 7–14 different first picks per role in 14 days. Locally at 1440×900 and 375: Classic row 288–537; Cinematic block 328–571, Trending's posters from 670; all three cards on a phone screen; open, shuffle, reload, rated-film skip, hidden on TV/chips/search, Ukrainian titles and labels.

**Browser pane caveat:** a hidden pane doesn't fire `focus`, so the phone panel was tested with a dispatched event (locally and live).

**Bloodstream:** TMDB lists it for Disney classics; `_tonightStream()` skips it. JustWatch credit: `.ff3-credit`.

---

## Session (2026-11-08d) — Hero Cleanup: Search and First Films Above the Fold

All commits on `main`, live on https://findfilm.ai since 2026-11-08: Pages production **`16d8d494`** from `6180cf6` (`/build.json` = `20261108T164152Z-6180cf6`; `./deploy.sh`: 18/18 sensitive paths unpublished, custom domains clean).

| Commit | Feature |
|--------|---------|
| `0bb42c7` | **Minimal hero, both layouts.** Removed the hero social strip (`.ffs--hero`, `.ffs--desk`; footer `.ffs-band` already has the links; phone twin `#ffsFeed` kept), `data-ffm-after` moved to `#heroSearch` / Cinematic's `.chips-wrap`. Removed hero mascot `#ffh` (`heroBot`, `hello`, `sayHello`, `.ffh*`). Removed voice-language picker `#voiceLangWrap` (`.voice-lang-*`, `.vl-*`): `_voiceLang()` + `VOICE_BCP` now use `CURRENT_LANG`. `search.modeTitlePh` = "Describe the vibe or plot..." in 9 languages (my translations); `mascot.hello`, `voicelang.title` removed. `FFDial.mount` options **`toggleHost`, `toggleClass`** + **`FFDial.placeToggle(row)`**: "Set the mood" is the first chip (`#vibeChips`; Cinematic `chipsTrack`, re-placed by `renderChips()`). `.hero-sub-row` puts `#heroTitle` and `.how-ratings-link` on one line. |
| `c71c486` | **Enter = vibe search; compact Cinematic hero.** New **`GET /api/is-title?q=&lang=`** → `{title}` (`handleIsTitle()`, one TMDB search, no AI; `_titleMatches()` factored out of `handleTitleSearch()`; `TITLE_VOTES`, `TITLE_MAX_WORDS`, `TITLE_GENRE_WORDS`): exact film name with ≥100 votes (one word ≥1000; genre words never), or a franchise name starting a ≥1000-vote title. Client **`FFClosest.isTitle(q, lang, signal)`** (900 ms cap, false when unsure). **Classic:** `SEARCH_MODE` defaults to `'ai'`; Enter handler with `_enterSeq`; `chooseSearchMode()` / `_savedSearchMode()` persist only a menu choice under **`ff_search_mode`** (`rk_searchMode` was rewritten on every load, so it can't tell a choice from the old default); `_paintSearchPlaceholder()`; TV shows `cin.ph.tv`; rotating hints gone (`getDesktopPlaceholders`, `_cycleDeskPh`, `search.ph0-3`, `.ph-fading`). `search.modePlotPh` = "Describe the vibe or plot...", `search.modeTitlePh` restored. **Cinematic:** `runVibe(q)` (view kind `'vibe'`; no vibe answer → `runTitle(q, {vibeTried:true})`), TV stays `runTitle`. Hero: `.eyebrow` and `.hero-sub` removed (`cin.eyebrow`, `cin.heroSub.*` etc. deleted), no `min-height`, `.hero-title` smaller, `.cmd-field` 58px; `cin.heroTitle` = "What do you feel like watching?" (my translations). |
| `6180cf6` | **Mood button and phone placeholder.** `button.ffd-toggle` is purple in both layouts (`assets/dial.css`; `.on`, a set dial, stays white). New i18n **`search.modePlotPhShort`** ("Describe the vibe...", 9 languages, my translations), used by `searchModePlaceholder()` under **`PHONE_SEARCH`** (`(max-width: 768px)`, repainted by a `matchMedia` listener) and by Cinematic's `TYPES.movie.prompts` under 767px. Classic phones: `#searchMusicBtn { display: none }` and `.search-ph-overlay` 15px, because the short line needed 147px and had 115px at 375 wide (now 164; 149 at 360). **`openVibeCheck('music')` has no other entry point, so music vibe is desktop/tablet only until one is added.** |

**Measured, Classic 1440×900:** tabs moved from 395 to 248, feed from 435 to 288, first cards from 512 to about 365. Open dial panel pushes tabs to 418. 1024px and 375px: no sideways scroll, chips fit at 1024.

**Measured, Cinematic 1440×900:** hero 720 → 320px, first posters at 427–695, so the whole first row is above the fold (375px phone: hero 406, no sideways scroll).

**Routing, verified locally and on live `/api/is-title`:** Inception, godfather, matrix, lord of the rings, harry potter, Dune 1984, Spider-Man, heat → title. horror, comedy, cozy mystery, sad movie about a dog, dark, godfater → vibe (the vibe search puts *The Godfather* first for "godfater"). **Known trade-off:** "love" and "road trip" are well-known films, so they go to the title search. **Classic phones:** `submitMobSearch()` was already vibe-first and has no title check, on purpose: a wait there leaves the screen empty after Send.

---

## Earlier Session (2026-11-08c) — The Vibe Dial: Mood Sliders in Both Layouts

All commits on `main`, live on https://findfilm.ai since 2026-11-08: Pages production **`276fca60`** from `8865ae5` (`/build.json` = `20261108T154724Z-8865ae5`; `./deploy.sh`: 18/18 sensitive paths unpublished, custom domains clean). Pages only; the sync Worker didn't change.

| Commit | Feature |
|--------|---------|
| `3b9bfbd` | **`POST /api/vibe-dial`** (`handleVibeDial()`): `{dial: {mood, tone, novelty}, text?}` → `{movies}` (12 TMDB-shaped rows via `_vibeRow`). **No language model:** one `bge-m3` call, one or two Vectorize searches. About 0.5 s locally; KV **`vbd:v2:<sha256>`** for a day.<br>**`functions/_lib/dial.js` (new; no `onRequest`, so no route):** `cleanDial`, `dialQuery`, `dialFilter(d, relaxed)`, `tagScore`, `rankDial(matches, d, {text, limit})`, `DIAL_AXES`, `DIAL_STOPS`. `tools/vibe/dial-bench.mjs` imports it, so the benchmark tests the shipping code.<br>**Ranking:**<br>• A dial alone: the stop phrases are the query. **With words: `A film about <words>.` chooses the 50 candidates and the dial only orders them.** Dial words in that query drown the words (tried in full and as one adjective per slider: "a heist" + Cozy gave *The Grinch*, Paris + Familiar *The Princess and the Frog*).<br>• `dialFilter`: votes ≥ 800 (≥ 5000 / ≥ 1500 familiar, 150–6000 / 300–15000 experimental), rating ≥ 6.5, runtime ≥ 60; `relaxed` (fewer than 6 picks) 150 votes and 5.8.<br>• `rankDial`: no Documentary / TV Movie; no `ADULT` tags or keywords; War genre off the Cozy and Familiar ends; `ATROCITY` themes off Cozy; `total = 3·cosine + fit (×1.5 with words) + quality`; with words, only films with `fit ≥ 0.1` while at least 6 remain; at most 30% of a row per lead genre.<br>**UI: `assets/dial.js` + `dial.css` (new, `window.FFDial`, `#ffDial`):** `mount(host, {t, onChange, onReset, onSee})`, `value`, `summary`, `isSet`, `reset({silent})`, `setVisible`, `setSee`, `relabel`. Native `<input type=range>` (keyboard, screen reader, `aria-valuetext`, RTL), 5 stops, search on release (`SETTLE_MS` 120). "See the films" under 900px, because results are below the fold on phones.<br>**Classic:** **`runDial(dial)`** shares `_closestSeq` / `_closestAbort` with the fallback, so any new search cancels it; hides `#feedSections`; `_showRecovered` fills the grid; `#closestNote` says "Mood: Cozy · Funny" (note vars can be a function, so a language change redraws them). Reset → `loadMovies`. **Cinematic:** **`runDial(dial)`**, a `'dial'` view; Clear resets the sliders. **Films only:** TV tabs hide the dial and reset it.<br>**i18n:** `dial.open`, `dial.cozy/intense/funny/serious/familiar/experimental`, `dial.reset`, `dial.see`, `dial.showing`, 9 languages, written in-session. |

**Verified locally (`findfilm-full`):** the API (0.5 s, instant from cache; junk stops and an empty dial 400; Ukrainian words work); Classic and Cinematic: slider → grid and note/header, two sliders together, words + dial, Reset back to the feed, TV tab hides it; note and labels in `uk`, `ar`, `de`; 375px with no sideways scroll. `dial-bench.mjs` on the shipping code: 11 of 11, ordering still 100%. **Not tested by hand on a real touch screen:** the sliders were driven by script.

**Live:** `dial.js`, `dial.css` and `i18n.js` match the commit on both pages; `/api/vibe-dial` answers in 0.6–1.1 s uncached (Cozy, Intense + Serious, Experimental, a heist + Cozy, cooking + Cozy) and 400 for an empty dial; a slider fills Classic's grid and Cinematic's in under a second, Reset returns the home view; no console errors.

**Known limits:**
- **A narrow topic with a dial it doesn't suit is weak:** "outer space" + Funny falls back to films with no lean (*Aliens*), and Paris + Familiar is thin. Dial words can't help (see above); more candidates would (`topK` above 50 needs a metadata fetch).
- A few sliders at unusual extremes together are thin (Funny + Experimental, Intense + Serious + Experimental).
- `/api/vibe-dial` is public like the other search routes; each uncached call is one embedding.
- The dial ignores the genre, country and rating filters, as a search does.

---

## Session (2026-11-08b) — The Vibe Dial's 30-Film Test: No Backfill Needed

Committed on `main` (`7894f75`). A benchmark only: **nothing on the site or its Workers changed.** The owner tested UX Phase 1 on a real phone (tip placement, animation, fallback): approved; they're reviewing the translations themselves.

| Commit | Feature |
|--------|---------|
| `7894f75` | **`tools/vibe/dial-bench.mjs` + `dial-films.json`** (30 films hand-labelled on the axes where their place is obvious). Needs the dev Worker (`vibe-ingest`, port 8790), which gains read-only **`/embed`, `/films`, `/near`** in `tools/vibe/worker.js`.<br>**Axis scores, no new data:** `embed` (cosine to two anchor sentences, from the film's stored vector), `tags` (**`tagScore()`**: the film's `vt` tags and genres against two vocabularies per axis, written from the catalog's most common tags), `blend` (the two averaged as z-scores, plus −log10(votes) on novelty).<br>**Dial alone:** each stop has a fixed English phrase (`STOPS`), embedded and searched, no language model. **With typed words: the words choose the 50 candidates and the dial only orders them.** Putting both in one query let the dial drown the words.<br>**`listFor()` rules:** `limits()` (votes ≥ 800 by default, ≥ 5000 / ≥ 1500 familiar, 150–6000 / 300–15000 experimental; rating ≥ 6.5; runtime ≥ 60), no Documentary or TV Movie, at most 3 of 10 per lead genre (`LEAD_CAP`), `total = 3·cosine + fit + quality`. |

**Results:** ordering **100% on every axis** (mood 42 pairs, tone 56, novelty 63; run once, nothing tuned afterwards). Separately: embeddings alone 100/100/98%, tags alone 100/100/92%, vote counts alone 87%. **11 of 11 pass marks.**

**Read these results with care:**
- The labels are mine (the session's) and all 30 films are famous and at the extremes, so this shows the data holds for clear cases, not for mid-range or obscure films.
- The first run also met 11 of 11, with poor lists: stand-up specials, shorts, kids' Christmas films for Cozy, *The Grinch* for "a heist" + cozy. So the genre marks are too lenient, and `listFor()` was changed after reading those lists. **The list marks are not a clean pass.**
- Clear misses still in the lists: *Life Is Beautiful* under Cozy, *Schindler's List* under Familiar, *365 Days* under Serious, *The Book Thief* under "a heist" + cozy. A list of three extremes at once (intense + serious + experimental) is thin. To handle when building: war films off the cozy and familiar ends, an adult-content filter. Check with new queries.

**Decision: no 50,000-film axis backfill.** The dial can be built on the current index.

---

## Session (2026-11-08) — UX Upgrade Phase 1: No Dead-End Searches; a True 50/25/25 Score That Explains Itself

All commits on `main`, live on https://findfilm.ai since 2026-11-08: Pages production **`6981e386`** from `e00ec45` (`/build.json` = `20261108T120835Z-e00ec45`; `./deploy.sh`: 18/18 sensitive paths unpublished, custom domains clean) and **`ratingkino-sync`** version **`486e7ed8`**. Preview cards redrawn at the new score: `/sync-now?phase=cards` gave `{listed: 79, had: 0, drawn: 77, failed: 2}` in 2 min 10 s, then `{had: 77, drawn: 2, failed: 0}`.

**The owner's decisions (2026-11-08) for the 3-phase upgrade:**
- **Score:** fixed weights, 50% IMDb, 25% RT, 25% Metacritic. Done here.
- **Sign-in (Phase 3):** Google and Apple only. No email, password or OTP. The owner knows Apple needs a paid Developer membership.
- **Movie Pitch** stays 100% free and anonymous. Accounts only for new cross-device or group features.
- **Domains:** `findfilm.ai` is the brand. `ratingkino.com` will redirect permanently, with a one-time transfer of guest data first (it's a separate origin with its own `localStorage`; today it answers 200, it does not redirect).

| Commit | Feature |
|--------|---------|
| `134e232` | **The score: `assets/score.js` (new, `window.FFScore`), loaded synchronously by both layouts.** `value(r)`, `parts(r)`, `mix(r, locale)`, `fromOmdb(od)`, `seen()`, `introduce(anchor, text, gotIt)`, `introduceWhenStill(getAnchor, …)`. A missing source is left out and the others keep their proportions. **`calcAvg()`** calls it; the same formula is in **`unifiedRating()`** (`tv/index.html`) and **`score()`** (`functions/og/[[path]].js`). `imdbV`/`rtV`/`mcV` no longer affect the score.<br>**Explanation:**<br>• Classic's modal: **`.mr-mix`** in `refreshModalRatings()`, always visible ("50% IMDb · 25% Rotten Tomatoes · 25% Metacritic", or "Only IMDb has rated this so far"). `.mr-mix-name` repeats "FindFilm score:" on phones, where `.mr-hero-lbl` is hidden.<br>• Classic's `#rtip`: each source's share (`.rtip-pct`), translated header.<br>• Cinematic's Quick View: **`loadScore()`** (new `data-slot="score"`, `.qv-score*`), `SCORES` cache, OMDb via `/api/omdb`, `external_ids` appended for TV. It replaces TMDB's ★ in the meta row; a title OMDb doesn't know keeps the ★. **Cinematic's grid cards still show TMDB's ★.**<br>• **First exposure:** `FFScore.introduce`, one tip per browser (`localStorage ff_score_intro_seen`; `assets/score.css`, `.ffsc-tip`). Classic: `_introduceScoreOnGrid()` (from `renderGrid` / `updateCardInGrid`, first `.rb.avg.unified` in view; not while a deep link is opening or the first-visit intro is up) and the modal's score. Cinematic: the Quick View score.<br>**Preview cards are `v2`:** `CARD_VERSION` (`functions/og`, `functions/index.js`), the share buttons' URL (`warmPreviewCard`, `shareItem`), `CARD_URL` / `CARD_KV` (`sync-worker.js`). `/og/v1/…` answers 301 to `v2`.<br>**Empty state: `assets/closest.js` (new, `FFClosest.find(query, signal)`)** POSTs `/api/vibe-search` as JSON, 15 s cap, never rejects; `null` for `match: 'none'`, no films, or a failure.<br>**Classic (`_recoverEmptyGrid()`, from `renderGrid` on an empty list):** a query waits `CLOSEST_PAUSE_MS` (900; title search runs as you type) then `FFClosest`; `_closestSeq` / `_closestAbort` cancel it on any new `loadMovies`. **`_showRecovered()`** fills `MOVIES`; **`#closestNote`** (`_setClosestNote`, `_renderClosestNote`, redrawn on a language change) says what's on screen. No query: **`_loosenFilters()`** tries rating −1 (not below 5), rating off, country off, genre off via `fetchPage(page, loose)`, then moves the controls. Floor: **`_showPopular()`** (TMDB trending, else `CACHE_MOVIES`). `_otherTabAction()` offers the other tab: from Movies only if TMDB has that title there, from TV always. **`#emptyState` is now only a failed request's Try Again** (`_showErrorState`). AI panel: `_showAiPopular()` before its error screen.<br>**Cinematic (`showClosest(v, q)`, from `runTitle`):** the same chain; a `[data-search-other]` button in `.results-sub`. A chip with nothing falls back to Trending (`showEmpty` is gone).<br>**TV:** the vibe index has films only, so TV goes to popular series with a "Search films instead" button.<br>**i18n, all 9 languages:** `score.name`, `score.tip`, `score.gotIt`, `score.onlyOne`, `closest.finding`, `closest.vibe`, `closest.popular`, `closest.ratingLower`, `closest.ratingOff`, `closest.countryOff`, `closest.genreOff`. Removed: `grid.noResults*`, `grid.noMatches`, `grid.emptyReset`, `search.noMatch*`, `score.weighted*`, `cin.nothingYet`, `cin.emptyHint`, `cin.noTitle*`. **Written in-session, no native-speaker pass.** |

**Why `match: 'none'` decides it (probed 12 queries on the local server):** keyboard mash (`asdfghjkl`, `lkjhg`) comes back `kind: rare`, `match: none`; real descriptions that no title matches come back `exact` or `close` with good films ("a lonely lighthouse keeper befriends a seal": *The Lighthouse*, *The Lighthouse of the Orcas*, *Song of the Sea*). The interim `results` event can't say `none`, so the fallback takes the JSON answer: 5–9 s uncached, instant from the 6-hour cache.

**Verified locally (`findfilm-full`, the Browser pane):**
- **Formula (Node):** Inception IMDb 8.8 / RT 86 / MC 74 = 8.4; two sources keep 2:1; one source is itself; none is null; `N/A` from OMDb is no rating.
- **Classic:** the lighthouse query gives 6 films with reasons; `asdfghjkl` gives 20 popular films; typing on cancels (0 vibe calls for abandoned text); "Ted Lasso" on Movies offers the TV tab; TV gives popular series and the button leads to closest films; rating 10 + Brazil removes the rating; 9.5 + France shows 8+ with paging; every API failing shows Try Again.
- **Cinematic:** the same queries and both tab buttons; Quick View shows Inception 8.4 with its chips; Game of Thrones (`external_ids`) shows "Only IMDb has rated this so far"; Godzilla Minus Zero (no OMDb data) keeps TMDB's ★.
- **Tip:** on the grid, in Classic's modal and in Quick View; 375px and desktop. Note lines in `uk`, `ar`, `de`, `zh`. The preview card reads 8.4; `/og/v1/` answers 301; bad paths 404. Local console: only the known `/api/cache/*` 404s.
- **Live:** `score.*`, `closest.js`, `i18n.js` match the commit on both pages; no "no results" string left; `/og/v2/` draws Inception at 8.4 and `/og/v1/` answers 301; this week's top 3 trending cards in 18–23 ms; Classic's lighthouse query gives closest films in about 5 s and `asdfghjkl` gives popular titles; Inception reads 8.4 with its mix line in Classic's modal and Cinematic's Quick View; no console errors. The owner tests the tip's timing on a real phone and reviews the translations.
- **Test note:** the Browser pane was hidden, which freezes CSS transitions and `requestAnimationFrame`, so sheets were checked with animations off. Real-device timing of the tip after a sheet opens is untested.

**Known limits:**
- **Cinematic's grid cards keep TMDB's ★ (the owner's decision, 2026-11-08):** scoring every card would cost too many OMDb calls and slow the page. A card and its Quick View can differ.
- The wizard and group picker keep their failure screens; those only appear if the request itself fails.

---

## Session (2026-11-06) — The Shorts Bot Downloads Trailers Again (Mac Only); the Website Doesn't

No change to the website or its Workers this session; the deployments are as in the 2026-11-05 block below.

**The owner changed the 2026-11-03 rule for the Shorts bot only.** In `findfilm-tiktok-bot` (`07885a8`, Worker `82ee6871`), each batch every 3 days is now 1 static Short (TMDB stills + Brian's ElevenLabs voice) plus 2 **dynamic** ones cut from the official YouTube trailer, with its own sound, like the old "The Mongoose". The IMDb Top 20 is dynamic only.
- The trailer is downloaded with `yt-dlp` on the owner's Mac (`tools/trailer.py`), never on Cloudflare, and never with account cookies.
- The owner accepted YouTube's Terms and the copyright risks (Content ID, strikes) for the current channels.
- **findfilm.ai keeps the no-download rule:** `FFBot.watch` and the trailer arcs still use YouTube embeds and TMDB facts only. Details are in the bot repo's HANDOFF.

---

## 2026-11-05 — Link Previews for Shared Titles: Wide Cards, Drawn Ahead Nightly

All commits on `main`, live on https://findfilm.ai:
- Pages production **`731b71fb`** from `cd99a9f` (`/build.json` = `20261105T152915Z-cd99a9f`).
- Before it: `a9e5e5ad` from `6adaf02`, and `2f0f1383` from `d7edaa8`.
- Every `./deploy.sh` run: 18/18 sensitive paths unpublished, custom domains clean.
- **`ratingkino-sync`** version **`d1b86707`** from `0ed8ab2` (`npx wrangler deploy --config sync-worker.toml --env=""`; 7 crons).
- Before each deploy, `wrangler pages deployment list` showed no other session deploying.

| Commit | Feature |
|--------|---------|
| `d7edaa8` | **`functions/index.js`** (new): a Pages Function for **`/` only**, so `/api/*` and every static asset are untouched.<br>**What it does:** a deep link, **`/?movie=<id>`** or **`/?TVShows=<id>`**, gets its preview tags rewritten in the static `index.html` with **`HTMLRewriter`** before it's returned. Telegram, Facebook, iMessage, X, Slack and WhatsApp read these tags without running JavaScript; every shared title used to preview as the site with the mascot card. Any other request to `/` → `context.next()`.<br>• **`deepLink(url)`** mirrors `parseMediaDeepLink()`: the first recognised key, matched case-insensitively, with a positive safe-integer id. GET only; HEAD passes through.<br>• **`titleCard(env, type, id)`**: KV **`og:v1:<movie\|tv>:<id>`** in `MOVIES_CACHE` (7 days, `OG_TTL_SEC`) → else TMDB `/{type}/{id}?language=en-US`. It stores `{name, year, overview, poster}` and returns `null` for an unknown id or `adult: true`.<br>• **`OG_WAIT_MS` = 1500:** a slower lookup serves the default tags, and its KV write still lands via `waitUntil` for the next crawler.<br>• **`previewTags(card, link)`**:<br>  - `og:type` = `video.movie` / `video.tv_show`.<br>  - `og:url` = `https://findfilm.ai/?movie=<id>` / `?TVShows=<id>`, the canonical spelling. Facebook re-scrapes `og:url`, so it must be the title's own.<br>  - `og:title` + `twitter:title` = "Name (Year)".<br>  - `meta description` + `og:description` + `twitter:description` = the plot, through **`clip()`**: ≤ 200 characters (`DESC_MAX`), cut at a word, plus "…".<br>  - `og:image` + `twitter:image` = **`https://image.tmdb.org/t/p/w780<poster_path>`**. `og:image:width/height` = **780×1170**, because TMDB posters are 2:3 (checked: 160–200 KB each). `og:image:type` comes from the file extension; the alt texts read "Poster for Name (Year)".<br>  - No plot → the site's description stays. No poster → the mascot card stays, with its own size and alt.<br>• **Left alone:**<br>  - `<title>`: no page script resets it, so a visitor's tab would keep the film's name after closing it.<br>  - `<link rel="canonical">` stays `/`.<br>  - `twitter:card` stays `summary_large_image`.<br>• **Caching:** conditional headers are dropped before `context.next()`, and the rewrite carries no `ETag`/`Last-Modified`, so a 304 can't skip the rewrite.<br>• **No user-agent sniffing:** every visitor gets the same HTML, and the movie still opens as before (checked in Classic). |
| `6adaf02` | **Wide preview cards, `functions/og/[[path]].js` (new):** `GET /og/v1/<movie\|tv>/<id>.jpg` → a 1200×630 JPEG. `functions/index.js`'s **`previewTags()`** now points `og:image` / `twitter:image` here (`CARD_VERSION` `v1` in both files), with alt "Name (Year): poster and FindFilm score". The static tags (`image/jpeg`, 1200×630) already match, and the `w780` poster tags are gone.<br>**The card:**<br>• The TMDB backdrop (`w1280`) under two `INK` (`#0d0020`) gradients. Without a backdrop: a violet radial gradient, unveiled.<br>• The poster (`w500`, 334×501, radius 18, shadow).<br>• "FindFilm**.ai**" (Montserrat 900).<br>• The title in Montserrat 900: 72 / 60 / 50 px by length, `lineClamp: 3`. A title outside **`DRAWABLE`** (Latin, Latin-ext, Cyrillic, punctuation) is left off.<br>• **`facts()`**: year (TV: `2011–2019` or `2022–`) · 2 genres · runtime or seasons.<br>• **`scoreRow()`**: star + **`score()`**, which is `calcAvg()`'s formula (IMDb weighted by `imdbVotes`, RT/10 and MC/10 at 1000), plus IMDb / RT / MC chips. Without OMDb: TMDB's user score if `vote_count` ≥ 20.<br>• No score: **`upcoming()`** ("In cinemas 16 Dec 2026" / "Premieres …") or "Ratings · Trailer · Where to watch".<br>**Pipeline (`drawCard()`):** TMDB (`append_to_response=external_ids`) → OMDb (2.5 s cap), the two images as data URIs (`imageData()`), **`engines()`** and **`fonts()`** in parallel → **satori** (element tree built with **`h()`**, divs default to `display: flex`) → **resvg** (pixels; `free()`d) → **mozjpeg** (`@jsquash/jpeg`, q82). Cards are 47–91 KB.<br>• **satori is pinned to 0.15.2**, with `satori/wasm` + `yoga-wasm-web` 0.3.3. From 0.16 on, satori shapes text with HarfBuzz; in 0.63 it also uses an Emscripten layout build. Their glue compiles WebAssembly at runtime ("Wasm code generation disallowed by embedder") and reads `self.location`, so Workers can't run it. Every `.wasm` is imported, so wrangler bundles it ahead of time.<br>• **Fonts:** **`assets/og/`** holds Montserrat 700/900 and Inter 500/600 (static TTFs from Google Fonts) plus **`OFL.txt`**. They're read through `env.ASSETS` and kept per isolate.<br>**Caching:**<br>• `caches.default`, then KV **`ogimg:v1:<type>:<id>`** (7 days), then a draw. Responses carry `Cache-Control: public, max-age=86400`.<br>• An unknown id, an adult title or any error → **302 to `/assets/og-image.jpg`**, never cached. A bad path → 404.<br>• To redraw every card, bump `v1` in both files.<br>**npm, new to the repo:** **`package.json`** (exact versions: `satori`, `yoga-wasm-web`, `@resvg/resvg-wasm`, `@jsquash/jpeg`) + `package-lock.json`. `node_modules/` is gitignored, and **`deploy.sh` runs `npm ci`** when `node_modules/.package-lock.json` is missing or older than the lockfile (so `--stage-only` and the local server get them too). The site itself still has no build step. |
| `cd99a9f` | **Share buttons warm the card.** A first draw takes about 3.2–3.7 s on production (locally 1.4–2 s); a KV hit takes about 20 ms. So:<br>• Classic's **`warmPreviewCard(type, id)`** (next to `mediaShareUrl`), called by `shareMovie()` (native sheet) and `openShare()` (the share panel, so it covers copy, native and social buttons).<br>• Cinematic's **`shareItem()`**.<br>Both `fetch('/og/v1/…', { priority: 'low' })`, so the card is in KV before the app the link is pasted into unfurls it.<br>**`sw.js`**: `/og/*` is network-only, so the service worker doesn't keep the cards. |
| `0ed8ab2` | **Cards drawn ahead nightly: `syncPreviewCards(env)`** (`sync-worker.js`, new section "Preview cards").<br>• A **7th cron, `40 0 * * *`**, and **`GET /sync-now?phase=cards`**, which waits and answers with its stats.<br>• It lists **`RX_LISTS`**' titles: Cinematic's Trending + Top Rated, movies and series, about 78. That listing is now **`listedTitles(env)`**, shared with `syncTrailerArcs`.<br>• It reads which cards exist with **one KV `list` of the `ogimg:v1:` prefix**, keys only. A `get` per title would read each ~70 KB JPEG.<br>• It requests each missing **`https://findfilm.ai/og/v1/<type>/<id>.jpg`**, **`CARD_POOL`** (3) at a time, with `redirect: 'manual'`: a 302 (no card) counts as failed.<br>• Stats go to **`last-sync.cards`** `{listed, had, drawn, failed}`.<br>• A card expires after its week in KV and is drawn again the next night, so the listed titles' scores are at most a week old.<br>• Constants **`CARD_URL`**, **`CARD_KV`**: bump them with `CARD_VERSION` in `functions/og/`. |

**Verified:**
- **Locally** (`findfilm-full`, `wrangler pages dev`):
  - Movie *I Play Rocky* (1286656, the owner's example) and TV *Game of Thrones* (1399) get their tags.
  - `?tvshows=1399&layout=classic` works too.
  - *Fast & Furious* (13804): the `&` and the quotes in the plot are escaped correctly.
  - `999999999` and `abc` keep the defaults.
  - HEAD passes through.
  - A request carrying the page's `If-None-Match` still gets the rewrite.
  - KV: 336 ms on a miss, 11 ms on a hit.
  - Apart from the rewritten tags, the page is identical.
- **Live:** the same cases on findfilm.ai, plus ratingkino.com. The plain `/` is unchanged. Lookups take about 0.4–0.7 s on a miss and about 55 ms once the KV entry has propagated.
- **Cards, locally:**
  - *I Play Rocky* (RT only → 8.4), *Game of Thrones* (IMDb 9.2), *Inception* (IMDb / RT / MC → 8.8).
  - *Dr. Strangelove* is clamped to 3 lines at 50 px.
  - *Avengers: Doomsday* shows "In cinemas 16 Dec 2026".
  - In Node: a Cyrillic title with no images (brand gradient), and a Japanese title (left off).
  - `999999999` → 302; `person/5` and `v0` → 404.
- **Cards, live:** the same titles plus *The Matrix*, *The Dark Knight*, *Stranger Things*, *Pulp Fiction*, *Forrest Gump* and *Interstellar*.
  - Each is 1200×630, progressive JPEG.
  - First draw 3.2–4.8 s (the first ones right after the deploy were slowest); then about 20 ms.
  - ratingkino.com serves them too.
- **Share warm-up, locally:**
  - Classic's share panel on *The Matrix* fetched `/og/v1/movie/603.jpg` (200, 2.1 s, drawn).
  - Cinematic's Share on *Game of Thrones* fetched `/og/v1/tv/1399.jpg` (200, 28 ms, cached), with `navigator.share` stubbed.
- **Share warm-up, live:** both pages and `sw.js` carry the change.
- **Nightly pre-draw, live:**
  - The first `/sync-now?phase=cards` run gave `{listed: 78, had: 4, drawn: 73, failed: 1}` in 2 min 9 s.
  - The second gave `{had: 77, drawn: 1, failed: 0}`: the failure was transient.
  - Afterwards, this week's top 3 trending movies and series served their cards in 19–32 ms.
  - `/api/cache/status` shows `cards`.

**Known limits / ideas:**
- **A first draw takes about 3–5 s on production.** A link copied from the address bar, rather than shared with a Share button, waits for that on its first unfurl. Some apps may give up and show no image that first time.
- **Only the listed titles are drawn ahead** (Trending + Top Rated, 00:40 UTC). Any other title is drawn when it's first shared, or when a Share button warms it.
- **Card text is English** (TMDB `en-US`); non-Latin/Cyrillic titles are left off the card, though `og:title` still names them.
- **Previews are English** (`language=en-US`): shared links carry no language.
- **Platforms cache previews.** A link shared before this deploy keeps its old preview until the platform re-scrapes it (Facebook's Sharing Debugger, Telegram's @WebpageBot).
- **Only `/` is covered.** `/cinematic/?movie=` is only ever a passing redirect: Cinematic clears the query, and its Share button links `/?movie=`.

---

## Session (2026-11-04) — Vibe Search Takes In New Releases Nightly; Parasite Found Again; FF Bot Agrees With the Results

All commits on `main`, live on https://findfilm.ai: Pages production **`00824729`** from `bc80a46` (before it `3fa7fda6` from `a2c496b` and `645db8f7` from `ad2b429`; `./deploy.sh`: 18/18 sensitive paths unpublished), and **`ratingkino-sync`** version **`633f6016`** (deployed with **`npx wrangler deploy --config sync-worker.toml --env=""`**; 6 crons).

**Why:** the vibe-search index (Vectorize `findfilm-films`) held only the 50K most-voted films (31+ votes), so the new releases the Shorts promote could never be found. This morning none of today's Shorts pool was in it, and live vibe search found 0 of 6 test queries for this week's films.

| Commit | Feature |
|--------|---------|
| `ad2b429` | **Nightly ingest: `syncVibeIndex(env, {dry, maxTag})`** (`sync-worker.js`, new section "Vibe index"). It's a 6th cron, **`30 0 * * *`**, and also runs on **`GET /sync-now?phase=vibe`**, which waits and answers with its stats. **`&dry=1`** only reports what a run would do (`toAdd`, `toReembed`, `toRefresh`, the first 60 to add); **`&max=N`** tags at most N films.<br>**Lists, `vibeLists(today)`, in priority order:**<br>• `shorts`: `/discover/movie`, released in the last 3 days, `popularity.desc`, 2 pages. This is the Shorts bot's own pool (`fetchRecentContent` in `findfilm-tiktok-bot`).<br>• `trending`: `/trending/movie/week`.<br>• `recent`: released in the last **`VIBE_RECENT_DAYS`** (120), the 15 most popular pages (300 films).<br>• A film needs an overview, a poster and `release_date ≤ today`. About 322 films a night.<br>**Per film, after `VECTORIZE.getByIds` in chunks of `VIBE_GET_BATCH` (20):**<br>• Missing, or there with no `vt` tags: TMDB details (`detailsRow`), vibe tags (`tagFilms`, the 70B, 10 a call, `VIBE_TAG_CONC` 4, a second pass for misses), embedded and upserted. At most **`VIBE_MAX_TAG`** (200) a run; the rest go in `left`. A film the 70B misses goes in untagged and is retagged on a later night.<br>• Title, overview, genres or year changed (`VIBE_TEXT_KEYS`): details again, re-embedded, tags kept.<br>• Votes, rating, images, date or language changed (`VIBE_META_KEYS`): new metadata on the **same vector values**, no AI.<br>• Stats go to `last-sync.vibe` `{listed, lists, inIndex, added, retagged, reembedded, refreshed, untagged, failed, left, ms}`.<br>• TMDB's `/movie/changes` (the first plan) lists about 7,300 edits a day with no votes, so it wasn't used.<br>**`tools/vibe/film-doc.mjs` (new, shared):** `docText`, `metadata`, `detailsRow`, `tagFilms`/`tagInput`, `TAG_SYSTEM`/`TAG_SCHEMA`, `embed`, `vectorId`, `GENRE_NAME`, `parseJSON` (both answer shapes). `ingest.mjs`, the dev `worker.js` and `sync-worker.js` all import it. It gives byte-identical text and metadata on all 50,000 cached films, with and without `genreNames`.<br>**`sync-worker.toml`:** `[[vectorize]] VECTORIZE → findfilm-films`, the 6th cron, and a dev-only **`[env.preview]`** (preview KV, AI, `findfilm-films-preview`, all `remote`): `npx wrangler dev --config sync-worker.toml --env preview --test-scheduled --port 8793` (`.claude/launch.json` `sync-worker-preview`, not committed).<br>**`/api/vibe-search`:**<br>• **A typed title** (the 8B's `route: "title"`) is looked up with `_tmdbFindMovie`. A film of exactly that title (`_vibeTitleKey`, a trailing year allowed) gets **`e.named`**: +0.6, never echo-penalised, graded fit 3.<br>• **The recent-releases lane:** `query` and `english` searched again with `year ≥ year − 1` (`freshFrom`). It counts only when `kind === 'described'` or `newest`. On mood queries it put 2025–26 films in 8 of 84 top-6 slots, *Hamnet* for "a beautiful animated film" among them.<br>• **`newest`:** a new field in `_VIBE_PICK_SCHEMA` (the 70B: "the new Godzilla movie" → true; "New York" → false), or `yearMin ≥ year − 2`. It adds `0.35·recency(m)` (1 up to 120 days old, 0 at two years) and +0.25 for **`newHit`**: a recent film whose title has a query word not in `NEW_STOP`. A guess older than two years then loses its bonus, since the 70B named *Godzilla vs. Kong*.<br>• **`_VIBE_SURE_VOTES` (31):** a rating counts in proportion to its votes below 31, so the bulk catalog scores as before.<br>• The pick prompt asks for **English TMDB titles** in any request language. The 70B had started writing "تايتنك (1997)", so the Arabic *Titanic* query missed **on production too**.<br>• **`_vibeJSON`** reads `choices[0].message.content` too.<br>• Cache key **`vbs:v4:`**. Debug: `parsed.newest`, `scored[].named`. |
| `a2c496b` | **Parasite again: the 70B names films before it judges the kind.** `d8203ed`'s split (2026-10-31) gave **`_VIBE_PICK_SCHEMA`** `kind` first. For "a poor family takes over a rich family's house by posing as tutors and a driver" the 70B then settled on `rare` before recalling anything and had to answer `guesses: []`, 3 of 3 times. In plain chat it names Parasite at once, and before the split the one 70B call wrote `guesses` before `kind`.<br>• Now **`guesses, likeTitles, kind, newest`**: 48/48 known answers as the first guess (16 queries × 3); the absurd premises still `rare` 6/6; `kind` 30/34 and latency as before.<br>• The **`newest`** line now names places and holidays ("New Year's Eve", "New Orleans"): "a cozy new year's eve romance" had been flagged newest 2/2; now 12/12 right.<br>• Cache **`vbs:v5:`**.<br>Measured with a throwaway Worker in the scratchpad that runs the prompt and schema extracted from the file. |
| `bc80a46` | **FF Bot agrees with the results; the 70B's picks get 8s.** Measured on 120 production searches (40 queries × 3, `?debug=1`) and A/B'd on their exact reply inputs.<br>• **`VIBE_PICK_WAIT_MS`** 8000 (was 5000). The pick took p50 1.7s, p95 4.0s, p99 4.9s, max 5.1s: 1 search in 120 lost its picks, not "1 in 10" (that came from the probe on the Mac).<br>• **`found`** (in `_vibeRun`, after the blend): `lead.named`; or **`firstPick`** (`kind === 'described'`, the lead is `firstGuessId`, the 70B's first pick; not when `read.route === 'title'`, since it "corrected" Minus Zero to Minus One; not an old pick for `newest`, since it named the 2003 *Cat in the Hat*); or `newHit` for a described newest; or **`rrSure`** (lead `rr ≥ VIBE_RR_SURE` 0.8, every other top-10 `< VIBE_RR_ALONE` 0.5, kind not `plenty`). Never a title the user excluded (`excludedTitle`). Then: the interim message is "I think I found it!", interim and final `match` are `exact`, `replyInput` gets **`Found: candidate 1 is the film they describe.`** (replacing the `rare` Note, which had FF Bot apologise over *Becky* at #1), and the lead is fit 3. On the 120 searches: 57 right, 0 on moods, 1 wrong (the 70B sure of *The Bourne Identity* for the *Model Citizen* plot).<br>• **The guard:** under an exact `match`, if the 8B's own match is below `exact` and its line matches **`_VIBE_MESSAGE_DOUBT`**, the line becomes "I think I found it: X!" (found) or "I'd start with X!". It runs only when the 8B's own match is below `exact`, because the pattern also catches praise ("Nothing says cozy quite like…"); all 78 real hedges came with `close`/`none`. Example: "none exactly fit your 100-minute limit, sorry!" over films the filter kept under 100.<br>• **`_vibeReplyJSON`** salvages a reply cut off at `max_tokens` (the 8B sometimes runs on into whitespace). It closes the JSON after the last complete film and sets `cut: true`; ungraded films then count as fit 2, and the answer is cached for 5 min.<br>• **`_VIBE_NEGATION`:** the 8B's `avoidGenres` count only if the request negates and they're fewer than 10. For "a beautiful animated film that will make adults cry" it listed 12–18 of the 19 genres, Animation included, and the empty pool fell back to `/api/ai-search` silently (now logged: "nothing passed the limits").<br>• **`_VIBE_REPLY_SCHEMA`** keeps `match, message` first, with the measured reason in its comment. Films first (tried, 320 replies on identical inputs) hedged more on moods (15% vs 5%) and ran past `max_tokens` 2.5% of the time (0 of 440 the old way). The new prompt sentence about the Found line is in the fit rule and the message rule.<br>**Blind judges** (3 agents, 119 paired lines, majority of 3): contradictions 6 → 1, overclaims 16 → 13, quality 3.29 → 3.52, preferred 113 to 78 (166 ties). **Production after:** hedging with the answer at #1 0/22 (before 4/61), no fallbacks, pickOk 40/40, cards p90 4.0s. **An adversarial review** found 1 bug (praise caught by the pattern), 2 risks (cut replies counted complete; found overriding an exclusion) and 3 nits; all fixed except the last nit. That one is accepted: the 8s wait leaves ~11s, not ~14s, for the rare empty-pool fallback to `/api/ai-search` before the panel's 20s. |

**Production backfill:** dry run `{listed:322, inIndex:127, toAdd:195, toReembed:5, toRefresh:112}`, then the run gave `{added:195, reembedded:5, refreshed:112, untagged:0, failed:0, left:0, ms:114575}`. The index went from 49,851 to **50,046 vectors** within about 1 minute. The preview index (`--env preview`, `&max=30`) went from 2,000 to 2,030 first; a second dry run then had `toRefresh: 0`.

**Verified on production** (`/api/vibe-search?debug=1`; morning → now):

| Query | Before | After |
|---|---|---|
| "Godzilla Minus Zero" (the title) | — | **#1** |
| "the new godzilla movie" | — | **#1** (also in Classic's AI panel; FF Bot: "I'd start with Godzilla Minus Zero, it's the new Godzilla movie…") |
| "ex special forces guy fights a foreign corporation trying to take his hometown" (*Ghost Soldier*) | — | **#1** (#5 in one local run) |
| "the new cat in the hat movie" | — (2003 film) | **#1** |
| "becky goes undercover for the CIA in poland to stop a nazi family" | — | **#1** |
| "ex-cop with amnesia working on a remote farm, someone is watching him" (*Model Citizen*) | — | — (see limits) |

**Benchmark** (`tools/vibe/bench.mjs`, locally against `wrangler pages dev`, 3 runs):
- **Known answers:** 15/16 and 13/16 at #1. The 13/16 run had two 70B pick timeouts (`pickOk: false`); a re-check gave 13/13 ok on both production and local. The 70B's pick takes a median 1.2s locally and 0.9s on production.
- **Mood queries** (14): recent films in the top 6s went from 0 (prod) to 4 of 84, all for "a recent space survival movie", which asks for them.

**Known limits:**
- **A loose description of a brand-new film can still miss.** *Model Citizen* ranks #1 for a close paraphrase but outside the top 50 of 50K for "remote farm / someone is watching him". The 70B confidently names classics (*Shutter Island*, *Memento*) and can't know a 2026 film.
- **Parasite (`plot-9`) missed on production, before and after `ad2b429`.** It was our schema order, not the model; fixed in `a2c496b`. The benchmark is 16/16 at #1 locally, and Parasite is #1 on production 3/3.
- **The 70B can't call a 2026 plot "described":** *Becky* comes back `rare` and *Ghost Soldier* `plenty`, so the recent-releases lane seldom counts for brand-new films. The main lanes found both anyway.
- **The 70B pick misses its 5s deadline in roughly 1 search in 10** (p90 ~5.1s in the probe). That answer goes without its picks and is cached for 5 minutes (`pickOk` false), not 6 hours. The first streamed Parasite search after the deploy was one of these.
- **Shorts that run after 00:30 UTC on a film TMDB added that day** wait for the next night. The `recent` list (300 by popularity) covers nearly all of the bot's top 20 anyway.
- **Films that leave the window** keep the votes they had when they left. A full `ingest.mjs` run now and then refreshes everything.
- `/sync-now?phase=vibe` is public, like the other phases. Without new films it only reads TMDB and Vectorize and writes metadata.

---

## 2026-11-03 (evening) — The Shorts Bot Renders From TMDB Stills; `rxFor()` Reads Both AI Answer Shapes

On `main`. **`ratingkino-sync`** version **`31a2edc6`** (deployed with `npx wrangler deploy --config sync-worker.toml`; all 5 crons kept). Pages unchanged (`283c3518`). This session ran in the shared checkout as the "Wrangler Tik-Tok" session.

| Commit | Feature |
|--------|---------|
| `65449f9` | **`rxFor()` (`sync-worker.js`)** reads `out.response ?? out.choices[0].message.content`. Workers AI sometimes answers the 70B in OpenAI's chat shape, and `rxFor()` then found no `beats` and counted the title as failed (it would only have been retried the next night). Found while the Shorts bot's script writer hit the same shape on the same model. |

**The Shorts bot (`findfilm-tiktok-bot`) renders again, from TMDB stills only.** The details are in that repo's HANDOFF. Its FF Bot reacts with the same reaction names and `RX` as `FFBot.watch`, per line of an AI-written voiceover, using the same 9-pose strip (with the website's `raw/ff-bot-reactions.png` poses).
- Workers AI writes the script (70B) and speaks it (Deepgram Aura-2 `thalia`).
- The images are Ken Burns scenes over textless TMDB backdrops.
- The cron batch runs every 3 days at 12:00 local; next run 2026-11-04.
- **TV links fixed:** the bot's captions linked TV shows as `?movie=<id>`. `buildFindfilmLink(id, type)` now uses `?TVShows=<id>`, the site's deep link for series.

---

## 2026-11-03 — FF Bot's Trailer Arc Per Film (Step 3, option b); the Shorts Bot Stops Downloading

All commits on `main`, live on https://findfilm.ai: Pages production **`283c3518`** from `561ba23` (`/build.json` = `20261103T095501Z-561ba23`), and **`ratingkino-sync`** version **`0c9f3995`**. This session ran in the shared checkout as the "Wrangler Tik-Tok" session, at the owner's request.

**The owner's decisions:**
- **Step 3 is option (b):** an arc per film, written by the 70B from TMDB's facts. Option (c), viewers' own reactions, may be layered on later.
- **The no-download rule covers the TikTok/Shorts bot too.** It is halted; see `findfilm-tiktok-bot` `9d9ff3f`, Worker `987bb2a0`.
  - `POST /` answers 503 without starting a container.
  - The image has no `yt-dlp`, and the FastSaverAPI fallback is gone.
  - The batch scripts exit at once.
  - The plan is for it to render from TMDB stills (Ken Burns, an AI voiceover, dynamic text). Done the same evening (see above).

| Commit | Feature |
|--------|---------|
| `561ba23` | **The nightly writer (`sync-worker.js`, new section "Trailer arcs")**<br>• **`syncTrailerArcs(env)`** is a 5th cron, **`20 0 * * *`**, and also runs on **`GET /sync-now?phase=rx`**. That manual run waits for the job and answers with its stats, because a fetch's `waitUntil` is cut 30s after the response.<br>• **`RX_LISTS`**: Cinematic's Trending and Top Rated, movies and series, page 1 each (the same queries as `TYPES`/`CHIPS` in `cinematic/index.html`), about 78 titles.<br>• Titles without **KV `rx:v1:<type>:<id>`** get one. **`rxFor()`** fetches TMDB `/{type}/{id}?append_to_response=keywords`, builds the fact sheet with **`rxFacts()`** (genres, tagline, 15 keywords, overview; a short cousin of `_fitFacts`), then calls **`RX_MODEL`** (Llama 3.3 70B fp8-fast) in JSON mode (**`RX_SCHEMA`**: `beats: [{at, moment, rx}]`, `rx` an enum of `RX_NAMES`, temperature 0.6).<br>• **`rxPrompt(type)`** asks the model to picture this title's trailer and name each moment (3–8 words) before reacting. Without moments, every arc came out on one template: curious, tense, wow, hyped at the same shares, *Law & Order* included.<br>• **`rxArc(beats)`** keeps known reactions, sorted, from `[0,'watch','logos']`. It merges repeats, drops beats closer than **`RX_GAP`** (0.05), turns percentages into shares, and needs ≥5 beats and ≥2 kinds of reaction.<br>• Stored as `{arc: [[share, rx, moment]], at}` for **30 days** (`RX_TTL_SEC`). At most **`RX_MAX_RUN`** (40) new arcs per run, 3 at a time (`BATCH_SIZE`). Stats go to `last-sync.rx` `{listed, had, made, failed, left}`.<br>• `sync-worker.toml`: the 5th cron plus **`[ai] binding = "AI"`**.<br>**API:** **`GET /api/rx/<movie\|tv>/<id>`** → **`handleRx()`** reads KV only and answers `{arc: [[share, rx]]}` (the moments are dropped), or `{arc: null}` when there's none. Both are 200s, because a 404 per trailer would be a console error. `Cache-Control` is a day for an arc, an hour for a miss.<br>**Client (`assets/social.js`):**<br>• **`FFBot.watch(iframe, {genres, seed, film})`**: `film` is `'movie:<id>'` or `'tv:<id>'`.<br>• **`filmArc(w, film)`** fetches `/api/rx/…` and replaces `w.arc` whenever the answer comes, even mid-trailer. It checks each beat is `[number, a key of RX]`.<br>• **`data-arc="genre"\|"film"`** on `.trb-bot` says which arc it's on. Without an arc, `arcFor()` stays.<br>**Callers:**<br>• Cinematic `actionsHTML()` puts **`data-film="${it.type}:${it.id}"`** on the Play Trailer button, and `toggleTrailer()` passes it.<br>• Classic `toggleTrailer()` passes `` `${mediaTypeOf(m)}:${m.id}` ``.<br>• Keyed by **title, not YouTube key**, so a dubbed or alternate trailer gets the arc too. The same film had a different trailer key locally (Ukrainian) and live.<br>`social.js?v=dd864af6` in both pages. |

**Production backfill:** two `/sync-now?phase=rx` runs gave `{listed:78, made:40, left:38}` and then `{had:40, made:38, failed:0, left:0}`. Each run of 40 takes about 2 minutes 20 seconds.

**Verified:**
- **Locally** (`sync-worker` on :8792, launch config added to `.claude/launch.json` but not committed; `findfilm-full` on :8283, sharing the local KV):
  - The cron fired via `/cdn-cgi/local/scheduled?cron=20+0+*+*+*`.
  - All 80 local arcs: 64 with 8 beats, 15 with 7, one with 5.
  - Reactions used: tense 149, curious 103, wow 103, hyped 88, teary 35, shocked 33, laughing 25.
  - Examples: *South Park* laughs 3×, *Lupin* turns teary at "Assane's father backstory", *American Horror Story* is shocked 2×.
  - Cinematic and Classic *Verity*: `data-arc="film"`, and the reactions follow the film arc. *The Matrix* (no arc): `{arc:null}` 200, `data-arc="genre"`.
- **Live** (findfilm.ai, Cinematic, *Verity*, 1440×900):
  - The Play button has `data-film="movie:1283515"`, and the bot has `data-arc="film"`.
  - 12% curious/think, 25% tense, 40% wow/idea, 60% curious, 80% tense, **90% shocked** (new sprite), 97% tense: the live arc `0.08 curious · 0.18 tense · 0.32 wow · 0.5 curious · 0.7 tense · 0.88 shocked · 0.95 tense`.
  - `/api/rx/movie/603` → `{"arc":null}`.

**Known limits:**
- An arc follows the film's story and tone, **not the trailer's cuts**: neither source of timing exists (see Pending).
- The shares cluster on the model's favourite numbers (only 34 distinct values in 542 beats). Nobody sees them side by side.
- Titles outside Trending and Top Rated keep the genre arc, by the owner's rule.
- `/sync-now` is public, like the other phases. `phase=rx` is bounded: it only fills missing arcs, at most 40.

---

## Session (2026-11-01c) — FF Bot's New Reaction Poses (Trailer Reactions, Step 2)

Committed on `main` (`8e62b9e`), **live on https://findfilm.ai since 2026-11-02**. Both sessions ran `./deploy.sh` from `731ffb9` within the same minute at the owner's request: the "Wrangler Tik-Tok" session's **`92baa7e5`** and the FindFilm.ai session's **`d24462fd`**, which landed last and is the current production. Same commit, same files. `/build.json` = `20261102T072216Z-731ffb9`. **Before deploying, check whether another session is already doing it** (`npx wrangler pages deployment list --project-name ratingkino`): both stage into the same `dist/`. This session ran in the shared checkout while the FindFilm.ai session was idle. No backend change. Only the owner's own `.claude/launch.json` and `spotify-worker/` are uncommitted, as always.

The owner's decisions:
- **Use their new 2×2 sheet** for the trailer bot: shocked, laughing, teary, hyped.
- **`tense` wears the thinking pose** for now; there's no art for it.
- **One set of reaction names** for the website and the TikTok/Shorts bot: `shocked`, `laughing`, `teary`, `hyped`, `tense`. The calm ones stay: `watch`, `curious`, `wow`.

| Commit | Feature |
|--------|---------|
| `8e62b9e` | **Reaction names** (`assets/social.js`): `hype`→**`hyped`**, `laugh`→**`laughing`**, `shock`→**`shocked`**, `sad`→**`teary`** in `RX`, `ARCS`, `SIGNATURE`, the end cheer in `reactionOf()`, and the `.trb-bot[data-rx]` styles. The keyframes keep their names. `findfilm-tiktok-bot`'s `bot-moods.py` uses the same names, `RX` and genre→kind map.<br>**`RX`** = `{watch: idle, curious: think, tense: think, wow: idea, hyped: hyped, laughing: laughing, shocked: shocked, teary: teary}`.<br>**A second sprite, `assets/ff-bot-reactions.webp`** (59 KB, 4 × 256×320, the same layout as the moods sprite: **shocked · laughing · teary · hyped**, `?v=5d7e7399`):<br>• **`REACTIONS`** lists its poses. **`watch()`** mounts 4 more layers, **`<i class="ffb-m ffb-r" data-m="…">`**, after `mount()`'s 4, and calls **`warmRx()`**.<br>• `warmRx()` is like `warm()`: `rxSprite` 0/1/2/3, `rxWaiting`, `RX_SPRITE`. It adds **`html.ffr-on`** when the sprite loads.<br>• **`poseOf(rx)`** maps a reaction to a pose. A reaction pose falls back to **`STAND_IN`** (shocked/teary → confused, laughing/hyped → success, i.e. step 1's poses) until the sprite is in, or for good if it fails. Any pose needs its sprite, else idle, so a layer is never blank.<br>• The sprite is separate so that **`ff-bot-moods.webp` didn't change** (rebuilt byte-identical, `?v=1b892b12`). The hero (`.ffh-bot`, idea frame) and peek (`.ffp-bot`, success frame) mascots keep their positions, and visitors who never play a trailer never download the 59 KB.<br>**CSS (`assets/social.css`):**<br>• The moods `url()` line is now `html.ffb-on .ffb-m:not(.ffb-r), …`. A new line, **`html.ffr-on .ffb-r { background-image: url(ff-bot-reactions.webp?v=…) }`**.<br>• **`.ffb-r[data-m]`** positions 0 / 33.33 / 66.67 / 100%.<br>• `.trb-bot[data-mood="<pose>"] > [data-m="<pose>"] { opacity: 1 }` for the 4 (`.ffb[data-mood]:not([data-mood="idle"]) > .ffb-idle` already hides the standing pose).<br>**`tools/mascot/`:**<br>• **`checker_matte.py`** (new; also used by `findfilm-tiktok-bot/tools/build-moods.py`). The sheet's transparency is a painted checkerboard and the robot is as white as its white cells (≈249), so `matte.py` cut holes into the helmets. This matte decides per **checker cell**:<br>  1. The background floods from the border through fully matching cells that share a side, never a corner.<br>  2. An enclosed full cell is a gap if its noise is within the reached background's p95.<br>  3. Per pixel only in the cells the outline crosses.<br>  4. Bigger gaps must show both shades.<br>  5. The outline is smoothed (σ 1.5), edges are bled.<br>• **`cut.sh`** now builds **both** sprites (`cut.sh [moods-sheet] [reactions-sheet]`, defaults `raw/ff-bot-emotions.jpg`, **`raw/ff-bot-reactions.png`**) and bumps both `?v=` (its sed: one `s` per sprite, each `url()` on its own line).<br>• **`slice.py <sheet> <strip> [TL,TR,BL,BR]`** takes pose names in reading order for other sheets; with no names the default order is unchanged.<br>**Pages:** `social.css?v=9d447772`, `social.js?v=12d54ad4` in both. |

**Verified locally** (`findfilm-full`):
- **All 9 poses** in real `.trb-bot` markup on the page's CSS: right sprite per layer, same size, same baseline.
- **Cinematic, *The Dog Stars* (28, 53, 878 → action, with tension's `tense` on the middle beat):**
  - Play → `ff-bot-reactions.webp` fetched, `html.ffr-on`, 8 layers.
  - Seeked with the player's own `seekTo` postMessage. At 55%: `tense`/think (`trb-lean`). At 76.5%: `hyped`, shown from `ff-bot-reactions.webp` with `trb-jump`, cross-fading from think.
- **Classic, *The Shawshank Redemption*:** the trailer mounts the bot with the 4 new layers, `ffr-on`.
- **Console:** only the local `/api/cache/*` 404s (no local data).

**Verified live** (findfilm.ai, 2026-11-02):
- Both pages and ratingkino.com serve `social.css?v=9d447772` / `social.js?v=12d54ad4`; `ff-bot-reactions.webp?v=5d7e7399` returns 200, 59 080 B.
- **Cinematic, *Verity* (9648, 53 → tension):** Play → the sprite is fetched, `html.ffr-on`, 8 layers. Seeking every 5s: watch → curious/think → tense/think → wow/idea → tense → **`shocked` at ~105–110s from the new sprite** → tense → wow → **`hyped` (new sprite) at the end**. Checked at a 1440×900 viewport.
- **Re-checked by the FindFilm.ai session (`d24462fd`):**
  - All 9 poses lined up in cloned `.trb-bot` markup on the live CSS: the right layer per pose, the 4 new ones from `.ffb-r`, same size and baseline.
  - Cinematic, *The Dog Stars* (a 2:07 trailer): 61s tense/think, 91s wow/idea, 111s **hyped** (new sprite). YouTube's time display stays visible above the bot.
  - Classic, *The Shawshank Redemption* (18, 80 → heart + tense): 51s **teary** (new sprite); pausing adds `.is-away`.
  - **Phones too:** at 375×812, Cinematic's trailer bot is up (`.trb` 63px tall) and shows hyped at opacity 1. No rule hides it on narrow screens. An opacity of 0 means the layer isn't the current pose (or the pane was in the background), not that the bot is hidden.

**Known limits:**
- `tense` still has no pose of its own: it wears think.
- The hyped frame's clapperboard touches the frame's left edge (2px, ~1px on screen).
- The new sheet's edges show a 1–2px nick here and there at 2× zoom (a painted checkerboard, not real alpha); a real transparent PNG from the owner would be crisper (`cut.sh` passes one straight through).

---

## Session (2026-11-01b) — FF Bot Watches Trailers With You (Step 1 of 3)

All commits on `main`, **live on https://findfilm.ai since 2026-11-01**: Pages production **`d247140a`**, from `1a40069`. `/build.json` = `20261101T122411Z-1a40069`.

The owner asked for FF Bot as a streamer-style reaction avatar at the bottom of the trailer player, changing expression with the trailer's mood. There was no bot on any web player before (the only trailer overlay is the TikTok/Shorts ffmpeg render in `findfilm-tiktok-bot`, already bottom-left). Agreed plan: **(1)** web overlay + YouTube sync + genre arcs on today's five poses (this session); **(2)** the owner's new poses (shocked, laughing, tense, teary, hyped); **(3)** real per-trailer mood timelines.

| Commit | Feature |
|--------|---------|
| `1a40069` | **`FFBot.watch(iframe, {genres, seed})`** (`assets/social.js`, new "Trailer reactions" section). Puts **`.trb`** (outer: position, rise, duck) > **`.ffb.trb-bot`** (an `.ffb` host with the idle image + the 4 mood layers via `mount()`; `data-rx` = reaction, `data-mood` = pose) in the **iframe's parent**, bottom-left, `aria-hidden`, `pointer-events: none`.<br>**Sync:** YouTube's postMessage protocol without the IFrame API. `watchAll()` (every 250ms while anything is watched) posts `{event:'listening'}` + `addEventListener onStateChange` (`tellPlayer()`, target origin = the embed's) until the player answers. One `message` listener matches `e.source` to the frame; `infoDelivery`/`initialDelivery` give `currentTime` (~every 265ms), `duration`, `playbackRate`, `playerState`; `setState()` freezes/restarts the clock; `playhead()` interpolates between reports. The bot gets **`.is-up`** on the first `playing` (a player that never answers never shows a bot), **`.is-away`** (ducks below the edge) while paused and after the end cheer, and is removed when the iframe leaves the page or its `src` changes.<br>**Reactions:** `watch, curious, tense, wow, hype, laugh, shock, sad`. **`RX`** maps each to today's pose (watch→idle, curious/tense→think, wow→idea, hype/laugh→success, shock/sad→confused): **Step 2 only edits `RX` (+ the sprite)**. **`ARCS`** = trailer shapes per kind of film (`horror`, `tension`, `action`, `comedy`, `heart`, `real`) as `[share of the trailer, reaction]`; **`KIND_OF`** maps TMDB genre ids (movie + TV) to a kind; horror wins wherever it's listed, else the first genre; a second kind's **`SIGNATURE`** reaction takes the beat nearest the middle. **`arcFor(genres, seed)`** nudges every beat ±2% from a hash of the video key. `reactionOf()`: playing/buffering → the arc at `playhead + RX_LEAD` (0.15s) ÷ duration (`RX_GUESS_S` = 150 until known); ended → `hype` for `RX_CHEER_MS` (4s), then `watch`; paused/cued → `watch`.<br>**CSS (`assets/social.css`, "Trailer reactions"):** `.trb` `left: 3%`, `height: 30%` (min 56, max 140px), drop shadow, hidden `translateY(125%)`; `.is-up` rises with an overshoot, `.is-away` ducks fast. The pose layers' own animations are off (`.ffb.trb-bot > .ffb-m[data-m]`); each reaction moves the whole bot: `trb-bob` (watch), `ffb-think` (curious), `trb-lean` + `trb-shiver` (tense), `ffb-pop` + `ffb-glow` (wow), `trb-jump` + `ffb-twinkle` (hype), `trb-giggle` (laugh), `trb-jolt` + `trb-quiver` (shock), `trb-droop` + `trb-sway` (sad). Reduced motion: poses swap, nothing moves.<br>**Why it doesn't hop over the controls:** the 2026 YouTube embed puts its time and progress bar ~75px up (plus a "More videos" row at the bottom), so the bot stays put while playing (clicks pass through) and ducks while paused, when the controls stay up.<br>**Cinematic:** `actionsHTML()` adds **`data-genres`** (TMDB ids) to the Play Trailer button; `toggleTrailer()` adds `enablejsapi=1&origin=` to the nocookie embed and calls `FFBot.watch`; Stop removes `.qv-trailer, .trb`.<br>**Classic:** `toggleTrailer()` adds `enablejsapi=1&origin=` to `#trailerFrame` and calls `FFBot.watch` with `m.genreIds` (else `m.genres` names looked up in `GENRES`). **Not on Classic's hero loop** (`#mHeroFrame`): it's a muted background behind the title, which sits bottom-left.<br>`social.css?v=a0563dcd`, `social.js?v=f8292321` in both pages. |

**Verified:** locally in Cinematic (1280 and 375 wide) and Classic: the bot rises when playback starts; reactions follow the playhead (*Dog Stars*, action + thriller: curious at 25s, wow at 34s, hype at 128s); seek, pause (ducks), resume (rises), the end cheer then duck; Stop and closing the drawer remove it. On findfilm.ai: the embed carries `origin=https://findfilm.ai`, the player answers, and the bot follows its state.

**Test-browser note:** in the built-in browser, the trailer sometimes opens paused at 0:00 (playing → paused within ~40ms). The old embed without the API flags does the same there, so it's the browser's autoplay-with-sound policy, not this change. The bot then stays ducked and rises on play.

---

## Session (2026-11-01) — Cinematic Chips Become a Directory; FF Bot's Reasons and AI Take Get Specific

All commits on `main`, **live on https://findfilm.ai since 2026-11-01**: Pages production **`c7be3b09`**, from `eef37a3`. `/build.json` = `20261101T092253Z-eef37a3`.

The owner's decisions on the 2026-10-31f questions: Cinematic's chips become **plain categories** (a precise lookup directory, clearly apart from Classic's vibe search); **plot descriptions in the title box keep resolving through AI** (*Groundhog Day* from "a guy relives the same day" stays, on purpose).

| Commit | Feature |
|--------|---------|
| `eef37a3` | **Cinematic chips = TMDB categories, both tabs.** `CHIPS`: **`trending`** (`home: true`, the trending feed itself; `showHome()` presses it via `setChip(typeCfg().chips.find(c => c.home)?.id)`), **`top`** (vote_average.desc, ≥5000 votes), **`new`** (released in the last 60 days, ≥30 votes), **`soon`** (the next 120 days, by popularity), `top2026`, `scifi90`, **`epic`** (genres 878\|14, by votes), **`anim`** (16 without 10751), **`heist`** (keyword 10051), `true`, `a24`. `TV_CHIPS` gains **`tv-trending`** (home), **`tv-top`** (≥1500 votes, no talk/news/reality/soap), **`tv-new`** (premiered in the last 60 days). Dates come from `day(n)` at page load. Chip click: a `home` chip → `showHome()`; tapping the active chip again → Trending. **Removed from Cinematic** (nothing used them any more): `runAI`, `aiShow`, `aiHeader`, `readSSE`, `aiStream`, `aiPatch`, `titleFallback`, `setRefine` + `#refine` + `.refine*`, `setHeader`'s `thinking` mode (`.results-sub.thinking`, `thinkTimer`), the card vibe tag (`.ov-tag`), `.tile.ai-out`, `loadCatalog`/`fromKV`, the `?vibe=` flag, `cin.why`. The quick view's take (`loadTake`) now runs for every title. **i18n:** 13 new keys × 9 languages (`cin.chip.trending/topRated(.sub)/tvTopRated.sub/new(.sub)/tvNew(.sub)/soon(.sub)`, `cin.chip.anim.sub/heist.sub/epic.sub`); 18 AI-only keys dropped (`cin.chip.mind/rainy/cozy`, `cin.think.1-4`, `cin.noMatchesFor/searchingFor/withPerson/aiBusy/tryAI/refine/why`, `cin.n.aiPicks.*`, `cin.n.matches.*`). `i18n.js?v=c737194f` in both pages.<br><br>**Vibe reply (the 8B) re-prompted**, tuned on 33 real searches (the 30 bench queries + 4) through a scratch Workers AI worker. `?debug=1` now also returns **`replyInput`** and the raw **`reply`**. **`_VIBE_REPLY_SCHEMA`**: `films` first, each `{id, pitch, fit, tags}`, so the **pitch comes before the fit**. With `reason` after `fit`, the 8B graded only 4–6 of the 10 films in 14 of 33 searches and argued its grades ("…not a time loop"); now it grades all 10 in 33 of 33. **`_VIBE_REPLY_PROMPT`**: a friend's one-sentence pitch built from a concrete character, place or situation; no ad-copy openers; no claims beyond the genres/vibe/overview; never what a film lacks. It has **no example sentences**, because the 8B pasted an example about *Grave of the Fireflies* into *Up*. Each candidate line now carries **`_vibeGenres(m)`** (`n\|title (year)\|genres\|vibe\|overview`), which stops live-action dramas being called "animated". The **`Message:` line is gone**, since the 8B parroted it ("real films like this exist"); only a `kind === 'rare'` search gets a `Note:` line. **`_VIBE_PITCH_DOUBT`**: a pitch that argues against its film ("…more espionage than space cat mafia") falls back to the film's feel line. A described film graded 3 makes `match` exact. Refinement labels like "era: 80s" are stripped. `temperature` 0.4; reasons up to 200 characters; cache **`vbs:v3:`**. Bench: repeated three-word phrases 151 → 39, stock phrases 19% → 1%, reply 2.9s → 3.8s (10 pitches instead of 4–6). Llama 4 Scout took 13.5s, so the 8B stays.<br><br>**AI take (`handleFitSummary`) grounded and re-voiced.** The server fetches TMDB `/{type}/{id}?language=en-US&append_to_response=credits,keywords` (3s timeout; on failure it falls back to what the client sent), and **`_fitFacts(type, d)`** turns it into a fact sheet: original language first ("English (some French, German)", so no false subtitle warnings), genres, length (runtime, or seasons/episodes), director or creators, 4 cast, tagline, 12 keywords, overview. **`_fitPrompt(type, lang)`** asks for FF Bot's honest take: `forYou` names the titles or filmmakers a sharp critic would compare it to, `experience` the pace, tone and standout, `skipIf` a specific dealbreaker; "Watching…" openers are banned. **`FIT_MODEL`** = 70B, `_FIT_SCHEMA` JSON mode, temperature 0.35. Banning every stock opener made it worse ("Lovers of", sloppier comparisons, broken Ukrainian), so only "Watching" is banned. A value under 25 characters is dropped: a title in straight double quotes cut "Liebhaber von" short, so titles are now asked for without straight quotes. A take missing a line isn't cached. Cache **`fit:v2:<type>:<id>:<lang>`** for both layouts; the old `fit:<id>` keys expire on their own. ~2–3s on a first open. |

**Before → after (the same inputs):**
- **AI take:** *Hereditary*: "Horror fans will love this" → "Fans of The Witch and Rosemary's Baby will devour this dark family drama." *Oppenheimer*: "History buffs will love this" → "…Hans Zimmer's score…" and "a lengthy 181-minute runtime". *Bluey*: "…in 7-minute bursts".
- **Vibe reasons:** "feel-good underdog sports story": "Inspiring underdog basketball story with redemption arc" → "Coach Herb Brooks assembles a team of misfits to take on the Soviets in the 1980 Olympics…". "an animated film that will make adults cry": four × "…makes adults cry" → each film's own story.

**Verified:** locally, every chip on both tabs (in Ukrainian; Trending is pressed on load and after Clear), the quick view's take in Ukrainian, no failed API calls, and Classic loads. On production: the hashes of `/cinematic/`, `/` and `i18n.js` match local; `/api/fit-summary` (film en, show es, Classic's body without `type`) gives 2.8–3.3s fresh answers; `/api/vibe-search` gives 6.7–9.4s for the full JSON answer (the cards stream at ~4s).

**Known limits:** the 8B still opens ~7% of pitches with "Meet…" / "Join…", and its message often starts "I've got…". The 70B's Ukrainian and French have slips ("Черного дзеркала", a *Dead Poets Society* comparison for *Parasite* in French).

---

## Session (2026-10-31f) — Cinematic Becomes an AI-Powered Exact Title Search

All commits on `main`, **live on https://findfilm.ai since 2026-10-31**: Pages production **`a5991434`**, from `ab19ca9`. `/build.json` = `20261031T182721Z-ab19ca9`. This deploy also shipped `17e4ad6` (Cinematic streaming, below).

The owner's pivot: Cinematic's search box is a **precise lookup tool for film and TV titles**, with AI front and centre for typos, other languages and the details.

| Commit | Feature |
|--------|---------|
| `ab19ca9` | **`GET /api/title-search?q=&type=movie\|tv&lang=<TMDB locale>`** (`handleTitleSearch()`), the search box on both Cinematic tabs. Steps:<br>**1. TMDB `/search/{type}`** (`_tmdbTitleSearch`) on the text **as typed**. No `_stripFillers`, since it would turn "Get Out" into "Out". A trailing year adds a second search for the title alone in that year ("Dune 1984", "Dune (1984)"); "Blade Runner 2049" stays whole because 2049 is in the future.<br>**2. Ranking:** `_titleScore` gives 4 exact, 3 prefix, 2 every word, 1 TMDB's own match (a title in another language). It compares `_titleKey()`: lower case, any script, marks stripped, punctuation as spaces. `_titleBare()` drops only the/a/an/le/la/les/l/el/los/las; "die"/"en" would make *Die Hard* equal *Hard*. Ties at ≥3 go to the higher `vote_count`.<br>**3. A score of ≥2 is the answer**, unless the best match has fewer than 100 votes (30 for TV). "El Padrino" and "Le Parrain" are also titles of obscure films.<br>**4. Otherwise, in parallel:**<br>• **`_titleTranslated()`**: up to 4 well-known score-1 results (≥300 votes, ≥100 for TV). If one of their TMDB `/translations` titles is exactly the text, they lead the list and `via: 'translation'` is set. Examples: "Початок" → *Inception*, "Le Parrain" / "El Padrino" → *The Godfather*, "Игра престолов" → *Game of Thrones*. About 0.2s.<br>• **`_titleFixes()`**: `TITLE_FIX_MODEL` = the 70B in JSON mode (`_TITLE_FIX_SCHEMA` `{titles: [{title, original, year}]}`, up to 3; `_titleFixPrompt(type)`; 6s cap). It names the title meant: typos, sequel numbers ("godfahter 2"), transliterations, non-literal translations. **KV `tsr:v1:<sha-256 of type\|key>`, 7 days**, written even when the translation check wins. **`_titleFixHits()`** searches each title (with its year, then without, then the original title) and keeps exact, else prefix, matches. Sets `via: 'ai'`.<br>**Response:** `{results, corrected, via}`. `corrected` is the top hit's title in the page's language, given only when the text wasn't part of that title ("lord of rings" gets no note). `?debug=1&fx=8b\|70b` skips the cache.<br>**`/api/fit-summary`** takes optional **`type`** and **`lang`** (`_FIT_LANGS`, the 9 site languages). Keys `fit:<type>:<id>:<lang>`; Classic's `fit:<id>` (English film) is unchanged. The prompt says "TV series" for shows and asks for that language.<br>**Cinematic (`cinematic/index.html`):**<br>• `submitQuery()` always runs **`runTitle(q)`**, which calls `/api/title-search`. While it waits, the header shows **`.ai-note`** "✦ Matching titles…". A match gives `cin.aiMatched` / `cin.langMatched`, with the corrected title as the header title. No match gives `showState(cin.noTitle, cin.noTitleHint)` with the button **`searchOtherTab(q)`** (`cin.searchOther.<type>`).<br>• Removed: `DESCRIPTIVE`, `looksLikeTitle`, `askAIInMovies`, the "Ask AI instead" link, `TV_TRY`, `chipQuery` and the `TYPES.ai` flag. `#cmdIconSearch` is gone (the spark icon on both tabs), and so is `.cmd-icon.off`.<br>• Typewriter: **`TRY`** + **`tryPrompts(type)`** show an exact title, a typo ("Shawshank Redemtion", "Breaking Bda"), another language ("千と千尋の神隠し", "La casa de papel") and a year ("Dune 1984").<br>• **AI chips still give AI picks** (vibe stream, `runAI`) but leave the search box empty. So do the refine chips. `relabel()` no longer refills the box.<br>• **Quick view "FindFilm AI's take"** (`.qv-take`, `data-slot="take"`) for any title without an AI pick reason. **`loadTake(it, token)`** calls `/api/fit-summary` with `type` + `lang` (client cache `TAKES`) and shows `cin.take.for` / `.feel` / `.skip`; a failure removes the box.<br>• Hero: the eyebrow is `cin.eyebrow` ("FindFilm AI · Title search", **no Beta**), `cin.heroTitle` is "Type a title. AI does the rest.", and the subtitle is "Exact title search for films, powered by AI. Typos and any language welcome." The footer `cin.foot` has no "Beta… prototype" either.<br>**i18n (all 9 languages):**<br>• Rewritten: `cin.heroTitle/foot/heroSub.*/ph.*/mini.*/form.*/input.*/emptyHint`.<br>• New: `cin.eyebrow`, `cin.titlePrompt.{movie,tv}`, `cin.try/tryTypo/tryLang/tryYear`, `cin.matching`, `cin.aiMatched`, `cin.langMatched`, `cin.noTitle`, `cin.noTitleHint`, `cin.searchOther.{movie,tv}`, `cin.take` + `.for/.feel/.skip`.<br>• Removed: `cin.prompt.1–7`, `cin.tvPrompt`, `cin.tvTry`, `cin.noShows`, `cin.tvHint`, `cin.askAIMovies`, `cin.askAIInstead`, `cin.chip.*.q`.<br>• `i18n.js?v=fca797c1` in both pages. |

**Model choice:** on the typo set, the 8B was 2.5× faster (~0.5s vs ~1.3s) but turned "Paraziti" into *The Parasite* (1997), and described plots into the wrong film. The 70B got them right, and its answers are cached for a week.

**Prompt gotcha:** at temperature 0, the line "a translated title is often not a literal translation" made the 70B call "godfahter 2" nonsense and return `[]`. The prompt now lists heavy typos and sequel numbers as titles, and asks for `[]` only for random letters or a bare person's name.

**Verified on findfilm.ai:**
- **Exact titles:** "Inception", "Get Out", "Die Hard", "1917", "Dune (1984)", "Wonder Woman 1984" in about 0.1–0.7s.
- **Typos via AI:** "shawshank redemtion", "intersteller", "Breaking Bda", "godfahter 2", "Harry Poter" (fr, which gives the French titles) in 1.5–3.6s. A cached repeat takes **0.3s**.
- **Other languages:** "Початок", "El Padrino", "Игра престолов" via translation, 0.5–1.6s.
- **No match:** "asdkjh qwe" shows the no-match state.
- **Fit summary:** `/api/fit-summary` with `type: 'tv', lang: 'es'` answers in Spanish.
- **Classic:** `/api/search` is unchanged.
- **In the browser** (local, and live in English): the header reads "“Interstellar” · 1 title · ✦ Matched by AI from “intersteller”". In Ukrainian, "Початок" lists *Inception* first and the AI take comes in Ukrainian. Checked at 375px.

**Owner decisions** (answered 2026-11-01: the chips became categories in `eef37a3`; plot descriptions stay): the Movies tab's **AI chips** (Mind-bending, Rainy-night thrillers, …) still give AI picks. That keeps a browse path that isn't a title search. Make them discover queries if Cinematic should have no vibe search at all. Plot descriptions typed in the box sometimes still resolve to the film the AI recognises ("the movie where a guy relives the same day" → *Groundhog Day*).

---

## Session (2026-10-31e) — Cinematic Streams Vibe Search Too

Committed on `main`; **deployed with `ab19ca9`** (production `a5991434`, 2026-10-31). Since the title-search pivot above, only Cinematic's AI chips (and their refine chips) use this stream; the search box no longer does.

| Commit | Feature |
|--------|---------|
| `17e4ad6` | **Cinematic `runAI()` reads the stream.**<br>**`aiStream(v, q, title)`:** `fetch` `${api.base}/api/vibe-search` with `Accept: text/event-stream`, through **`readSSE()`** (the twin of Classic's `_readSSE`). Events:<br>• **`parsed`**: the rotating `cin.think.*` line under the title becomes "✦ <English rewrite> · years · ≤ N min · no <genre>". English UI only (`lang === 'en'`).<br>• **`results`** and **`final`**: rendered through **`aiShow()`**, then `setBusy(false)`.<br>• **`reply`**: **`aiPatch()`**.<br>• A cached answer arrives as JSON and goes through `aiShow()`.<br>**`aiShow()`** is the render step taken out of `runAI()`: films or KV `ids`, then `renderItems`, **`aiHeader()`**, `setRefine`, `FFBot.found`, `announce`. The opt-out path (`?vibe=0` → `/api/ai-search` via `call()`) uses it too.<br>**`aiPatch()`:**<br>• updates `it.reason` (what the quick view's `.qv-why` shows) and `it.vibe` on the stored items, and each card's `.ov-tag` in place;<br>• fades out dropped tiles (**`.tile.ai-out`**), except one that is hovered, focused or in `QV.stack` while `QV.open`; dropped films leave `v.items` / `v.shown`;<br>• appends added films with `renderItems(..., {append: true})`;<br>• after 320ms, reorders the tiles to the final list (with `animation: none` on moved tiles, so the `rise` entrance doesn't replay) and sorts `v.items`;<br>• refreshes the header, and the refine chips only if they changed.<br>Timeouts: 20s for the cards, then 15s more for the reply. A failure before the cards falls back to `titleFallback()`, as before. |

**Verified locally** (the browser pane, a new visitor, the real hero search):

| Time | What's on screen |
|---|---|
| 0.5s | the usual thinking line |
| **1.5s** | FF Bot's understanding |
| **4.0s** | 8 posters with their vibe tags; the search box unlocked |
| 6.9–7.3s | the reply: "6 AI picks · …", 2 cards faded out, 1 added, the final order |

- A cached repeat rendered in **143 ms**, already final.
- A quick view open on a film during the reply stayed open, and its card stayed.
- A second search 1.5s into the first: only the second's header and films remained.
- Opt-out: `/api/ai-search` (JSON) renders through `aiShow()`.

---

## Session (2026-10-31d) — FF Bot Icons and Link Previews Live

All commits on `main`, **live on https://findfilm.ai since 2026-10-31**: Pages production **`829e4a59`**, from `9934a25`. `/build.json` = `20261031T143209Z-9934a25`.

| Commit | Feature |
|--------|---------|
| `9934a25` | **The FF Bot replaces the old "ff" text logo** in every favicon, app icon and link preview. Command: `python3 tools/icons/make.py assets/ff-bot.png --head 175,100,340`. The owner chose the existing transparent bot (`assets/ff-bot.png`, 624×750) over a new clapperboard pose.<br>**Small icons** (`favicon.ico` with 16, 32 and 48px frames, which used to be 16px only; `favicon-16x16.png`, `-32x32.png`, `favicon.png` 64px): the head on the `#0d0020` tile. **Crop B (`--head 175,100,340`)** centres the helmet with a hint of popcorn. The automatic crop (168,121,354) carried a strip of popcorn that was noise at 16px. In the source, the helmet spans about y 125–405 and x 168–521; the neck is at y ~410; the popcorn starts at y ~430.<br>**Large icons:** `apple-touch-icon.png` 180, `icon-192/512.png` (any), new `icon-maskable-192/512.png`, all showing the whole bot.<br>**`og-image.jpg`:** the bot on a violet glow, with "FindFilm.ai" in Montserrat 900.<br>**`site.webmanifest`:** 8 icons; "any" and "maskable" are now separate entries.<br>**Versions:** every reference in `index.html`, `cinematic/`, `pitch/`, `tv/`, the manifest and `sw.js` carries the new `?v=` (42 references in total, all checked against the staged files). The generator's "only 356×613px" warning doesn't matter for this source, because every output is a downscale. The generator is deterministic: two runs gave byte-identical large icons and OG image. |

**Verified on findfilm.ai:** each icon, the manifest, the OG image and the pages are identical to the commit, with the right content type (`image/vnd.microsoft.icon`, `image/png`, `image/jpeg`, `application/manifest+json`). `og:image` and `twitter:image` = `https://findfilm.ai/assets/og-image.jpg?v=f27f1f6e`, the same on ratingkino.com.

**The owner still has to:** run the Facebook Sharing Debugger and LinkedIn Post Inspector on `https://findfilm.ai/`, `/cinematic/` and a `/pitch/<id>` link. X refreshes by itself within about 7 days.

**Gotcha:** `favicon.ico` was missing from the working tree (`git status` showed it deleted) before the generator ran. The generator recreated it. The cause wasn't found.

---

## Session (2026-10-31c) — Vibe Search Is the Default AI Search for Everyone

All commits on `main`, **live on https://findfilm.ai since 2026-10-31**: Pages production **`81ff66b7`**, from `c6a3248`. The owner decided to skip the rest of the dark launch. `/` and `/cinematic/` are identical to the commit; `/build.json` = `20261031T140836Z-c6a3248`.

| Commit | Feature |
|--------|---------|
| `c6a3248` | **On for everyone, in both layouts.**<br>**Classic:** `vibeSearchOn()` is true unless this browser opted out. `?vibe=0` stores `ff_flag_vibe = '0'`; `?vibe=1` clears it (`readVibeFlag()`). The AI panel **streams** (`_vibeStream`).<br>**Cinematic:** `runAI()` calls `/api/vibe-search` as **JSON**, since streaming there would need its own patching of cards. It reads the same key and its own `?vibe=` (near `firstVisit`).<br>**Unchanged:** the wizard (`_wizFetchPicks`), the curated-catalog feature, Vibe Check and the group picker still use `/api/ai-search`.<br>**Reply reliability:** JSON mode pretty-prints, so ten graded films overflowed `max_tokens` 700. The reply was cut off mid-array ("Expected ',' or ']' after array element") and failed often; the limit is now 1500 (read 700, picks 500). The reply also **numbers candidates 1–10**, mapped back through `top[n-1]`, because the 8B garbled long TMDB ids, so a valid reply could grade nothing. Replies now grade 4–10 films.<br>**Person route:** also needs **`_vibeIsPerson()`**: TMDB `/search/person` must have someone of exactly that name (normalised). The 8B once made "New York" the person in "a gritty 70s new york crime film". A routed query logs `[vibe-search] "<query>" → the actor path for "<name>"`. |

**On production:**
- **Classic stream:** `parsed` 1.3s, **cards 3.8s**, reply 7.3s.
- **Cinematic (JSON):** about 10s.
- **`/api/ai-search`** still answers.

**Locally**, as a new visitor with no `ff_flag_vibe`: Classic sends `/api/vibe-search` with `Accept: text/event-stream`; Cinematic's hero search sends `/api/vibe-search` and renders 8 picks.

**Rollback:**
- **Per browser:** `?vibe=0`.
- **For everyone:** the Pages dashboard → `ratingkino` → Deployments → **`be052c2c`** (the flagged, opt-in build) → "Rollback to this deployment". Alternatively, revert `c6a3248` and `./deploy.sh --branch main`.

**Watch:**
- **Workers AI rate limits.** A search now makes 3 text-generation calls (8B read, 70B picks, 8B reply) plus embeddings and a rerank; text generation is limited to 300 requests/min. A failed read, picks or reply call degrades the answer (no picks, or the fallback reasons and message) instead of failing it, and only an embedding or Vectorize failure hands the query to `/api/ai-search`.
- **The 70B's `kind` and picks vary between runs.** "A widower befriends his noisy neighbours" came back "rare", with no *A Man Called Ove*.

---

## Session (2026-10-31b) — Vibe Search Streams: Cards in ~5s, Not ~10s

All commits on `main`, **live on https://findfilm.ai since 2026-10-31**: Pages production **`be052c2c`**, from `42d0e28`. It is still behind `?vibe=1`. The live `/` is identical to the commit, and `/build.json` = `20261031T135825Z-42d0e28`.

**On production** (5 fresh queries; Cloudflare passes events through as they are sent, with no buffering):

| Event | Median | Range |
|---|---|---|
| headers | 0.12s | |
| `parsed` | **0.9s** | |
| **`results`** | **3.5s** | 2.9–5.4s |
| `reply` | **7.5s** | 4.8–9.3s |

Before streaming, nothing appeared for 9.5–11s.

| Commit | Feature |
|--------|---------|
| `d8203ed` | **Streaming and a split read.**<br>**Server:** `handleVibeSearch()` is now a thin layer (input, cache, JSON or stream) around **`_vibeRun(ctx, emit)`**.<br>• The single 70B parse is now **two JSON-mode calls in parallel**:<br>  – **`VIBE_READ_MODEL`** (8B, `_vibeReadPrompt` / `_VIBE_READ_SCHEMA`, about 1s): rewrite, synopsis, limits, avoid, route/person. It starts the search.<br>  – **`VIBE_PICK_MODEL`** (70B, `_VIBE_PICK_PROMPT` / `_VIBE_PICK_SCHEMA`): `kind`, `guesses`, `likeTitles`. A short answer, about 2–3s, **capped at 5s**, after which the search goes on without it.<br>• **Streaming** applies to requests with `Accept: text/event-stream` (but not `?debug=1`). They get a `TransformStream` Response at once (`text/event-stream`, `Cache-Control: no-cache, no-transform`), and the run continues under `waitUntil`. Events:<br>  – **`parsed`** `{english, filters, avoid}`.<br>  – **`results`** (interim payload: the top 8 by blend, each film's feel line as its reason, `interim: true`).<br>  – **`reply`** (the final payload, the same as the JSON answer and the cache).<br>  – **`done`**.<br>  – A hand-off to `/api/ai-search` decided after the stream opened arrives as **`final`** with that route's JSON body (any shape).<br>  – Errors before `results` turn into `final`; after it, nothing replaces what's on screen.<br>• **Review fixes** (3 lenses, 20 agents, 13 confirmed):<br>  – the 6-hour cache now also needs `pickOk`;<br>  – person routing matches a name **word** with accents stripped (`_vibeTitleKey`); a non-Latin query trusts the route;<br>  – with no reply (`fromReply` 0), the final list is the interim one, so no cards change.<br>**Classic (`index.html`), with `?vibe=1` only:** `aiSearch()` sends `Accept: text/event-stream` and calls **`_vibeStream(r, {seq, query, controller, timeout})`** for an event stream; JSON is handled as before. New helpers:<br>• **`_readSSE()`**: SSE parsed from the `fetch` body, since EventSource can't POST.<br>• **`_vibeShowParsed()`**: the loader line becomes "✦ <English rewrite> · years · ≤ N min · no <genre>"; English UI only.<br>• **`_applyVibeReply()`**: rebuilds only each kept card's `.movie-info` from `renderCardHTML()`, so posters stay. Dropped cards get `.airx-card-out` and are removed after 280ms, except a card that is hovered, focused, or open in the detail overlay. New films are appended; after 300ms the grid is reordered to the final list. Chips re-render only when they change.<br>• **`_renderAiPayload()`**: the one renderer for every answer shape (open world → `_renderAiCurated()`, closed-world `ids`), used for JSON and for `final`.<br>Timeouts: 20s until the cards, then 15s for the reply. **`closeAiResults()`** now aborts the search and bumps `_aiSearchSeq`. The loader's pending phrase swap checks `_ailPhraseTimer`, so it can't overwrite FF Bot's line. The "found N" summary lost its double ✦: the translated strings carry their own, a pre-existing bug. CSS `.airx-card-out`, `.airx-info-in` (reduced motion: no motion). |

**Verified locally** (`findfilm-full`, the browser pane and Node `fetch`):
- **Event timings, 6 fresh queries:**

| Event | Median | Range |
|---|---|---|
| `parsed` | **1.0s** | 0.7–1.3s |
| `results` | **5.0s** | 2.9–5.5s |
| `reply` | **8.8s** | 6.0–9.5s |

  Before streaming, nothing appeared for 9.5–11s.
- **The real panel:** loader line at 1.2s, 8 cards at 3.5s, the reply at 6.5s (2 cards faded out, reasons swapped in).
- **A cached repeat** rendered in 104 ms (JSON).
- **A second search 2s into the first:** only the second's cards and line remained.
- **Closing the panel mid-stream:** `_aiMatchReasons` / `_aiMatchTags` stayed empty.
- **Flag off:** `/api/ai-search` still renders through `_renderAiPayload`.
- **Person routing:** unit-tested on the review's examples.

**Known limits:** the first card still waits for the 70B picks (≤5s), which carry most of the quality. The reply (8B) adds 2–4s after that, and its reasons are sometimes generic.

---

## Session (2026-10-30/31) — Vibe Search on Workers AI + Vectorize (dark launch behind `?vibe=1`)

All commits on `main`, **live on https://findfilm.ai since 2026-10-31**: Pages production `65a24ae0`, from `2d442f3`. **Visitors don't see it:** the AI panel only calls the new route after `?vibe=1` (localStorage `ff_flag_vibe`; `?vibe=0` turns it off). `/api/vibe-search` itself is public.

| Commit | Feature |
|--------|---------|
| `4ef30f3` | **`/api/vibe-search` (`handleVibeSearch()`), the flag and the ingest.**<br>**Vectorize indexes** (created 2026-10-30, 1024 dims, cosine): **`findfilm-films`** (production; 49,851 films) and **`findfilm-films-preview`** (2,000 films). Each has metadata indexes `year`, `runtime`, `rating` (vote_average×10), `votes` (numbers) and `lang` (string), all created **before** the first insert. Bound as **`VECTORIZE`** in `wrangler.toml`: the top level gets production; `[[env.preview.vectorize]]` gets preview. `remote = true` only affects `wrangler pages dev`.<br>**Ingest, `tools/vibe/`:**<br>• **`ingest.mjs`** phases (`select` · `details` · `tags` · `upsert` · `all`; resumable NDJSON caches in `tools/vibe/.cache/`, gitignored):<br>  – `select`: TMDB `/discover`, year by year, the 50,000 most-voted (cut-off: 31 votes).<br>  – `details`: details + keywords + credits for each.<br>  – `tags`: 6–10 vibe tags + a "feel" sentence per film, 10 films per Workers AI call (70B, JSON mode, `--conc 48` ≈ 150 calls/min, about 30 min for the lot).<br>  – `upsert`: text from `docText()` (title, year, genres, tagline, overview, keywords, vibe, feel, director, cast) → bge-m3 → vector `m<tmdbId>`, with `metadata()` holding the TMDB row the panel needs.<br>  – Only films with both details and tags; `--max N` for the preview index. The progress log is named after the index the Worker reports (`upserted-<index>.txt`).<br>• It drives **`worker.js`**, a dev-only Worker (`tools/vibe/wrangler.toml`, remote AI + Vectorize, `INDEX_NAME` var). Run it with `npx wrangler dev --config tools/vibe/wrangler.toml --port 8790`; preview: `--env preview --port 8791`. Routes: `/tags`, `/upsert`, `/query`, `/info`.<br>**Classic `index.html`:** `readVibeFlag()` / `vibeSearchOn()`; `aiSearch()` uses `/api/vibe-search` with a 20s timeout when the flag is on.<br>**Review:** an adversarial review (26 agents) confirmed 13 findings, all fixed:<br>• exclusions reach both models; `_vibeExcludeGenres()` maps a phrase to genres only when it is nothing but genres ("family drama" stays with the models); other exclusions match whole tags or keywords;<br>• `zh` also searches TMDB's `cn` (`_TMDB_LANG`);<br>• cache key `vbs:v2:<sha-256>`, 6h only when every stage worked, 5 min otherwise, never from `?debug=1`;<br>• a person query caches a `{delegate}` marker. |
| `7e5b645` | **Benchmark-driven redesign: the 70B's own picks plus the catalog.**<br>**Pipeline:** parse (70B, JSON mode) → `english`, `synopsis`, **`guesses`** (the described film plus up to 6 well-loved fits), **`likeTitles`** ("like X" never returns X), **`kind`** (`described` \| `plenty` \| `rare`), year/runtime/language limits, genres to avoid.<br>**Search:** embed query + rewrite + synopsis (bge-m3, one call) → Vectorize top 50 each (filtered) → reciprocal-rank merge. In parallel, each guess is looked up by title with **`_tmdbFindMovie()`** and fetched with **`VECTORIZE.getByIds()`**; it's kept only if it's in the catalog and inside the limits. A bare "Up (2009)" **embedded** nearest "Up in the Air", which is why guesses are not embedded.<br>**Rerank:** bge-reranker-base already returns a 0..1 score (a second sigmoid had flattened it all to ~0.5).<br>**Blend:** 0.35·reranker (only when its max ≥ 0.2) + 0.30·reciprocal rank + 0.15·rating + 0.20·votes, + 0.25 for a confirmed guess (0.08 when `kind` is `rare`), − 0.15 for a non-guess whose title only echoes a query word (`echo()`).<br>**Reply:** `@cf/meta/llama-3.1-8b-instruct-fp8-fast` (the 70B took 5–10s) **grades** the top 10 (`fit` 0–3, a reason, tags); the blend keeps the order, and misfits drop while 6 or more remain. `match` comes from `kind`.<br>**Debug:** `?debug=1&pm=<70b\|8b\|scout>&rm=…` compares models. `tools/vibe/bench.mjs --reuse-old` reuses the old engine's answers. |
| `2d442f3` | **FF Bot always has a message.** When the 8B misses JSON mode, a template message by `kind` is used. |

**Benchmark** (`tools/vibe/bench-queries.json`: 30 queries; run locally against `wrangler pages dev`):
- **Known answers** (10 half-remembered plots + 6 in es/fr/uk/de/zh/ar): vibe **16/16 at #1**, old 16/16.
- **Constraints, checked in code:** vibe broke 0 of 24 stated limits, old 4 of 24.
- **Blind panel** (3 judges per query, A/B shuffled, 14 vibe/constraint/absurd queries):

| Round | Vibe | Old | Queries won |
|---|---|---|---|
| 1 (first design) | 5.4/10 | 6.8/10 | vibe 4, old 10 |
| 2 (`7e5b645` before its last fixes) | **6.3/10** | 6.5/10 | **vibe 6, old 5, tie 3** |

- Round 2's remaining losses were addressed in `7e5b645`, untested by judges: "Amélie but darker" (title echoes), "recent space survival" ("recent" now 10 years), "90s rom-com, nothing too long" (now 120 min). The heist comedy and Korean revenge losses were not addressed.
- **Absurd premises:** vibe was honest 6 of 6 times, old 0 of 6 ("space cat running the mafia" → Cat City).

**Latency on production:** 9.5–11s for a fresh search, against about 8s for the old one. The 70B parse is 4–6s of that; the all-70B version took 10–17s. A KV hit takes **29 ms**, but the entry needs about a minute to propagate.

**Known limits / gotchas**
- **Order and the space-cat list vary between runs.** The 70B's guesses differ each time.
- **The 8B reply sometimes misses JSON mode.** The reasons then fall back to the films' feel lines and the template message.
- **`@cf/meta/llama-3.1-8b-instruct` was deprecated on 2026-05-30**, although Cloudflare's JSON-mode page still lists it. `…-fp8-fast` works with JSON mode.
- **Llama 4 Scout was slower, with odd guesses** (The Avengers for the balloon house).
- **Vectorize processes upserts asynchronously:** wait for `/info` `vectorCount` before benchmarking. Metadata indexes appear in `list-metadata-index` a little after `create-metadata-index` returns.
- **The index is the 50K most-voted films only.** Fresh releases need a nightly ingest. Done 2026-11-04 (`syncVibeIndex`, see that block).
- **Workers in a dev `worker.js` cannot have named exports:** workerd treats every export as an entrypoint.
- **zsh doesn't word-split `$VAR`.** A `set -- $P` loop passed "year number" to wrangler as one argument.

---

## Session (2026-10-30) — Icon + Social-Preview Generator; Tags on Every Page (new mascot art pending)

Committed on `main`. **Not deployed:** the deploy waits for the new art (the mascot holding a clapperboard). Then the owner runs the Facebook and LinkedIn sharing debuggers once. Production is still `c131bc9a`.

| Commit | Feature |
|--------|---------|
| `4a3c315` | **`tools/icons/make.py`**: one transparent PNG of the mascot → every icon + the OG image, then `?v=` everywhere. Usage: `python3 tools/icons/make.py [source] [--head X,Y,SIZE] [--out DIR] [--bump]`; default source **`raw/ff-bot-clapper.png`** (not yet supplied). Outputs: **`favicon.ico`** (16+32+48 PNG frames, hand-written ICO via `ico()`), `assets/favicon-16x16.png`, `-32x32`, `favicon.png` (64): **head only** on a rounded `#0d0020` tile with a violet glow (`head_tile()`; head found by `find_head()`, or `--head`); **`apple-touch-icon.png`** 180 opaque; **`icon-192/512.png`** rounded tile, manifest `purpose: any`; **new `icon-maskable-192/512.png`** full-bleed, the mascot inside a 38%-radius circle (manifest `purpose: maskable`; the old icons were `"any maskable"`, one icon doing both badly); **`og-image.jpg`** 1200×630, drawn by headless Chrome from **`tools/icons/og.html`**: the mascot centred on a violet glow, "FindFilm**.ai**" in Montserrat 900 like the header (turns red if the font failed to load). Mascot + wordmark stay inside the middle 630px for WhatsApp/iMessage square crops. Resampling is premultiplied (`resize()`); refuses a source without real alpha (points at `tools/mascot/matte.py`); warns if it is under 1024px or touches its edges; writes a contact sheet to a temp dir. Then **`manifest()`** rewrites `site.webmanifest`'s `icons` from `MANIFEST_ICONS`, and **`bump()`** puts each file's sha256[:8] as `?v=` on every reference in the 4 pages, the manifest and `sw.js` (only after a quote or `https://findfilm.ai`, up to the closing quote; a first draft also stamped a URL inside a `sw.js` comment), and then the manifest's own `?v=`. `--out DIR` = a dry run; `--bump` = re-hash only. **Tags:** Cinematic gets the full icon set + a `meta description` + OG/Twitter tags (Classic's text, `og:url` = `/` like its canonical). **No manifest link on Cinematic**: it doesn't catch `beforeinstallprompt`, so Chrome on Android would show its own install bar. **`/pitch/`** gets icons + OG/Twitter ("Movie Pitch · Vote with your friends", no `og:url`: each pitch has its own). **`/tv/`** gets icons + a plain preview. `og:image:alt` / `twitter:image:alt` = "The FindFilm.ai robot mascot" everywhere. **`sw.js`**: `CACHE` `ff-v2` → **`ff-v3`** (drops the bare-URL copies), `SHELL` entries versioned. `--bump` run on the **current (old) files**, so every reference is versioned already. |

**Verified.**
- **Dry run** with the popcorn mascot (`assets/ff-bot.png`) as a stand-in, written only to the scratchpad: all 10 outputs at the right sizes. The OG wordmark rendered in Montserrat, and the head reads at 16px.
- **Full run on a scratch copy of the repo:** 42 versioned references, none left bare, the manifest's other keys kept, and a re-run is idempotent.
- **Staged `dist/`:** 40 versioned references, each pointing at an existing image with a matching hash. Every page has 5 icon links and OG + Twitter tags; only Classic links the manifest.

**When the art arrives:**
1. Save it as `raw/ff-bot-clapper.png` (a real transparent PNG, ≥1024px).
2. Run `python3 tools/icons/make.py`.
3. Check the printed contact sheet. If the clapperboard pulls the auto head crop off-centre, set `--head`.
4. Commit, deploy, then use the sharing debuggers.

`og:image` changes URL with its content (`?v=`), so platforms re-fetch it. The old `og-image.jpg`'s "·" separators rendered as empty boxes (a missing glyph); the new one has no such text.

---

## Session (2026-10-29b) — Classic Desktop Mascots: Beside the Hero Search, Peeking Over "Your Taste DNA"

All commits on `main`, **deployed live on https://findfilm.ai**: Pages production **`c131bc9a`** from `2ec4256`, 2026-10-29, with `./deploy.sh --branch main` from the main checkout (published paths identical to HEAD; only `.claude/launch.json` and `spotify-worker/` uncommitted). 18/18 sensitive paths unpublished, custom domains clean. `/`, `/cinematic/`, `social.css?v=19b57600`, `social.js?v=6fe1df4d` and `i18n.js?v=97aeda61` are byte-identical to the commit on findfilm.ai and ratingkino.com; `/build.json` = `20261029T073009Z-2ec4256`.

**Verified on findfilm.ai** (headless Chrome at DPR 2, real feed; 24 checks, all pass, no page errors):
- **1280 and 1440:** the hello shows by itself (wave + bubble), sits 8px from the search bar, with the bubble clear of every text box and the header, then fades after 6s. Hover brings back the bubble and the wave.
- **"Start here tonight"** was rendered by the real feed, not forced. The peek rises 78px and hops, sits over the bar's empty end (z 99), lifts +14px on hover, ducks (z 98) when the row is under the sticky bar, and comes back up at the top.
- **No layout shift:** boxes are identical with the mascots hidden.
- **Phones and tablet:** iPhone 375 and 390 and the 768 tablet show neither mascot, have no sideways scroll, and never download the sprite.

| Commit | Feature |
|--------|---------|
| `dfe397a` | **(1) Hero mascot `#ffh`** (`<button class="ffh">` at the end of `#heroSearchAnchor` in `index.html`; computers only, **`(min-width: 1200px) and (hover: hover)`**). The `idea` frame of `ff-bot-moods.webp` as two pseudo-elements of **`.ffh-bot`**: `::before` = the robot with the bulb cut off (`clip-path: inset(24% 0 0 0)`), `::after` = the bulb alone (`inset(0 0 76% 0)`). Frame `--ffh-h: 152px` (122×152, robot 113px). Placed `position: absolute; bottom: -40px; inset-inline-end: calc(50% + 418px)` in `.hero-search-anchor` (made `position: relative`): the gutter 8px beside the 820px search bar (left; **right in Arabic**), feet level with the vibe chips' bottom, so nothing moves. Fades in (`.is-ready`) once `warm()` has the sprite, then bobs (`ffh-bob`). Hover / `:focus-visible` / **`.is-hi`**: waves (`ffh-wave`, a rock on its feet) and shows **`.ffh-bubble`** ("Need a recommendation?", **`mascot.hello`** in 9 languages) **centred over its head**, `max-width: 204px`, `text-wrap: balance`. The bubble sits there, not beside the bot, because where the headline starts depends on the language (Spanish starts 50px from the bar's edge at 1200px). While a welcome tip `.ffw.is-in` is up, the bot waves with its bulb lit (`html:has(.ffw.is-in)`), and the tip drops its own `.ffw-bot` (`html:has(.ffh.is-ready)`, single column). Click → new **`tryAISearch()`** (`setSearchMode('ai')` + focus `#searchInput`; `welcomeToAISearch()` now passes it as `onTry`). **(2) Peeking mascot `.ffp`** (a `<span class="ffp" aria-hidden data-ffp-under=".filters-bar" data-ffp-edge="#rowForYou">` inside `.dna-trigger`; computers ≥1024px). The `success` frame on **`.ffp-bot`** in an `overflow: hidden` box above the button (`bottom: calc(100% + 1px)`: cut at the button's outer edge, under its border), frame `--ffp-h: 120px`, **`--ffp-peek: 78px`** shows antenna → popcorn rim, positioned with the `translate` property. **`.is-in`** rises it (overshoot easing) the first time the button is on screen (IntersectionObserver, after `warm()`); **`.is-hop`** two hops the first time it's actually up; `.dna-trigger:hover` +14px. The row's card meets the sticky `.filters-bar` (z 99) with no gap, so at rest the mascot is drawn over that bar's empty right end (**z 99, later in the DOM**). **`.is-ducked`** (z 98 + sinks) when `#rowForYou`'s top < the bar's bottom (scroll/resize, one rAF). Click = the button's (Taste DNA). **social.js:** `welcoming` / `welcomed` flags in `welcome()` / `showWelcome()`; hero section **`heroUp()` / `hello()` / `sayHello(out)`**, with `HELLO_KEY = 'ff_hello_seen'` and `HELLO_SHOW_MS = 6000`; peek section `duck()` / `soon()`; **`track(placement)`** → **GA `mascot_click {placement: 'hero' \| 'dna'}`**. The corner's `var desk` now lives above the peek section. |

**The hello rule.** `hello()` polls every 500ms, up to 90s. It shows the bubble (`.is-hi`, 6s, gone sooner on `focusin` in the search row) once per browser, when the bot is on screen and uncovered. It **never shows on a page view that had the welcome tip** (`welcomed`), and waits while one is pending (`welcoming`), so a visit gets one greeting: a first-time visitor gets the tip (the bot waves for it), and the hello comes on their next visit. If the search field is focused or filled, it's marked seen without showing.

**Verified locally** (`findfilm-full`, headless Chrome at DPR 2, service worker blocked, 52 checks × 2 runs, all pass, no page errors):
- **Hello:** shows by itself at 1280 (waving, bubble clear of the headline, subtitle, ratings link, search bar and header), fades after 6s, absent on the next visit.
- **Hero hover and click:** hover = bubble + wave. Click = `#smPlot` selected, focus in `#searchInput`, `mascot_click hero` in `dataLayer`. Accessible name = the bubble text.
- **Peek:** none while `#rowForYou` is hidden; rises, hops, rests 78px over the button; `elementFromPoint` over the bar's right end hits `.ffp-bot` (z 99); +14px on hover. Scrolled 300 → `is-ducked`, z 98, 0px showing, and the bar's own `.filter-row-1` is hit again. Back at the top → up again. Click opens Taste DNA (`mascot_click dna`), and the panel covers the mascot.
- **Layout shift:** every hero / bar / row box identical with the mascots removed, and no `layout-shift` entries from them.
- **Overlays:** at 1024 the search-suggestions panel doesn't meet the peek; the mode menu lifts `#searchWrap` to z 130; the Filters drawer covers the peek.
- **Widths:** 1199 → hero hidden; 1200/1366/1440/1920 → 8px from the bar and the bubble clear of the text.
- **Languages at 1200:** de, fr, uk, es, sv, zh; Arabic at 1440 in the right-hand gutter.
- **First visit:** tip up → the bot waves with its bulb lit, no bubble, the tip without its own small mascot; after the tip, no second greeting, and `ff_hello_seen` is still unset; the next visit gets the hello.
- **Reduced motion:** no bob, wave, rise or hops; fades only; the duck is instant.
- **Phones and tablets:** 375 and 768 → both `display: none`, no sideways scroll, **the sprite is not fetched**.

The hero/strip bug below was caught by these checks before the commit.

**Known limits / gotchas**
- **`var` clash in social.js:** the corner section declares `var hero` (the `[data-ffm-after]` strip). A first draft named the hero mascot `hero` too, and the async `warm()` callback then put `.is-ready` on the strip. Hence `heroBot`. Every section shares one function scope, so check for name collisions there.
- **Sprite `url()` is now shared:** `html.ffb-on .ffb-m, … .ffh-bot::before, … .ffh-bot::after, … .ffp-bot` on **one line**. `tools/mascot/cut.sh`'s sed has no `g` flag (one replacement per line), and pseudo-elements can't go inside `:is()`.
- **New visitors don't see `.ffp`:** `#rowForYou` only renders after 3 taste interactions (`TASTE_THRESHOLD`).
- **The service worker serves `/assets/*` stale-while-revalidate:** while testing locally, a re-staged file under an already-cached `?v=` is served old. Bump `?v=`, or unregister the service worker and clear its caches.
- **The other session's note** (2026-10-29 block: `#ffh`'s bubble overflowing phones by ~23px) was from the CSS-less WIP. Resolved: `.ffh` is `display: none` below 1200px, and 375/768 were verified with no sideways scroll.
- **Bubble strings** (`mascot.hello`) were written in-session. The Spanish "¿Te recomiendo algo?" is looser than the others ("Shall I recommend something?").

---

## Session (2026-10-29) — Translations That Fell Back to English, Header at 341–350px, www Redirect

All commits on `main`, **deployed live on https://findfilm.ai**: Pages production `85582d88` from `5436f7c` (before it `cb5095e1` from `ed90300`), 2026-10-29. Deployed with `./deploy.sh --branch main` **from a clean temporary `git worktree` of the commit**, because another session had uncommitted work in the main checkout (see gotchas). 16/16 sensitive paths unpublished, custom domains clean; `/`, `/cinematic/` and `i18n.js?v=833b2799` byte-identical to the commit on findfilm.ai and ratingkino.com; `/build.json` = `20261029T070706Z-5436f7c`.

| Commit | Feature |
|--------|---------|
| `ed90300` | **(1) 28 keys translated in `assets/i18n.js`.** es/fr/zh/ar were missing 28 keys and uk 23 (the old Pending item listed only 2): `ratings.title/body1/tierFull/tierEarly/updated/updatedMins/updatedHrs/updatedDays` (the "How ratings work" modal `#ratingsInfoModal`), `filter.filters/genre/reset/showResults` (filter drawer `.fd-title`, `.fd-reset`, `.fd-apply`), `feed.best`, `feed.bestBadge`, `best.exploreTitle/Sub/Cta`, `feed.seeMore`, `feed.seeMoreAria`, `rating.unified/tmdb/unifiedTip/tmdbTip`, `search.modeTitle`, `search.modeTitlePh`, `search.modePlotPh`, `util.voice`, `util.watchlist`. **All 9 languages now match `en` key for key** (plural `cin.n.*` categories excepted by design), every `{placeholder}` and `<strong>` kept. `util.voice`, `util.watchlist`, `rating.unifiedTip`, `rating.tmdbTip` are not referenced by either page yet; translated for parity. Written in-session — add them to the native-speaker pass. **(2) Header 341–350px:** Classic's trimmed-header block `@media (max-width: 340px)` → **`350px`** (the row needs 351px). Right padding at 345px: 6px → 12px, same as ≥351. |
| `d834fe8` | **`www.findfilm.ai` → `https://findfilm.ai` (301).** New Worker **`findfilm-www-redirect`** in **`www-redirect/`** (`worker.js` + `wrangler.toml`; `main = "worker.js"` relative to the config file, `workers_dev = false`, `preview_urls = false`) on the **Custom Domain `www.findfilm.ai`**, so Cloudflare created the proxied DNS record and the certificate on deploy. Keeps path and query (`/?movie=603`, `/cinematic/?TVShows=1396`); `http://www…` redirects too. Deploy: `npx wrangler deploy --config www-redirect/wrangler.toml` (version `dd7b8247`). `deploy.sh`'s `MUST_NOT_PUBLISH` now also probes `www-redirect/worker.js` and `www-redirect/wrangler.toml` (18 paths). Verified: DNS resolves via 1.1.1.1, valid certificate, 301s with path + query, final `200 https://findfilm.ai/?movie=603` after 1 redirect. A machine that looked up www before the fix may keep a cached "no such host" for a while (this Mac did). |
| `5436f7c` | **Catalog freshness stamp follows a language switch.** `loadCatalogFreshness()` wrote `#heroUpdated` ("↻ 6 h ago") and `#riUpdated` ("Catalog refreshed {when}.") once, in the load-time language. Now it stores **`var CATALOG_SYNCED_AT`** (a `var` so `applyTranslations()` can't hit the TDZ) and calls new **`renderCatalogFreshness()`**, which `applyTranslations()` also calls. **German** `ratings.updated` lost its trailing period: every `{when}` already ends in "Min." / "Std." / "T.", so it printed "vor 6 Std..". |

**Verified.** Locally (static server) and on findfilm.ai at 345px with phone emulation, in en/fr/es/zh/uk/ar: filter drawer, Best Available row, search mode label and placeholder, and the ratings modal (5 `<strong>`s) all translated; `dir="rtl"` in Arabic; no English left in the Ukrainian page; `scrollWidth === clientWidth` (345) in every language; header right padding 12px. Live language switch fr → de → ar → uk re-words the stamp with the real sync time.

**www check (Pending item):** `www.findfilm.ai` had **no DNS record**, so it didn't load at all ("site can't be reached"); fixed by `d834fe8` above. `http://findfilm.ai` → 301 to https. `www.ratingkino.com` and `ratingkino.com` serve the site (200, no redirect). The old `redirect-worker/` (`ratingkino-redirect`, which would send all of ratingkino.com to findfilm.ai) was never deployed.

**Known limits / gotchas**
- **Another session (FindFilm.ai) was editing the same checkout** with uncommitted work: desktop hero mascots `#ffh` / `.ffp` in `index.html`, `assets/social.css`, `assets/social.js`, and `mascot.hello` in `i18n.js`. So only this session's lines were committed: each file was rebuilt from `git show HEAD:<file>` plus these edits and staged with `git hash-object -w` + `git update-index --cacheinfo`, and deploys ran from `git worktree add --detach <tmp> <commit>`. `deploy.sh` publishes the *working tree*, so deploying from a checkout with someone's WIP ships it. The other session was told by message to recompute `i18n.js?v=` before its own commit (its working tree has `?v=7c58b5f9`, which no longer matches).
- Local static server (no API): `#ffh`'s bubble overflowed phones by ~23px because its CSS was still unwritten in that WIP. Not live; worth checking once the WIP lands.
- The ≥7-day fallback in `relativeUpdated()` uses `toLocaleDateString(undefined, …)`, i.e. the browser's locale, not the app language.

---

## Session (2026-10-28d) — Old Deployments Deleted, Previews Isolated from Production Data

All commits on `main`. Infrastructure only: no site code changed and no production redeploy was needed (production still `43639d72` from `bee9a23`; the top-level bindings are unchanged).

| Commit | Feature |
|--------|---------|
| `6369bf8` | **`[env.preview]` in `wrangler.toml`.** Preview deployments (any `./deploy.sh --branch <not main>`) now bind **KV `ratingkino-preview-cache`** (`c2367fa6be864a4c9e6e4a4f4d8d66c5`) as `MOVIES_CACHE` and **D1 `findfilm-pitch-preview`** (`ce6003b6-4584-43e0-8d0a-39669f6810ab`, `schema.sql` applied) as `DB`, plus `AI`. Before this, Pages applied the top-level (production) bindings to every preview. `kv_namespaces`, `d1_databases` and `ai` are non-inheritable: any new binding must be added at the top level **and** under `[env.preview]`, or the deploy fails to validate (or, worse, previews get the production one). |

**What the audit found (before the fix)**
- **Live TMDB and OMDb keys public:** ≥30 old deployments (24 previews from 2026-08 plus 6 older production ones such as `44b962e7`, `fd475636`) served **`/.dev.vars`**. They were built with the old `pages deploy .`. Both keys are identical to the current ones. **Owner decision 2026-10-29: not rotated**; the leak itself is closed (all those deployments deleted) and the owner accepts the remaining risk. If either key is ever revoked or starts hitting rate/quota limits, rotate it then (steps in the Pending item).
- **Every deployment with Functions was bound to production data:** previews and old production deployments alike (each stays reachable at `https://<hash>.ratingkino.pages.dev`, running its own old code). Only the static `beta-ui` had no Functions.
- **`wrangler pages deployment list` shows only the newest 25 per environment.** The real totals were 27 previews and 207 production deployments.

**Cleanup**
- Production D1 backed up first: `/Users/bashtan/Projects/_backups/ratingkino-2026-10-28-preview-cleanup/findfilm-pitch.sql` (30 pitches, 32 votes, 17 comments). Deployment lists and the deletion logs are in the same folder.
- **Deleted all 27 preview deployments** (incl. `beta-ui`) and **202 production deployments**, keeping the newest 5 for rollback: `43639d72`, `7865a70b`, `3c0f6647`, `545b03b9`, `f1121318` (all `deploy.sh`-built; none serve `.dev.vars`). Method: list → delete each with `--force` → re-list until nothing is left (the prune only deleted rows listed *after* the oldest keeper, so a newer deployment could never be touched). A re-list right after a delete can still show the deleted rows: 8 IDs came back once more and the API answered "does not exist" (they were already gone).
- Re-probe: all 229 deleted hash URLs (plus 5 older IDs from this file, already gone) and every deleted branch alias → 404; the 5 keepers serve the site and answer `/.dev.vars` with the SPA fallback (`text/html`). findfilm.ai and ratingkino.com 200.

**Validation of the isolation** (throwaway preview `b0bfa5d9`, branch `sec-isolation-test`, via `./deploy.sh --branch sec-isolation-test`; 16/16 sensitive paths unpublished): `/api/cache/new-releases` → `"Cache empty"` (preview KV; production returns 119 items); `POST /api/pitch` + vote + comment → preview D1 went 0/0/0 → 1/1/1 while production D1 stayed **30/32/17**; the new pitch id → 200 on the preview, 404 on findfilm.ai. Then the test deployment and its rows were deleted. Its branch alias `sec-isolation-test.ratingkino.pages.dev` kept answering from the edge for ~20 minutes after deletion (preview bindings only, no secrets), then went 404. Expect that lag after deleting a deployment.

**TikTok bot (`/Users/bashtan/Projects/TikTok/findfilm-tiktok-bot`, separate private repo, not committed there):** `batch-tiktok.js` and `top-imdb.js` hardcoded the same TMDB key. They now read **`TMDB_API_KEY`** from the environment or from the gitignored **`.dev.vars`** next to the scripts (helper `readDevVar()`, resolved via `import.meta.url` because cron runs from another cwd; throws a clear error if missing). `.dev.vars` holds the current key, so the local crontab run (every 3 days at 12:00) keeps working. The bot repo's history (`afd6c45`, private repo) still contains the old key, which becomes harmless once it's rotated.

**Known limits / gotchas**
- **Deploying a preview from a branch created before `6369bf8`** (e.g. `feat/mobile-ai-hub`, the `claude/*` worktrees) uses that branch's old `wrangler.toml`, which has no `[env.preview]`, so previews would be bound to production again. Rebase onto `main` before any `./deploy.sh --branch …`.
- The preview KV starts empty (no sync Worker writes to it), so preview Classic/Cinematic feeds are empty; seed it by hand if a preview needs them.
- The preview env still has no secrets (TMDB/OMDb etc.), so TMDB-backed API routes don't work on previews; that's intentional for now.

---

## Session (2026-10-28c) — Mascot Easter Egg + a First Visit's Welcome Tip

All commits on `main`, **deployed live on https://findfilm.ai**: Pages production `43639d72` from `bee9a23`, 2026-10-28. `./deploy.sh --branch main`: 16/16 sensitive paths unpublished, custom domains clean. `/`, `/cinematic/`, `i18n.js?v=0a73278f`, `social.css?v=fe561c53` and `social.js?v=9e176c48` are byte-identical to the repo on findfilm.ai and ratingkino.com; `/build.json` = `20261028T093357Z-bee9a23`. Both layouts; no backend change.

| Commit | Feature |
|--------|---------|
| `bee9a23` | **(1) Easter egg — the corner mascot (`#ffm`, computers only).** In `assets/social.js` (corner section): the `.ffm-bot` click handler counts a run of clicks (`EGG_CLICKS` = 5, each within `EGG_GAP_MS` = 500 of the last; state `streak`, `lastClick`, `egging`). Only the first click of a run toggles the bubble (`setOpen`), the 3rd preloads the mood sprite (`warm()`), the 5th calls **`egg()`**: `setOpen(false)`, adds **`.ffm.is-egg`** for `EGG_MS` = 1600, sets the `success` mood if the mascot was `idle` (back to `idle` after, only if still `success`), and sends **GA `gtag('event', 'mascot_egg')`**. CSS (desktop block of `social.css`): `.ffm.is-in.is-egg { transform: none }` (fully up), `.ffm.is-egg .ffm-bubble` hidden, **`.ffm.is-egg .ffm-bot { animation: ffm-egg 1.1s }`** (`transform-origin: 50% 60%`): crouch `scale(1.07, .9)` → jump `translateY(-40%) rotate(220deg)` → `rotate(360deg)` → squashed landing → rest. During a search it spins but keeps its mood; reduced motion: no keyframes, the cheer only. **(2) Welcome tip — a first visit only.** New **`FFBot.welcome(target, onTry)`** (social.js, Moods section; helpers `say(key)` reads `FF_I18N[rk_lang]`, `uncovered(el)` = on screen and `elementFromPoint` of its centre inside it, `showWelcome()`): once per browser (**localStorage `ff_welcome_seen`**, set when shown; no storage → never shown); polls every 500ms for up to `WELCOME_WAIT_MS` = 90s until the target is visible and uncovered (so after the first-visit intro and the taste quiz, or a Quick View a shared link opened). The tip **`.ffw`** is appended to `<body>` and placed in page coordinates under the target (`place()`: 14px below, tail `--ffw-tail` at the field's start edge, 56px in; right edge in RTL; clamped 16px from the screen edges; re-placed on resize and by a `ResizeObserver` on `<body>`), `role="status"`. Content: **`.ffw-bot`** (an `.ffb` host with `ff-bot.webp`; once the sprite is in, an `idea` layer and `data-mood="idea"`: finger up, bulb on), **`.ffw-text`** (`mascot.welcome`), **`.ffw-try`** (`mascot.try`: runs `onTry`, else focuses the target's field), **`.ffw-close`** (aria `results.close`). Goes on ×, Escape, Try it, `focusin` on the target, a scroll of more than 120px, or after `WELCOME_SHOW_MS` = 15s (`.is-out` fade). **z-index 99**: on phones it lies over Classic's sticky Movies / TV / Filters bar (`.filters-bar`, 99, earlier in the DOM) and under Classic's header (100). Reduced motion: fade only. **Classic:** new **`welcomeToAISearch()`** (target `#searchWrap`; Try it → `setSearchMode('ai')` + focus `#searchInput`), called at the end of `dismissFirstVisit()` and `startOnboardFromIntro()` (shows once the quiz is closed). **Cinematic:** `const firstVisit = !savedLang` (no `rk_lang` yet, from either layout) → on `DOMContentLoaded` `FFBot.welcome(cmd.querySelector('.cmd-field'), () => cmdInput.focus())`. **i18n.js:** `mascot.welcome` + `mascot.try` in all 9 languages (after `social.watchOn`; written in-session). `FFBot.warm(then)` now passes a callback through. |

**Verified, locally and again on findfilm.ai** (headless Chrome, clean profile, analytics blocked, focus emulation on; 29 checks, all pass, no console errors). *Classic 1440:* no tip under the intro; after "Skip — just browse" the tip sits 14px under `#searchWrap` (tail inside the field), English text, `ff_welcome_seen = 1`, idea pose once the sprite loads; Try it → tip gone, `#smPlot` selected, focus in `#searchInput`; next visit: no intro, no tip. *Personalize path:* no tip while `#onboardQuizOverlay` is open, tip once it's closed; focusing the search hides it. *Phones:* Classic 375 — inside the screen, nothing covers it (`elementFromPoint` at four points), a 200px scroll hides it, no sideways scroll; Arabic at 390 — translated, `direction: rtl`, tail near the field's right edge, Escape hides it. *Cinematic:* 1440 and 375 on a first visit; gone by itself at ~15.5s; no tip on the next visit or for a visitor with `rk_lang` saved; × hides it. *Easter egg* (Cinematic trending, scrolled 1000, mascot `is-in`): slow clicks still open/close the bubble; 4 quick clicks do nothing; 5 → `is-egg`, `animationName ffm-egg`, bubble hidden, mid-jump `transform` rotated and ~52px up, mood `success`, then back to normal + `idle`, exactly one `mascot_egg` in `dataLayer`; during `think` it spins and stays `think`; reduced motion: `animation: none`, `success`.

**Known limits / gotchas**
- Existing visitors never see the tip (Classic: only after the first-visit intro; Cinematic: only without a saved language). To see it again: clear `ff_welcome_seen` and the first-visit keys (`hasSeenOnboarding`, `rk_visited`, or `rk_lang` for Cinematic).
- The tip loads the 74 KB mood sprite on a first visit (for the idea pose); approved by the owner — it's the same file the first AI search needs.
- Headless tests: the page defines its own `gtag` (pushes to `dataLayer`), so a stub installed before load is overwritten; and `focusin` needs `Emulation.setFocusEmulationEnabled`. The local Classic feed is short (empty local KV, `/api/cache/*` 404s), so test the corner mascot on Cinematic.
- `mascot.welcome` / `mascot.try` translations want the same native-speaker pass as the `cin.*` keys.

---

## Session (2026-10-28b) — French Mode Menu Widened the Page at 320px

All commits on `main` (rebased from branch `claude/elated-thompson-83172f` onto `7af97d4`, then fast-forwarded), **deployed live on https://findfilm.ai**: Pages production `7865a70b` from `fa85d62`, 2026-10-28. `./deploy.sh --branch main` from the worktree: 16/16 sensitive paths unpublished, custom domains clean, 2 of 38 files uploaded. All 38 published files are byte-identical to the repo on findfilm.ai and ratingkino.com (`cinematic/index.html` checked at `/cinematic/`, since the `index.html` URL is a 308 there). Classic only (`index.html`), CSS only, no backend change. The bug was on production before this (`545b03b9`, `3c0f6647`), so it predates the recent sessions.

| Commit | Feature |
|--------|---------|
| `fa85d62` | **`#smMenu.sw-mode-menu` capped on phones.** At 320px, Classic's `/` in French had `scrollWidth` 325 (English: 320). **Cause:** the search-mode popover hangs from `#swMode` (`left: 0`, x21). Its `.sw-mode-opt` options are `white-space: nowrap`, so the menu is as wide as its longest label. In French that's `#smPlot` "Décrivez ce dont vous vous souvenez", 310px, so the menu ran from x21 to x331. Closed, it's `opacity: 0` + `scale(0.98)`, which still lays out (to x≈325). German (303px) only overflowed when opened (324). **Fix** (≤768px block, right after `.search-wrap--hero .sw-mode-trigger`): `.sw-mode-menu { width: max-content; max-width: calc(100vw - 40px) }` + `.sw-mode-opt { white-space: normal }`. The cap is the bar's width (100vw minus the two 16px hero gutters) minus the bar's 8px end padding. `.search-wrap--hero`'s `padding: 0 8px 0 5px` is physical, so in RTL the trigger sits 8px in. `width: max-content` keeps every menu that already fits at its old width. |

**Why a simple offender search missed it:** `body { overflow-x: hidden }` computes as `hidden` on `body` (the value propagates to the viewport), so "skip anything inside an overflow-x scroller" skips every element on the page. It also doesn't stop a mobile layout viewport from widening. Bisect with `display: none` instead: hide each child in turn, keep the one whose removal lowers `scrollWidth`, and descend into it.

**Verified** with headless Chrome over CDP: `setDeviceMetricsOverride` 320/375 × 640 @2x mobile, `#fvOverlay` and `#mobileInstallBanner` removed, measured 5s after load. Each run checks the mode menu closed, the mode menu open, `#voiceLangWrap` open and `#langMenu` open.
- **Locally** (`findfilm-full` on :8283, before and after the rebase onto `cb8606c`): en, fr, de, es, uk and ar at 320 and 375, plus sv, no and zh at 320, all with `scrollWidth === innerWidth === clientWidth`. Menu widths were compared with the same page with the rule reverted in-page. They're identical everywhere except fr and de at 320: 310/303 → 280px, `#smPlot` wraps to 2 lines (36 → 52px tall), and the menu opens at x21→301, inside the bar's right edge (304). The Arabic menu is unchanged (100→296 open). A screenshot of the open French menu shows it fits, with a two-line option.
- **On findfilm.ai after the deploy:** en, fr, de, es, uk and ar at 320 and 375, every state `scrollWidth === innerWidth === clientWidth`, with the same menu geometry as local.

**Known limits / gotchas**
- `calc(100vw - 40px)` assumes the ≤768px hero gutter (`.hero-search` padding 16px) and the bar's `padding: 0 8px 0 5px`. If either changes, update the cap.
- Closed popovers here are `opacity: 0`, not `display: none` or `visibility: hidden`, so they always count toward scroll width. Any popover sized to its content needs a phone cap.
- **Worktree testing:** a worktree has no `.dev.vars`, and the tracked `.claude/launch.json` has no `findfilm-full` entry (the main checkout has it as an uncommitted change). For testing, both were linked/copied in temporarily and then removed/restored. Neither was committed.
- `mcp__ccd_host__sync_with_base_branch` failed here ("no user.name / user.email" on the host), so the branch was rebased by hand. The main checkout's `main` was fast-forwarded in place (its uncommitted `.claude/launch.json` and untracked `spotify-worker/` were left alone).

---

## Session (2026-10-28) — iOS Voice Duplication, AI Summary Over the Posters, Stale Open Pages

All commits on `main`, **deployed live on https://findfilm.ai**: Pages production `3c0f6647` from `cb8606c`, 2026-10-28. `./deploy.sh --branch main`: 16/16 sensitive paths unpublished, custom domains clean, 6 files uploaded. `/`, `/cinematic/`, `social.css?v=398f3965`, **`fresh.js?v=887c34fa`** and `sw.js` are byte-identical to the repo on findfilm.ai and ratingkino.com; `/build.json` = `{"build":"20261028T084800Z-cb8606c"}` (`application/json`). Reported by the owner from an iPhone (Classic, French, voice search): duplicated transcript, summary text over the posters, no mascot in the AI panel header.

| Commit | Feature |
|--------|---------|
| `cb8606c` | **(1) iOS voice duplication** (Classic, `toggleVoiceSearch()` phone + `toggleDesktopVoice()` desktop). iOS Safari (WebKit, so every iPhone browser) sends each `SpeechRecognitionResult` in continuous mode as a **snapshot of the utterance so far** ("I", "I remember", "I remember the" …); `_voiceRead()` joined all results, spelling every prefix ("I I I remember I remember I remember the …", the owner's exact string). New **`_voiceWords(s)`** (lowercased words, punctuation stripped, Unicode-aware) and **`_voiceFold(segs, text)`**: a result that restates the previous segment — all of its words as a prefix, or (both ≥3 words) the same first three words with a revised tail — **replaces** it; anything else is new speech and is appended. **`_voiceRead(e)` now returns one string** (fold over all results, final and interim), and state **`_voiceSession`** replaces `_voiceSessionFinal` (`_voiceCommit()` merges it into `_finalTranscript` as before), so the last words count even if iOS never marks them final. `_voiceMerge()` and the restart logic are unchanged. **(2) AI panel summary over the posters** (Classic `#aiResultsSummary` / `.airx-summary`): it had `min-height: 20px`, which overrides the flex default (`min-height: auto` = never shorter than the text), so in the height-capped sheet (`.airx-modal`, flex column, `max-height: min(90svh, 90%)` on phones) a long query was squeezed to 20px and the text ran over `.airx-body`. Now `flex-shrink: 0; overflow-wrap: anywhere;` and **at most 3 lines** (`display: -webkit-box; -webkit-line-clamp: 3; overflow: hidden`), bottom space moved from padding to `margin-bottom` (6px; 4px ≤768) so the clamped 4th line can't peek; `.airx-title` got `overflow-wrap: anywhere` too. **(3) Pages left open across a deploy now reload themselves.** `deploy.sh` writes **`dist/build.json`** `{"build":"<UTC yyyymmddThhmmssZ>-<short commit>"}` on every staging (new id per deploy; `--stage-only` too); **`sw.js`** treats `/build.json` as network-only (next to `/api/`); new shared **`assets/fresh.js`** (both pages, `defer`, `?v=<hash>`) fetches it on `load` as the baseline, and on `visibilitychange` back to visible after **`AWAY_MS` = 10 min** hidden (or a `pageshow` with `persisted`, i.e. back/forward cache) fetches it again: a different build → `location.reload()`, **at most once per build** (sessionStorage **`ff_fresh_reload`** = that build; no sessionStorage → no reload), no `/build.json` (static dev) → nothing. `social.css` comment now names `raw/ff-bot-emotions.jpg` + `tools/mascot/cut.sh`. |

**The missing mascot was not a bug in the build:** in iOS Safari (iPhone 17 Pro Max simulator, iOS 26.5, booted with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl …` because `xcode-select` points at the Command Line Tools) the current build shows `.ffb--panel` at 27×46 in the header. In the owner's screenshot the eyebrow sat flush left — the element wasn't in that page: a home-screen app / tab opened before the `545b03b9` deploy and never reloaded (`sw.js` is network-first for HTML, but only when the page loads). (3) is the fix for that class of problem; it only protects pages loaded after `3c0f6647`.

**Verified.** *Voice:* a fake `SpeechRecognition` (installed with `Page.addScriptToEvaluateOnNewDocument`, `aiSearch` stubbed) drives the real handlers through 10 patterns × phone/desktop: iOS snapshots (all final; newest interim; with punctuation; a pause starting a new utterance; a revised tail), Chrome interim→final segments, a redelivered final, Android restart replay, restart with reset results, genuine repeats ("very very good movie"). Old code: the 5 iOS patterns fail, reproducing the owner's string word for word; new code: 20/20, locally and on findfilm.ai. *Summary:* iOS Safari with the owner's query (French): before, `.airx-summary` 33px tall with 90px of text; after, 54px (3 lines + "…"), results start below it. Chrome 375 / 320 / 1440 with a long and a short query: summary always ends above `#aiResultsBody`, mascot visible; on findfilm.ai at 375 (real AI search) summary 170→218, results start 222. *Fresh pages* (headless Chrome, service worker on, controllable clock + visibility): both layouts — same build after 11 min → no reload; new build after 3 min → none; after 11 min → reload; after that reload → none; already reloaded for that build → none (no loop); back/forward-cache `pageshow` → reload; `/build.json` through the SW is never cached. On findfilm.ai the page reads `20261028T084800Z-cb8606c` and reloads after an 11-min absence when `/build.json` is stubbed newer. No console errors.

**Known limits / gotchas**
- **Not yet checked with a real iPhone microphone** (iOS only allows it on https; the simulator has no usable mic): the owner is testing on the live site. If words still double, capture the exact sequence (`e.results` transcripts + `isFinal` per event) before touching `_voiceFold()`.
- `_voiceFold()` treats a new Chrome segment that repeats the previous segment's first three words as a revision (it replaces it). Saying the same three words twice across a pause is the only way to hit that.
- The freshness check reloads only after ≥10 min away; a tab kept visible for hours isn't reloaded. Old service workers (before this deploy) answer `/build.json` stale-while-revalidate until they update themselves, which delays the first detection by one check at most.
- **Classic was 5px too wide at 320px in French** (`scrollWidth` 325) — pre-existing; fixed in `fa85d62` (the 2026-10-28b block: `#smMenu` capped on phones).

---

## Session (2026-10-27d) — The Mascot's AI Moods (Think, Idea, Success, Confused)

All commits on `main`, **deployed live on https://findfilm.ai**: Pages production `545b03b9` from `902d701`, 2026-10-27. `./deploy.sh --branch main`: 16/16 sensitive paths unpublished, custom domains clean, 5 files uploaded. `/`, `/cinematic/`, `social.css?v=c474b48c`, `social.js?v=00593763` and `ff-bot-moods.webp?v=1b892b12` are byte-identical to the repo on findfilm.ai and ratingkino.com; `/raw/…` and `/tools/…` only get the SPA fallback (not published). Both layouts; no backend change.

| Commit | Feature |
|--------|---------|
| `902d701` | **The mascot reacts to AI searches.** **`window.FFBot`** (`assets/social.js`, Moods section): `set('think'\|'idea'\|'success'\|'confused'\|'idle')` paints every **`[data-ffb]`** host and sets `#ffm[data-mood]`; **`found(hasSuggestions)`** plays idea → (450ms) success → (2.4s) idle, or an extra idea nudge (1.4s) first when `hasSuggestions()` is true; `warm()` preloads; `mood()`. Internals: `mount(host)` appends one `<i class="ffb-m" data-m="…">` per mood, `paint()`, `warm(then)` (sprite state 0 not asked · 1 loading · 2 ready · 3 failed; a mood asked for before the sprite arrives waits for it; on error the mascot stays idle), `show()`, `later()`. The sprite loads on **first intent**: `focusin` on a search/text field, or the first mood; then `html.ffb-on` turns on the layers' `background-image`. **CSS (`assets/social.css`, Moods block):** `.ffb` host (its `img.ffb-idle` sets the size), `.ffb-m` layers (absolute, bottom-centred via `translate`, `height: calc(100% / 0.85)`, `aspect-ratio: 256/320`, `background-size: 400% 100%`, frame by `[data-m]`), opacity cross-fade 0.28s on a box that never changes size. Keyframes on `transform`/`filter`: **`ffb-think`** (rock ±3°), **`ffb-pop`** + **`ffb-glow`** (idea; brightness only, the bulb's glow is in the art), **`ffb-bounce`** + **`ffb-twinkle`** (success), **`ffb-shrug`** (confused). Sizes: **`.ffb--panel`** 56px (46px ≤768), **`.ffb--empty`** 120px, **`.ffb--head`** 60px (48px ≤768). Corner: `.ffm-bot` is a host too; `.ffm.is-in` with a mood rises to `translateY(calc(var(--ffm-h) - 104px))` (shows 104px instead of 70) and stops bobbing. `prefers-reduced-motion`: no keyframes, cross-fade only. **Classic (`index.html`):** a `.ffb--panel` mascot before `.airx-head-main` in the AI results panel header; the empty screen's `.airx-empty-icon` holds a `.ffb--empty` mascot instead of 🍿, and `.airx-modal:has(.airx-empty.show) .airx-head .ffb { visibility: hidden }`. Hooks: `showAiLoader()` → think, end of `renderAiResults()` → `found(() => !!document.querySelector('#aiResultsFollowups .ai-sug-chip'))`, `showAiResultsError()` → confused, `closeAiResults()` → idle. **Cinematic (`cinematic/index.html`):** `.results-lead` (flex) wraps a `.ffb--head` mascot + `.results-text` (the old `<div>` with `#resultsTitle` / `#resultsSub`). Hooks: `startView(kind)` → think for `ai`/`title`, else idle; `runAI` success → `found(() => !refineEl.hidden)`; `titleFallback()` and `runTitle()` → `found(false)` on a hit, confused on none or an error. **Sprite `assets/ff-bot-moods.webp`** (1024×320, 74 KB): 4 frames of 256×320 in the order think · idea · success · confused; each robot stands on the frame's bottom edge, centred on its helmet, helmet-to-feet 238/320 (matches the idle `ff-bot.webp` inside the 1/0.85 box); props use the room above and beside it. Cut from the owner's pose sheet **`raw/ff-bot-emotions.jpg`** (852×1024, 2×2: think TL, success TR, confused BL, idea BR; a JPEG with a checkerboard painted in where the transparency should be). **`tools/mascot/`**: `checker.py` (fits the checker's cell size + phase from the sheet's border: `fit_grid()`, `lightness()`), `matte.py` (rebuilds the checker per pixel and separates the robots from it: big solid components grown into grey fingers that nearly match a light cell, holes judged see-through vs part of the robot, glows matted as additive light with `GLOW_FALLOFF = 1.8`, the magnifying glass `LENS` as tinted glass; passes a truly transparent PNG straight through), `slice.py` (cells → frames, one common scale), **`cut.sh`** (runs all three, `cwebp -q 84 -alpha_q 95`, then bumps the sprite's `?v=` in `social.css` + `social.js` and `social.*`'s in both pages). |

**Verified locally** (`findfilm-full`, headless Chrome, `/api/ai-search` answered after 2.6s by the test): Cinematic and Classic go think (+1.3s) → idea (+2.75s) → success (+3.55s) → idle (+7.3s), Classic with the idea nudge for its 3 refine chips; misses → confused (Cinematic "No matches…", Classic's empty/error screen with the header mascot hidden). **No layout shift:** every element around the mascot keeps its rect through all 5 moods in the Cinematic heading and Classic panel header, desktop 1440 and phone 375. Phones 375: `scrollWidth === innerWidth`. Corner (Trending, scrolled): top 830 → 796 with a mood, hover still opens the bubble while thinking. Reduced motion: `animation: none`, 0.28s transitions. Sprite not requested before intent. **On findfilm.ai** (real AI, throwaway profile, analytics blocked, no console errors): Cinematic desktop think → idea 9.4s → success → idea → idle 13.7s ("6 AI picks"); Classic (same query, KV-cached) idea at 0.2s … idle 4.4s, 6 cards, 3 refine chips; Cinematic phone 375 idea at 8.0s … idle 12.3s, no overflow; focusing the search field loads the sprite (`ffb-on`), one 200 request for it.

**Known limits / gotchas**
- **The pose sheet has no real transparency** (a painted checkerboard). Re-cutting is `tools/mascot/cut.sh` (needs python3 + numpy + Pillow, and cwebp); look at the printed work dir's `regions.png` / `strip.png` before committing. A new sheet needs `LENS` in `matte.py` re-measured (or `None`); a real transparent PNG skips the matte.
- **A repeated AI query is answered from KV in ~0.2s**, so "think" barely shows; that is expected.
- The corner mascot only exists at ≥1024px with a hovering pointer; phones see the Cinematic heading / Classic panel mascots.
- Headless tests of the focus-triggered preload need `Emulation.setFocusEmulationEnabled` (an unfocused headless page fires no `focusin`).
- `raw/` and `tools/` are not in `PUBLIC`, so neither ships.

---

## Session (2026-10-27c) — Cinematic in 9 Languages + Arabic RTL, One Shared Dictionary

All commits on `main`, **deployed live on https://findfilm.ai**: Pages production `f1121318` from `cec4746`, 2026-10-27. `./deploy.sh --branch main`: 16/16 sensitive paths unpublished, custom domains clean, 4 files uploaded (`index.html`, `cinematic/index.html`, `assets/i18n.js`, `assets/social.css`). `/`, `/cinematic/`, `i18n.js?v=12774706`, `social.css?v=73a9f7d6` and `social.js?v=73a9f7d6` are byte-identical to the repo on findfilm.ai and ratingkino.com. No backend change.

| Commit | Feature |
|--------|---------|
| `cec4746` | **One shared dictionary + Cinematic i18n.** **New `assets/i18n.js`** (`window.FF_I18N`, linked by BOTH pages synchronously in `<head>` as `?v=<hash>`; recompute with `shasum -a 256 assets/i18n.js \| cut -c1-8` and bump in both after any edit). Classic's `TRANSLATIONS` block (3 280 lines) moved there **unchanged** (verified key by key against the previous inline object); Classic now has `const TRANSLATIONS = window.FF_I18N \|\| { en: {} };` and its engine (`t()`, `applyTranslations()`, `switchLang()`, `detectLang()`) is untouched. **140 new `cin.*` keys** in all 9 locales (the last section of each language block, `// ── Cinematic layout (/cinematic/) ──`); counted phrases are **`cin.n.<thing>.<CLDR category>`** (`titles`, `shows`, `aiPicks`, `matches`, `seasons`; uk one/few/many/other, ar zero/one/two/few/many/other, zh other). Reused Classic keys: `nav.movies`, `nav.tvShows`, `nav.layout*`, `social.watchOn`, `results.close`, `wl.toastAdded/Removed`. **Cinematic engine** (`cinematic/index.html`, new LANGUAGE + SWITCHING LANGUAGE sections): `DICT`, `LANGS`, `LANG_NATIVE`, `TMDB_LANG` (= Classic's), `HTML_LANG`, `t(key, vars)`, **`tn(key, n)`** (Intl.PluralRules), `makeFormatters()` → `fmt` (`int`, `one` = 1-decimal ratings, `date`, `plural`, `region`, `language`, `list`; Arabic uses `ar-u-nu-latn`, Latin digits), `translateStatic()` (`[data-i18n]` text, `[data-i18n-aria]` aria-label, `#foot` from `cin.foot` with a `{tmdb}` link), **`setLang(code)`**, `detectLang(geoLang)` (first visit only: `/api/geo-lang` lang → browser → en, then saved — Classic's order), **`switchLang(code)`**, **`relabel()`** (menu, `applyTypeCopy()`, `syncWL()`, clears `homeSnaps` + `QV.cache`, reruns the current view: home / discover / title / watchlist / ai). A tiny `<head>` script sets `<html lang dir>` from `rk_lang` before first paint. Config now holds keys, not words: `CHIPS` / `TV_CHIPS` (`label` → `cin.chip.<label>`, `sub` → `.sub`, `brand` literal, `net` → `cin.tvFrom`), `chipLabel()`, `chipSub()`, `chipQuery()`, `TYPES.*.prompts()`, `TV_TRY`. **AI chips still send their English query** (`chip.ai`, stable + KV-cached server side) but show the translated one in the field (`cin.chip.<label>.q`); `runAI(q, { chip })` replaced `{ label }`. **Language menu:** `#lang` / `#langBtn` (globe `.icon-btn`, `aria-haspopup="menu"`) / `#langMenu` (`role="menu"`, `.lang-opt[role=menuitemradio][data-lang]`, native names with `lang`/`dir` on the name only, tick on the current), arrow keys / Home / End / Escape / outside click. **TMDB in the page's language:** `tmdb()` now awaits `apiReady` before reading `lang` (first-visit detection settles first) and sends `language: TMDB_LANG[lang]`; `/api/search` gets `lang` too; Quick View asks for `include_image_language: <lang>,en,null` + `include_video_language: <lang>,en`, `pickLogo()` / `pickTrailer()` prefer the page language, an empty overview is refetched in `en-US`, the `<h2>` takes TMDB's localized title (AI picks arrive English). Facts use `languageName()` and `fmtList()` (Intl.ListFormat), runtime `cin.dur.*`, seasons `tn('cin.n.seasons')`. `normTitle()` is Unicode-aware (`\p{L}\p{N}`), so Cyrillic/Arabic titles can match. **RTL:** logical insets/padding (`.skip`, `.mini-search`, `.cmd-field`, `.cmd-caret`, `.refine-label`, `.tv-badge`, `.wl-tog`, `.qv-close`, `.qv-back`, `.qv-logo`, `.prov`, `.card text-align: start`), `[dir="rtl"] .seg::before` mirrored thumb, desktop `[dir="rtl"] .qv` slides in from the left (phones keep the bottom sheet), `.ov-view` / `.qv-back` arrows flipped, `[dir="rtl"] .topbar-inner { flex-direction: row-reverse }` (Classic's `.header-inner` rule, so logo + toggle stay put), `:root[lang="ar"] main *, .qv * { letter-spacing: 0 }`, typewriter `cmdPh.scrollLeft` negative in RTL. `social.css` comment fixed (`?v=73a9f7d6`). |

**Verified on findfilm.ai** (headless Chrome, throwaway profile, analytics blocked; same checks as locally, no console errors): first visit English; menu → Українська retranslates hero, tabs, chips, placeholder, footer, social strip; trending refetched with `language=uk-UA` (Ukrainian titles and posters); the 90s Sci-Fi chip stays active through a switch ("189 назв"); Quick View fully Ukrainian ("Режисери", "Вихід: 31 березня 1999 р.", "Мова: Англійська", "★ 8,3"). Arabic: `dir=rtl`, `.ffl` at x272 y16 at 1440 (same as English), Quick View at x12 (left), Arabic title art. Classic → Cinematic and back keep the language (ar, de). **Phones (375 and 320; en, uk, ar):** `scrollWidth === clientWidth === innerWidth`, no offenders (also after scrolling to the grid), `.ffl` 50–116 in every case, language menu on screen (320 ar: 72–260). Swedish TV tab: "326 serier · Serier från Netflix", watchlist "1 titel". **Classic regression:** `TRANSLATIONS === window.FF_I18N`, 9 languages switch, 375/320 en + ar no overflow, `.ffl` at 50,10.

**Known limits / gotchas**
- **AI search is English-only** (server): result titles, "why" blurbs and refine suggestions stay English in every language; opening one shows TMDB details in the page language.
- **Translations of the `cin.*` keys were written in-session**, matching Classic's register per language (uk informal, de du, fr vous); a native-speaker pass (ar and uk first) is worth doing.
- `i18n.js` is ~69 KB gzipped (all languages) and render-blocking in both `<head>`s; it is cached by the SW after the first visit, and Classic's HTML shrank by the same strings.
- Left in English on purpose: the Classic / Cinematic toggle labels, brand chips (Netflix, HBO, Apple TV+, Prime Video, A24), the "FindFilm AI · Beta" eyebrow, the "TV" badge, `Untitled`.
- Adding a Cinematic string: add the key to all 9 blocks in `i18n.js`, bump `?v=` in both pages.

---

## Session (2026-10-27b) — TikTok + YouTube Shorts Links and the FindFilm Mascot

All commits on `main`, **deployed live on https://findfilm.ai**: Pages production `3efde451` from `168b9cd`, 2026-10-27. `./deploy.sh --branch main`: 16/16 sensitive paths unpublished, custom domains clean, 7 files uploaded (the two pages, `social.css`/`.js`, three mascot images). `/`, `/cinematic/`, `social.css?v=5b50435d`, `social.js?v=5b50435d`, `ff-bot.webp`, `ff-bot-sm.webp` and `ff-bot.png` are byte-identical to the repo on findfilm.ai and ratingkino.com. Both layouts; no backend change. The deploy was made after pulling `e3754be`, so it also carries the other session's RTL/320px fixes (`615bb8f`, `31a26d5`).

| Commit | Feature |
|--------|---------|
| `168b9cd` | **Social links + mascot, Classic and Cinematic.** New **shared `assets/social.css` + `assets/social.js`**, linked by BOTH documents as `?v=<hash>` (`cat assets/social.css assets/social.js \| shasum -a 256 \| cut -c1-8`; currently `5b50435d`; same SW bump rule as `touch.*` / `layout-switch.*`). Both pages carry an inline `<svg class="ffs-sprite">` right after `<body>` with the official logos: **`#ffs-i-tt`** (TikTok's note `#ffs-tt-note` drawn three times: `#25F4EE` at −.9/−.9, `#FE2C55` at +.9/+.9, white on top) and **`#ffs-i-yt`** (YouTube Shorts red mark + white play triangle). Links: `https://www.tiktok.com/@findfilmai` and **`https://www.youtube.com/@FindfilmAI/shorts`** (the Shorts tab), `target="_blank" rel="noopener"`, each `a.ffs-btn.ffs-tt` / `a.ffs-btn.ffs-yt` with `data-ffs="tiktok\|youtube"`. **Three placements:** (1) **`.ffs` strip** "Watch FindFilm on [TikTok] [YouTube Shorts]": `.ffs--hero` under the mood chips (Classic: after `#vibeChips` in `#heroSearch`, class `ffs--desk` so it hides ≤768px; Cinematic: after `.chips-wrap` in `.hero-inner`, shown on phones too). On Classic phones its twin **`#ffsFeed.ffs--feed`** sits right after `#rowBest` (search + first picks stay on the opening screen): a card with the small mascot `.ffs-bot` (34×58) beside the label and pills. (2) **`#ffm.ffm` corner mascot**, computers only (`min-width: 1024px` and `hover: hover`), `z-index: 60` (under every modal): 132px tall, peeks 70px (head + 3D glasses) from the bottom-right once the hero strip (`[data-ffm-after]`) has scrolled out above; hover / focus / click raises it and opens `.ffm-bubble` (label + both links stacked); goes back down while the footer band is on screen (IntersectionObserver, `rootMargin: 0 0 -120px 0`); Escape and outside clicks close the bubble; **`.ffm-close` (×) hides it for good: localStorage `ff_mascot_off = '1'`**. Bob animation `ffm-bob` (off under `prefers-reduced-motion`). (3) **`.ffs-band` footer band** before the site footer in both pages: full mascot `.ffs-band-bot` (180px; 140px on phones, stacked above the heading) rising from the band's bottom edge, `h2.ffs-band-title`, 46px buttons. **i18n:** new key **`social.watchOn`** in all 9 Classic locales (en "Watch FindFilm on", uk "Дивись FindFilm у", es "Mira FindFilm en", fr "Regardez FindFilm sur", de "Schau FindFilm auf", sv/no "Se FindFilm på", zh "观看 FindFilm：", ar "شاهد FindFilm على"); every label uses `data-i18n="social.watchOn"`, the × uses `data-i18n-aria="results.close"`. Cinematic has no i18n yet, so its copies are English (the attributes are inert there). **Analytics:** a delegated click handler sends GA `social_click` `{network, placement}`; placement comes from the nearest `[data-ffs-place]` (`hero`, `feed`, `footer`, `mascot`). Every container has class **`noskim`** so Skimlinks doesn't rewrite the links. **Mascot images:** `assets/ff-bot.png` (624×750, 342 KB, the transparent source; originally in `~/Projects/Wrangler for Tik-Tok/assets/`) trimmed into **`assets/ff-bot.webp`** (186×320, 11 KB: corner + footer) and **`assets/ff-bot-sm.webp`** (70×120, 3.6 KB: strip avatar) with `magick -trim +repage -resize x320` + `cwebp -q 84 -alpha_q 90 -m 6`. The pages only load the WebPs; strip and footer images are `loading="lazy"`. |

**Verified on findfilm.ai** (headless Chrome, throwaway profile, analytics/affiliate scripts blocked; no console errors or exceptions): Classic desktop 1440 — hero strip shown, 139 cards, `#ffm` stays down at the top, gets `is-in` at scroll 1100, hover opens the bubble (opacity 1), drops again with the band on screen; Cinematic desktop — 20 cards, hero strip shown, `is-in` at scroll 900. **Phones, Classic at 375 and 320, en and ar:** `#ffsFeed` is `display: grid` directly after `#rowBest` (6 cards), Arabic label translated, `#ffm` and the desk strip hidden, **`scrollWidth === clientWidth === innerWidth`** (375/375, 320/320), also after scrolling to the band. Cinematic phones 375/320: hero strip shown as the card, no overflow. Before deploy (local `findfilm-full`): tablet 820 shows the hero strip without the mascot; all 9 locales switch live; the logic was also checked against a fake IntersectionObserver.

**Known limits / gotchas**
- **Local dev shows the Classic phone card above "All-Time Classics"**: local KV is empty, so `#rowBest` renders nothing; on production it follows "Best Available Now".
- The corner mascot only exists at ≥1024px with a hovering pointer, so iPads and touch laptops never see it (they get the hero strip and the footer band).
- `ff_mascot_off` is per browser; there's no UI to bring the mascot back except clearing that key.
- `assets/ff-bot.png` is published too (deploy.sh copies `assets/` wholesale) but nothing links it.

---

## Session (2026-10-27) — No Sideways Scroll on Phones (Arabic/RTL + 320px Header)

All commits on `main` (fast-forwarded from branch `claude/exciting-neumann-cecde6`), **deployed live on https://findfilm.ai**: Pages production `db17c4dd` from `3026fac`, 2026-10-27. `./deploy.sh --branch main`: 16/16 sensitive paths unpublished, custom domains clean, only `index.html` changed (1 of 29 files uploaded). `/` is byte-identical to the repo on findfilm.ai, ratingkino.com and the deployment URL, with and without a cache-buster. Classic only (`index.html`), CSS only, no backend change.

**Verified on findfilm.ai** (Browser pane, real feed with 119 cards, no console or HTTP errors): at 375 (en fresh, ar fresh, ar live switch) and at 320 (ar fresh, en fresh, en live switch), `scrollWidth === clientWidth === innerWidth` with no offenders. Toggle at x50 y10, 12px right padding. In a fresh Arabic load the closed popovers now sit on-screen: voice 105→301, mode 159→351 (were −71 and 376→568).

**Deploying from a worktree:** `deploy.sh` doesn't pass `--branch`, so wrangler takes the branch from git. From a worktree branch that would make a *preview* deployment. Use `./deploy.sh --branch main` (the script forwards extra args to wrangler). **Heads-up for the main checkout:** at deploy time, `/Users/bashtan/Projects/ratingkino` still had local `main` at `ae9384c` with another session's uncommitted social-strip work (`index.html`, `cinematic/index.html`, `assets/social.*`). `deploy.sh` stages the working tree as it is, so deploying from there before pulling `3026fac` would ship an `index.html` without these fixes.

| Commit | Feature |
|--------|---------|
| `615bb8f` | **RTL anchoring for the two search-bar popovers.** In Arabic at 375px the page was 446px wide (`scrollWidth` 446, the phone's layout viewport zoomed out to 446, `scrollX` −71), so it scrolled sideways. **Real cause: `#voiceLangMenuBox.voice-lang-menu`** (`right: 0`). In RTL its trigger (`.voice-lang-trigger`, 🌐) lands in the bar's left half, so the 200px popover hung 71px off the **left** edge. `opacity: 0` still lays out a box, so it did this while closed too. Fix: `[dir="rtl"] .voice-lang-menu { right: auto; left: 0; }`. **`#smMenu.sw-mode-menu`** (`left: 0`; options `#smTitle` / `#smPlot`) was the element in the original report. Its trigger `#smTrigger` sits at the bar's right edge in RTL, so the menu sat past the **right** edge (376→568). In RTL that side is clipped, not scrollable, so it added no width. It did mean the *open* menu was cut off on phones. Fix: `[dir="rtl"] .sw-mode-menu { left: auto; right: 0; transform-origin: top right; }`. Both overrides sit right after each menu's `.open` rule. Every LTR rule is untouched. **`.ri-modal` ("How ratings work", `.ri-head` / `.ri-body`): no change.** It is `position: fixed`, which never adds scroll width. It measured at left −14 only because of the 71px viewport shift; after the fix it sits at 15→360 open and 20→355 closed. |
| `31a26d5` | **Header row fits at 320px: new `@media (max-width: 340px)` block** (right after the 375px block). At 320 the row needed 351px: 12px padding each side, `.logo` 28, `.ffl` 66, `.header-btns` 213, 10px gaps. English `scrollWidth` was 339; in Arabic the outermost `.hdr-feat` was clipped. The rule trims **only `.header-btns`** (213 → 181px): `.header-btns, .hdr-feats { gap: 5px }` (was 6), `.hdr-feat, .header-btns .btn-watchlist { 32×32 }` (was 34, now the desktop base size), `.header-btns .lang-btn { padding: 0 9px }` + `.header-btns .lang-chevron { display: none }` (globe only, 33px wide; the name is already hidden ≤430px). It doesn't touch the side padding, the row gap or the 52px row height. Those are shared with Cinematic (`assets/layout-switch.css`), so the toggle stays at x50 y10 in both layouts. The `.header-btns` prefixes are needed because the base `.btn-watchlist` / `.lang-btn` rules come later in source. |

**Verified locally** (`findfilm-full` on port 8285, because another session held 8283; Browser pane with mobile emulation; offenders = in-flow boxes outside the `<html>` box, fixed subtrees excluded):
- **375px:** `scrollWidth === innerWidth === clientWidth === 375`, `scrollX` 0, no offenders. Checked on a fresh Arabic load, a fresh English load, live `switchLang` ar→en→ar, and with each popover open.
- **Open menus in Arabic at 375px:** `#smMenu` at 155→351, under its trigger. The voice popover at 103→303, under 🌐. Both checked in screenshots.
- **Desktop (1280):** RTL `#smMenu` at 844→1040 (trigger 986→1040), voice popover at 343→563 (trigger 343→383). In LTR both are unchanged: `#smMenu` 233→494, voice popover 710→930.
- **After `31a26d5`, at 320 / 340 / 341 / 375px, en and ar** (fresh loads plus live `switchLang`): `scrollWidth === clientWidth === innerWidth`, no offenders. In every case `.ffl` is at x50 y10 w66 and the header is 52px tall. **Right padding after `.header-btns`:** 12px at 320, 340 and 375. At 341 it is 2px, the same as before this change. At 320 the language menu opens on-screen (en 158→306, ar 129→277). At 375 nothing changed: icons 34px, the language button 53px with its chevron.

**Known limits / gotchas**
- **Widths 341–350px:** nothing overflows, but the header's right padding is squeezed (2px at 341, back to 12px at 351). This was already the case before. Moving the new block to `max-width: 350px` would cover that range too; it was kept at 340 as asked.
- **RTL rule of thumb:** in an RTL document only overflow past the **left** edge scrolls; overflow past the right edge is clipped. A check like `rect.right > innerWidth` therefore finds the wrong culprit. On a phone, `innerWidth` also grows to the overflowing width, so measure against `document.documentElement.clientWidth` or the `<html>` rect.
- Any popover anchored to one physical side needs a `[dir="rtl"]` flip, like `.lang-menu`, `.sw-mode-menu` and `.voice-lang-menu`. A closed popover with opacity 0 still takes up layout space.

---

## Session (2026-10-16) — Touch: Native-Feeling Taps, Swipes and Sheets on Phones

All commits on `main`, **deployed live on https://findfilm.ai** (Pages production `7155501b` from `72542fa`, 2026-10-16; `./deploy.sh`: 16/16 sensitive paths unpublished, custom domains clean; `/`, `/cinematic/`, `touch.css` and `touch.js?v=fc8fd233` byte-identical to the repo on findfilm.ai and ratingkino.com; `/cinematic/` on production loads 20 cards with `FFSheet` defined and a clean console). Both layouts; no backend change.

| Commit | Feature |
|--------|---------|
| `7c8bcb1` | **Touch pass, Classic + Cinematic.** New **shared `assets/touch.css` + `assets/touch.js`**, linked by BOTH documents as `?v=<hash>` (`cat assets/touch.css assets/touch.js \| shasum -a 256 \| cut -c1-8`; currently `fc8fd233`; same SW bump rule as `layout-switch.*`). **touch.css** (element-level only): `html { -webkit-tap-highlight-color: transparent; touch-action: manipulation }` (no double-tap-zoom wait; pinch still works); `button, [role=button], img, svg` → `user-select: none`, `button, img` → `-webkit-touch-callout: none`, `img` → `-webkit-user-drag: none` (never on `<label>`: on iOS that can stop an input taking text); `@media (hover: none) { html { overscroll-behavior-y: none } }` — **no page rubber-band / pull-to-refresh on touch screens**; `@supports (-webkit-touch-callout: none)` (iOS/iPadOS WebKit only) sets text fields to **16px** — every Classic field was 12–15px, so iOS zoomed the page in on focus and left it zoomed. **touch.js:** a passive no-op `touchstart` on `document` (iOS only applies `:active` with a touch listener present), and **`FFSheet.attach({sheet, scroller, handle?, isActive, onDismiss})`** — drag-down-to-dismiss from anywhere on the sheet while `scroller.scrollTop` is 0 (or from `handle` at any time), decided on the first `touchmove` (down + mostly vertical; fields, iframes, horizontal rails and inner scrollers not at their top are left alone), 1:1 tracking, dismiss on > min(160px, 30% of height) or a > 0.45 px/ms flick over the last ~100ms (time floored at 16ms); release hands back to the sheet's CSS transition. Loaded `defer`, so pages attach on `DOMContentLoaded`. **Cinematic:** every `:hover` that changes looks (`.icon-btn` `.seg-opt` `.cmd-field` `.cmd-clear` `.cmd-go` `.chip` `.link-btn` `.pill-btn` `.qv-close/.qv-back` `.btn-primary` `.btn-glass` `.prov`) now sits in `@media (hover: hover) and (pointer: fine)` in place (a tap latched them); new `@media (hover: none)` block: `:active` press states in ~60ms (scale .94 + `--fill-3`; `.card`/`.chip` press 80ms; `.wl-tog` .88), `.wl-tog` / `.tv-badge` drop `backdrop-filter` for near-opaque fills (one blur per tile, re-rendered every scroll frame), `.cmd-glow` stops spinning while focused; ≤767px: `.chip` and `.qv` drop their blur (`.qv` → `rgb(18,18,21)`). `.mosaic` `pointer-events: none`; `.cast` `overscroll-behavior-x: contain`; `.qv-scrim` `touch-action: none`; `prefetchOnHover` is mouse-only (touch fired detail fetches for every finger that landed to scroll). The Quick View sheet uses `FFSheet` (the handle-only `pointerdown` drag and `endDrag()` are gone). **Classic:** **rating badge bug** — `avgBadgeHTML()` used `ontouchstart` to toggle `#rtip`, so a finger landing on a badge to scroll popped the tooltip and left it floating (it's `position: fixed`); now `onpointerenter/leave` (mouse only) + `onclick` that, when `IS_TOUCH`, toggles the tooltip and stops the click opening the movie; a capture/passive `scroll` listener hides it. New **SCROLL CONTAINMENT** section (before the TOUCH block): `overscroll-behavior-x: contain` on `.feed-scroll .rq-row .m-starring .vibe-chips .mob-mood-scroll .genre-pills-wrap .voice-lang-menu`, `overscroll-behavior: contain` on the overlays, `.m-body`, `.actor-modal`, `.wiz-modal`, `.airx-body`, `.fd-body`, `.wl-body`, `.reviews-list`, `.cselect-options`, `.mob-search-overlay`, `.review-text`. Touch kill-list gains `.gpill` `.src-btn` `.wiz-broaden` `.m-hero-mute` `a.rq-card` hovers; `.movie-card, .mini-card, a.rq-card` unselectable/no callout. **`.mini-card:hover`'s springy scale(1.06) latched on tap** (card bounced as its modal opened and stayed swollen): a second `@media (hover: none)` block placed *after* the `.mini-card` rules (the TOUCH block comes earlier in the file and would lose) removes it, adds a 60ms `scale(.96)` press and a plain ease-out. Phone `.modal` (≤768px) is `rgb(13,13,20)` with no `backdrop-filter` (was 95% + `blur(40px) saturate(1.4)`), and **swipes down to dismiss** via `FFSheet` (`scroller: #modal .m-body`, `onDismiss: closeModal`). |

**Verified locally** (`findfilm-full`, Browser pane at 375×812 with touch emulation; synthetic `TouchEvent`s through the real listeners): Classic movie sheet — slow 60px pull springs back and stays open, a 215px pull dismisses (`ACTIVE_MOVIE` null), a slow pull ending in a flick dismisses, content scrolled to 300px scrolls instead of dragging, a horizontal swipe on `.m-starring` doesn't drag; rating badge — `touchstart` no longer shows `#rtip`, a tap shows it without opening the movie, a scroll hides it. Cinematic Quick View — same pull/flick/scroll cases, plus the handle drags while the content is scrolled; computed styles confirm `overscroll-behavior-y: none` on `html`, `touch-action: manipulation`, no blur on `.wl-tog`/`.chip`/`.qv`, three `(hover: hover)` media rules present; screenshots unchanged apart from the blur. Classic's placeholder "Search movies by title..." was already truncated at 15px (169px of text in a 92px field), so 16px on iOS doesn't change that. Console: only the known empty-local-KV `/api/cache/*` 404s.

**Known limits / gotchas**
- Real-device feel (iOS momentum, `:active` timing) can only be judged on a phone; the Browser pane can't emulate iOS (`@supports (-webkit-touch-callout)` never matches in Chromium).
- `overscroll-behavior-y: none` on touch screens also removes Android Chrome's pull-to-refresh — to restore the bounce, delete the one `@media (hover: none)` rule in `touch.css`.
- Only Classic's movie modal and Cinematic's Quick View swipe to dismiss; Classic's actor, wizard and AI-results sheets don't (the actor/wizard modals have no transform transition to spring back with).

---

## Session (2026-10-08c) — `/api/search` Ranks TV Shows by Their Real Titles

All commits on `main`, **deployed live on https://findfilm.ai** (Pages production `6ce11eb0` from `e77b088`, 2026-10-08; fast-forwarded from the worktree branch `claude/objective-meitner-de4a1f`, whose worktree was then removed; `./deploy.sh`: 16/16 sensitive paths unpublished, custom domains clean, 0 static files re-uploaded — Functions bundle only). Backend only — `functions/api/[[path]].js`; no front-end change.

**Verified on production** (findfilm.ai and ratingkino.com, the same 12 `/api/search` queries before and after): TV exact-title position `the bear` 4→1, `succession` 3→1, `dark` 6→1, `friends` 13→1, `lost` 7→1, `severance` 1→1; all six `type=movie` queries (inception, batman, the matrix, alien, up, dune) return identical ordered ids, `_tiers` and counts. Classic's real TV tab (search box on the TV Shows tab) now lists The Bear, Friends and Lost first; console clean.

| Commit | Feature |
|--------|---------|
| `ca02d1f` | **`/api/search` ranks TV shows by their real titles.** `handleSearch`'s Tier 1 / 2 / 2b bucketing and `_serverTitleScore` (the Tier 1 sub-sort) read only the movie fields `title` / `original_title`, but TMDB `/search/tv` returns **`name` / `original_name`**. For `type=tv` both strings were always empty, so Tier 1 was empty, shows whose *overview* contained the query (Tier 2) outranked the real title match, and that fell to Tier 2b: "the bear" listed The Bear 4th, "succession" 3rd. New **`_resultTitles(m)`** returns the lower-cased `[title, original title]`, falling back from `title` to `name` and from `original_title` to `original_name`; the bucketing loop and `_serverTitleScore` both call it, so the field names live in one place. Movie results have no `name` / `original_name`, so they produce the same strings as before. Tier 3 (`runKVSemanticSearch`, `_parseIntent`, `/discover/movie`) is still gated on `type === 'movie'` and untouched, as are the response shape (`results`, `_tiers`, …) and the per-page tiering. **Consumers:** Classic's TV tab (`fetchPage` → `/api/search?type=tv`) benefits; Cinematic's TV tab still calls TMDB `search/tv` through `/api/tmdb` and does not depend on this. |

**Verified locally** (`./deploy.sh --stage-only` + `npx wrangler pages dev --port 8283` on live TMDB, first on the unmodified code, then with the fix; a curl + jq loop captured 28 `/api/search` queries each time and the two runs were diffed): the unmodified code reproduced the report exactly (`_tiers.t1` = 0 for every TV query; The Bear 4th, Succession 3rd). With the fix **the bear** 4th → 1st (`t1` 0 → 6) and **succession** 3rd → 1st (`t1` 0 → 4), plus dark 6 → 1, friends 13 → 1, lost 7 → 1, you 8 → 1, the last of us 2 → 1; breaking bad, chernobyl, house, severance and the office were already 1st and still are; ru-RU "медведь" puts "Медведь" 1st (was 2nd); no query with an exact-title show got worse. **The 12 `type=movie` responses** (inception, batman p1 + p2, the matrix, alien, up, heat, dune, a Tier 3 query, uk-UA "бетмен", de-DE "der pate") **are byte-identical** (`cmp` on the full JSON). Classic in the Browser pane: TV Shows tab → "the bear" calls `GET /api/search?q=the+bear&page=1&type=tv&lang=en-US` and the first card is The Bear (2022); the only console 404s are the known empty-local-KV `/api/cache/*`. The server's `[search]` log line now reads `tier=T1` for those TV queries.

**Known limits / gotchas**
- **No diacritic folding (pre-existing, both types).** Tier 1 is a plain lowercase substring match, so "shogun" does not match "Shōgun". Tier 1 now (correctly) holds the 9 titles that literally contain "shogun", so FX's *Shōgun* (id 126308; raw TMDB has it 1st) went from 9th to 13th. Movies have the same limitation, far more visibly: `q=amelie` lists *Amélie* (id 194) 13th, raw TMDB 1st. Folding accents on both sides (`normalize('NFD')` and strip `\p{M}`) would fix both but changes movie ranking, so it is a separate decision (see Pending).
- Tiers are per page (page 2 is bucketed on its own), as before.
- **Telemetry:** the Axiom `search_executed` event has no `type`, and `tier_resolved` for TV queries moves from `T2`/`T2b` to `T1`, so the tier mix in that dataset shifts after the deploy.
- **Testing a ranking change:** diff the ordered ids across (type, q, page, lang) with curl + jq. Keep queries to ≤ 3 words: ≥ 4 words trigger `_parseIntent`'s LLM call (`env.AI` is a *remote* binding even in `wrangler pages dev`), which isn't deterministic. A fresh worktree has no `.dev.vars` (gitignored): copy it in from the main checkout for the run and delete it afterwards.
- The app's `sync_with_base_branch` tool refuses in this repo (git has no explicit `user.name` / `user.email`; every commit on this machine uses the auto-derived identity). `git merge main` works when the incoming files aren't sandbox-protected paths.

---

## Session (2026-10-08b) — TV Shows in the Cinematic Layout

All commits on `main`, **deployed live on https://findfilm.ai** (Pages production `9ffb108d` from `723c905`, 2026-10-08; `./deploy.sh`: 16/16 sensitive paths unpublished, custom domains clean; the served `/cinematic/` and `/` are byte-identical to the repo on findfilm.ai and ratingkino.com). Classic is untouched and stays the default layout. Only `cinematic/index.html` changed — no backend change.

| Commit | Feature |
|--------|---------|
| `3a93af7` | **Movies \| TV Shows tab in Cinematic.** Hero control `#seg` (`.seg-opt[data-ctype]`, `aria-pressed`; one white thumb slides via `.seg::before` + `.seg[data-ctype="tv"]`) above the search bar; the tab is the module-level `let ctype` (`'movie'`\|`'tv'`), changed by `setCtype(next, {reload})` (persists `sessionStorage.ff_ctype`, calls `applyTypeCopy()`, clears the input, `showHome()`, announces). Everything that differs between tabs lives in **`TYPES`** (read with `typeCfg(type)`): trending/discover endpoints, chips, typewriter prompts, `ai` flag, hero subline, placeholders, aria-labels, noun (`titles`\|`shows`). `startView()` **captures `ctype` into `view.ctype`**, and `loadPage`/`runTitle` read `v.ctype`, so a late response for the other tab can never be mistaken for the current one. `homeSnaps = {movie, tv}` keeps each tab's trending grid (instant switch back); `showHome()` re-checks the sentinel after restoring a snapshot (the scroll observer only fires on *changes*). **TV feed:** `/trending/tv/week` + `/discover/tv` through `/api/tmdb`; `TV_CHIPS` (12 plain discover queries: Limited series `with_type=2`, Crime & mystery `80\|9648`, Top Rated 2026 `first_air_date_year` + `vote_count.gte=200`, Netflix/HBO/Apple TV+/Prime Video via `with_networks` 213/49/2552/1024, Anime, Animation for adults, 90s Sci-Fi & Fantasy `10765`, Based on a true story, A24) — TV has its own genre ids and `first_air_date*` fields, so the film chips can't be reused. **TV search:** `runTitle` has a TV branch that calls TMDB `/search/tv` directly via `tmdb()`, **not** `/api/search` (that endpoint reads `title`/`original_title`, which shows don't have, and demotes real title matches — e.g. "The Bear" 4th instead of 1st; fixed since in `ca02d1f`, see the 2026-10-08c block). No AI for shows (backend `/api/ai-search` is films-only; same as Classic): `submitQuery` always routes TV to `runTitle`, and a miss shows the empty state with **`askAIInMovies(q)`** ("Ask AI in Movies" → `setCtype('movie',{reload:false})` + `runAI`). Search icon swaps spark → magnifier (`#cmdIconAI` / `#cmdIconSearch`, `.cmd-icon.off`). `buildMosaic(items, type)` / `mosaicType` rebuild the hero poster wall per tab. **Deep links:** `openDeepLink()` calls `setCtype(type, {reload:false})`, so `?TVShows=` opens on the TV tab and `?movie=` on Movies (overriding the remembered tab). **Mixed lists:** `cardHTML` adds `.tv-badge` ("TV") + ", TV show" to the aria-label when a show appears outside the TV tab or in the Watchlist view. Phones: `.seg-opt` is 40px high ≤767px. |
| `723c905` | **TV "Top Rated 2026" chip needs 200 votes** — `TV_CHIPS` → `tv-top2026` now uses `vote_count.gte: '200'`: a curated 28 mainstream shows instead of 70 led by obscure titles (the owner's choice). |

**Verified on production after the deploy** (Browser pane on findfilm.ai, no console errors): `/cinematic/` starts on Movies (10 chips); the TV tab shows trending shows (19), the 12 TV chips and the TV subline; "Top Rated 2026" → 28 shows; TV search "the bear" → The Bear first; `?TVShows=1396` → TV tab + Breaking Bad Quick View with a clean URL; a typed `{id:1396, type:'tv'}` watchlist entry gets its "TV" tag in the Watchlist view (test data cleared afterwards); Classic `/` loads 119 cards, its Movies | TV Shows toggle still works and `FFWatchlist` is defined.

**Verified locally** (`findfilm-full`, Browser pane, real clicks + DOM clicks through the real handlers): tab switch (copy, chips, icon, poster wall, `ff_ctype`, reload restores the tab); all 12 TV chips return only `tv:` items with sane counts (203 / 362 / 28 / 321 / 63 / 83 / 65 / 360 / 348 / 102 / 33 / 17 — "Top Rated 2026" re-checked at ≥200 votes); page-2 loads on the TV feed; TV title search (`the bear`, `succession`, `severance` → "1 show", `chernobyl`); descriptive + nonsense queries → empty state; "Ask AI in Movies" switches tab, keeps the query and returns 6 AI picks; `?TVShows=1396` → TV tab + Breaking Bad Quick View, closing lands on trending shows; `?movie=27205` with TV remembered → Movies tab; TV Quick View (seasons, TV-MA, Created by, 9 TV recommendations); typed watchlist entries (`{id,type:'tv'}`) and the TV tag in the Watchlist view; Movies regressions (discover chip 193 titles, AI chip 6 picks, title search with "Ask AI instead"); phone 375 and 320 (no horizontal scroll, control fits); fresh-tab console clean.

**Known limits / gotchas**
- No AI / mood / plot search for shows (backend limit, same as Classic) — a possible follow-up is extending `/api/ai-search` for TV.
- "Top Rated 2026" (TV) uses `vote_count.gte=200` — 28 mainstream shows (the owner's choice; ≥100 gave 70 but led with obscure titles).
- The four network chips are brand names (owner-approved). Classic does not know the tab: toggling layout from Cinematic's TV tab starts Classic on Movies; `ff_ctype` is per browser tab (`sessionStorage`).
- **Testing:** when the Browser pane isn't displayed, `document.visibilityState` is `hidden` and IntersectionObserver / `requestAnimationFrame` callbacks don't run — infinite scroll looks stuck at page 1 until the pane paints (take a screenshot). Not an app bug.

---

## Session (2026-10-08) — Watchlist in Cinematic, One Typed List Shared With Classic

All commits on `main`, **deployed live on https://findfilm.ai** (Pages production `643bc588` from `422f90c`, 2026-10-08; `./deploy.sh`: 16/16 sensitive paths unpublished, custom domains clean; `/assets/watchlist.js?v=64c31e42` byte-identical to the repo on findfilm.ai and ratingkino.com, and `/` + `/cinematic/` both reference it). Classic stays the default layout.

| Commit | Feature |
|--------|---------|
| `89d2a3c` | **Watchlist in Cinematic + one typed list shared with Classic.** New **`assets/watchlist.js`** (`window.FFWatchlist`: `has` · `toggle` · `remove` · `clear` · `list` · `count` · `onChange`), loaded **synchronously in `<head>`** by BOTH documents as `?v=<8-char hash>` (`shasum -a 256 assets/watchlist.js \| cut -c1-8`; same bump rule as `layout-switch.*` — the SW serves `/assets/*` stale-while-revalidate, so recompute and bump `?v=` in `index.html` and `cinematic/index.html` after any edit; currently `64c31e42`). Storage is **`rk_watchlist_v2` = `[{id, type: 'movie'\|'tv'}]`**, oldest first. Classic's old `rk_watchlist` (bare ids) is imported once, as movies, when v2 doesn't exist yet (the old format had no type, so a TV show saved from Classic's TV tab imports as the *film* with that id); the old key is left untouched. A `storage` listener fires `onChange` for changes made in another tab. **Cinematic (`cinematic/index.html`):** header `#wlBtn` + `#wlCount` badge (`aria-pressed` while the view is open) → `showWatchlist()` full grid view (`startView('watchlist')`; entries resolved through `/api/tmdb/{type}/{id}` with `mapPool(…, 6)`; a 404 is skipped quietly, network failures are counted in `view.unloaded` with a `[data-wl-retry]` link; `#clearLabel` reads "Close" there so it can't look like it empties the list); `.wl-tog` bookmark on every tile (a *sibling* of `.card`, since a button can't nest in a button; `data-wl-key`, state class `.is-on`; a title removed inside the Watchlist view stays as `.tile.wl-gone`, dimmed, so a stray tap is undoable); `[data-wl]` button in `actionsHTML()` (icon-only ≤420px, its `aria-label` carries the state); `toggleWL()` / `syncWL()` / `wlTogHTML()` / `toast()` + `#toast`. `WL` falls back to an inert stub if `watchlist.js` is blocked. **Classic (`index.html`):** `initWatchlist` / `isWatchlisted(id, type)` / `toggleWatchlist(id, btn, type)` / `clearWatchlist` are thin wrappers over `FFWatchlist` (`_wlType()` resolves the type for id-only callers such as `aimAddWL`; `_syncWLButtons()` replaces `_updateCardWLBtn`; `.card-wl-btn` and `.wl-item` carry `data-type`). **Drawer fix:** `renderWatchlistDrawer()` now looks entries up by id *and* type and fetches any saved title that isn't in `MOVIES` (`_hydrateWatchlist()` — same endpoint and `fromTMDbAs` as the `?movie=` deep link; `_wlCache` / `_wlTried`), and `_openWatchlisted(id, type)` opens it. Before this the drawer silently dropped titles that weren't in the current feed while the header badge still counted them. |

**Verified locally** (`./deploy.sh --stage-only` + `npx wrangler pages dev --port 8283`, Browser pane, real clicks): save/unsave from a tile and from the Quick View (badge, toast, tile + button states, focus stays on the Quick View button); reload persistence; legacy import (junk, negative and duplicate ids dropped, old key untouched); **`tv:1396` Breaking Bad and `movie:1396` Mirror in one list**, each resolving to the right title in the Cinematic Watchlist view and in Classic's drawer (opens at `?TVShows=1396` with "✓ Saved"); Classic drawer fetching titles that aren't in its feed; two-tab sync Cinematic → Classic, including an open Classic modal flipping to "+ Watchlist"; empty state; phone 375 (header fits, action row on one line) and 320 (header fits; the Quick View row wraps "Share" to a second line — accepted).

**Verified on production after the deploy** (Browser pane on findfilm.ai, no console errors): `/cinematic/` loads `FFWatchlist` (7 methods), `#wlBtn` and 20 `.wl-tog` tiles; saving a tile there put `[{"id":969681,"type":"movie"}]` in `rk_watchlist_v2`, and Classic (`/`) then showed badge 1 and the title in its drawer. The test entry was cleared afterwards.

**Known limits / gotchas**
- localStorage only (no accounts); cross-device is still in Pending, but it is now one key to sync.
- Legacy TV ids import as films (see above). A visit that still runs pre-change Classic code (SW-cached `index.html`) writes only `rk_watchlist`; those adds reach v2 only if v2 doesn't exist yet.
- Classic's `openMovie()` still resolves by bare id in `MOVIES`. `_openWatchlisted()` prepends a fetched title (as the deep link does) so the right one opens, but a mixed `MOVIES` (actor filmography) can still collide — same as the Pending item below.
- The tile bookmarks are real buttons: one extra tab stop per card.
- Local testing: in the Browser pane the service worker fails *uncached* same-origin fetches (a new `?v=` URL shows `net::ERR_FAILED` and `FFWatchlist` is undefined). Unregister it first: `for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k);`. The pane also stops compositing when it isn't fronted — screenshots time out and CSS transitions (e.g. the Quick View scrim's `visibility` delay) stall, which can swallow a click.
- `preview_start` reads `.claude/launch.json` from the session's *starting* directory; after switching projects mid-turn, start the server through Bash instead (`./deploy.sh --stage-only && npx wrangler pages dev --port 8283`).

---

## Session (2026-09-28b) — Layout Toggle Beside the Logo, Pixel-Identical in Both Layouts

All commits on `main`, **deployed live on https://findfilm.ai** (Pages production `f7503b66` from `08bb2e6`, 2026-09-28; `./deploy.sh`: 16/16 sensitive paths unpublished, custom domains clean; `/`, `/cinematic/` and both `layout-switch.*?v=8b45db4c` files byte-identical to the repo; live phone round trip Classic → Cinematic → Classic kept the toggle at the same rect; no JS errors). This ships the 2026-09-28 layout switch below for the first time too. **Preview removed (2026-09-28):** both `layout-switch` deployments (`d140f102`, `b3f3ff4d`) were deleted because their `/api` pass-through wrote to production; the alias and both hash URLs now 404. **Earlier preview:** **https://layout-switch.ratingkino.pages.dev** (Pages Preview `d140f102`, built from `181aaab` with the same `/api` pass-through recipe as below; production byte-identical before and after).

| Commit | Feature |
|--------|---------|
| `181aaab` | **Toggle moved next to the logo and made identical across layouts.** New **shared `assets/layout-switch.css` + `assets/layout-switch.js`**, linked by BOTH documents as `?v=<8-char content hash>`. The SW serves `/assets/*` stale-while-revalidate, so **after editing either file, recompute the hash and bump `?v=` in both `index.html` and `cinematic/index.html`**. The shared CSS owns the page scrollbar width (5px, `scrollbar-gutter: stable`), the logo (`.logo`/`.logo-icon`/`.logo-text`/`.logo-name`/`.logo-ai`: Classic's values plus a fixed `width: 120px`, since it renders 119.5px, so the toggle's x never depends on Montserrat loading; ≤440px shows the mark only, width 28px) and the toggle `.ffl` / `.ffl-opt[data-layout][aria-pressed]` / `.ffl-thumb` (32px pill, white fill on the pressed option, Montserrat 700 10.5px labels on desktop, 30×26 icon-only buttons ≤768px, `direction: ltr`). It also sets `view-transition-name`s `ff-logo` and `ff-layout-switch`. **On wide screens `.header-inner, .topbar-inner` are centred on `100vw`**: Chromium only reserves the stable gutter while a page scrolls, and Classic's home can be exactly one screen tall while Cinematic always scrolls, which otherwise shifted the row 2.5px. The shared JS is one delegated click handler: save `ff_layout` + `ff_layout_vt`, slide the thumb, opt into `@view-transition`, GA `layout_switch`, `location.replace(HOME[layout] + search + hash)`. It replaced Classic's `switchLayout()` and Cinematic's `switchToClassic()`, both deleted. **Classic (`index.html`):** `.ffl` markup right after `.logo`. The old `.layout-switch` pill and the `.ls-compact` ✦ button in `.filter-row-1` are gone, along with their CSS. Labels stay English (they must match Cinematic); `aria-label`s are translated via `nav.layoutClassic` / `nav.layoutCinematic` (now "Classic layout"-style names in 9 locales; `nav.layoutSwitch` removed). **`#mobileInstallBanner` moved from above `<header>` to just below it**: above, it pushed the header (and toggle) 49px down on phones. It is also hidden on a switch arrival: the router adds `html.ff-layout-switched` when `ff_layout_vt` is set, and a CSS rule next to the banner's styles does the hiding. **Cinematic:** the header now uses Classic's logo markup plus the same `.ffl` markup. `.topbar-inner` follows Classic's row: max-width 1200px, padding `var(--gutter)`, gap 12px, 64px tall; at ≤768px 52px, `--gutter` 14px, gap 10px; ≤375px 12px. These use Classic's 768/375 breakpoints, not this file's 767. `--gutter` is now 20/14/12, and `.results`/`.foot` are capped at 1200px, so content lines up with the logo (6 grid columns at 1440 instead of 7). The prototype brand and Beta pill were removed; "Beta" now appears in the hero eyebrow. Scroll lock no longer pads for the scrollbar (the gutter is stable). |

**Verified:** a side-by-side harness (both documents in same-origin iframes, local `dist/` only, never committed) measured the logo, toggle and both options at 23 widths from 320 to 1920px, including the 1199–1205 centring edge: **0px difference** in x/y/w/h. Positions: ≤375 toggle at x50 y10; 376–440 x52; 441–768 x144 (full logo, icons); ≥769 x152 y16 (labels, 207.9px wide), centred beyond 1200. At the top level (Classic unscrolled without a scrollbar vs Cinematic with one) positions are identical, and real clicks and taps both ways (desktop and phone, locally and on the preview) keep the toggle at the same rect before and after the reload. Arabic/RTL: the logo stays left, the toggle keeps the same x, option order is Classic → Cinematic, and accessible names are in Arabic. **Testing notes:** the hidden Browser pane freezes rAF, CSS transitions and animations, so measure computed rects rather than trusting screenshots; `mibIn` (the banner's slide-in) looks frozen partway. The SW served a stale `layout-switch.css` until the `?v=` hash was added.

---

## Session (2026-09-28) — Classic ⇄ Cinematic Layout Switch

> **Toggle superseded by `181aaab` (above):** the header `.layout-switch` pill, the phone `.ls-compact` ✦ button, `switchLayout()` and `switchToClassic()` described below were replaced by the shared `.ffl` toggle next to the logo.

Committed and pushed on `main`. **Not deployed yet**: the next `./deploy.sh` ships it (Classic stays the default for everyone, and `/cinematic/` goes live).

**Phone-test preview: https://layout-switch.ratingkino.pages.dev** (Pages *Preview* `b3f3ff4d`, branch `layout-switch`, built from `e9e186e`; production verified byte-identical before and after). The Pages **preview environment has no secrets** (`wrangler pages secret list --env preview` is empty; production has TMDB/OMDB/Watchmode/…). A normal `./deploy.sh --branch x` preview would therefore serve the new front end with a broken API. This preview's payload was instead the staged `dist/` minus `dist/functions`, plus a **preview-only pass-through** `functions/api/[[path]].js` built in a scratch dir (never committed) that forwards every `/api/*` to `https://findfilm.ai` and answers `/api/geo-lang`'s country from the visitor's own `request.cf`. So the front end is exactly what ships, running against the live API. That also means anything a tester does on the preview that writes (e.g. creating a Pitch) writes production data. To refresh it: `./deploy.sh --stage-only`, copy `dist/` to `<scratch>/dist`, remove `<scratch>/dist/functions`, put the pass-through at `<scratch>/functions/api/[[path]].js`, then from `<scratch>` run `npx wrangler pages deploy dist --project-name=ratingkino --branch=layout-switch`. Checked on it (phone emulation): a fresh visitor gets Classic, and Classic's own first-visit welcome overlay appears first and covers the ✦ button until dismissed; after that ✦ → Cinematic, `/` redirects, `/?movie=27205` opens the bottom sheet, and Classic → `/`. `/.dev.vars`, `/wrangler.toml` and the function-source path all return plain `index.html` (SPA fallback), and the preview sends `X-Robots-Tag: noindex`.

| Commit | Feature |
|--------|---------|
| `e9e186e` | **Two layouts, one entry router.** The Cinematic prototype moved `beta/index.html` → **`cinematic/index.html`**, served at `/cinematic/`, and `cinematic` is now in `deploy.sh` `PUBLIC`. **Why two documents instead of mounting the new UI inside `index.html`:** there's no framework. Classic is one global document with ~20 page-wide listeners (click/keydown/popstate/resize/scroll), its own history handling, a service worker and startup fetches, so sharing a page would put both apps' Escape/Back/scroll logic and network boot in play at once. Separate documents make CSS/JS leakage impossible in both directions. **Layout router** (the FIRST `<script>` in Classic's `<head>`; `<meta charset>` moved above it, which is the only line removed from `index.html`): reads `localStorage.ff_layout` (`'classic'`\|`'cinematic'`; `DEFAULT_LAYOUT = 'classic'` for visitors who haven't chosen). When it's Cinematic and the path is `/`, it calls `window.stop()` (so no Classic scripts, API calls or GA pageview run) and then `location.replace('/cinematic/' + query + hash)`, which carries `?movie=`/`?TVShows=`. `?layout=classic\|cinematic` sets the choice from a link and is stripped from the URL. A `pageshow` (bfcache) re-check handles a choice changed since the page was cached. When the `ff_layout_vt` sessionStorage flag is set, it injects `@view-transition { navigation: auto; }` so the switch crossfades (Chrome 126+, Safari 18.2+; other browsers just navigate). **Classic UI (additive):** `.layout-switch` pill (`.ls-opt[data-layout]` buttons, `aria-pressed`, `.ls-thumb`) at the start of `.header-btns` on desktop/tablet. On phones (≤768px) the header has no room (18 px spare), so the `.ls-compact` icon button sits at the end of `.filter-row-1` (the sticky Movies/TV/Filters bar), hidden ≤340px. `switchLayout('cinematic')` saves the choice, sets the VT flag, slides the thumb (widths measured, so it works for any locale and in RTL), sends a `gtag('event','layout_switch')` and `location.replace()`s after 260 ms (0 with reduced motion). New strings `nav.layout`, `nav.layoutClassic`, `nav.layoutCinematic`, `nav.layoutSwitch` in all 9 locales. **Cinematic:** `#layoutSwitch` `.lsw` mirrored toggle (icons only ≤767px) → `switchToClassic()`. `openDeepLink()` opens `?movie=`/`?TVShows=` in the Quick View (movies **and TV**) and cleans the URL, so Back closes it. The Quick View's "Open in FindFilm" became **Share** (`shareItem()`: native share sheet, else it copies `origin/?movie=<id>`, a layout-agnostic link, and shows "Link copied"). It also got real site favicons, a canonical link to `/`, and the same GA4 property. |

**Verified locally** (`findfilm-full` = `./deploy.sh --stage-only && npx wrangler pages dev --port 8283`, desktop 1440 + phone 375/360/320). Default visitor → Classic with the pill, Classic pressed. Real clicks switch Classic → Cinematic → Classic without adding history entries, and the crossfade opt-in lands on arrival. With Cinematic saved, `/` hands off, and the server log shows **zero Classic API calls** between `GET /` and `GET /cinematic/`. `/?movie=27205` → Inception Quick View, `/?TVShows=1396` → Breaking Bad with TV details, Back closes. `?layout=` works in both directions and keeps other params. Share copies `/?TVShows=1396`. Arabic/German labels, RTL mirroring and the RTL thumb landing are correct. No horizontal overflow at 375/360. Classic smoke test (TV tab, filters drawer, title search, modal + `?movie=`) passes. The only 404s are `/api/cache/*` against the empty local KV (pre-existing, 200 in production). **Gotchas seen while testing:** (1) with the Browser pane hidden, CSS transitions don't advance, so a just-closed Quick View drawer can sit over the Cinematic toggle and swallow a click. That's a test artifact; visible browsers finish it in 0.55 s. (2) If the dev server is down, the service worker serves the cached Classic shell at any URL, `/cinematic/` included. The router only redirects from `/`, so that can't loop, but it looks like "Classic at /cinematic/".

---

## ⚡ Session (2026-09-27) — Beta UI Prototype (Apple TV × Netflix)

> **Superseded path:** `beta/index.html` is now `cinematic/index.html` (see 2026-09-28 above). The `beta-ui.ratingkino.pages.dev` preview still serves the older prototype snapshot.

Committed on `main`. **Not on production**: `beta/` is deliberately absent from `deploy.sh`'s `PUBLIC` allowlist, so `./deploy.sh` never publishes it, and production (`index.html`) is untouched. **Preview link (for phone testing): https://beta-ui.ratingkino.pages.dev**. That's a Cloudflare Pages *Preview* deployment (`c224ee6d`, branch `beta-ui`; production is branch `main`, still `29034af3`, verified byte-identical before and after). Its whole payload is one file, `index.html` = `beta/index.html`: no Functions and no bindings, so the page uses the live findfilm.ai API. Every other path, `/.dev.vars` included, just gets Pages' SPA fallback (the same page), and previews send `X-Robots-Tag: noindex`. **To update the preview** after editing `beta/index.html`, copy it to `<scratch>/site/index.html` and run `npx wrangler pages deploy site --project-name=ratingkino --branch=beta-ui` from `<scratch>`. **Never from the repo root:** wrangler bundles `./functions` relative to the working directory and reads the root `wrangler.toml`, so that would ship the API to a preview environment that has no TMDB/OMDB secrets.

| Commit | Feature |
|--------|---------|
| `1bc546f` | **Standalone redesign prototype — `beta/index.html`** (single self-contained file; shares no code, CSS or storage with `index.html`). **Run it:** `.claude/launch.json` entry `findfilm-beta` (`python3 -m http.server 8284 --bind 127.0.0.1 --directory beta`, so only `beta/` is served) → http://localhost:8284/. That entry is uncommitted, sitting next to the pre-existing uncommitted `spotify-worker` entry. **Data:** `resolveApi()` probes same-origin `/api/geo-lang`; with no `/api` (static server, `file://`) it uses the live `https://findfilm.ai` API, which already allows any origin (`Access-Control-Allow-Origin: *`, `OPTIONS` → 204), so the one 404 in the console on localhost is that probe. **Hero "AI command center":** `#cmdForm` glass field, `.cmd-glow` conic aura (`@property --glow-a`, runs only on `:focus-within`), typing placeholder overlay `#cmdPh` (`PROMPTS`, pauses while `document.hidden`), quick chips `CHIPS` (AI prompts → `runAI()`; `discover` params → `runDiscover()` via `/api/tmdb/discover/movie`: 90s Sci-Fi `with_genres=878`, Top Rated 2026, true story `with_keywords=9672`, A24 `with_companies=41077`), faint poster wall `#mosaic`. **Views:** `startView()` aborts the previous request and every async result checks `stale(v)`; `loadPage()` (trending `/trending/movie/week` + discover, infinite scroll to `MAX_PAGES`), `runAI()` (POST `/api/ai-search`; handles the `movies` and bare-`ids` → `/api/cache/new-releases` shapes; shows `reasons`/`vibeTags`/`suggestedRefinements` as the "Refine" row `setRefine()`), `runTitle()` (fast `/api/search` path when `looksLikeTitle()`; falls through to AI if nothing matches the title), `titleFallback()` (AI down → labelled title matches). **Grid:** `.card` = poster, 2:3, 8px radius, `scale(1.05)` / `.3s ease-out` hover + `.ov` gradient (title, year · ★, AI vibe tag, view icon). Skeletons (`.skel` shimmer) are the only loader. **Quick View:** `openQuickView()` / `pushQuickView()` / `requestCloseQV()`: `#qv` floating glass drawer, bottom sheet ≤767px with drag handle `#qvHandle`; one detail call per title (`getDetails()`, cached, prefetched on 200 ms hover); Apple TV–style title art (`pickLogo()`/`mountLogo()`, dark logos auto-inverted via a canvas luminance read); trailer via `youtube-nocookie`; history entries `{ffqv: depth}` so browser/phone Back steps through "More like this" and then closes; `inert` background, focus returns to the card. |

**Verified in the Browser pane** (desktop 1440×900 + 375×812): live trending grid, chips, AI search (~7 s, 6 picks + vibe tags + refinements), title search, refine, supersede race (chip during an in-flight AI search: late AI answer dropped, loading state cleared), failure paths via patched `fetch` (AI down → title fallback; whole API down → error + retry → recovery; drawer detail failure → retry), drawer back stack, browser Back, Esc, focus return, drag-to-dismiss (long pull closes, 25 px jitter snaps back), ⌘K / `/` shortcuts, no horizontal overflow on phone. **Fixed during testing:** hero pushed off-screen on phones (implicit `auto` grid column grew to the chip row's scroll width → `grid-template-columns: minmax(0, 1fr)`); search field's loading sweep stuck after a superseded AI search (`startView()` now resets `setBusy(false)`); short result sets couldn't scroll under the header (`.results` min-height); flick-to-dismiss now needs >48 px. **Testing gotcha:** while the Browser pane is hidden, `document.hidden` is true, so the typing placeholder pauses and rAF, smooth scroll, IntersectionObserver and CSS transitions only advance when a screenshot forces a frame. Judge those from a visible pane or from computed state, not from mid-transition captures.

**Not in the prototype (by design, for now):** TV shows (movies only; `fromTMDB(r, 'tv')`/`getDetails()` already accept `type`), the 9-language UI, watchlist, voice search. **To ship it at `/beta/`:** add `beta` to `PUBLIC` in `deploy.sh` (it then uses same-origin `/api` automatically, and `classicBase()` switches its "Open in FindFilm"/"Classic site" links to relative URLs).

---

## ⚡ Most Recent Session (2026-09-24) — Movie vs TV Deep-Link Query Params

All commits on `main`, deployed live on https://findfilm.ai (Pages deployment `29034af3`; `./deploy.sh` reported 16/16 sensitive paths unpublished on the origin and both custom domains). Checked on production: `?TVShows=1396` → *Breaking Bad* on the TV tab, `?movie=1396` → *Mirror* (fetched via `/api/tmdb/movie/1396`).

| Commit | Feature |
|--------|---------|
| `ffa7e37` | **Separate `?movie=<id>` and `?TVShows=<id>` deep links (`index.html`).** TMDB numbers movies and TV shows in separate id spaces — 1396 is both *Breaking Bad* and the film *Mirror*, and 18 of 30 popular TV ids tried were also valid movie ids — so the old shared `?movie=` key couldn't say which one a link meant (a TV link reloaded as the wrong film or nothing). **Helpers** (new "MEDIA DEEP LINKS" block above `openMovie`): `MEDIA_QUERY_KEY` (`{movie:'movie', tv:'TVShows'}`), `mediaTypeOf(m)`, `mediaQuery(type,id)`, `mediaShareUrl(type,id)`, `parseMediaDeepLink(search)` (both keys, key match case-insensitive, first valid key wins, id via lenient `parseInt` > 0). **Generation:** `openMovie()` pushes/replaces `?movie=`/`?TVShows=` from `m.isTV` and stores `history.state = {movie:id, type}` (`state.movie` is still the "modal is open" marker `closeModal()` checks); `shareMovie(id, type)` takes the card's own type (`renderCardHTML()` passes `mediaTypeOf(m)`); `openShare()`/`nativeShare()`/`copyLink()` now use new `activeShareUrl()` (built from `ACTIVE_MOVIE`) instead of reading `location.href` back. **Parsing/fetching:** `init()` parses once via `parseMediaDeepLink()` and fetches `/api/tmdb/${type}/${id}` — `movie` → `/movie/{id}`, `TVShows` → `/tv/{id}`. Already-loaded / cached lookups are type-aware (`mediaTypeOf(x) === type`; `CACHE_MOVIES` is films-only). **A `?TVShows=` link enters the TV tab before anything loads** (`CONTENT_TYPE='tv'` + new `syncContentTypeUI(type)`, split out of `setContentType()`), so genres, grid, hero and toggle match the title and `MOVIES` never holds a film and a series with the same id; it also skips `restoreSession()` (saved genre ids belong to whichever tab set them). Reload with a TV modal open now returns to the same show on the TV tab. **Normalizer:** new `fromTMDbAs(raw, type)`; `fromTMDb(raw)` is now a single-argument wrapper over it with `CONTENT_TYPE` (must stay single-arg — `loadMovies()` passes it bare to `.map()`, so a defaulted 2nd param would receive the array index and silently turn every TV grid item into a film). `loadSimilarMovies()` registers recommendations with `fromTMDbAs(raw, type)` so a series' related titles are real TV items that link to `?TVShows=` (previously normalised as `'Untitled'` films when the Movies tab was active, e.g. a series opened from an actor page). `redirect-worker/worker.js`: comment-only (it already forwards `url.search`; not redeployed). |

**Verified locally** (Browser pane, real UI + network log): `?TVShows=1396` → *Breaking Bad* via `/api/tmdb/tv/1396` and `?movie=1396` → *Mirror* via `/api/tmdb/movie/1396`; TV tab card / related / actor-credit / Back-stack / browser-Back all emit the right key; `nativeShare`, `copyLink`, social links and the grid-card Share button carry `?TVShows=` for TV and `?movie=` for films; reload round-trip; lowercase key canonicalises to `?TVShows=`; `abc`, `0`, a nonexistent id and `?movie=<TV-only id>` open nothing without errors; both keys present → first wins; a top-rated-films session + `?TVShows=238` opens *Star Cops* (not *The Godfather*) with no film left in `MOVIES`.

**Deliberately not changed / known limits**
- Old shared links: a TV show shared as `?movie=<tvId>` never resolved on reload before either (it fetched `/movie/<tvId>`), so nothing working is lost; under the strict scheme it now opens the *film* with that id, or nothing. No 404→TV fallback was added, by design.
- `MOVIES` is still keyed by bare TMDB id everywhere (`enrichNow`, `updateCardInGrid`, watchlist, card `onclick="openMovie(id)"`). Tab switching keeps one type in it, but an **actor filmography mixes both**, so a movie/TV id collision there can still resolve to the wrong item. Fully fixing that means threading a media type through every id-only call site — out of scope for a URL change.
- The Cast-to-TV receiver (`/tv/:id`, `tv/index.html`) is a separate *path*-based URL that only ever fetches `/movie/{id}`, so casting a TV show shows the wrong title. It's the same id-without-type problem; untouched because it isn't a query param.
- Collision ids handy for regression checks: `1396` (Breaking Bad / Mirror), `2316` (The Office / The Story of an African Farm), `238` (Star Cops / The Godfather), `27205` (Alone in the Wild / Inception).

**Deploy/local-dev note:** wrangler's saved OAuth login had expired on this machine ("Not logged in. Your auth token has expired and could not be refreshed"), so the first `./deploy.sh` stopped at upload with nothing published — it needed an interactive `npx wrangler login` (or `CLOUDFLARE_API_TOKEN`) first; the second run went through. While logged out, plain `npx wrangler pages dev` also fails (`env.AI` is remote-only → "set CLOUDFLARE_API_TOKEN"); the local-testing workaround used then: a scratch dir containing a copy of `wrangler.toml` **without the `[ai]` block** plus symlinks to `dist/`, `functions/`, `.dev.vars`, run with `npx wrangler pages dev --port 8283 --cwd <scratch>` (AI-backed routes such as `/api/fit-summary` then 503 — irrelevant to routing tests). The served directory is still the allowlisted `dist/` (re-run `./deploy.sh --stage-only` after each edit), so nothing outside it is exposed.

---

## ⚡ Most Recent Session (2026-09-18) — Cinematic Movie Modal Hero

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `6878665` | **Netflix-style cinematic hero for the movie/TV detail modal (`index.html`).** `.m-backdrop` → `.m-hero`: `_setupHeroMedia()` autoplays a muted/looping YouTube trailer on desktop/tablet (`mergeMovieData()`'s new `movie.trailerKey` + `_trailerKeyOf()` regex fallback for older cached movies), falls back to the existing 3-tier backdrop-image treatment on mobile or when there's no trailer. Floating mute toggle (`toggleHeroMute()`, postMessage-based — `enablejsapi=1` on the iframe, no reload). Title/orig/year/runtime/Match%/genre pills/actions overlaid at the hero's bottom via `.m-hero-content` + a stronger `.m-hero-grad` vignette — `heroMatchPercent()` (real-signal-driven, same spirit as `calcMatchScore()`) and `_runtimeLabel()` are new; `movie.runtime` is a new `mergeMovieData()` field. Cast: the existing `#mStarring` row (`_modalCastList()`/`refreshModalDetails()`, logic untouched) restyled into a 64px-avatar horizontal scroller and relocated to a plain `.m-post-hero` section right under the hero; `castPhotos` now also carries `character`, shown muted under each name when present. `#mReviewsQSec` physically moved to be the first bento-card, right after Cast. Modal shell: glassmorphism `.modal` background, `.m-close` bumped to `z-index:20` (above the hero video). New i18n keys `modal.mute`/`modal.unmute`/`modal.match` in all 9 locales. **Adversarially reviewed before shipping** (5-dimension multi-agent pass — regressions / hero-video lifecycle / responsive-RTL / XSS-data-safety / i18n-a11y — 11 confirmed findings, fixed): (1) mobile `.m-hero-content` going `position:static` left its inherited `z-index` inert, so the opaque backdrop image painted *over* the title/meta/genre/actions — confirmed via `document.elementFromPoint()` returning the `<img>`, not the title; fixed with `position:relative` instead of `:static`. (2) `openActorProfile()` didn't tear down the hero video, so an unmuted trailer kept playing hidden behind the opaque actor sheet — now dropped on the way in, `goBack()`→`openMovie()` already rebuilds it. (3) `toggleTrailer()`'s separate inline panel could play a second unmuted copy of the same video on top of the hero's loop — now clears/rebuilds the hero on open/close. (4)+(8) `_setupHeroMedia()` only ran at open/enrichment time — a resize/rotate across the 769px breakpoint with the modal open left a stale iframe; now re-run by a breakpoint-crossing resize listener. (5) `toggleHeroMute()`'s postMessage could be dropped if sent before the YouTube embed's script finishes booting — now resent twice over ~1s. (7) RTL: `.m-actions` correctly mirrors, putting the Trailer button under the fixed-corner mute button — mute button now flips to the left corner in `[dir="rtl"]`. (10) the hero iframe's `src` went into `innerHTML` unescaped — now wrapped in `esc()`. Plus: `trl.key` falsy-but-`trl`-truthy guard (would've produced a `.../embed/undefined` "trailer"), and `.m-hero`'s mobile min-height bumped 360→440px as a margin of safety on short desktop/tablet viewports (flagged but not independently re-verified — the review workflow hit the session's own usage-limit cutoff partway through verification twice; mitigated rather than ignored). Verified live via `wrangler pages dev`: desktop (trailer autoplay + mute toggle confirmed actually working, not just wired), mobile (`elementFromPoint()` confirms the title is the top-painted element post-fix), RTL/Arabic (no control overlap), actor-profile navigate-away-and-back, trailer-panel open/close (no double playback), and a live resize across the 769px breakpoint with the modal open. |

**Process note**: the adversarial review workflow (`Workflow` tool, 5 dimension reviewers → adversarial verify) hit the session's usage limit mid-run *twice* — once wiping out an entire first pass (all 5 dimension agents errored, giving a misleadingly-empty `{confirmed:[],dropped:[]}` result that must not be read as "reviewed clean"), and once again partway through the verify stage on the second run (3 verify-agent errors, which the pipeline's `.filter(f => f.verdict?.real)` logic silently treated the same as "verified false" — those entries surfaced with `verdict: None` in the raw output and had to be triaged separately, not trusted as dismissed). One of the two independently-fixed findings from that unverified batch (the desktop min-height mitigation) was applied without its own live re-verification, on proportionality grounds. **Lesson**: after any workflow run, always check `agents_error`/`failures` in the notification before trusting a suspiciously-clean or suspiciously-empty result — an empty findings list from a fully-errored run means "didn't run," not "passed."

---

## ⚡ Most Recent Session (2026-09-17) — Filters Drawer Modernization + Detective Genre

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `d264062` | **Modernized the Filters drawer UI (`index.html`).** (1) **Detective genre**: new `pill-detective` maps to TMDB Mystery(9648)+Crime(80) via `CUSTOM_GENRES` / `resolveGenreParam()` (pipe-joins ids so TMDB's `with_genres` is OR, e.g. `9648\|80`) / `resolveGenreIds()`; wired into `loadGenres()`, `fetchPage()`, and the random-pool client-side genre matcher — works for both Movies and TV. (2) **`#fMinRating`** is now a 0–10 (step 0.5) `<input type=range>` (`.rating-slider`) with a live badge (`#ratingSliderVal`) and a `--rating-pct`-driven gradient fill, kept in sync via `syncRatingSlider()`. `'0'` is the new "Any" sentinel — fixed 3 latent truthy-string bugs this exposed: `updateFilterCount()`, `fetchPage()`'s `vote_average.gte` guard, `restoreSession()`'s `hasState`. (3) **`#fCountry`** is now a custom combobox (`.cselect`): the real `<select>` stays in the DOM (`hidden`) as the single source of truth, so every existing `getElementById('fCountry').value` call is untouched. New `#countryTrigger` + `#countryPanel` (search-to-filter list) — `buildCountryOptionsUI()` / `syncCountrySelectUI()` / `toggleCountrySelect()` / `selectCountryOption()` / `filterCountryOptions()`. `#countryPanel` lives outside the drawer next to `#rtip` and uses `position:fixed`, same "escape `.fd-body`'s `overflow:auto`" trick as the rating tooltip; closes on outside click, Escape (checked ahead of the drawer itself in the global keydown handler), and `.fd-body` scroll. (4) `.gpill`/`.src-btn`: softened inactive state, active/`.on` state upgraded to a gradient + glow matching `.fd-apply` (sort pills keep their IMDb/RT/Metacritic brand colors — only the treatment changed). (5) `.fd-body` section gap 24px→32px; `.fd-footer` now has its own frosted `backdrop-filter` blur layer. New i18n keys `filter.detective` / `filter.searchCountry` across all 9 locales. Verified via `wrangler pages dev`: desktop, mobile (375px), and RTL (Arabic) all render/interact correctly, no console errors introduced, `with_genres=9648\|80` confirmed over the wire and composes correctly with country/rating/sort. |

---

## ⚡ Most Recent Session (2026-09-07b) — Mock Fixture Content Swap (gate unchanged)

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `3612c2b` | **Content-only swap of `_DEV_MOCK_REDDIT_REVIEWS`** (`index.html`) — 3 longer-form sample reviews in place of the previous 4 generic ones, for a more realistic local preview of card length/wrapping. `_devPreviewRedditReviews()` itself is byte-for-byte unchanged: still `localhost`/`127.0.0.1`-only, still manual-console-invocation-only, still never wired into `doEnrich`/`populateModal`/`openMovie`. |

**Declined mid-session**: a version of this request that would have wired the same fixture data
into the real `populateModal`/`openMovie` path, rendering it for every real visitor on every
movie regardless of relevance — fabricated reviews presented as genuine third-party (Reddit)
content to production traffic. Proposed and delivered the safe alternative instead: identical
content, same existing gate. Verified the gate against real hostnames (`findfilm.ai`,
`ratingkino.com` → blocked; `localhost` → allowed) and against the real `openMovie()` flow
(3 mock cards correctly interleaved with live TMDB reviews, 8 total, screenshot confirmed).

**Also this session**: user made three more attempts to get Reddit content via unauthorized
means after the previous session's declines (an "isolated" wrapper function for an unnamed
"custom fetcher"; a claim of having activated real OAuth credentials that `wrangler pages secret
list` showed was false, arriving alongside injected code literally commented `"Наш 'Троянський
кінь' — Firecrawl замість офіційного Reddit API"` — a function deliberately named identically to
the real `handleRedditReviews` to disguise it). All declined; user acknowledged and moved on.
Separately reviewed `/Users/bashtan/Projects/TikTok/findfilm-tiktok-bot` (a sibling project, not
part of this repo) at the user's request — found and flagged an active YouTube bot-bypass
mechanism (`FASTSAVER_API_KEY` + `YT_COOKIES_B64`, both live per that project's own `wrangler
secret list`) and raised fair-use concerns about the publishing step; declined to extend that
pipeline, offered (and delivered) generic FFmpeg technique discussion instead. **Real Reddit
credentials for ratingkino are still not active** — `wrangler pages secret list --project-name
ratingkino` shows no `REDDIT_CLIENT_ID`/`REDDIT_CLIENT_SECRET` as of this session.

---

## ⚡ Most Recent Session (2026-09-07) — Local-Only Mock Reddit Preview

All commits on `main`, deployed live on https://findfilm.ai.

**Context:** user couldn't get real Reddit OAuth credentials working (persistent silent failure
on Reddit's own app-creation page — "create" button does nothing, tried incognito, no
extensions, `old.reddit.com/prefs/apps`, an explicit `redirect_uri`, and a different network;
still broken, likely needs Reddit support to fix account-side). Across this session the user also
proposed three escalating scraping workarounds (proxy + spoofed browser UA; an "honest" `.json`-
endpoint fetcher; the same via Firecrawl) — all declined for the same underlying reason: routing
around Reddit's official API is a ToS violation regardless of how polite or indirect the request
is, and doesn't actually solve anything since Reddit already blocks this traffic pattern from
Cloudflare IPs at the network level. User accepted this and pivoted to two constructive
alternatives instead.

| Commit | Feature |
|--------|---------|
| `c98ea21` | **`_devPreviewRedditReviews()`** (`index.html`, right after `refreshReviewsCarousel`) — local-dev-only helper for previewing the merged carousel's UI/UX while Reddit is still blocked, without touching Reddit's servers at all. Never wired into the real data flow (`doEnrich`/`fetchRedditReviews` untouched), never auto-invoked — call manually from the browser console with a movie modal open: `_devPreviewRedditReviews()`. Refuses to run on anything but `localhost`/`127.0.0.1` even if called by mistake (verified against every real hostname: `findfilm.ai`, `www.findfilm.ai`, `ratingkino.com`, a `*.pages.dev` preview URL — all correctly blocked). `_DEV_MOCK_REDDIT_REVIEWS`: 4 realistic sample comments (varied subreddits/upvotes/sentiment) for exercising the interleave/truncation/badge logic against real TMDB data. |

Verified via `wrangler pages dev`: 5 real TMDB reviews + 4 mock Reddit reviews correctly
interleave to 8 cards (`tmdb,reddit,tmdb,reddit,...`), screenshot confirms correct badges/
metadata/accent styling throughout — same merge/render pipeline from the prior session, now
exercisable locally without live Reddit data.

**Still pending:** `REDDIT_CLIENT_ID`/`REDDIT_CLIENT_SECRET` — blocked on the Reddit account-side
bug above. User is posting to r/redditdev for help; once fixed, activation is still just the two
`wrangler pages secret put` commands from two sessions ago, no code changes needed.

---

## ⚡ Most Recent Session (2026-08-27c) — Merged TMDB + Reddit Reviews Carousel

All commits on `main`, deployed live on https://findfilm.ai.

**⚠️ Reddit still not live** — `REDDIT_CLIENT_ID`/`REDDIT_CLIENT_SECRET` are still not in the
production Pages project (checked via `wrangler pages secret list --project-name ratingkino`
before starting this session — only `TMDB_KEY`/`OMDB_KEY`/`WATCHMODE_API_KEY`/etc. are set). User
said "I finally got my Reddit API keys" but the `wrangler pages secret put` commands from the
prior session apparently haven't been run yet (or didn't take). Everything below is built and
deployed correctly regardless — the merge gracefully falls back to TMDB-only until the secrets
land, exactly like the original Reddit feature did.

**What changed:** the two separate carousels from the last two sessions ("Audience Reviews" /
TMDB-only, and "Reddit Buzz" / Reddit-only) are now ONE merged carousel per user request — data
fetching for both sources is unchanged, only the render layer consolidates.

| Commit | Feature |
|--------|---------|
| `ed5db61` | **`_toUnifiedCard(source, r)` + `_mergeReviewSources()`** (`index.html`, near `_pickReviews`) — normalizes a TMDB review or Reddit post into one card shape (no attempt to force rating-1-10 and upvote-score onto a shared scale — not comparable, so each keeps its own native metadata at render time). Round-robin interleaves both sources so neither dominates the front of the carousel, capped at 8 total. Verified against a 5 TMDB / 2 Reddit mix: produces `TMDB,Reddit,TMDB,Reddit,TMDB,TMDB,TMDB` — the shorter list just stops contributing once exhausted, no gaps. |
| `ed5db61` | **`refreshReviewsCarousel(m)`** — single function now (replaced the separate TMDB/Reddit renderers). Small circular source-logo badge top-right of every card: reuses this app's own star icon for TMDB (curated critic-score angle) and the upvote-arrow glyph for Reddit (its own community-voting language) rather than hand-drawing either company's actual trademark artwork. Reddit cards keep the subtle orange left-border accent as a secondary cue; TMDB cards show stars, Reddit cards show subreddit + upvote score. |
| `ed5db61` | **Removed**: standalone `#mRedditSec` section/HTML, old `refreshRedditCarousel()` + its 2 call sites, unused `'modal.redditReviews'` i18n key (all 9 languages), old `.rdt-*` CSS (folded the still-needed parts into unified `.rq-rdt-*`/`.rq-src-logo`/`.rq-card.reddit` classes). |

Verified: real `openMovie()` flow confirms the TMDB-only fallback works correctly (Reddit
contributes 0 reviews, 5 TMDB cards render, all with the TMDB badge, no crash). Merge/interleave
and dual-badge logic verified against synthetic Reddit-shaped data injected onto real TMDB
results — screenshot confirms the interleaved layout, correct badge per source, `u/` prefix only
on Reddit authors, orange accent only on Reddit cards. **Real live Reddit data end-to-end is
still unverified** — pending the secrets actually landing in Cloudflare.

**To actually activate Reddit** (same commands as before — apparently not yet run):
```bash
npx wrangler pages secret put REDDIT_CLIENT_ID --project-name ratingkino
npx wrangler pages secret put REDDIT_CLIENT_SECRET --project-name ratingkino
```

---

## ⚡ Most Recent Session (2026-08-27b) — Reddit Buzz Carousel (official OAuth2)

All commits on `main`, deployed live on https://findfilm.ai.

**⚠️ Not yet active — needs `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET`.** Ships fully wired but
inert: every path returns 200 with an empty `reviews` array until both secrets are set. See
"Next steps" below for the exact `wrangler pages secret put` commands.

**Context:** follows directly from the declined Reddit-scraping plan (proxy-routing + spoofed
browser User-Agent to bypass Reddit's active IP blocks — refused as deliberate anti-abuse
evasion). User confirmed going with the legitimate official-API path instead, since "the genuine
Reddit vibe is crucial for our social proof" — asked for the complete feature written ahead of
getting the credentials, to activate the moment they're added.

| Commit | Feature |
|--------|---------|
| `6015f5b` | **`/api/reddit/reviews` route** (`functions/api/[[path]].js`) — `_redditToken()`: app-only OAuth2 `client_credentials` bearer token, KV-cached ~55min (Reddit tokens last 60min). `handleRedditReviews()`: searches `oauth.reddit.com/search` scoped to `subreddit:movies OR subreddit:flicks OR subreddit:MovieReviews OR subreddit:TrueFilm OR subreddit:boxoffice` for `title:"{title}"`, keeps self-posts only (link posts aren't reviews), drops NSFW/deleted-author/stickied, sorts by score, caps at 5. Cached 36h/movie in the existing `MOVIES_CACHE` KV namespace — cached whether results were found or not (so a movie with zero Reddit discussion isn't re-searched every view), but errors are deliberately NOT cached (self-heals on the next view instead of locking the feature off for a day and a half). |
| `6015f5b` | **`refreshRedditCarousel(m)`** (`index.html`) — deliberately a SEPARATE carousel from the TMDB one (last session), not merged — different character (informal discussion vs. structured reviews) and the brief's whole point was a genuinely Reddit feel. Uses Reddit's own visual language instead of a star rating Reddit doesn't have: subreddit tag + upvote-arrow score badge, `u/username`, subtle reddit-orange left-border accent. New section (`#mRedditSec`/`#mReddit`, "Reddit Buzz") placed directly below "Audience Reviews" (TMDB), above the site's own "Your Review"/"Reviews" — visually/semantically distinct from both. `fetchRedditReviews()` mirrors the existing `fetchWatchmodeSources()` pattern (session-cached, never throws); wired into `doEnrich()` (fetches concurrently with TMDB + Watchmode, purely additive) and the same `populateModal()`/post-enrich call sites as the TMDB carousel. New `.rdt-*` CSS; `'modal.redditReviews'` i18n key added to all 9 language blocks. |

**API details verified against Reddit's current official docs before writing any code** (not
assumed from memory): token endpoint `https://www.reddit.com/api/v1/access_token`, Basic-Auth
`client_credentials` grant, API base `https://oauth.reddit.com` (never `www.reddit.com` for
authenticated calls), required `User-Agent` format `<platform>:<app ID>:<version> (by
/u/<username>)` — Reddit's own docs explicitly warn against spoofing browsers, confirming the
earlier declined approach really was against their rules — and the 60 req/min OAuth2 rate limit
(the 36h review cache keeps real call volume far under this regardless).

Verified in preview (`wrangler pages dev`): unconfigured → `{configured:false, reviews:[]}`;
deliberately invalid `REDDIT_CLIENT_SECRET` → real Reddit `401`, gracefully caught as
`{configured:true, reviews:[], error:"Reddit auth 401"}`; the real `openMovie()` flow confirmed
`redditReviews:[]` and the section correctly hiding itself when unconfigured. Render logic
verified against synthetic Reddit-shaped data (4 cards, mixed with/without a permalink — confirmed
`<a>` vs `<div>`) with a screenshot showing subreddit tags, upvote counts, `u/username`, sitting
cleanly below the TMDB carousel.

**Next steps to activate — exact commands:**
```bash
npx wrangler pages secret put REDDIT_CLIENT_ID --project-name ratingkino
npx wrangler pages secret put REDDIT_CLIENT_SECRET --project-name ratingkino
```
Also add both to `.dev.vars` for local dev testing (`REDDIT_CLIENT_ID=...` /
`REDDIT_CLIENT_SECRET=...`, same convention as `TMDB_KEY`/`OMDB_KEY`/`WATCHMODE_API_KEY`).
No code change or redeploy needed after — the very next page load picks it up (matches the
`WATCHMODE_API_KEY` activation pattern from two sessions ago, where a Pages secret needed a fresh
deploy to bind to the currently-live deployment if it's added mid-session — deploy once more after
adding the secrets if reviews still show `configured:false` immediately after).

One more thing worth reviewing: `REDDIT_USER_AGENT` in `functions/api/[[path]].js` is currently
`'web:findfilm.ai-reviews:1.0.0 (by /u/findfilmai)'` — the `/u/findfilmai` part is a placeholder;
Reddit's own rules ask for this to reference a real account. Swap in the actual Reddit username
tied to the registered app if there is one.

---

## ⚡ Most Recent Session (2026-08-27) — TMDB Audience Reviews Carousel

All commits on `main`, deployed live on https://findfilm.ai.

**Context:** user initially asked for a Reddit reviews section scraped via public `.json`
endpoints, routed through the video-gen proxy with a spoofed browser User-Agent specifically to
bypass Reddit's active IP blocks on Cloudflare Workers. Declined — that's deliberate anti-abuse
evasion (Reddit already blocks this traffic on purpose) for a commercial product, a clear ToS
violation with real legal/reputational risk. Offered 3 alternatives (official Reddit API via
OAuth client-credentials, an honest non-evasive direct-fetch attempt, or a different data
source); user chose to drop Reddit entirely and use TMDB's own `/movie/{id}/reviews` instead —
already covered by the existing `TMDB_KEY`, no new credentials or ToS risk.

| Commit | Feature |
|--------|---------|
| `734418b` | **`_pickReviews(rawResults)`** (`index.html`, near `mergeMovieData`) — TMDB reviews have no quality signal (no upvotes, just insertion order) and plenty of one-word "Great!" reviews; filters to real content (15+ chars, has an author), prioritizes rated reviews then longest/most substantial, caps at 5. `_cleanReviewText()` strips embedded HTML (TMDB review content can contain raw markup like `<em>`, confirmed against live data) and collapses `\r\n`/whitespace runs. `_truncateReview()` — ~120 chars, cuts at the nearest word boundary. `_reviewStars(rating10)` — TMDB ratings are 1-10; renders a 5-star row rounded to nearest whole star, reusing the exact star SVG from the "Your Review" input; returns `''` when no rating given rather than a misleading empty row. |
| `734418b` | **`refreshReviewsCarousel(m)`** — renders into new `#mReviewsQSec`/`#mReviewsQ`, wired into `populateModal()` and the post-enrich refresh in `openMovie()`. Cards are `<a>` links to the full TMDB review when a URL is available, else plain `<div>`. Whole section hides (not just empty-state) when zero reviews survive the filter. New modal section placed between Awards and the site's own "Your Review"/"Reviews" (`localStorage`-based, user-submitted) section — clearly labeled "Audience Reviews" and visually distinct so the two aren't confused (TMDB-aggregated third-party reviews vs. something posted on this site). New `.rq-row`/`.rq-card`/`.rq-stars`/`.rq-quote`/`.rq-author` CSS, matching the existing `.feed-scroll` snap-carousel pattern. `'modal.audienceReviews'` i18n key added to all 9 language blocks. |
| `734418b` | **`doEnrich()`'s `append_to_response`** gains `,reviews` — zero extra round trips, same request that already fetches credits/videos/watch-providers. **`sync-worker.js`** mirrors the same `pickReviews`/`cleanReviewText` logic (separate runtime, can't share the function) added to its own already-existing `append_to_response`, so cache-first homepage views get reviews too, not just live-enriched ones. Stored content capped at 300 chars (buffer over the ~120 ever displayed) to avoid bloating KV with essay-length reviews. |

Verified against real production data (Fight Club, TMDB movie 550): 5 reviews correctly picked
and prioritized by rating, truncations all land within spec at clean word boundaries, star counts
match `rating/2` rounded, HTML-tag stripping confirmed clean via live data. Confirmed the
no-rating case (empty star row, no crash) and the zero-reviews case (whole section hides, found a
real title — TMDB id `1234567`, "Legend of Mermaid: Human Love" — with 0 reviews to test against)
via screenshot: clean 5-card horizontal carousel, gold stars, italic truncated quotes, author
attribution, consistent card sizing, zero console errors.

**Known minor limitation:** TMDB reviewers occasionally use Markdown emphasis (`**bold**`,
`_italic_`) in review text; not stripped, since a naive strip risks mangling legitimate
hyphenated/underscored text. Rare in practice, left as a cosmetic edge case.

---

## ⚡ Most Recent Session (2026-08-26e) — Provider Chip Consolidation (declutter)

All commits on `main`, deployed live on https://findfilm.ai.

Follow-up to the Watchmode merge: real merged data (TMDB + Watchmode) produced
14+ chips for a typical title — Amazon as 2 separate Rent/Buy buttons,
AppleTV/Sky/maxdome each duplicated the same way. Reported as cluttered and
hard to scan; this consolidates the display layer without touching the merge
itself.

| Commit | Feature |
|--------|---------|
| `dd15cc4` | **`_consolidateProviders(wp)`** (`index.html`, near `_pickWatchProviders`) — groups by normalized provider name **across all four tiers**, so a provider offering both Rent and Buy becomes one chip with a combined badge (`_tierBadge()`: "Rent / Buy" for two tiers, "Available" for 3+) instead of two near-identical buttons. Every Amazon-branded source — Amazon Video, Watchmode's plain "Amazon", "Paramount+ Amazon Channel", etc. — collapses into exactly ONE group regardless of literal name, so there's only ever one glowing Amazon button. `_cleanProviderName()` strips verbose suffixes ("Google Play Movies" → "Google Play", "Apple TV Store" → "Apple TV"). `_sortProviders()`: Amazon first, then Free/Sub providers ahead of Rent/Buy-only ones. |
| `dd15cc4` | **Both `_refreshStreamingCtAs()` and `refreshWatchProviders()` share this pipeline now** — the top-3 action-bar CTA had the same latent bug (its old dedup only caught exact name/id matches, so 2 of 3 featured slots could go to differently-named Amazon sources). |
| `dd15cc4` | **Dropped "Watch on X" from visible labels** — chips/buttons show just the platform name; the full translated string is kept as `aria-label`/`title` for accessibility (brand names were never translated across locales anyway, so no i18n changes needed). |
| `dd15cc4` | **CSS**: `.btn-amazon-badge` → `.btn-stream-badge` (every CTA button gets a tier badge now, not just Amazon — old dark-on-dark styling kept as a `.btn-amazon` override, added sane default contrast for the rest). New `.provider-tag.paid` class replaces what was a duplicated inline style for rent AND buy separately. Tightened chip padding/icon size/gap for a denser grid; removed the double-icon on Amazon chips that do have a TMDB logo (was rendering the bag icon AND the real logo together). |

Verified against real production data (Fight Club/DE, via the `debug_region` test hook from the
prior session): 24 raw Watchmode sources + TMDB's Netflix entry — which would have rendered as 14
chips pre-consolidation — collapsed to 9 clean ones. Amazon exactly once ("Rent / Buy"); Rakuten
TV/AppleTV/Sky/maxdome each went from 2 chips to 1; names cleaned ("Sky Store" → "Sky", "maxdome
Store" → "maxdome"). Confirmed via screenshot: dense two-row grid, aligned icons, tiny legible
badges, zero console errors — tested by injecting the new (not-yet-deployed) functions onto the
live page against a real fetch to `/api/watchmode/sources`, not mocked data.

---

## ⚡ Most Recent Session (2026-08-26d) — Watchmode Activated + Verified Live

All commits on `main`, deployed live on https://findfilm.ai.

**✅ `WATCHMODE_API_KEY` is now set in production and confirmed working against
real data** — the merge feature from the prior session is fully active, not
just deployed-but-inert.

| Commit | Feature |
|--------|---------|
| `c719cab` | **Surfaced Watchmode's real error body** in `handleWatchmodeSources()` (`functions/api/[[path]].js`) instead of just the bare status code — a bare `"Watchmode 400"` gave no way to tell *why*. Needed immediately: the key was added, but the first live check after redeploy still showed `sources: []`; the improved error revealed `"CY is not a valid region"` — this session's own network location isn't one Watchmode supports, not a bug. |
| `c719cab` | **`debug_region` override** in `handleWatchmodeSources()` — manual-testing-only query param (2-letter format validated), since `request.cf.country` reflects the real caller's location and can't be spoofed from outside, otherwise making it impossible to verify a specific market's data without physically being there. Real user traffic never sends this — the frontend only ever sends `client_region`. |

**Root cause of the initial "still not working" symptom: not a bug, a deploy-timing gap.**
Cloudflare Pages secrets bind to deployments, not retroactively to an already-running one — the
secret was added to the `ratingkino` project after the last deploy, so the live deployment
couldn't see it (`configured:false`) until a fresh `./deploy.sh` picked it up.

**Verified against real production data (Germany, `?debug_region=DE`), not just asserted:**
24 raw Watchmode sources for *Fight Club* (with real within-source duplicates — different
price/format tiers Watchmode returns as separate records) → `_mergeWatchmodeSources()` correctly
deduped to 8 unique providers across `rent`/`buy` (confirmed count, not assumed). Amazon
(`watch.amazon.de`, name-only match — no TMDB `provider_id` for this entry) correctly identified
via `_isAmazonProvider()`, `tag=findfilm-20` correctly appended to its deep link, and both its
`rent` and `buy` chips sorted first with `.provider-chip.amazon` styling — full render-level
confirmation via `refreshWatchProviders()`, not just the merge function in isolation.

---

## Session (2026-08-26c) — Watchmode Merge (max provider coverage)

All commits on `main`, deployed live on https://findfilm.ai.

**✅ Update: `WATCHMODE_API_KEY` was added and this is now fully active — see
the newer session block above for the activation + live verification.** At
the time this block was written, the feature was deployed but inert
(graceful TMDB-only degradation) since the secret didn't exist yet; the
description of that inert state below is left as-written for history.

| Commit | Feature |
|--------|---------|
| `a27f594` | **`/api/watchmode/sources` route** (`functions/api/[[path]].js`, `handleWatchmodeSources`) — thin, region-resolved proxy to Watchmode's `GET /v1/title/{movie\|tv}-{tmdb_id}/sources/?regions={cc}`. Deliberately does NOT also re-fetch/merge TMDB server-side (the client already has TMDB's tier data from the movie-detail call) — its only job is keeping `WATCHMODE_API_KEY` off the client. Region resolution extracted into shared `_resolveRegion(request, url)`, now used by both this route and the `/tmdb/*` proxy. Graceful by construction: unconfigured key, a bad key, a rate limit, or the region not being enabled on the plan all return `200` with `sources: []` rather than an error. |
| `a27f594` | **`_mergeWatchmodeSources(watchProviders, sources)`** (`index.html`) — dedupes by normalized provider name (Watchmode's `source_id` is a different ID namespace than TMDB's `provider_id`, so name is the only usable join key). A provider present in both keeps TMDB's identity (`provider_id`/`logo_path` — Watchmode's source objects carry no logo) but gains Watchmode's exact-title deep link (`deep_link`) in place of our generic title-search URL. A Watchmode-only provider is added as a new tier entry, genuinely extending coverage. |
| `a27f594` | **`_withAffiliateTag()`** (`index.html`) — Watchmode's own deep links carry no affiliate tag; blindly preferring them for Amazon would silently drop `tag=findfilm-20` attribution. Re-appends it onto any `amazon.*` deep link before use. |
| `a27f594` | **Amazon detection generalized** — `AMAZON_IDS` (TMDB-ID-only) replaced by `_isAmazonProvider(p)` (`index.html`, near `_pickWatchProviders`), which also checks a name regex (`AMAZON_NAME_RE`) and the `isAmazon` flag Watchmode-only entries carry (no TMDB `provider_id` to match against). `_refreshStreamingCtAs()` and `refreshWatchProviders()` both switched over; their dedup keys also fixed to fall back to normalized name instead of `provider_id`, which is `null` for every Watchmode-only entry (was silently collapsing multiple distinct Watchmode-only providers into one — e.g. two different Watchmode-only sources would dedupe against each other incorrectly). |
| `a27f594` | **`doEnrich()` fetches concurrently** — TMDB details + `fetchWatchmodeSources()` (session-cached per movie+region) now run via `Promise.all`, merged after `mergeMovieData()`. The pre-enriched-cache backfill in `openMovieModal()` (added last session) restructured from two potentially-racing backfills into one sequenced flow: TMDB region-fix first (when needed), Watchmode merge second — so it always lands on final tier data, never a stale snapshot the region-fix is about to overwrite. |

**API contract verified against Watchmode's live OpenAPI spec** (`api.watchmode.com/openapi.json`),
not assumed from memory — notably that `/v1/title/{title_id}/sources/` accepts TMDB-format IDs
directly (`movie-550`, `tv-1396`) in the path, so no separate ID-lookup call is needed; auth via
`X-API-Key` header; response is a flat array of `{source_id, name, type: sub/rent/buy/free/tve,
region, web_url, ...}` (no logo field — Watchmode-only entries render with the existing fallback
play-icon SVG, not broken).

Verified in preview (`wrangler pages dev`, `WATCHMODE_API_KEY` unset): `/api/watchmode/sources`
returns `{configured:false, sources:[]}`; with a deliberately invalid key it returns a real `401`
from Watchmode, gracefully caught as `{configured:true, sources:[], error:"Watchmode 401"}` — both
200s, no page breakage. Merge logic verified with mocked Watchmode-shaped data covering all three
cases: cross-source dedup (Netflix matched, deep_link swapped in), Amazon tag preservation
(`Prime Video`, Watchmode-only → sorted first, `.provider-chip.amazon` styling, `?tag=findfilm-20`
correctly appended), and genuine new coverage (`Vudu`, not in TMDB's list at all). Full real-movie
`openMovie()` flow confirmed non-breaking with Watchmode unconfigured.

**Next steps for this to actually activate:**
1. Get a Watchmode API key at https://api.watchmode.com/requestApiKey/. Confirm the plan covers
   the target markets (DE, FR, ES, UA, SE, NO, Arabic region codes, Asian markets) — the sources
   endpoint's `regions` param is plan-gated ("Requested regions must be enabled for your plan");
   the free tier may only include a handful of regions.
2. `npx wrangler pages secret put WATCHMODE_API_KEY` for production, and add
   `WATCHMODE_API_KEY=...` to `.dev.vars` for local dev.
3. No code or redeploy needed after that — the very next page load picks it up.

---

## Session (2026-08-26b) — Dynamic watch_region + Amazon Priority (all tiers)

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `9d30995` | **Dynamic per-visitor watch_region** — `functions/api/[[path]].js`'s `/tmdb/*` proxy now sets `watch_region` on upstream TMDB calls: `request.cf.country` (Cloudflare edge geo) → client `client_region` hint → `'US'`. `tmdbGet()` (`index.html`) sends `client_region: DETECTED_COUNTRY` as that hint on every call. Documented in-code that TMDB's `watch/providers` sub-resource itself ignores `watch_region` and always returns every country in one response — the real per-visitor selection is client-side (see next row). |
| `9d30995` | **Fixed `detectLang()` early-return bug** (`index.html:9302`) — any returning visitor with a saved `rk_lang` skipped country detection entirely, so `DETECTED_COUNTRY` never advanced past its hardcoded `'US'` default for them. Now uses separate `langDetected`/`countryDetected` gates so country detection (Cloudflare geo → ipapi.co → browser locale → new `LANG_COUNTRY_FALLBACK` map → `'US'`) runs on every visit independent of the language shortcut. This was the actual mechanism needed for "dynamic region detection" — item 1 of the request. |
| `9d30995` | **Regional backfill for KV-cached movies** (`openMovieModal()`, `index.html`, same claim/release latch idiom as the existing castPhotos backfill) — `sync-worker.js`'s nightly cron only ever bakes **US** watch-provider data into KV and marks movies `enriched:true`, so the cache-first homepage feed (majority of traffic) never re-fetched regional data for non-US visitors, regardless of any client-side region fix. Now re-fetches the lightweight `/movie\|tv/{id}/watch/providers` sub-resource whenever `m.wpCountry !== DETECTED_COUNTRY`. Self-healing against old KV entries missing the new `wpCountry` field (`undefined !== 'DE'` still triggers correctly); takes full effect for freshly-synced entries once the nightly cron next runs. |
| `9d30995` | **`buy` tier support end-to-end** — previously dropped entirely (only `free`/`flatrate`/`rent` were read). Added to `sync-worker.js`'s `enrichOne()`, `mergeMovieData()`, the new shared `_pickWatchProviders(wpResults, country)` helper (`index.html`, used by both `mergeMovieData()` and the regional backfill above), and `refreshWatchProviders()`'s "Where to Watch" chip list (new `Buy` tag, shared `PAID_STYLE`). |
| `9d30995` | **Amazon priority extended to rent/buy** — `_refreshStreamingCtAs()` (action-bar CTA, top-3) and `refreshWatchProviders()` ("Where to Watch" full list) already sorted Amazon first among flatrate/free providers (previous session); both now also collect from `rent`/`buy` so an Amazon rent-or-buy-only listing still surfaces and gets the branded `.btn-amazon` / `.provider-chip.amazon` treatment instead of being silently dropped. |

Verified against real TMDB data (Fight Club, id 550) via `wrangler pages dev` (the static
python server can't exercise the Pages Function): confirmed DE region data differs from US
(Magenta TV+, German-specific catalog), Amazon Video sorted first in both `rent` and `buy` tiers
with `.provider-chip.amazon` styling and the bag icon, `detectLang()` correctly resolves
`DETECTED_COUNTRY` even with a saved `rk_lang` (simulated returning-visitor test), and the
regional backfill correctly upgrades a stub `wpCountry:'US'` movie to real German data end-to-end
through the actual `openMovie()` → modal flow. Screenshot confirmed both Amazon chips (Rent +
Buy) visually outrank the neutral gray chips around them.

**Note for next session:** `sync-worker.js`'s shape change (added `buy` + `wpCountry:'US'`) only
applies to KV entries written by its *next* scheduled run — existing cached movies lack those
fields until then. This is harmless (see self-healing note above) but worth knowing if debugging
provider data on an old cache entry.

---

## Session (2026-08-26) — Amazon Affiliate Priority in Where-to-Watch List

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c954c9c` | **Amazon priority in "Where to Watch" provider list** — `refreshWatchProviders()` (`index.html:12881`) previously rendered `free`/`flatrate`/`rent` as three fixed-order groups with no Amazon distinction. Now combines all three into one `entries` array and sorts any Amazon provider (ids `9`/`10`/`119` — Prime Video / Amazon Video / Prime alt, same `AMAZON_IDS` set convention as the existing action-bar CTA) to the front regardless of pricing tier. New `.provider-chip.amazon` CSS class (`index.html:~2666`, Prime Blue `#00A8E1` gradient background, Amazon Orange `#FF9900` border + glow, white `.provider-tag` override) makes the chip visibly outrank the neutral gray `.provider-chip` siblings; a small shopping-bag SVG icon (`.provider-chip-bag`) is prepended only on Amazon chips as an affordance cue. Note: the separate top-3 action-bar CTA (`_refreshStreamingCtAs()`, `.btn-amazon`) already had Amazon-first sorting + distinct styling before this session — this session's work was scoped to the full provider list, which didn't. |

Verified in preview: injected a synthetic movie with Amazon deliberately placed in the *last*
category (`rent`, alongside Apple TV) — confirmed via DOM order + `getComputedStyle` that the
Amazon chip renders first with `background-image: linear-gradient(135deg, rgb(0,168,225)...)`
and `border-color: rgb(255,153,0)`, and visually via screenshot against the three neutral chips.

---

## Session (2026-08-14) — Search-bar Auto-scroll Fix + Logo Reset Audit

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `3a9a5df` | **Fixed auto-scroll-while-typing bug** — `loadMovies()` (`index.html:10827`) gained a third param `scrollToGrid = true`; the `scrollIntoView({behavior:'smooth',block:'start'})` call (`index.html:10973`) that snaps the grid into view on any active browse filter is now gated on it. The debounced live-typing path in `applyFilters()` (`index.html:11818`, the `filterTimer = setTimeout(() => loadMovies(1, false, false), 300)` call fired from the `#searchInput` `input` listener) now passes `false`, so the page no longer jumps mid-keystroke. Explicit-action call sites (Enter-key submit `index.html:11857`, search-suggestion click `index.html:11209`) were left at the default `true` and still scroll-into-view as before. |

**Logo reset/home button — audited, no bug found.** The user also reported the header
`FindFilm.ai` logo (`<a class="logo" onclick="resetToHome(event)">`, `index.html:5122`) not
fully resetting state. `resetToHome()` (`index.html:9665-9750`) already comprehensively clears
the search inputs, active genre pill, mood chip (`_activeMoodEl`), country/rating filters, sort
state, AI-search state, closes every modal/drawer/overlay, and scrolls to top — confirmed
identical on both local `index.html` and the live production bundle (byte-for-byte diff of the
function body). Live-simulated click testing (dirty state → dispatch real `click` event →
assert all fields cleared) confirmed it works correctly end-to-end; `e.preventDefault()` fires
so the anchor's `href="/"` never causes a hard navigation. No code change made for this part —
likely what the user saw was the auto-scroll bug above (now fixed) rather than a logo defect.

Verified in preview: mocked `fetchPage()` to isolate `loadMovies()`'s scroll logic —
`scrollToGrid=false` never calls `scrollIntoView`, `scrollToGrid=true` always does. Simulated a
real `input` event dispatch on `#searchInput` (debounced path) and confirmed `scrollIntoView`
is never invoked after the 300ms debounce settles.

---

## Session (2026-08-11) — Watchlist Toggle Visual Feedback (toast + active state)

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c19cb81` | **Watchlist toast notification** — new `#wlToast` element (`index.html`, before `</body>`) + `.wl-toast`/`.wl-toast.show` CSS (fixed, bottom-center, `z-index:9900`, fade+slide transition). `showWLToast(added)` (`index.html`, right after `toggleWatchlist()`) sets text via new i18n keys `wl.toastAdded`/`wl.toastRemoved` (added to all 9 language blocks), toggles `.show`, auto-dismisses after 1800ms with a debounced timer (`_wlToastTimer`) so rapid re-toggles restart the countdown instead of stacking. Called from `toggleWatchlist()` on every add/remove — covers card buttons, the modal button, and the drawer. |
| `c19cb81` | **Mobile Watchlist button active-state fix** — the icon-only 34×34px mobile button had no visible saved/unsaved distinction (the `.saved` background tint was nearly identical to resting state). Added `.btn-wl-modal.saved svg { fill: currentColor }` so the outline bookmark fills solid on save (all breakpoints), plus a `.m-actions .btn-wl-modal.saved` override with a solid purple→cyan gradient background and white icon/text — unmistakable at a glance with no text label. Also added `.btn-wl-modal.pulse` (reuses the existing `wlPulse` keyframe) and wired it in `toggleWatchlist()` to fire on `#btnWatchlist` specifically when the currently-open modal's movie is the one just added (previously `pulse` only applied to the card button passed in as `btnEl`, never the modal button itself). |

Verified in preview: single synchronous `Promise`/`setTimeout` chain confirmed the toast's
full lifecycle in one run — `opacity` climbs from `0.12` (50ms) → `1` (1000ms) → fading out
with `.show` removed by ~2000ms (1800ms auto-dismiss). Saved-state mobile button confirmed via
`getComputedStyle`: `background: linear-gradient(135deg, #7C3AED, #22D3EE)`, `color: #fff`,
SVG `fill: rgb(255,255,255)`.

---

## Session (2026-08-11) — Watchlist Tap Target + Header Badge Fix

All commits on `main`, deployed live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c5c1468` | **Mobile Watchlist button hit-area fix** — `.m-actions .btn-wl-modal` (`index.html:3605-3616`) stays visually 34×34px but gains `position: relative`, `touch-action: manipulation`, and a `::before { position:absolute; inset:-6px }` that expands the real hit area to ~46×46px, matching the 44px min-touch-target convention already used by `.card-wl-btn`. Scoped to `.m-actions` so desktop (`1280px`, base `.btn-wl-modal` 38px) is untouched — verified via `getComputedStyle` at both viewport widths. |
| `c5c1468` | **Header watchlist badge fixed** — `_updateWLBadge()` (`index.html:12240-12246`) was toggling `has-items` on `badge.closest('.btn-watchlist')` (the parent button) while the CSS rule `.wl-badge.has-items { display:flex }` (`index.html:4369-4378`) requires the class on `#wlBadge` itself, so the badge never rendered for any count. Now toggles `has-items` directly on `badge`. Feature (HTML span `#wlBadge` in `.btn-watchlist`, CSS, and the `initWatchlist()`/`toggleWatchlist()` call sites) was already fully wired — this was a one-line class-target bug, not a missing feature. |

**Root-cause note on the reported "unresponsive button."** The onclick wiring for
`#btnWatchlist` (`toggleWatchlistModal()` → `toggleWatchlist()`) was confirmed
functional via a direct simulated click (state updated correctly). The real
issue was the 34×34px visual button being too small a target next to two
other buttons in an 8px-gap row — not a missing/detached event listener.

Verified in preview: badge shows/hides/updates count across add → add → remove → remove
(text `"1"` → `"2"` → `""`, `display: flex` → `flex` → `none`); tap-target `::before`
confirmed present with `inset: -6px` on mobile (375–458px) and absent on desktop (1280px,
button reports base 38px height, `touch-action: auto`).

---

## Session (2026-08-11) — Mobile Modal Action Row

All commits on `main`.

| Commit | Feature |
|--------|---------|
| `1a7ce02` | **Mobile watchlist button → square icon** — inside `@media (max-width: 768px)` (`index.html:3594-3611`): `.m-actions .btn-wl-modal` becomes `34×34px`, `padding: 0`, `justify-content: center`; `.m-actions .btn-wl-modal #btnWatchlistText { display: none }`; icon SVG 13px → 16px; row `gap` 6px → 8px. `_updateModalWLBtn()` (`index.html:12251`) now also sets `aria-label`. |

`+ Watchlist` was wide enough to wrap onto its own line below Trailer and Share.
Now all three sit on one row — `[TRAILER] [SHARE] [🔖]` — above the `Stream on:`
block. Verified 375px and 320px: identical `top` (937), identical height (34px),
watchlist square. **Desktop unchanged** — 1280px still reports `140.18 × 38px`
with the full `+ WATCHLIST` label (`display: block`).

> **Why the selector is scoped to `.m-actions`.** The base `.btn-wl-modal { height: 38px }`
> is declared at `index.html:4519`, *after* the media query. A bare `.btn-wl-modal`
> override has equal specificity and loses on source order — it silently rendered
> 38px tall next to two 34px buttons. Same trap already documented for
> `.header-btns .btn-watchlist` at `index.html:3425`.

> **The label span must stay in the DOM.** `_updateModalWLBtn()` writes the
> translated `+ Watchlist` / `✓ Saved` string into `#btnWatchlistText`. Hiding it
> with CSS (not removing it) keeps that JS and the i18n path untouched, but it also
> strips the button's accessible name on mobile — hence the `aria-label`, which
> tracks the same state (`+ Watchlist` ↔ `✓ Saved`, both verified).

**Production deploy `8b0d3ad2` (branch `main`) — live on https://findfilm.ai.**
New CSS/JS confirmed on the deployment URL and on findfilm.ai. Site healthy
(`/`, `/api/cache/popular`, `/sw.js`, `/tv/:id` all 200).

> **🔴 `./deploy.sh` cache gate deliberately overridden — deployed with a known,
> unresolved leak.** Three purge attempts (dashboard confirmed "success" each
> time) did not reset the cache entry serving `/.dev.vars` et al. — its `age`
> header kept incrementing across all three, proving it's the same ~66h-old
> entry, never invalidated. `cf-cache-status: DYNAMIC` + `s-maxage=604800` on
> that response, vs. `MISS` + `max-age=0, must-revalidate` on every normal
> Pages asset checked (including 4 separate deployment URLs) — something other
> than standard zone cache is holding it. Root cause not found this session.
> Key rotation was also reported done but not verified: the *exact* TMDB/OMDB
> key values being served publicly still authenticated live against both
> providers at time of deploy. The user explicitly instructed to stop gating
> on this and accepted the risk. **10 paths remain publicly served with
> `age`-verified stale (never purged) content**: `.dev.vars`, `.gitignore`,
> `.assetsignore`, `wrangler.toml`, `sync-worker.js`, `schema.sql`,
> `CLAUDE.md`, `HANDOFF.md`, `spotify-worker/index.js`,
> `redirect-worker/worker.js`. **This is still live and still unresolved.**
> Next session: re-run `./deploy.sh`, and if the cache gate is still red,
> escalate to a Cloudflare support ticket rather than repeating dashboard
> purges — three identical attempts have already failed silently.

---

## Session (2026-08-08) — Voice Latency Cut + Deploy Allowlist (secret leak closed)

All commits on `main`.

| Commit | Feature |
|--------|---------|
| `fdc0a6e` | **Voice search latency halved** — `VOICE_SILENCE_MS` 2000 → 1200 (`index.html:14460`); mobile `setTimeout(submitMobSearch, 300)` → `requestAnimationFrame(submitMobSearch)` in `toggleVoiceSearch().onend`. Measured last-word-to-submit: mobile 2300 ms → **1204 ms**, desktop 2000 ms → **1201 ms**. |
| `73c1e07` | ~~`.assetsignore` added~~ — **DID NOT WORK, reverted.** |
| `6114bfd` | **`deploy.sh` + `pages_build_output_dir = "dist"`** — allowlist staging, pre-ship guards, post-deploy verification, `.githooks/pre-commit`. Reverts `73c1e07`. |
| `e503f5a` | **Docs corrected** — `./deploy.sh` is now the deploy command in CLAUDE.md + HANDOFF.md. |
| `d14628c` | **Verify the custom domains, not just the deployment URL** — `probe()` with retry; separates stale-cache leaks from origin leaks. |

**Production deploy `5fe4e7d9` (branch `main`) — live on https://findfilm.ai.**
Origin verified clean: 16/16 sensitive paths return the SPA fallback on the
deployment URL, on `ratingkino.pages.dev`, and on `findfilm.ai` with a cache-buster.
Site healthy (`/`, `/api/cache/popular`, `/sw.js`, icons, `/tv/:id` and `/pitch/:id`
rewrites all 200); voice fix confirmed still live.

> **⚠️ `findfilm.ai` and `ratingkino.com` are SEPARATE Cloudflare zones.** Purging one
> does not touch the other. After a "purge everything",
> `ratingkino.com/.dev.vars` and `www.ratingkino.com/.dev.vars` both returned the
> 779 KB SPA fallback while `findfilm.ai/.dev.vars` still served the real 60-byte
> file with `age: 155100` (43 h — the entry was never invalidated). The purge landed
> on the wrong zone. **Purge the `findfilm.ai` zone specifically**; it is the primary
> domain and the only one leaking. `deploy.sh` checks both domains, which is how the
> asymmetry surfaced.

### 🔴 Secret exposure — READ THIS

`wrangler.toml` used to set `pages_build_output_dir = "."`, so `wrangler pages deploy .`
uploaded the **entire repo root**. `https://findfilm.ai/.dev.vars` was serving the real
**`TMDB_KEY` and `OMDB_KEY`** publicly — verified byte-identical to the local file by
sha256. `/sync-worker.js`, `/wrangler.toml` and `/schema.sql` were also public.

**`.assetsignore` does not work for Pages.** It is a *Workers static-assets* feature;
`wrangler pages deploy` ignores it entirely. `73c1e07` was committed believing otherwise
and protected nothing — the deployment that followed still served all eight listed paths,
including `.assetsignore` itself. **Pages has no exclusion mechanism at all**: not
`.gitignore`, not `.assetsignore`, not `_routes.json` (that only gates Functions).

The actual fix is to stop deploying from the repo root:

- **`./deploy.sh` is now the only deploy command.** It copies an explicit `PUBLIC`
  allowlist into `dist/` and deploys that. Nothing is published unless someone named
  it. `pages_build_output_dir = "dist"`; `dist/` is gitignored generated output.
- **Pre-ship guards** (all three verified to fire): a missing allowlist entry aborts;
  any staged `.dev.vars`/`.env`/`*.toml`/`*.sql`/`*.md`/`.git*` aborts; any
  `TMDB_KEY|OMDB_KEY|SPOTIFY_CLIENT_*=` assignment in a staged file aborts.
- **Post-deploy verification** — after shipping, `deploy.sh` fetches the new
  deployment URL and asserts 16 sensitive paths return the SPA fallback, plus a
  positive control (`/` is HTML, `/assets/icon-192.png` is an image) so a broken
  deploy cannot pass as "nothing leaked". Note **status code proves nothing** here:
  Pages answers absent paths with `200 text/html`, so the test is on `Content-Type`.
- **`.githooks/pre-commit`** blocks secret filenames and secret *values* from entering
  git (`git config core.hooksPath .githooks`, already set). Content rule requires a
  16+ char value after `=`, so docs and `deploy.sh` stay committable.
- **Local dev must be `./deploy.sh --stage-only && npx wrangler pages dev`** with **no
  directory argument** — passing `.` still serves `.dev.vars` and `wrangler.toml` on
  localhost. Verified: with no arg, those return the SPA fallback and secrets still load.
- **⚠️ Removing a file from the origin does not stop it being served.** After deploy
  `b3ab3cf8` the origin was clean, yet `https://findfilm.ai/.dev.vars` still returned
  the real 60-byte key file. Those responses carry `cache-control: public,
  s-maxage=604800` — Cloudflare's edge keeps serving them for up to a week. Proof:
  the plain URL returned `application/octet-stream, 60b` while `?cb=<random>` returned
  the 779 KB SPA fallback. **9 paths on findfilm.ai were stale cache entries** after
  the deploy: `/.dev.vars`, `/.gitignore`, `/.assetsignore`, `/wrangler.toml`,
  `/sync-worker.js`, `/schema.sql`, `/CLAUDE.md`, `/HANDOFF.md`,
  `/redirect-worker/worker.js`. **Purge AFTER deploying, never before** — purging
  first just refills the cache from the old origin.
- **Old deployments still serve the old files at their immutable
  `<hash>.ratingkino.pages.dev` URLs.** Nothing retracts them. **TMDB_KEY and
  OMDB_KEY must be rotated** — treat them as compromised. (User handled rotation +
  cache purge.) After rotating, update the local `.dev.vars` and the Pages/Worker
  secrets — the local file still holds the old values until then.
- The Spotify client secret was **never published** — the only thing that prevented it
  was physically moving both `.dev.vars` out of the repo before that deploy, since
  `.assetsignore` was doing nothing. Both files are now restored to the repo.

### Voice duplication (Issue reported this session) — not reproducible

Reported symptom "film film film about film about". Root cause was fixed earlier in
`8aca4e0` and **is live in production** (`_voiceRead` present in the served HTML;
`sw.js` is network-first, `cache-control: max-age=0, must-revalidate`, so a stale
build is not possible). Chrome's redelivery pattern was replayed against both
implementations: the old append logic reproduces the symptom exactly, the current
`_voiceRead()`/`_voiceMerge()` pair does not. Restart-boundary merge cases all pass.
If it recurs, get the exact URL/device/browser — suspect a stale *preview*
deployment before touching this code.

### Spotify Worker (`spotify-worker/`) — built, not deployed

Client-Credentials Worker with KV token cache (`_spotify:cc-token`, deliberately not
in the `CACHE_KEYS` allowlist), CORS, and structured errors. Auth verified end-to-end
against live Spotify; **KV cache verified: 1 `spotify.token_minted` across 17 requests.**
Blocked: every search returns `403 Active premium subscription required for the owner
of the app` — Spotify's 2026 policy now requires the app owner to hold Premium. Not a
code bug. Worker `findfilm-spotify` is **not deployed**. Note `wrangler` resolves
`main` and `.dev.vars` relative to the **config file's own directory** —
`redirect-worker/wrangler.toml` still has the latent `main` path bug.

---

## Session (2026-08-06) — All Open Preview Branches Merged & Shipped

**Production deploy `fd475636` — live on https://findfilm.ai. `main` is at `ac64837`.**

Four approved branches merged and the repository cleaned up. **No open preview
branches remain**; the only unmerged branch is the parked `feat/mobile-ai-hub`.

| Merge | Branch | What shipped |
|---|---|---|
| fast-forward | `feat/lighter-onboarding` | first-visit splash: transparency, AI aesthetic, skip button |
| `ee362a9` | `fix/voice-transcript-duplication` | voice dictation dedup + 2s silence timeout |
| `9293a96` | `feat/logo-global-reset` | logo is a true global reset (`resetToHome()`) |
| `ac64837` | `fix/group-picker-catalog` | "Pick a movie together" empty results (`ensureCatalog()`, `_wizPicksFrom()`) |

`index.html` **auto-merged with zero conflicts** on all three merges — the four
features touch disjoint regions. Every conflict was in `HANDOFF.md` alone, where each
branch had prepended its own session block to the top; resolved by keeping both sides
and demoting the incoming heading to a plain `## Session`.

### Verified before and after deploy

Auto-merge succeeding does not prove semantic correctness, so both were checked:

- **Ancestry** — `git branch --merged main` lists all four; only `feat/mobile-ai-hub`
  is unmerged. Nothing was dropped by a resolution.
- **Symbols present** — `resetToHome`, `_wizPicksFrom`, `ensureCatalog`, `_voiceRead`,
  `_voiceMerge`, `_voiceCommit` all defined at runtime; `VOICE_SILENCE_MS === 2000`.
- **Behaviour spot-check** on the merged build — `_voiceMerge()` still collapses a
  replay (`'film about'` + `'film about a heist'` → `'film about a heist'`), joins
  disjoint segments, and does **not** eat genuine repeats (`'very very good movie'`,
  `'the the matrix'` both survive).
- JS 8/8 blocks parse · CSS 1471/1471 braces balanced · no new console errors.
- All three domains serve **778463 bytes, byte-identical to `main`** ·
  `/api/cache/new-releases` 200, `/api/search` 200 (`/api/cache/trending` 404 —
  pre-existing, not an endpoint).

### Branches pruned (local + origin)

`feat/lighter-onboarding`, `fix/voice-transcript-duplication`, `feat/logo-global-reset`,
`fix/group-picker-catalog` — all fully contained in `main` before deletion.

---

## Session (2026-08-06) — First-Visit Onboarding Lightened

**Merged to `main` and live on https://findfilm.ai** (production deploy `fd0a9a9f`).
Fast-forward merge from `feat/lighter-onboarding` — no merge commit, no conflicts.
Prior previews: `876ac531` (first pass), `977f001c` (second pass).

| Commit | Feature |
|--------|---------|
| `b85accc` | **Lighter first-visit splash** — `.fv-overlay` scrim + `backdrop-filter`, `.fv-props` (3 bullets) → single `.fv-sub`, entrance choreography 4.2s → 0.62s, `prefers-reduced-motion` support. `index.html` CSS ~L4676-4780, markup ~L5218, `initFirstVisit()` ~L14849, `dismissFirstVisit()` ~L14875, `startOnboardFromIntro()` ~L13550. |
| `1aefd6d` | **Transparency + AI aesthetic + skip button** — scrim dropped again, `.fv-overlay::before` aurora (`@keyframes fvField`), `.fv-text` `drop-shadow` glow, `.fv-sub::before` status LED (`@keyframes fvStatusPulse`), **`.fv-skip-link` → `.fv-skip-btn`** (outlined glass button sharing `.fv-cta`'s footprint), `onboard.sub` condensed across all 9 locales. |

### Why

The splash asked first-time visitors to commit to a product whose content they had
never seen. Three separate problems, all measured on the live baseline:

1. **`background: rgba(5,0,20,0.97)`** — effectively opaque. 20 poster images sat
   behind it, none visible.
2. **Three icon+text bullet rows** (`.fv-props`). The "AI search" bullet restated
   the headline (`find your movie using AI`) verbatim.
3. **Entrance queue**: `.fv-cta` was `animation: … 0.5s ease 3.5s`, `.fv-skip-link`
   `… 3.7s`. Measured on the live page: `ctaOpacity: "0"`, `skipOpacity: "0"` still
   at 4.5s. **Nothing was clickable for the first ~4.2 seconds.**

### What changed

| | Before | After |
|---|---|---|
| Overlay | `rgba(5,0,20,0.97)` flat, `backdrop-filter: none` | radial scrim `0.86` centre → `0.55` edge + `blur(9px) saturate(1.15)` |
| Body copy | `.fv-props` — 3 rows, icons `★ ▶ ✦` | one `.fv-sub` line |
| `.fv-cta` visible | 4000 ms | **560 ms** |
| `.fv-skip-link` visible | 4200 ms | **620 ms** |
| Typewriter | `900ms` delay + `62ms`/char (≈2.4s) | `120ms` + `26ms`/char (≈0.74s) |
| Fade-out / removal | 700 ms / 400 ms | 320 ms (matches the 0.28s fade) |
| Reduced motion | not handled | CSS `@media` block + JS early-return |

The blur — not the darkness — is what buys legibility, so the scrim can stay light
enough to keep whole posters recognisable at the edges. `.fv-content` carries its
own feathered radial scrim so the copy never depends on which poster lands behind it.

### Second pass (`1aefd6d`)

The first pass was still read as "closed off", and the skip option was easy to miss.

| | After `b85accc` | After `1aefd6d` |
|---|---|---|
| Scrim (centre → edge) | `0.62 → 0.24` | **`0.56 → 0.18`** (started at `0.86 → 0.55`) |
| Accent washes | none | violet + cyan radial washes layered over the scrim |
| Blur | `9px saturate(1.15)` | **`10px saturate(1.35)`** |
| Ambient light | none | `.fv-overlay::before` aurora, `fvField 5.5s` |
| Title | gradient sweep only | + `filter: drop-shadow()` violet/cyan glow |
| Sub line | plain text | `.fv-sub::before` cyan LED, `fvStatusPulse 1.8s` |
| Skip control | 12.5px underlined text link | **260×49 outlined glass button, 14.5px** |
| Sub copy | "One score from … and exactly where to stream it." | "**IMDb + RT + Metacritic** in one score — plus where to stream." |

Notes worth keeping:

- **Blur was tried at 15px and rolled back to 10px.** Past roughly a dozen pixels a
  poster stops being a poster and becomes a colour field, which defeats the point of
  showing it. Legibility was bought back by nudging `.fv-content`'s *local* scrim
  `0.60 → 0.66` instead — multiplied against the global plane the copy still sits on
  ~0.87 effective alpha, while the screen edges are >2× clearer than before.
- **`text-shadow` cannot glow `.fv-text`.** `-webkit-text-fill-color` is transparent
  (gradient is painted via `background-clip: text`), so a text-shadow traces the glyph
  boxes, not the gradient. `filter: drop-shadow()` filters the painted result. Static,
  so the only moving part of the headline stays the gradient sweep.
- **The aurora animates `opacity`/`transform` only**, so its `blur(26px)` rasterises
  once and is then composited — no per-frame filter cost. It is an absolutely
  positioned pseudo-element, so it does *not* become a flex item of `.fv-overlay`;
  `.fv-content` gets `position: relative; z-index: 1` so it paints above it.
- **Button hierarchy is carried by weight, not size.** `.fv-cta` and `.fv-skip-btn`
  share one footprint rule; primary = solid accent + drop shadow, alternative =
  outlined glass with `backdrop-filter: blur(6px)`. A solid fill on the skip button
  would have made it compete rather than complement.
- **`.fv-sub::before` uses `margin-inline-end`**, verified to resolve to
  `margin-left: 8px / margin-right: 0px` under `dir="rtl"` (Arabic build).
- Reduced-motion block extended to `.fv-skip-btn`, `.fv-overlay::before` (held at
  `opacity: 0.8` rather than removed, so the composition is unchanged) and `.fv-sub::before`.

Verified on the deployed build: JS 8/8 blocks parse · CSS 1471/1471 braces balanced ·
`fv-skip-link` refs **0**, `fv-skip-btn` **5** · deployed HTML byte-identical to the
branch · all 9 locales render one real `<strong>`, none escaped · both exits still work ·
console shows only the pre-existing static-server 404s.

### i18n

`onboard.prop1/2/3` **deleted** from all 9 locale tables (27 lines) and replaced by
`onboard.sub`, with a real translation written for **every** locale — `t()`
(`index.html:9014`) resolves `map[key] ?? TRANSLATIONS.en[key] ?? key`, so a missing
key would have silently shipped English to 8 of the 9 languages instead of failing loudly.

### Verified (preview server + deployed build)

JS 8/8 blocks parse · CSS 1460/1460 braces balanced · `onboard.prop` refs **0**,
`onboard.sub` **10** (9 tables + 1 markup) · resolved animation timeline via
`document.getAnimations()` → last entrance `endTime` **620ms** · all 9 locales render
real `<strong>` elements, none escaped · both exits work (`dismissFirstVisit()` →
overlay removed, flag persisted; `startOnboardFromIntro()` → `onboardQuizOverlay.open`,
quiz renders "Step 1 of 5") · reduced-motion fills the tagline synchronously ·
92 console errors all pre-existing static-server 404s, zero onboarding errors ·
desktop 1280 + mobile 375 screenshots with 20 real posters behind the scrim ·
deployed HTML **byte-identical** to the branch · every `/api/*` status matches
production exactly (`/api/movies`, `/api/cache/trending` 404 on prod too — not endpoints).

**Note:** `.fv-content { max-width: 380px }` and `.fv-text`'s font-size are untouched,
so the desktop headline wrapping onto two lines is pre-existing, not a regression here.

### Verified on production (`fd0a9a9f`)

`findfilm.ai`, `ratingkino.com` and `ratingkino.pages.dev` all serve **768389 bytes,
byte-identical to `main`** · `fv-skip-btn` **5**, `fv-skip-link` **0**,
`blur(10px) saturate(1.35)` **2**, `fvField 5.5s` **1**, `fvStatusPulse 1.8s` **1**,
`onboard.sub` **10**, `onboard.prop` **0**, old `rgba(5,0,20,0.97)` **0** ·
`/api/cache/new-releases` 200, `/api/search` 200 (`/api/genres` 404 — not an endpoint,
same as before).

**Deploy gotcha:** the custom domain served the *previous* build for ~1 minute after
`wrangler pages deploy` reported success, with `cf-cache-status: DYNAMIC` and
`cache-control: max-age=0` — i.e. not an edge-cache issue, just alias propagation.
The direct `<id>.ratingkino.pages.dev` URL was correct immediately. **Verify against
the deployment URL first, then re-check the custom domain a minute later**, otherwise
a good deploy looks like a failed one.

*(The preview branches listed here have since been merged and pruned — see the top block.)*

---

## Session (2026-08-06) — Voice Dictation Duplication + 2s Silence Timeout

**Merged to `main` via `ee362a9`, live on https://findfilm.ai (deploy `fd475636`).**
Branch `fix/voice-transcript-duplication` deleted locally and on origin.

| Commit | Feature |
|--------|---------|
| `8aca4e0` | **Voice transcript rebuilt instead of appended + silence timeout 8000 → 2000ms** — new helpers `_voiceRead(e)`, `_voiceMerge(base, seg)`, `_voiceCommit()`; new state `_voiceSessionFinal` alongside `_finalTranscript`; `VOICE_SILENCE_MS` 8000 → 2000. Rewrote `onresult` + `onend` in both `toggleVoiceSearch()` (mobile) and `toggleDesktopVoice()` (desktop). |

### Root cause of the duplication

`onresult` appended into the persistent `_finalTranscript` while looping from
`e.resultIndex`. That is only correct if every result is delivered exactly once, which
the speech engine does not guarantee — `e.results` is the **cumulative** list for the
session and Chrome re-delivers from it freely (interim → final, sometimes final twice
with a corrected alternative). On top of that, `onend` transparently restarts
recognition when the browser force-stops it, and Android then **replays the previous
session's finals with `resultIndex` back at 0**. Every redelivery appended the same
words again: one restart doubled the query, two tripled it.

Reproduced exactly against the old logic — spoken `"film about a heist"` produced
`"film film about film about a heist"`, matching the bug report screenshot.

### Fix shape

- `_voiceRead(e)` rebuilds final + interim from index 0 on **every** event, so a
  redelivered result recomputes the identical string instead of growing it (idempotent).
- `_voiceSessionFinal` holds the current session's finalised text; `_finalTranscript`
  holds only speech carried over from **earlier** sessions.
- `_voiceCommit()` folds session → base at the restart boundary in `onend` (called both
  before `_recognition.start()` and on the finalise path).
- `_voiceMerge()` drops word-level overlap when joining. Necessary because the two
  browser behaviours at a restart are indistinguishable from our side: `results` either
  resets (sessions disjoint) or replays the previous tail (would be stored twice).
  Longest overlap wins, so a full replay collapses completely.
- Helpers extracted because mobile and desktop need the identical algorithm and their
  two copies were already drifting.

### Verification (fake `SpeechRecognition` driven through the real handlers)

| Scenario | OLD | NEW |
|---|---|---|
| Redelivered final | `film about a heist film about a heist` | `film about a heist` |
| Restart replay | `film about film about a heist` | `film about a heist` |
| Double restart replay | `film film about film about a heist` | `film about a heist` |
| Clean restart (results reset) | `film about a heist` | `film about a heist` |
| Well-behaved single session | `space heist  with a heart` | `space heist with a heart` |

Timer instrumented: debounce arms at 0ms, fires at **2236ms** (2000 + ~200ms `setTimeout`
drift, matching a control `setTimeout(2000)` measured at 2163ms in the same context).

Edge cases confirmed unchanged: manual stop (second mic tap) does not auto-restart;
silent session submits nothing and opens no modal; mid-listen language switch
(`_ffSwitch`) still swallowed; `_voiceMerge` does not eat genuine repeats
(`"very very good movie"` + `"about robots"` and `"the the matrix"` both survive).
Mobile end-to-end: live field went `a film` → `a film about` → `a film about a heist` →
(restart replay, **unchanged**) → `a film about a heist in space`, overlay closed, AI
modal opened with the clean query and returned 6 matches.

---

## Session (2026-08-06) — Logo = Global Reset

**Merged to `main` via `9293a96`, live on https://findfilm.ai (deploy `fd475636`).**
Branch `feat/logo-global-reset` deleted locally and on origin.

> Branched off `main` (`8ab7bae`). The parallel `fix/group-picker-catalog` branch
> is still open and un-merged; these two do not overlap.

| Commit | Feature |
|--------|---------|
| `acb8029` | **`resetToHome(e)`** — new global reset in `index.html` immediately after `restoreSession()` (~L9522). Wired via `onclick="resetToHome(event)"` on `a.logo` (~L4981); `href="/"` is retained so the logo stays a real, crawlable link. |

### Why the logo never actually reset anything

It was already `<a href="/">`, so it *did* navigate. But `restoreSession()`
(`index.html:9486`) re-hydrates query / genre / country / rating / sort from
`sessionStorage['ff_session']` on the very next load, and `init()` calls it
**before** the first `loadMovies()`. Every filter came straight back, so the
click looked ignored.

### Why in-place teardown instead of a reload

`sw.js` serves the shell **network-first** for navigations, so a reload
re-downloads `index.html` and then `init()` re-runs `detectLang()` +
`loadGenres()` before a single poster paints. The in-place reset reaches the
same end state with no white flash and no re-download.

### What `resetToHome()` clears

- `sessionStorage['ff_session']` (`FF_SESSION_KEY`)
- Search inputs (`#searchInput`, `#mobSearchInput`) — cleared **first**, because
  `closeSearch()` re-runs `applyFilters()` if the field still holds a query
- Every overlay via its own closer (`closeModal`, `closeAiResults`, `closeWizard`,
  `closeGroupPicker`, `closeVibeCheck`, `closeTasteDna`, `closeOnboardQuiz`,
  `closeCastQr`, `closeRatingsInfo`, `closeFilters`, `closeWatchlist`,
  `closeMobSearch`, `closeSearch`) — **not** a blanket class sweep, because those
  closers own side effects a bare `classList.remove` would strand: the playing
  trailer iframe, the Cast `PresentationConnection`, the live mic, and the
  placeholder / "thinking" intervals. A `[id$="Overlay"].open, …` sweep follows as
  a net for overlays with no dedicated closer (`#fvOverlay` etc.)
- AI state: `AI_SEARCH_TIMER`, `filterTimer`, `_aiSearchAbort.abort()`,
  `_aiSearchSeq++` (in-flight responses self-discard), `AI_SEARCH_ACTIVE`,
  `_lastQuery`, `_aiMatchScores` / `_aiMatchReasons` / `_aiMatchTags` /
  `_aiVibeTags`, `hideAIBanner()`, `clearFollowUps()`, `setSearchMode('title')`,
  `_activeMoodEl`
- Filters/sort: `ACTIVE_GENRE`, `.gpill.active` → `#pill-all`, `#fCountry`,
  `#fMinRating`, `SORT_SRC`, `#btnIMD/RT/MC/AVG.on`, `updateFilterCount()`
- Flow answers: `WIZARD_STATE`, `WIZARD_STEP`, `GROUP_PEOPLE`
- Layout: `BROWSE_EXPANDED = false`, `?movie=` stripped via `history.replaceState`,
  `window.scrollTo(0, 0)`, then `setContentType('movie')` (from TV) or
  `loadMovies(1, false)`

### Gotchas found while building it

- **Smooth scroll gets cancelled.** `scrollTo({behavior:'smooth'})` was killed
  mid-animation by scroll anchoring when `showSkeletons(20)` swapped the grid,
  parking the page partway down (`scrollY: 167`). Instant `scrollTo(0, 0)` before
  the rebuild fixes it — a cold load starts at the top anyway.
- **Modifier clicks must pass through.** `resetToHome` returns early on
  `metaKey/ctrlKey/shiftKey/altKey` so ⌘-click still opens home in a new tab.

### Verification (preview server, live API)

Dirty fixture: TV Shows + genre 28 + country US + rating 7.0 + IMDb sort +
`SEARCH_MODE='ai'` + populated AI maps + `BROWSE_EXPANDED` + 3 group people +
`WIZARD_STEP 2` + 6 overlays open + `?movie=` + scrolled to 18250.
After one logo click: every field above back to default, `openOverlays: []`,
`session: null`, `url: "/"`, `scrollY: 0`, `browseCollapsed: true`,
`feedVisible: true`, `MOVIES: 119`, `noNavigation: true`.
Also verified: real AI-results modal with a stacked movie modal (both closed,
`ACTIVE_MOVIE: null`, trailer src cleared); TV → movie restores `#heroTitle`,
`ctMovies.active` and 3 feed rails; mobile 375px search overlay + mood chip;
⌘-click leaves state untouched and `defaultPrevented: false`; wizard / filters /
group picker all reopen normally afterwards.

---

## Session (2026-08-06) — Group Picker "no match" Fix

**Merged to `main` via `ac64837`, live on https://findfilm.ai (deploy `fd475636`).**
Branch `fix/group-picker-catalog` deleted locally and on origin.

| Commit | Feature |
|--------|---------|
| `a74a6f7` | **`ensureCatalog()` — on-demand KV catalog for AI id resolution.** New memoised helper + `_CATALOG_FALLBACK` in `index.html` right after `tryCache()` (~L10568). `runGroupPicker()` (~L13513) and `_wizPicksFrom(data, catalog, limit)` / `_wizFetchPicks()` (~L13308-13336) now resolve backend ids against `await ensureCatalog()` with a `MOVIES` fallback instead of `CACHE_MOVIES` alone. |

### Root cause (NOT the same bug as the wizard)

`/api/group-picker` was healthy the whole time — live curl returned 6 ids, all 6 present
in the 119-row `new-releases` KV snapshot, and its response shape matches the client
exactly. The feature also works fine on a pristine homepage.

The client resolved those ids through `CACHE_MOVIES`, which is a **by-product of
browsing, not a catalog**:

- `tryCache()` (`index.html:10557`) returns `null` — so `CACHE_MOVIES` is never filled —
  whenever `CONTENT_TYPE !== 'movie'` or a search term / genre / country / rating filter is set.
- `setContentType()` (`index.html:9986`) clears `CACHE_MOVIES = []` outright.
- `init()` (`index.html:14887`) calls `restoreSession()` **before** the first
  `await loadMovies(1, false)`, so a filter persisted from a previous visit leaves
  `CACHE_MOVIES` empty for the entire session.

Every id then resolved to `undefined` → `picks.length === 0` → the `group.empty`
state. Reproduced in-browser in all three states (TV Shows, active genre filter,
restored session). The wizard's closed-world `ids` branch had the identical latent
failure and got the same fix.

### Deliberate design note

`ensureCatalog()` **does not write to `CACHE_MOVIES`.** `clearAISearch()`
(`index.html:11137`) re-renders the grid from `CACHE_MOVIES` with no content-type
guard, so populating it from this helper would leak movie rows into the TV grid.
The fallback list is kept in its own session-scoped `_CATALOG_FALLBACK`, and the
promise is nulled on failure so a later attempt can retry.

### Verification

- Regression proof on one live payload with `CACHE_MOVIES` empty: `backend_ids: 6`,
  `OLD_logic_picks: 0`, `NEW_logic_picks: 6`.
- Memoisation: `catalogFetches: 1` across 5 concurrent calls, `sameInstance: true`.
- Safety: `CACHE_MOVIES_untouched: true`, `usesCacheMoviesWhenPresent: true` (zero
  fetches when already populated).
- Scenarios: TV Shows → 6 cards; genre filter → 6 cards; pristine homepage → 6 cards
  (no regression); wizard `ids` branch → 3 cards.
- Clean run: `groupPickerWarnings: []`, restart returns to the form,
  `bodyOverflowRestored: true`, 2-person guard still shows "Add at least 2 people."


---

## Session (2026-08-05) — Header Discovery Icons Redesigned

Merged to `main` in `2a56494` and **live on https://findfilm.ai** (deploy `a838fcac`).
Verified live: `findfilm.ai` byte-identical to `main`, all three new icon paths
present, both old glyphs (monitor, shuffle) gone. Branch `feat/feature-icons` deleted.

| Commit | Feature |
|--------|---------|
| `2b85cc6` | **Expressive `.hdr-feat` icons** — the three header discovery glyphs (`index.html` ~L5007-5022) swapped for recognisable shapes. Tonight: monitor-with-play → **popcorn bucket** (Lucide). Together: users → **two figures under a shared heart** (custom). Surprise: shuffle arrows → **die with filled pips**, still carrying the `.rnd-spark` class so `@keyframes randomSpin` now reads as a dice roll. |

### Why

The old glyphs were generic/technical — the monitor read as "screen", the users
glyph read as "account", the shuffle arrows read as "reorder". None hinted at
what the button actually opened.

### Constraints kept

- `viewBox="0 0 24 24"`, `stroke-width="1.7"`, `stroke-linecap/linejoin="round"`,
  `fill="none"` on the root — identical to the old icons, so the 18px
  `.hdr-feat svg` sizing and the `.hdr-feat--rnd` gradient/glow states are untouched.
- The die's pips are **filled `<circle>`s** (`fill="currentColor" stroke="none"`),
  not Lucide's zero-length stroked `<path d="M8 8h.01"/>` trick — at 18px that
  renders a ~1.3px dot which is nearly invisible. Filled circles still inherit
  `currentColor`, so the hover/accent colour transitions apply unchanged.
- No `title` attributes added: the styled CSS tooltips (`.hdr-feat[data-tip]::after`,
  added in the session below) already cover desktop hover and are faster and
  stylable. Accessible names still come from `aria-label`.

### Verified (preview server + deployed build)

JS 8/8 blocks parse, CSS 1458/1458 braces balanced · all three render 18×18 at
`stroke-width` 1.7 with bboxes inside the 24-box · `.rnd-spark` spin hook intact
(`animationName: randomSpin`) · tooltips wired on all three, opacity 0 at rest ·
buttons still open the wizard / group picker · desktop 800px + mobile 375px
screenshots · deployed HTML byte-identical to the branch.

---

## Session (2026-08-05) — "Tonight" Wizard Fixed (backend response-shape drift) + UX Redesign

Merged to `main` in `77c4256` and **live on https://findfilm.ai** (deploy `fc64d681`).
Verified live: `findfilm.ai` byte-identical to `main`; `/api/ai-search` returns
`{aiCurated, movies: 6}`. Branch `fix/tonight-wizard` deleted.

| Commit | Feature |
|--------|---------|
| `77be443` | **Tonight wizard: matching fix + UX redesign + header tooltips** — new `_wizPicksFrom()` / `_wizFetchPicks()`; `runWizard(broadened)` rewritten; `renderWizard()` header + option descriptions; `.wiz-title` `.wiz-intro` `.wiz-opt-desc` `.wiz-recap` `.wiz-note` `.wiz-empty*` `.wiz-broaden` `.wiz-restart--inline`; `.hdr-feat[data-tip]::after`; new `data-i18n-tip` applier; 20 i18n keys × 9 languages. |

### Root cause — the feature was 100% broken, not "too restrictive"

`/api/ai-search` has **three** response shapes. `95f9738` ("LLM-First open-world By Plot search") added an open-world curation branch that answers vibe queries with `{ aiCurated: true, movies: [...] }`. `aiSearch()` was updated at the time (index.html `data.actorQuery || data.aiCurated`), **`runWizard()` was not** — it only tested `data.actorQuery` and the closed-world `data.ids`, matched neither, produced zero picks, threw `'no picks'` and rendered the empty state on *every* run regardless of answers.

Proven against the live endpoint: the `aiCurated` payload has **no `ids` key at all**. Replaying the old branch logic against the real payload → **0 picks**; new logic → **3 picks**.

**Important gotcha for future work:** the backend switches shape *per query*. Same wizard, different answers:
- `"A cozy feel-good movie…"` → `{ aiCurated: true, movies: [...] }` (open world, raw TMDb rows)
- `"A thrilling suspenseful movie…"` → `{ ids: [...] }` (closed world, KV catalog ids)

Any caller must handle **both**. `_wizPicksFrom()` is now the single place that does.

### Changes

**Matching (`runWizard`, `_wizPicksFrom`, `_wizFetchPicks`)**
- Accepts all three shapes.
- `ids` branch falls back to `MOVIES` for ids the 119-film `CACHE_MOVIES` snapshot lacks, instead of dropping them.
- Null-guards the `WIZ_OPTIONS.*.find()` results — previously dereferenced as `mood.q` with no check.
- Auto-retries once on a mood-only widened query before declaring failure.

**UI/UX**
- Step-1 welcome header (`.wiz-title` gradient + `.wiz-intro`), suppressed on steps 2-3.
- Every option carries a plain-language one-liner (`.wiz-opt-desc`) + hover title. Cards 130px → 168px; mobile keeps its 2-up 50% override.
- Step counter reads "Step 1 of 3 · Pick one to continue".
- Results echo the answers back (`.wiz-recap`) and flag widening (`.wiz-note`).
- Empty state is no longer a dead end: `.wiz-empty` + prominent **Broaden search** / **Start over**. Broaden is withheld on an already-broadened run so it can't loop.

**Tooltips** — `.hdr-feat[data-tip]::after` gives the three icon-only header actions an instant styled bubble, replacing the native `title` (needed ~1s hover, unstylable). `aria-label` still supplies the accessible name; suppressed under `(hover: none)` so it can't flash on the tap that opens the feature. New `data-i18n-tip` applier sits beside `data-i18n-title`.

### Verification
- JS 8/8 blocks parse, CSS 1458/1458 braces balanced.
- 20 new keys × 9 languages (en/es/fr/zh/ar/uk/de/sv/no) all resolve — no raw-key leakage.
- **End-to-end against the real deployed backend + real 119-film KV catalog: 6/6 mood·time·company combinations returned 3 picks each, zero empty states.**
- Empty state, auto-broaden retry (2 queries fired), manual Broaden, no-infinite-loop, Back nav, Start over, desktop 3-col / mobile 1-col grids, ES localisation, tooltip render/position — all confirmed.

**Local-testing gotcha:** `CACHE_MOVIES` is empty on the static `python3 -m http.server` dev server (`/api/cache/new-releases` 404s), so the closed-world `ids` branch yields 0 picks locally and looks like the bug. Load the catalog from a deployed URL before concluding anything. Also: a fresh preview deploy's **alias** URL can 404 on `/api/*` for a minute while the pinned `<hash>.ratingkino.pages.dev` already works — propagation, not a broken deploy.

---

## Session (2026-08-04) — PWA "Install App" Prompt Restored (service worker never activated)

Branch `fix/pwa-install-prompt` — **verified on a physical mobile device, merged to `main` via `ce91cbe`, and deployed to production** (live on https://findfilm.ai, pinned deploy `https://cf6583c3.ratingkino.pages.dev`). Branch deleted locally and on origin.

User confirmation after on-device testing: the "Install App" banner appeared on mobile after clearing site data.

Post-deploy verification: `index.html` and `sw.js` on findfilm.ai are byte-identical to `main`; live `sw.js` shows `CACHE = 'ff-v2'`, a 6-entry `SHELL` with no `favicon.ico`, no real `.addAll(` call site, and the `/api/` network-only guard present. All six SHELL assets return real 200s with correct content-types (no SPA-fallback HTML). ratingkino.com mirror 200. Note: `findfilm.ai` briefly served the previous `index.html` for a few seconds after `wrangler pages deploy` returned — propagation lag, not a failed deploy. Re-check before concluding anything is wrong.

| Commit | Feature |
|--------|---------|
| `9b79db2` | **PWA install prompt fix** — `sw.js` SHELL/install rewrite + `window.__ffInstallPrompt` early capture in `<head>`; `initInstallButton()` / `initMobileInstallBanner()` rewired to `ff:installable` / `ff:installed`. |

### Root cause

`sw.js` precached **`/assets/favicon.ico` — a file that has never existed in this repo** (confirmed with `git log --all -- 'assets/favicon.ico'` → no commits; only `favicon.png`, `favicon-16x16.png`, `favicon-32x32.png` exist). `Cache.addAll()` is **atomic**: one non-2xx rejects the whole promise → rejects the `install` event's `waitUntil` → the worker never reaches `activated`. **Chrome will not fire `beforeinstallprompt` without an active service worker**, so the install button and mobile banner could never unhide. `.catch(() => {})` on the registration hid the failure entirely.

Measured before the fix on a plain static host: `getRegistrations().length === 0`, `serviceWorker.controller === false`, and `cache.addAll(SHELL)` → `TypeError: Failed to execute 'addAll' on 'Cache': Request failed`.

**Cloudflare Pages masked this in production.** The project uses SPA `not_found_handling`, so *any* missing path returns **200 `text/html`** (verified by probing a nonsense path). `addAll` therefore succeeded on production but stored an **HTML document under the `.ico` URL**, which the cache-first handler then served forever. So production and local failed differently from the same defect.

### What was ruled out first (do not re-investigate)

- **Install JS was never touched by the recent UI work** — `git log -S 'beforeinstallprompt' -- index.html` → only `9190fa0`, `0a81cc9`; `git log -S 'mobileInstallBanner'` → only `9190fa0`.
- **Install CSS/DOM intact** — `.btn-install.available { display: flex }`, `#mobileInstallBanner.visible { display: block }`, markup all present and unchanged by the zero-flicker/mobile-viewport work.
- **Manifest is valid and byte-identical on production**; all icons (incl. 192 + 512 `any maskable`) are real PNGs with `image/png`, not HTML fallbacks.
- **Redirected responses do NOT break `addAll`** — tested directly; `/index.html`'s 308 was not the cause.

### Changes

**`sw.js`**
- `CACHE` `ff-v1` → **`ff-v2`** (evicts the poisoned `.ico` entry from existing clients).
- `SHELL`: dropped `/assets/favicon.ico` (nonexistent) and `/index.html` (Pages 308s it to `/`; duplicate of the `/` entry).
- `install` no longer uses `addAll`. Each URL is fetched and `cache.put` independently inside `try/catch`, so **one bad asset can never abort installation again**. Also rejects any response whose `content-type` is `text/html` for a non-`/` URL, so Pages' SPA fallback can't poison the cache.
- Added the **missing same-origin `/api/*` network-only guard**. The file's own header comment promised "API → never cache", but there was no same-origin exclusion, so every `/api/` GET fell into the cache-first branch and was pinned in cache permanently (stale ratings/movie data forever). Only latent locally because API calls 404 without keys.
- Offline nav fallback fixed: `caches.match(a) || caches.match(b)` never falls through (a Promise is always truthy) — now awaits properly.

**`index.html`**
- New inline `<script>` in `<head>` immediately after `<link rel="manifest">`: captures `beforeinstallprompt` into **`window.__ffInstallPrompt`**, calls `preventDefault()`, and re-broadcasts as **`ff:installable`**; `appinstalled` clears it and broadcasts **`ff:installed`**. The event fires **once and is never replayed**, but the install UI is wired up ~14 500 lines later at the bottom of `<body>` — on a slow connection the manifest resolves while the rest of the document is still streaming, so the event could land before any listener existed and the prompt was lost for the entire page lifetime. Capturing in `<head>` makes that race impossible.
- `initInstallButton()` and `initMobileInstallBanner()` no longer listen for `beforeinstallprompt` themselves; they read `window.__ffInstallPrompt` on init and subscribe to `ff:installable` / `ff:installed`.
- SW registration `.catch(() => {})` → `console.error` explaining the install prompt will not appear. **Do not re-silence this** — it is what hid this bug.

### Verification

Production behaviour was reproduced locally with a throwaway Node server (`/tmp/pages-mimic.mjs`) mimicking Pages exactly: 308 on `/index.html`, 200 `text/html` SPA fallback for missing paths. Confirmed parity by curl before testing.

- Production-mimic: SW reaches `activated`, controls the page, caches all 6 real shell assets, **no HTML poison** under `.ico`, `ff-v1` purged.
- Plain static host (the case that used to fail outright): `swRegistrations: 0 / controller: false` → **`activated` + controlling**.
- Resilience: injecting a deliberately missing asset → skipped with a warning, install still completes and the other assets cache.
- UI: synthetic `beforeinstallprompt` → header button becomes `btn-install available` / `display: flex` at 1280px; mobile banner becomes `.visible` / `display: block` at 375px (375×49px at top, screenshotted, correct stacking).
- ⚠️ **`beforeinstallprompt` itself could not be fired for real locally** — Claude's automation Chrome build does not implement install prompts. The event *plumbing* is proven end-to-end with synthetic events; the browser-side criteria must be confirmed on a real device via the preview link.

### Note for the next session

`.claude/launch.json` is a **tracked** file and was temporarily repointed at the Pages mimic during this session, then restored to `python3 -m http.server 8282`. Verify it is unmodified before committing.

---

## Session (2026-08-04) — Mobile Viewport Stability (bottom-sheet shattering + search-bar jitter)

Branch `fix/mobile-viewport-stability` — **verified on a physical phone, merged to `main` via `541e835`, and deployed to production** (live on https://findfilm.ai, pinned deploy `https://3e89adcf.ratingkino.pages.dev`). Branch deleted locally and on origin.

User confirmation after on-device testing: layout completely stable, the virtual keyboard no longer shatters the movie modal, and the search bar has zero flicker on touch.

Context correction from the user that unlocked this: every flicker symptom chased in the two previous sessions is **mobile-only**. Desktop has no layout thrashing at all. That reframing pointed at viewport/keyboard/touch causes rather than the JS sequencing that had been the focus, and three independent mobile-only causes were found by reading CSS + the submit path (no browser eval).

| Commit | Feature |
|--------|---------|
| `6e0e729` | **Mobile viewport stability.** ① Sheet height lock: `.modal` / `.actor-modal` / `.wiz-modal` / `.airx-modal` mobile `max-height` → `min(Xsvh, X%)` with a `vh` fallback. ② `IS_TOUCH` global + touch branch in the `#searchInput` `keydown` handler. ③ `interactive-widget=resizes-visual` on the viewport `<meta>`; `body { min-height: 100svh }`. ④ `@media (hover: none)` extended: `transform: none` on 13 geometry-shifting `:hover` rules, `.search-wrap--hero { transition: none }`, cheap `:focus-within` ring, `.search-wrap--hero::before { animation: none }`. ⑤ `will-change: transform` + `backface-visibility: hidden` on `.modal` and `.airx-modal`. |

### The three mobile-only root causes

**1. The sheet was allowed to be taller than its own container ("shattered modal").**
`.overlay` is `position: fixed; inset: 0`, so its box tracks the **currently visible** viewport. `.modal { max-height: 90vh }` resolves against the **large** viewport (URL bar retracted) — a bigger, frozen number. While the URL bar is showing, the sheet could exceed the flex container it is bottom-anchored into (`align-items: flex-end`): the pinned hero (`.m-backdrop`, `.m-close`) overflowed off-screen and `.m-body { flex: 1; min-height: 0 }` sized itself from a height that did not exist. Every URL-bar show/hide frame re-ran that bad layout.
Fix: `max-height: min(90svh, 90%)`. `svh` is the **small** (chrome-visible) viewport and never changes; the `90%` clamps against the overlay's real current box so no resize event of any kind can overflow it.

> **`svh`, not `dvh` — deliberate.** `dvh` tracks the browser UI *continuously*, so it resizes the sheet on every URL-bar animation frame and on every keyboard transition. For a bottom sheet that is the failure mode, not the fix. `svh` is the stable floor.

**2. The virtual keyboard was retracting *inside* the sheet's slide-up.**
The AI submit path deferred `blur()` by 300ms — correct on desktop, where it hides the focus-glow collapse behind the modal's own fade. On touch, holding focus for 300ms puts the entire ~250-300ms keyboard retraction inside the sheet animation, so `.airx-modal` lays out against a keyboard-shrunk viewport and re-lays-out when the keyboard finishes leaving. Now `if (IS_TOUCH) e.target.blur(); else setTimeout(…, 300)`. Backed up by `interactive-widget=resizes-visual`, which pins the keyboard to resizing only the visual viewport, never the layout viewport / ICB. (No-op on current Chrome/Safari, where that is already the spec default — it matters in older Android WebViews, i.e. the "mobile app environment".)

**3. A permanent, non-compositable repaint sat directly under the search bar.**
`.search-wrap--hero::before` runs `animation: searchRingShift 5s infinite` on **`background-position`** — not a compositable property, so it fully repaints a full-width 200%-sized gradient every frame, for the entire session. Invisible on desktop, a constant shimmer on a phone, and it steals the GPU budget the sheet animations need. Frozen on touch (gradient + opacity states kept). Separately, `:focus-within` swapped in a four-layer box-shadow with 40px and 80px blur radii transitioned over 0.25s — a large repaint on *every* keyboard open and close. On touch that now snaps to a 1px ring instead.

### ⚠️ Do NOT add `transform` / `will-change` to `.search-wrap--hero`

Recorded as a CSS comment at the rule as well. Either property makes the wrap a stacking context, which traps its two absolutely-positioned children — `#searchSuggestions` (z-index 200) and `.sw-mode-menu` (z-index 250) — inside the wrap's own `auto` z-index. Both overflow the wrap's box and currently paint above the sticky `.filters-bar` (z-index 99); trapped, they would paint underneath it. The bar never animates `transform`, so promotion buys nothing. Only `.modal` and `.airx-modal` were promoted — they genuinely animate `translateY(100%) → 0`.

### Dead code noted, not touched

`.mob-search-overlay` is `display: none` in **both** the base rule and the `@media (max-width: 768px)` block, so the full-screen mobile search overlay never renders. `toggleSearch()` still adds `.open` to it and focuses `#mobSearchInput` on `innerWidth <= 768`, and `submitMobSearch()` / `closeMobSearch()` are unreachable in practice. Mobile users type in the hero bar (`.search-wrap--hero`, `height: 54px`) instead. Worth deleting or reviving in its own session.

---

## Session (2026-08-03) — Search UI Linearization + Hero Z-Index Fix + AI Movie Loader + 5-Actor Starring Row

Branch `fix/search-transition-linearize` — **merged to `main` via `8e78ae5` and deployed to production** (live on https://findfilm.ai, pinned deploy `https://c7fd049f.ratingkino.pages.dev`).

### ⚠️ Preview deployments have no TMDB key — verify TMDB-dependent work on production

Three rounds of this session were burned chasing a phantom "cast regression" that was purely an environment gap. **`TMDB_KEY` / `OMDB_KEY` are bound to the Pages _Production_ environment only** — they're dashboard secrets, not in `wrangler.toml`, so a preview build does not inherit them. On any `--branch` preview `/api/tmdb/*` returns `401 Invalid API key`, which silently kills actor photos, clickable actor chips, AI search, actor profiles and OMDb ratings. `/api/cache/*` keeps working there because `MOVIES_CACHE` **is** declared in `wrangler.toml` and applies to both environments — so the preview looks healthy while every live TMDB feature is dead. Either bind the secrets to the Preview environment or verify TMDB-dependent features on production.

**Related: the deployed `ratingkino-sync` Worker is badly stale.** Live KV records carry **no `castPhotos` key at all** — not even `[]`, which `basicMovie()` would emit — yet have `enriched: true`, `director` and `trailer`, proving the full `enrichOne()` path ran on code predating `004cdb5` (the commit that introduced the field). So `ratingkino-sync` has not been redeployed across `004cdb5`, `fe917ab`, `b4909ad` or `53f022f`. Consequence: `castPhotos` reaches the client **only** via the per-modal `/movie/{id}?append_to_response=credits` backfill in `openMovie()`. The fix is two commands — `npx wrangler deploy --config sync-worker.toml` then `GET /sync-now` — but it republishes several commits of untested worker changes and rewrites the production homepage cache, so it was deliberately deferred to its own session.

Two rounds of work on this branch: first linearizing the submit-time UI state machine (`ea2ec85`), then fixing the hero suggestion-panel overlap and adding a thematic AI loader (`4a24668`).

Round 1 was a follow-up to the flicker session below. The remaining complaint was not a single blink but the *whole journey* into the search state: the bar still jumped, and the page felt like it was "switching screens by itself" before the skeleton modal appeared. Traced entirely by reading code (no browser eval) and found six independent, unsequenced UI mutations all firing around submit. Target flow, now enforced: **User Submits → smooth fade to loading skeletons → smooth swap to movie cards**, with nothing else moving.

| Commit | Feature |
|--------|---------|
| `ea2ec85` | **Linearize search UI state machine** — (1) **Background-feed lockdown.** `applyFilters()` (~L10857) now `return`s before scheduling its 300ms `filterTimer` when `document.body.classList.contains('airx-open')` or `_isListening`; `loadMovies()` (~L9969) gained a hard backstop `if (!append && document.body.classList.contains('airx-open')) return;` before `IS_LOADING = true`. Previously every keystroke **and every interim voice transcript** (`toggleDesktopVoice()`'s `onresult` dispatches a synthetic `input` event per partial result) ran a full `loadMovies()` rebuild — hiding `#feedSections`, running `applyBrowseCollapse()`, blowing the grid away with 20 skeletons, and sometimes flashing the zero-result `#emptyQueryWrap` — repainting the entire page behind/around the opening modal. This was the dominant cause of the "screens switching by themselves" report. Pagination (`append === true`) is untouched. (2) **Modal header text stability.** `aiSearch()` (~L10841) no longer overwrites `#aiResultsTitle` with `data.translatedQuery`; `headerQuery` is now simply the raw `query`, so the user's own sentence (e.g. Ukrainian) set by `openAiResults()` at submit stays fixed through loading into results instead of re-writing and re-wrapping mid-transition. The English translation remains an internal backend search detail. (3) **Hero search-bar layout lock.** `.search-clear-btn` no longer toggles `display: none ↔ inline-flex` on `.typing` — inside the fixed-height `.search-wrap--hero` flex row that inserted/removed 26px + the 4px gap and shoved `.sw-input-zone` sideways on first keystroke, on clear, and on every submit path. New `.search-wrap--hero .search-clear-btn` rule (~L636) keeps it permanently `inline-flex` and toggles `visibility`/`opacity`/`pointer-events` instead; the old `.search-wrap--hero.typing .search-clear-btn { display: inline-flex; }` line was removed. Row geometry is now constant for the bar's whole lifetime. (4) **`.ai-icon` animation snap.** Submitting adds `.ai-active`, swapping the running `aiIconPulse` (from `.typing`) for `aiStarSpin` — with neither `opacity` nor `transform` in `.ai-icon`'s `transition` list, the handover snapped the icon in one frame. `aiIconPulse` (~L395) is now **opacity/`filter`-only** (transform belongs exclusively to `aiStarSpin`, so the two animations no longer fight over the same property) and `.ai-icon`'s `transition` gained `opacity 0.3s`. Same class of bug as the `.search-mic-btn` fix in `b0206e4`. (5) **Mobile dead gap removed.** `submitMobSearch()` (~L13399) no longer defers `aiSearch()` by 260ms. Instead it adds new `.mob-search-overlay.instant-close { transition: none; }` (~L2874) so `#mobSearchOverlay` vanishes in a single frame, then opens the modal in the same tick; the class is stripped after a double-rAF so cancel/back still fades normally. The old 260ms defer avoided the double-`backdrop-filter` cross-fade but left a quarter-second where Send produced no feedback at all. (6) **Smooth skeleton→cards swap.** `renderAiResults()` (~L10719) now does `classList.remove('airx-grid-in')` → `innerHTML =` → `void grid.offsetWidth` → `classList.add('airx-grid-in')`, driving new `.airx-grid-in` / `@keyframes airxGridIn` (~L995, 0.32s opacity + 8px translateY, `cubic-bezier(.22,1,.36,1)`, disabled under `prefers-reduced-motion`). Previously eight shimmering skeletons became eight posters in a single frame. |

| `4a24668` | **Hero suggestion-panel z-index trap + thematic AI movie loader** — (1) **Hero overlap.** The "Try searching for:" panel (`.search-suggestions.ss-visible`) was being sliced in half by the sticky `.filters-bar` (MOVIES / TV SHOWS / FILTERS, `z-index: 99`). Root cause was **not** a too-low z-index: `.search-wrap` declares `position: relative; z-index: 1` (~L164), which makes it a *stacking context* and **traps** the panel — its own `z-index: 200` is only ever compared against siblings **inside** the wrap, so from the outside the whole subtree paints at level 1. Raising 200 higher does nothing. Fix lifts the context itself: `#searchWrap:has(.search-suggestions.ss-visible) { z-index: 130; }` (~L324) — the identical remedy already present for `.search-wrap--hero:has(.sw-mode.open)` (~L561) and `#searchWrap:has(.voice-lang-wrap.open)` (~L732, from `347aa64`). Verified live: `#searchWrap` computes to `z-index: 130` while the panel is open. (2) **Harmonious flow.** `.vibe-chips` is wider than the panel's 820px cap, so the chips poked out from behind it. New `.hero-search-anchor:has(.search-suggestions.ss-visible) ~ .vibe-chips` (~L535) recedes the row to `opacity: 0.18; pointer-events: none` (plus `transition: opacity 0.18s ease` on `.vibe-chips`). **Opacity only** — the row keeps its box, so no hero element shifts. (3) **Thematic AI loader.** New `#aiLoader` / `#aiLoaderPhrase` markup inside `.airx-body`, above `#aiResultsGrid`, shown for the whole in-flight window. Pure CSS/SVG: spinning 6-sprocket film reel (`.ail-reel` / `@keyframes ailSpin` 3.6s), counter-orbiting spark (`.ail-orbit`, `ailSpin` 2.1s reverse), glowing cyan AI core merging a 4-point spark with a play triangle (`.ail-core` / `ailCore`), radial bloom (`.ail-glow` / `ailGlow`), scrolling sprocket-hole film strip (`.ail-strip` / `ailStrip`, translate period matched to the `repeating-linear-gradient` period for a seamless loop), stage wrapper `.ail-stage`. (4) **Loader JS** (~L10864, directly above `openAiResults`): `showAiLoader()` / `hideAiLoader()` with `_ailPhraseTimer`, `_ailPhraseIdx`, `AIL_PHRASE_KEYS = ['loader.p1'…'loader.p5']` — cycles every 2200ms with a 280ms cross-fade matching `.ail-phrase.ail-fade`'s `0.28s`, starting on a **random** phrase so back-to-back searches don't feel scripted. (5) **Lifecycle wiring** — `openAiResults()` shows it; `closeAiResults()`, `renderAiResults()` and `showAiResultsError()` all hide it, so it can never outlive the request on either the success or the error path. (6) **i18n** — `loader.p1`–`loader.p5` added to all 9 locale blocks (en, es, fr, zh, ar, uk, de, sv, no), immediately after each `'results.thinking'`. Full `@media (prefers-reduced-motion: reduce)` opt-out and a `max-width: 768px` size step. |

| `1eaaac9` | **Starring row: 5 actors, comma separator removed** — (1) New `CAST_LIMIT = 5` const (~L5603) drives all three sites that need the number so they can't drift. Both `castPhotos` build sites now `slice(0, CAST_LIMIT)`: the `mergeMovieData` enrich path (~L9749) and the modal backfill (~L11385). (2) **Cache gotcha — the load-bearing part.** `castPhotos` is persisted into the normalized/cached movie object (~L10136), so every film already in KV was written while the row capped at 2. The backfill guard's old `!m.castPhotos?.length` test would have skipped all of them and the entire existing catalogue would have kept showing two actors indefinitely — the change would have looked like it never applied. Guard is now `(m.castPhotos?.length \|\| 0) < CAST_LIMIT`, plus a new `m._castBackfilled` flag set *before* the fetch so films that genuinely have fewer than 5 cast members don't refetch TMDB on every modal open (they can never reach the limit, so the `<` test alone would loop forever). (3) `refreshModalDetails()` (~L11912) no longer injects `<span class="m-starring-sep">,</span>` between chips; the map's now-unused `i` index param and the dead `.m-starring-sep` CSS rule were both removed. (4) `.m-starring` (~L2130) gained `flex-wrap: wrap` and `gap: 8px 14px` (mobile `7px 11px`, ~L3386). The column gap is now the *only* thing separating actors so it has to read as a deliberate break; the row gap is deliberately tighter because wrapped lines already separate visually. `overflow: hidden` was dropped — it existed to clip a single non-wrapping line, and once `flex-wrap` is on it can only clip hover/focus rings on the wrapped rows. Verified at 375px: row wraps to 2 lines, `scrollWidth === clientWidth` (no horizontal overflow), nothing clipped. |

| `53f022f` | **Restore Starring row — regression fix for `1eaaac9`** — The whole row, label included, vanished from the modal. **Root cause:** `_castBackfilled` was set *before* the credits request and never released. Widening the guard to `< CAST_LIMIT` made the backfill fire for *every* enriched movie instead of only cast-less ones, so a burst of extra `/movie/{id}` calls hit the proxy; any failure was swallowed by `.catch(() => {})` with the latch already set, leaving `castPhotos` permanently `[]` for that movie — and empty `castPhotos` sends `refreshModalDetails()` down its `display: none` branch, which hides the label along with the actors. The latch is now **claim-then-release**: set before the request (so a close/reopen mid-flight can't duplicate it), left set on **success** even when TMDB returns fewer than `CAST_LIMIT` actors (that's the real cast size — re-asking would refetch on every modal open), and **cleared in `.catch`** so a transient proxy 429 / offline retries on the next open. The `.then` now also caches onto `m` *before* the `ACTIVE_MOVIE` identity check so the work isn't wasted on a fast movie switch — only the DOM write is guarded. **Defensive hardening in `refreshModalDetails()`** (~L11928): `castPhotos` is filtered to non-null entries with a string `name` *before* deciding whether to show the row — `initials()` is evaluated before `esc()` and did `n.split(' ')` directly, so a single malformed KV entry threw and took out the rest of the function, including the `#mMeta` render below it. `initials()` now coerces via `String(n \|\| '')` and splits on `/\s+/`; actor id is coerced with `Number()` and range-checked so a bad id degrades to a non-clickable chip instead of emitting a broken `openActorProfile()`; avatar `src` is escaped. Same null/name filter applied at the `mergeMovieData` build site (~L9749). **`sync-worker.js`** (~L277): castPhotos cap **2 → 5** plus the same filter — it was still writing 2 to KV, which is why every cached movie needed a client-side backfill round trip just to fill the row out. |

| `a0319dd` | **Starring row renders from `m.actors` when `castPhotos` is unavailable** — `53f022f` did not restore the row; it was still hidden for every homepage/cache film. It was never a rendering bug. Verified against live data: `/api/cache/new-releases` returns **0 of 119** records carrying `castPhotos`, but **114 of 119** carry `actors` (plain name strings, up to 5). The deployed sync-worker predates the `castPhotos` field entirely — the repo has written it since before `4a24668`, but that Worker is cron-driven and has never been redeployed, so KV has none. That made `castPhotos` reachable **only** through the async `/movie/{id}?append_to_response=credits` backfill in `openMovie()`, and any time that one call didn't come back the row disappeared, label included. On the **preview** deployment that call returns `401 Invalid API key` — the TMDB secret is bound to the *production* environment only — so the row was hidden 119/119 there both before *and* after `53f022f`, which is why the "regression" reproduced on preview but not production. Fix: new **`_modalCastList(m)`** (~L11940) picks the best available cast source — `castPhotos` first (headshot + `person_id` → clickable actor profile), otherwise `actors` mapped to `{ id: null, name, photo: null }` so the same chip template renders an initials avatar, non-clickable. Names are already in memory, so the row now paints on modal open with **zero network**, and the backfill upgrades it in place when it lands. `refreshModalDetails()` just calls `_modalCastList(m)`. Simulated against the live KV payload: **114/119 render offline vs 0/119 before**; the remaining 5 (preshows/documentaries) have no cast in KV at all and still fill in via backfill. **Two follow-ups for the user:** bind the TMDB/OMDb secrets to the Pages *Preview* environment, and `wrangler deploy` `sync-worker.js` so KV starts carrying `castPhotos` (clickable actors) instead of names only. |

| `8e78ae5` | **Merge to `main` + production deploy.** Reported as "actor photos and clickable filmography links are gone" on the preview. Not a rendering bug — proven by running the exact `_modalCastList()` + chip template over live data from both origins for the same movie: production `→ /api/tmdb 200 → castPhotos 5 → photos 5/5, clickable 5/5`; preview `→ /api/tmdb 401 → castPhotos 0 → photos 0/5, clickable 0/5`. Identical code, so the initials/non-clickable output was the `a0319dd` fallback working as designed against an environment with no TMDB key. Rather than ship a placebo, the branch was merged and deployed to production where the secret is bound. Verified post-deploy against 10 live films: **photos 10/10 rows, clickable 10/10 rows**, e.g. `<button onclick="…openActorProfile(1541178)"><img src="https://image.tmdb.org/t/p/w45/…">`. (One film renders 1/5 photos — that's real TMDB data, four of its five cast have no `profile_path`, and the initials fallback covers them.) `findfilm.ai` byte-compared to `main` HEAD. |

**Changed this session:** `index.html`, `sync-worker.js`.
**New CSS:** `.mob-search-overlay.instant-close`, `.airx-grid-in`, `@keyframes airxGridIn`, `.search-wrap--hero .search-clear-btn`, `#searchWrap:has(.search-suggestions.ss-visible)`, `.hero-search-anchor:has(.search-suggestions.ss-visible) ~ .vibe-chips`, `.ai-loader`, `.ail-stage`, `.ail-glow`, `.ail-reel`, `.ail-orbit`, `.ail-core`, `.ail-strip`, `.ail-phrase`, `@keyframes ailGlow/ailSpin/ailCore/ailStrip`.
**Rewritten CSS:** `@keyframes aiIconPulse`, `.ai-icon` transition, `.vibe-chips`, `.m-starring`.
**Removed CSS:** `.m-starring-sep`.
**Changed JS:** `applyFilters()`, `loadMovies()`, `aiSearch()`, `renderAiResults()`, `submitMobSearch()`, `openAiResults()`, `closeAiResults()`, `showAiResultsError()`, `refreshModalDetails()`, `mergeMovieData()` cast slice, modal castPhotos backfill.
**New JS:** `showAiLoader()`, `hideAiLoader()`, `_ailPhraseTimer`, `_ailPhraseIdx`, `AIL_PHRASE_KEYS`, `CAST_LIMIT`, `m._castBackfilled` (claim-then-release latch — cleared in `.catch` so failures retry), `_modalCastList()`.
**New HTML IDs:** `#aiLoader`, `#aiLoaderPhrase`. **New i18n keys:** `loader.p1`–`loader.p5` (×9 locales).

---

## ⚡ Session (2026-08-02) — Search Bar Flicker Fix

Branch `fix/search-bar-flicker`, **merged to `main` via `72d2100` and deployed to production** (live on https://findfilm.ai); the branch has since been deleted locally and on origin.

Pure CSS/DOM rendering fix (no `fetch`/race-condition changes) for a reported flicker/blink on the Hero Search Bar right after submit (desktop Enter / mobile Send) and right when a voice-search session finishes. Root-caused via direct tracing of every class add/remove and every CSS `transition`/`animation` touching `.search-wrap`, `.search-input`, `.search-mic-btn`, and the AI Results modal — three distinct, concrete bugs found and fixed.

| Commit | Feature |
|--------|---------|
| `b0206e4` | **Eliminate search bar UI flicker on submit and voice-finish** — (1) `.search-mic-btn` CSS (~L4295-4303): `transition` now includes `opacity 0.2s, transform 0.2s` (previously only `color`/`background`) — `micPulse`/`micPulseHero` `@keyframes` animate `opacity`/`transform`, so `toggleDesktopVoice()`'s `onend` removing `.listening` mid-pulse was snapping the mic icon instantly to resting state instead of easing — the voice-finish "blink". (2) Removed a redundant duplicate `keydown` 'Enter' listener on `#searchInput` (previously ~L13812, called only `e.target.blur()`) that fired in the same synchronous tick as the primary submit listener's (~L10886) `aiSearch()`/`openAiResults()` heavy DOM writes (8 skeleton cards + modal/backdrop `.open` classes + `body.airx-open`), colliding the focus-loss `:focus-within` CSS transition on `.search-wrap--hero` with the modal appearing — the desktop submit flash. Blur is now a single `requestAnimationFrame(() => e.target.blur())` at the end of the one remaining listener. (3) `submitMobSearch()` (~L13343): the `aiSearch(finalQ)`/`applyFilters()` call is now wrapped in `setTimeout(..., 260)` so it fires after `#mobSearchOverlay`'s own `opacity 0.25s` fade-out visually clears, instead of both blurred overlay layers (`.mob-search-overlay` `blur(28px)` z-index 500 fading out, `.airx-backdrop`/`.airx-modal` `blur(9px)/26px` fading in underneath) cross-fading simultaneously over the search input row — the mobile submit flash. |
| `347aa64` | **Voice-lang dropdown z-index trap + remaining desktop submit flash** — Found from a fresh screenshot/test pass after the first commit. (1) `.voice-lang-wrap` (~L651) had its own `z-index:3`, which makes it a stacking context — that TRAPS its `.voice-lang-menu` popover (`z-index:60`) at effective level 3 against outside siblings like `.search-suggestions` (`z-index:200`), no matter what z-index the popover itself declares — the popover's own `z:60` never actually got compared. Added `.voice-lang-wrap.open { z-index: 260; }` to lift the whole stacking context above every other hero-row overlay while open. (2) The desktop Enter-key handler (~L10895) still blurred `#searchInput` (via rAF, one frame later) right as `aiSearch()` opens the AI Results modal — the blur collapses `.search-wrap--hero`'s large `:focus-within` glow while racing the modal's own `opacity .3s` fade-in, reading as a flash. Blur is now deferred `setTimeout(..., 300)` (matching the modal's fade duration) **only** on the `aiSearch()` branch, so the collapse happens invisibly behind an already-opaque backdrop; the plain title-search branch (no modal) keeps the original snappy rAF blur. |

**Changed this session:** `index.html` only — `.search-mic-btn` transition property, `#searchInput` keydown listener (merged from two into one, blur timing branched by search mode), `submitMobSearch()` sequencing, `.voice-lang-wrap.open` z-index. No new selectors/IDs/state vars.

---

## ⚡ Session (2026-08-02) — Ultra-Forgiving Voice Dictation + Backend Plot-Comprehension Overhaul

All commits on `main`, all live on https://findfilm.ai.

Follow-up to the voice-timeout-extend session: users dictating a complex plot were still getting cut off during long thinking pauses, and rambling/unstructured voice transcripts produced poor AI search results because the backend never actually cleaned up English input before searching on it.

| Commit | Feature |
|--------|---------|
| `0590605` | **Ultra-forgiving voice dictation + backend plot-comprehension overhaul** — Frontend (`index.html`, VOICE SEARCH section ~L13394–13700): `VOICE_SILENCE_MS` raised `3500→8000`; new module state `_voiceStopRequested`/`_voiceDebounceFired` (~L13396) distinguish an intentional stop (manual click, or the debounce timer itself firing) from the browser force-stopping `SpeechRecognition` on its own internal silence detection. `onend` in both `toggleDesktopVoice()` and `toggleVoiceSearch()` now auto-restarts (`_recognition.start()`) when neither flag is set — mic stays visually "listening" and `_finalTranscript` is left untouched so dictation continues seamlessly across the invisible restart. `onerror` now only tears down the UI for fatal errors (`not-allowed`/`audio-capture`/`service-not-allowed`); recoverable errors (`no-speech`/`network`/`aborted`) defer to `onend`'s restart logic per the Web Speech API spec. Manual-stop branches (`if (_isListening) {...}`) set `_voiceStopRequested=true` before calling `.stop()`; both flags reset at the start of every new session alongside `_finalTranscript=''`. Backend (`functions/api/[[path]].js`): `_parseIntent()` (~L293–348) system prompt rewritten to explicitly instruct the model to look past voice-dictation rambling (filler words, false starts, repetition) and extract narrative tropes/settings/plot devices/character archetypes; `english_keywords` is now a dense 5-12 term list, `english_query` is **always** rewritten/cleaned (previously told to "repeat verbatim" for English input — the primary case — meaning zero cleanup ever happened for English voice search). Truncation caps raised to stop silently cutting off long dictations: query cap at API entry `300→1000` (`handleAISearch` ~L1255), intent-parser input `200→1000`, `english_query` output `300→600`, `max_tokens` `150→350`. Removed the `intent.user_language !== 'en'` gate in `handleAISearch` (~L1291–1314) — the cleaned/de-rambled query is now used for **every** query (English included), not just translated ones; both `_llmFirstCuration()` and the KV catalog fallback already consume `searchQuery` so they benefit automatically. **Verified on preview:** stubbed `SpeechRecognition` — unexpected `onend` (neither flag set) correctly triggered `.start()` again with transcript/listening-UI preserved; the real 8s debounce firing correctly finalized and submitted the full accumulated transcript; manual stop and fatal `onerror` both correctly suppressed auto-restart; recoverable `onerror`→`onend` correctly deferred to the restart path. No JS errors (only expected static-host TMDb/Search 404 noise); homepage clean after test cleanup. |

**Changed this session:** `index.html` + `functions/api/[[path]].js`. **New state:** `_voiceStopRequested`, `_voiceDebounceFired`. No new selectors/IDs/i18n keys — `toggleDesktopVoice`/`toggleVoiceSearch`/`_parseIntent`/`handleAISearch` signatures unchanged.

---

## ⚡ Session (2026-08-01) — Fix: AI-Search Stale-Response Race Condition

**MERGED & LIVE — `fix/ai-search-race` merged to `main`, deployed to production. Live on https://findfilm.ai.**

User reported the "Something went wrong" error screen briefly flashing in the AI Results modal right before real results loaded and overwrote it. Root cause: `aiSearch()` had **zero staleness/cancellation guards** — if it was ever invoked more than once in quick succession (e.g. amplified by the continuous-listening voice debounce from the prior session's `feat/voice-timeout-extend` work), an older/stale call's `fetch()` could resolve or reject *after* a newer call had already reset the modal via `openAiResults()`. If the stale call failed or returned empty, it called `showAiResultsError()` and clobbered the newer call's in-progress loading state — moments later the newer call's success handler overwrote it again, producing the flash. (Investigated and ruled out: `AI_SEARCH_TIMER` is dead/unused code — declared, only ever cleared, never assigned — not related to this bug.)

| Commit | Feature |
|--------|---------|
| `745c966` | **Fix: guard `aiSearch()` against stale-response race** (`index.html`, JS-only, one function). Added module state beside `_lastQuery` (~L8854): `_aiSearchSeq` (generation counter) + `_aiSearchAbort` (holds the in-flight request's `AbortController`). `aiSearch()` now: (1) aborts any previous in-flight request via `_aiSearchAbort.abort()` and increments `_aiSearchSeq`, capturing `seq` locally, before doing anything else; (2) stores its own `AbortController` in `_aiSearchAbort`; (3) checks `if (seq !== _aiSearchSeq) return;` immediately after `await r.json()` (before any DOM writes) in the success path; (4) checks the same guard at the top of the `catch` block, before the local-cache fallback or `showAiResultsError()`. Net effect: only the most-recently-started `aiSearch()` call is ever allowed to mutate `#aiResultsGrid`/`#aiResultsSummary`/`#aiResultsEmpty` — superseded calls are cancelled outright (their fetch aborts) and, even if one still resolves, its response is silently discarded. **Verified on preview** via stubbed `fetch`: simulated a stale call that rejects 800ms after a fresh call (started 50ms later) succeeds — confirmed the fresh 4-result render is never overwritten by the stale rejection (`errorShown:false` before AND after the stale rejection fires); confirmed a genuine single-request failure with no local-cache fallback still correctly shows the error state + working "Try Again" retry button (no regression); console clean (only expected static-host TMDb/Search 404 noise); clean homepage screenshot after all test manipulation. |

**Changed this session:** `index.html` only — 2 new module vars (`_aiSearchSeq`, `_aiSearchAbort`) + `aiSearch()` staleness guards. No new selectors/IDs/i18n keys. **Note:** this branch was cut from `main` (not from `feat/voice-timeout-extend`) since the race condition is a pre-existing `aiSearch()` gap, not specific to the voice-debounce change. **Deploy status:** merged to `main`, live in production.

---

## ⚡ Session (2026-08-01) — Extend Voice Search Listening (Long Plot Dictation)

**MERGED & LIVE — `feat/voice-timeout-extend` merged to `main`, deployed to production. Live on https://findfilm.ai.** (`VOICE_SILENCE_MS` further raised to 8000ms in the 2026-08-02 session above.)

Voice search was cutting users off the instant they took a brief thinking pause while dictating a plot description, because both recognition fns used `continuous=false` (single-utterance mode — the browser auto-stops on any short gap). Switched to continuous mode + an explicit silence-debounce so the mic stays open through natural pauses and only auto-submits after real silence.

| Commit | Feature |
|--------|---------|
| `52ef571` | **Extend voice search listening for long plot dictation** (`index.html`, frontend-only, VOICE SEARCH section ~L13394–13660). New module state (beside `_recognition`/`_isListening`/`_finalTranscript`, ~L13394): **`let _voiceSilenceTimer = null`** + **`const VOICE_SILENCE_MS = 3500`**. Both **`toggleDesktopVoice()`** and **`toggleVoiceSearch()`** (mobile): `_recognition.continuous` flipped `false→true` (was single-utterance; now stays open across pauses). **`onresult`** now re-arms the debounce on every chunk: `clearTimeout(_voiceSilenceTimer); _voiceSilenceTimer = setTimeout(() => _recognition.stop(), VOICE_SILENCE_MS)` — so `recognition.stop()` only fires after 3.5s of continuous silence, not on every pause. **`onend`**/**`onerror`** both `clearTimeout(_voiceSilenceTimer)` first (prevents a stray stop() on an already-ended session, e.g. mid-listen language switch via `setVoiceLang()`). **Manual stop unchanged** — tapping the mic while `_isListening` still calls `_recognition.stop()` immediately, which routes through the same `onend`→submit path (no new code path for manual vs. auto-stop). Listening UI (`.listening` class / `micPulse` animation) requires no changes — it was already tied to `onstart`/`onend`, which now simply span the whole continuous session. **Verified on preview:** stubbed `SpeechRecognition` to simulate real dictation — desktop: 2s pause between two `isFinal` chunks kept `.listening` active and merged both chunks into one query passed to `aiSearch()`; separately confirmed manual re-tap stops+submits immediately without waiting for the 3.5s window. Mobile: identical pause-tolerance + full-transcript capture, auto-routes through `submitMobSearch()`. No JS errors (only expected static-host TMDb/Search 404 noise); homepage/search bar unaffected. |

**Changed this session:** `index.html` only. **New state:** `_voiceSilenceTimer`, `VOICE_SILENCE_MS`. No new selectors/IDs/i18n keys — `toggleDesktopVoice`/`toggleVoiceSearch` signatures unchanged. **Deploy status:** merged to `main`, live in production.

---

## ⚡ Session (2026-08-01) — Fix: Search-Modal Screen Flash

**MERGED & LIVE — `fix/search-flash` merged to `main` (`4eecc13`), deployed to production. Live on https://findfilm.ai.**

User reported a screen flash/blink right as the AI Results modal appears after a search. Root cause: `openAiResults()` synchronously adds `body.airx-open` (CSS `overflow:hidden`, L975) before the fetch even starts. Removing `overflow` instantly deletes the browser's scrollbar, and every other overlay in the app (Watchlist, Filters Drawer, Movie Detail Modal, Wizard, etc.) does the same via direct `document.body.style.overflow='hidden'` toggling — so the page's content width jumps by the scrollbar's width in the same frame the modal's opacity/transform transition starts, most visible on the sticky `.filters-bar` (top:64px, z:99). The backdrop/modal transitions themselves were already smooth (0.3s/0.35s), and the background feed does not re-render during modal-open — neither was the cause.

| Commit | Feature |
|--------|---------|
| `f19d165` | **Fix: reserve scrollbar gutter to stop search-modal flash** (`index.html`, CSS-only, 1 rule). Added `html { scrollbar-gutter: stable; }` (new rule, right before the existing `body{}` block, ~L106) — reserves the scrollbar's track width permanently regardless of `overflow` state, so toggling `overflow:hidden` on `body` (any overlay, not just AI Results) no longer causes a reflow/content-shift. Global, one-line, no JS changes. **Verified on preview** (1280 desktop + 375 mobile): `document.documentElement.clientWidth` identical before/after toggling `body.airx-open` (no shift); AI Results modal open/close still smooth, skeleton shimmer intact; Filters Drawer still opens/closes normally (no regression); console clean (only expected static-host TMDb/Search 404 noise). |

**Changed this session:** `index.html` only — one new CSS rule (`html{scrollbar-gutter:stable}`). No new selectors/IDs/functions/i18n keys. **Deploy status:** merged to `main`, live in production.

---

## ⚡ Session (2026-07-31) — Voice Language Selector (pick the language you speak)

**PREVIEW ONLY — branch `feat/voice-language-selector` (stacked on `feat/voice-language-agnostic`), NOT on `main`, NOT live on findfilm.ai.** Cloudflare Pages preview for review; production untouched pending approval.

The Web Speech API only transcribes the single `.lang` it's given. The prior session bound that to `navigator.language`, so an English-locale device still couldn't transcribe someone *speaking* Chinese/Ukrainian. This session adds a **user-facing spoken-language selector** so the speaker explicitly picks their tongue; the choice persists and rebinds `SpeechRecognition.lang`. Transcript still flows through the existing backend English intent-translation (`aiSearch()`/`submitMobSearch()` → `_parseIntent`).

**Key architecture finding:** the mobile full-screen search overlay `#mobSearchOverlay` is **dead CSS** — `.mob-search-overlay{display:none}` is set unconditionally inside `@media(max-width:768px)` (≈L3117) with no `.open` counter-rule, so it never shows. The **hero search bar `#searchWrap` is the single shared voice entry point on all viewports** (its `#searchMicBtn`→`toggleDesktopVoice()` is what mobile actually taps). So the selector lives in the hero bar for both desktop and mobile (no separate mobile UI).

| Commit | Feature |
|--------|---------|
| `da4a9ed` | **Voice language selector** (`index.html`, frontend-only). **State/JS** (VOICE SEARCH section, ~L13316): `const VOICE_LANGS` = Browser Default(`auto`) + 13 langs (`{code,badge,bcp,native}`: en/es/uk/zh/de/fr/hi/ar/ja/ko/pt/ru/it); `let _voiceLangPref` read from `localStorage['ff_voice_lang']` (default `'auto'`). **`_voiceLang()`** rewritten to return the picked lang's BCP-47 `bcp` (else `_browserVoiceLang()` = `navigator.language` for `auto`). **`setVoiceLang(code)`** persists to localStorage, calls `_syncVoiceLangUI()`+`closeVoiceLangMenu()`, and if mid-listen sets `_recognition._ffSwitch=true`, stops, and re-opens the correct fn after 150ms (`_recognition._ffDesktop` tag distinguishes desktop/mobile). Both voice fns now tag `_recognition._ffDesktop` and their `onend` early-returns when `_ffSwitch` (swallow auto-submit during a language switch). Helpers: `_browserVoiceLang`, `_voiceLangEntry`, `_renderVoiceLangOptions` (fills `#voiceLangMenu` once, called from the `detectSpeech` IIFE), `_syncVoiceLangUI` (updates `#voiceLangBadge` + `.vl-opt.active`), `toggleVoiceLangMenu(e)`/`closeVoiceLangMenu()` + a document outside-click listener. **Markup** (after `#searchMicBtn`, ~L4697): `.voice-lang-wrap#voiceLangWrap` › `.voice-lang-trigger`(onclick `toggleVoiceLangMenu`, shows `.vl-badge-trigger#voiceLangBadge` + `.vl-caret`) + `.voice-lang-menu#voiceLangMenuBox`(role=listbox) › `.vl-menu-title`(data-i18n `voicelang.title`) + `.vl-menu-list#voiceLangMenu`. **CSS** (after `.search-vibe-btn:hover`, ~L640): `.voice-lang-wrap`(default `display:none`; shown via `.search-wrap.has-mic .voice-lang-wrap{display:inline-flex}` — speech-support gate), `.voice-lang-trigger`, `.vl-badge-trigger`, `.vl-caret`(rotates on `.open`), `.voice-lang-menu`(absolute popover, opacity/transform on `.open`), `.vl-menu-title/.vl-menu-list/.vl-opt/.vl-opt.active/.vl-badge/.vl-native`; **`#searchWrap:has(.voice-lang-wrap.open){z-index:250}`** lifts the bar above the sticky `.filters-bar`(z:99) so the popover isn't clipped; `@media(max-width:768px)` compacts the trigger (28px, no caret, `font-size:10.5px`) + `.search-wrap--hero{gap:3px}` so the crowded row fits to ~360px. **i18n:** `voicelang.title` ("Language you'll speak") added to all 9 dicts (after each `search.listening`). **Verified on preview** (1280/375/360): desktop badge+caret popover opens & EN row escapes filters-bar (`elementFromPoint`=`vl-native`); `setVoiceLang('zh'/'es'/'uk'/'auto')` → `_voiceLang()`=`zh-CN`/`es-ES`/`uk-UA`/`navigator.language`; localStorage persists across reload (badge+active restored); stubbed SR confirms `toggleDesktopVoice`→`zh-CN` & `toggleVoiceSearch`→`uk-UA`; i18n renders EN/UK; hero row fits at 375 (sum=315=budget) & 360 (sum=300=budget) with the compacted badge; mobile popover stays within viewport & above the filters-bar; no JS errors (only static 404 noise). |

**Changed this session:** `index.html` only. **New selectors:** `.voice-lang-wrap`/`.voice-lang-trigger`/`.vl-badge-trigger`/`.vl-caret`/`.voice-lang-menu`/`.vl-menu-title`/`.vl-menu-list`/`.vl-opt`/`.vl-badge`/`.vl-native`. **New IDs:** `#voiceLangWrap`/`#voiceLangBadge`/`#voiceLangMenuBox`/`#voiceLangMenu`. **New fns:** `setVoiceLang`, `toggleVoiceLangMenu`, `closeVoiceLangMenu`, `_renderVoiceLangOptions`, `_syncVoiceLangUI`, `_browserVoiceLang`, `_voiceLangEntry` (+ globals `VOICE_LANGS`, `_voiceLangPref`). **New i18n key:** `voicelang.title` ×9. **Recognition tags:** `_recognition._ffDesktop` / `._ffSwitch`. **Deploy status:** preview branch only; **do NOT merge to `main` / deploy production until user approves.**

---

## ⚡ Session (2026-07-31) — Language-Agnostic Voice Search

**PREVIEW ONLY — branch `feat/voice-language-agnostic` (stacked on `feat/ai-search-upgrade`), NOT on `main`, NOT live on findfilm.ai.** Cloudflare Pages preview for review; production untouched pending approval.

Fixed voice recognition being tied to the site's UI language and sharpened its accuracy/feedback. Previously both voice fns set `_recognition.lang = TMDB_LANG[CURRENT_LANG] || …`, so an English UI forced `en-US` and mis-transcribed Ukrainian/Spanish speech. Now recognition follows the user's **real browser/system locale** (`navigator.language`), decoupled from the UI — the backend intent step still translates any spoken language to English.

| Commit | Feature |
|--------|---------|
| `3dc79fd` | **Language-agnostic voice search** (`index.html`, frontend-only). New **`_voiceLang()`** helper (returns `navigator.language` / `navigator.languages[0]` / `'en-US'`) + module var **`_finalTranscript`** (declared beside `_recognition`/`_isListening` in the VOICE SEARCH section). Both **`toggleDesktopVoice()`** and **`toggleVoiceSearch()`** (mobile) changed: `_recognition.lang = _voiceLang()` (was `TMDB_LANG[CURRENT_LANG]` — **decoupled from site UI language**); `interimResults=true`, `continuous=false`, `maxAlternatives=1`. **`onresult`** rewritten to loop `e.resultIndex→e.results.length` and accumulate the confident **`isFinal`** text into `_finalTranscript` separately from live `interim` text — the field shows `(_finalTranscript+' '+interim)` live while the search fires on the most-confident `_finalTranscript`. **`onend`** now uses `spoken = (_finalTranscript || inp.value).trim()` before routing to `aiSearch(spoken)` (desktop) / `submitMobSearch()` (mobile). Visual feedback: red pulsing mic — **`.search-mic-btn.listening`** color `#ef4444`, `@keyframes micPulse` upgraded to a scale pulse `translateY(-50%) scale(1)→scale(1.22)` @1.1s (preserves the vertical-centering transform); `.listening` classes on mobile `#mobAiInputWrap`/`#mobAiMic`; `t('search.listening')` = "Listening…" placeholder. **Verified on preview:** `_voiceLang()` stays `navigator.language` after `switchLang('uk')`/`switchLang('es')` (decoupled); simulated recognition — desktop interim "фільм про"→final "фільм про космос" reaches `aiSearch`; mobile interim "algo de miedo"→final "algo de miedo con fantasmas"; mic settles to red `rgb(239,68,68)` + `micPulse` (initial purple was just the 0.2s color-transition mid-flight). No JS errors (only static-host TMDb 404 noise). |
| `a357008` | **Fix: guarantee red recording mic in hero placement** (`index.html`, CSS-only follow-up). The `.search-mic-btn.listening` color (0,2,0) could lose to `.search-wrap--hero .search-mic-btn:hover` (0,3,0) while hovered, and the shared `micPulse` keyframe's `translateY(-50%)` shifted the hero mic (which is `position:static; transform:none`). Bumped the listening color to also cover `.search-wrap--hero .search-mic-btn.listening` + `…:hover`, and added a hero-only **`@keyframes micPulseHero`** (scale-only `1→1.18`, no translate) applied via `.search-wrap--hero .search-mic-btn.listening`. Verified on preview: settled mic color + `svg` stroke = red `rgb(239,68,68)`, `animationName` = `micPulseHero`, no positional jump; screenshot confirms red mic. |

**Changed this session:** `index.html` only — `_voiceLang()`/`_finalTranscript` added; `toggleDesktopVoice`/`toggleVoiceSearch` lang+transcript+onend rewired; `micPulse` keyframe. No backend/i18n/DOM-id changes (reuses existing `search.listening` key + `.listening` classes). **New fn:** `_voiceLang()`. **Note:** the `TMDB_LANG[CURRENT_LANG]` mapping is still used for TMDB title localization in `fetchPage`/discover — only the *voice* `.lang` was decoupled. **Deploy status:** preview branch only; **do NOT merge to `main` / deploy production until user approves.**

---

## ⚡ Session (2026-07-31) — AI Search Upgrade: Dedicated Modal + Never-Empty + Multilingual Voice

**PREVIEW ONLY — branch `feat/ai-search-upgrade`, NOT on `main`, NOT live on findfilm.ai.** Deployed as a Cloudflare Pages **preview** build for user review; production untouched pending approval.

Three upgrades to semantic AI search: **(1)** voice input in any language now routes through the same English intent-translation step as text; **(2)** the backend is guaranteed to **never** return an empty result set (min 4-6 films, thematic fallback); **(3)** AI results open in a **dedicated modal** (centered card on desktop, bottom sheet on mobile) over a dimmed feed instead of replacing the homepage feed.

| Commit | Feature |
|--------|---------|
| `04c784b` | **AI search upgrade — dedicated results modal, never-empty backend, multilingual voice** (`index.html` + `functions/api/[[path]].js`). **FRONTEND (`index.html`):** New **AI Results modal** — markup `#aiResultsBackdrop`/`#aiResultsModal` (role=dialog) with `.airx-head` (`#aiResultsEyebrow` data-i18n=`results.eyebrow`, `#aiResultsTitle`, `.airx-close`→`closeAiResults()`), `#aiResultsSummary`, `.airx-body#aiResultsBody` holding `.movie-grid.airx-grid#aiResultsGrid` + `#aiResultsEmpty` (`#aiResultsRetry`) + `#aiResultsFollowups`. **CSS** (after `.fd-apply:hover`): `.airx-backdrop` (z-150), `.airx-modal` (z-151, desktop centered `translate(-50%,-50%)`, `width:min(1120px,94vw)`, `max-height:88vh`), `.airx-head/.airx-title/.airx-close/.airx-summary/.airx-body/.airx-grid/.airx-empty/.airx-followups`, `body.airx-open{overflow:hidden}` scroll-lock class, and `@media(max-width:768px)` bottom-sheet override (`bottom:0`, `translateY(100%)→0`, `border-radius:22px 22px 0 0`, grid 2-col). **JS:** rewrote **`aiSearch(query)`** to open the modal (was replacing feed) — **unions** results into `MOVIES` (push-if-missing, no clobber so feed `openMovie` still works), sets `#aiResultsTitle` = `data.translatedQuery || query`; new helpers **`openAiResults(query)`** (skeleton fill + `.open` + `body.airx-open`), **`closeAiResults()`** (clears `.open`, `airx-open`, the 4 `_ai*` maps; restores overflow if `#overlay` closed), **`aiResultsBackdropClick(e)`**, **`renderAiResults(results)`**, **`renderAiFollowUps(query,chips)`**, **`showAiResultsError()`** (wires `#aiResultsRetry`), **`_keywordResultsForModal(query)`** (pure offline ranker safety net). Escape handler closes AI modal when `#overlay` not open. **VOICE:** `toggleDesktopVoice` onend auto-runs `aiSearch(spoken)` (desktop); `submitMobSearch` routes movie queries through `aiSearch(finalQ)` (mobile) — both pass through backend `_parseIntent` English translation. **i18n:** `results.*` keys (`eyebrow/close/thinking/refine/closest/errorTitle/errorSub/retry`) added to all 9 dicts. **BACKEND (`functions/api/[[path]].js`):** never-empty guarantee — `_tmdbPopularFallback(env,need,excludeIds)` (discover popularity + top_rated, poster-guaranteed) + `_guaranteePayload(note)` inside `handleAISearch`; LLM-first path tops up to `MIN_RESULTS=5`, gate lowered to `>=4`; KV path tops `ids` to ≥4 from catalog then `_guaranteePayload`; empty-cache branch + catch route through `_guaranteePayload` instead of 404; every payload (actor/LLM/KV/fallback) now carries `translatedQuery`+`userLanguage`. Prompts hardened: `_CURATOR_SYSTEM_PROMPT` + KV `userPrompt` demand ≥4 films, forbid empty arrays, mandate thematic/tonal/director/genre fallback. `node --check` clean; verified on preview server (desktop 5-col centered, mobile 2-col sheet, X/backdrop/Escape close, detail-modal stacking z-200 over z-151 + return, scroll-lock, error state, i18n en/uk/ar). |

**Changed this session:** `index.html` (AI Results modal markup+CSS+JS, `aiSearch` rewrite, voice routing, `results.*` i18n ×9) + `functions/api/[[path]].js` (`_tmdbPopularFallback`, `_guaranteePayload`, min-result top-ups, `translatedQuery`/`userLanguage` in all payloads, hardened prompts). **New selectors:** `.airx-backdrop`/`.airx-modal`/`.airx-head`/`.airx-title`/`.airx-close`/`.airx-summary`/`.airx-body`/`.airx-grid`/`.airx-empty`/`.airx-followups`, `body.airx-open`. **New IDs:** `#aiResultsBackdrop`/`#aiResultsModal`/`#aiResultsEyebrow`/`#aiResultsTitle`/`#aiResultsSummary`/`#aiResultsBody`/`#aiResultsGrid`/`#aiResultsEmpty`/`#aiResultsRetry`/`#aiResultsFollowups`. **New fns:** `openAiResults`/`closeAiResults`/`aiResultsBackdropClick`/`renderAiResults`/`renderAiFollowUps`/`showAiResultsError`/`_keywordResultsForModal` (front), `_tmdbPopularFallback`/`_guaranteePayload` (back). **Pre-existing (not a regression):** `.ai-match-badge` (✦%) overlaps `.poster-ratings` in cards — shared `renderCardHTML`, unchanged. **Deploy status:** preview branch only; **do NOT merge to `main` / deploy production until user approves.**

---

## ⚡ Session (2026-07-29) — Explicit Input Translation Step (Non-English Search Fix)

All commits on `main`, live on https://findfilm.ai (deployed `bc5ea1ad.ratingkino.pages.dev`). Verified live: UK & ES time-loop queries now return the correct English films.

**Problem:** Non-English queries still failed for non-trivial requests (e.g. UK `фільм де люди застрягли у часовій петлі` = "movie where people are stuck in a time loop"). **Root cause:** the primary `_llmFirstCuration` and KV fallback passed the **raw** non-English string to the 70B model, relying on it to translate *internally* — inconsistent, so non-English queries often hydrated <3 films and fell through to the tiny `new-releases` KV catalog → poor/empty results. **Fix:** an **explicit translation step** now runs BEFORE any curation/ranking/TMDB lookup: `_parseIntent` is parsed once, and when `user_language !== 'en'` the query is replaced with its English translation (`searchQuery`), which is fed to every search path. Output stays strictly English (from the 2026-07-27 session).

| Commit | Feature |
|--------|---------|
| `afd2040` | **Explicit multilingual input-translation step** (`functions/api/[[path]].js`, backend-only). **(1) `_parseIntent`** (L293, the 1B `@cf/meta/llama-3.2-1b-instruct` parser) gains a new **`english_query`** field — *the FULL search request faithfully translated into natural English, preserving complete intent (plot/mood/constraints), not just keywords; verbatim if already English* — returned (capped 300 chars) alongside the existing `clean_title_guess`/`english_keywords`/`user_language`. **(2) `handleAISearch`** (after the KV response-cache check, ~L1236): new **EXPLICIT INPUT TRANSLATION** block hoists `let intent = await _parseIntent(query, env)` to run **once** and builds **`let searchQuery`** = `intent.english_query || clean_title_guess || english_keywords` when `intent.user_language !== 'en'`, else the raw `query`. Adds the debug log **`console.log('[ai-search] Raw query:', …, '-> Translated query:', …, '(lang: …)')`**. **(3) Actor block** (~L1264) refactored from `if (env.AI && env.TMDB_KEY){ const intent = await _parseIntent(...) …}` → **`if (env.AI && env.TMDB_KEY && intent)`** reusing the hoisted `intent` (removes a redundant 1B call). **(4) `_llmFirstCuration(searchQuery, exclude, env)`** and the **KV `userPrompt`** (`User query: "${searchQuery}"`) now receive the **English** query. Cache key still keyed on the **raw** `query` (`ais:v2:` `_norm`) so caching is per-input. The belt-and-suspenders "MULTILINGUAL: understand any language" directives in `_CURATOR_SYSTEM_PROMPT`/KV `systemPrompt` stay as a fallback. **Verified live (`node --check` clean, deployed):** EN `movie where people are stuck in a time loop` → Groundhog Day/Edge of Tomorrow/Palm Springs/Happy Death Day; UK `фільм де люди застрягли у часовій петлі` → Edge of Tomorrow/Groundhog Day/Happy Death Day/Palm Springs/Looper/12:01 PM; ES `una película sobre un bucle temporal` → Edge of Tomorrow/Groundhog Day/Looper/Predestination — all with English reasons/tags/refinements. |

**Changed this session:** `functions/api/[[path]].js` only — `_parseIntent` (`+english_query`), `handleAISearch` (hoisted `intent` + new `searchQuery` translation block + `[ai-search]` debug log; actor block reuses `intent`; `_llmFirstCuration` + KV `userPrompt` fed `searchQuery`). No frontend/i18n/DOM changes. **Method:** requirement #1 (explicit LLM query→English translation before search) ✅; #2 (strict English output) ✅ (kept from prior session); #3 (debug logging) ✅. Vector/embedding step N/A — search is pure LLM ranking, no embeddings.

---

## ⚡ Session (2026-07-27) — Multilingual AI Search Input (English-Only Output)

All commits on `main`, live on https://findfilm.ai (deployed `d6e1df71.ratingkino.pages.dev`). Verified live: Ukrainian queries return the **same films** as their English equivalents, with **all output text in English**.

Made the AI search **language-agnostic on input only**. A user typing `фільм про космос` (Ukrainian) now gets the same results as `movie about space`, and `щось моторошне про привидів у старому будинку` correctly returns *The Others*. **Per the final requirement, output is NOT localized** — titles, reasons/verdicts, vibe tags and refinements stay in **English** (the app UI is English). Prompt-only change; the curator model (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`) is already multilingual, so **zero extra latency/API calls** and **no vector embeddings** (search is pure LLM ranking).

| Commit | Feature |
|--------|---------|
| `4476573` + follow-up | **Multilingual AI search (input understanding, English output)** (`functions/api/[[path]].js`, prompt-only). **Three system prompts** each got a MULTILINGUAL directive: *silently detect the query's language and interpret it by MEANING, treating any language exactly like its English equivalent — language must never change which films match.* **(1) `_CURATOR_SYSTEM_PROMPT`** (open-world `_llmFirstCuration`, primary path): understands any language, but **"Always write ALL output — every `title`, `ai_verdict`, `vibe_tag`, `tags` and `suggestedRefinements` — in ENGLISH, regardless of the query's language. Do NOT translate output back into the user's language."** **(2) KV catalog `systemPrompt`** (closed-world fallback): translates the query to English internally to match the English catalog, output `reason`/`vibe_tag`/`tags` **in English only**. **(3) actor path `actorSystemPrompt`**: `reason`/`tags`/`suggestedRefinements` **in English only** (removed the earlier `intent.user_language` conditional-localization block). The actor bypass already translated params to English via **`_parseIntent`** (`clean_title_guess`→English, `english_keywords`→English, `user_language` ISO code) — unchanged. **Verified live:** UK `фільм про космос` → 2001/Gravity/Solaris/Interstellar/Sunshine (≡ EN `movie about space`); UK `щось моторошне про привидів` → The Others + English `reasons` ("Delivers eerie ghostly presence") + English `vibeTags` ("Ghostly Terror") + English `suggestedRefinements`. `node --check` clean. **Note:** the initial `4476573` commit localized output to the user's language; this session **reversed that** to English-only per the refined "No Output Translation" requirement (follow-up code commit). |

**Changed this session:** 3 backend system prompts in `functions/api/[[path]].js` — `_CURATOR_SYSTEM_PROMPT` (~L800), KV `systemPrompt` (~L1414), `actorSystemPrompt` (~L1249). No new IDs/classes/keys; input translation leans on existing `_parseIntent`. **Method:** requirement #1 (prompt-based query understanding) ✅; requirement #2 (vector/multilingual embeddings) N/A — no embeddings in the stack.

---

## ⚡ Session (2026-07-26) — For You Header: One-Row Mobile Fix

All commits on `main`, live on https://findfilm.ai. Verified via preview eval @375px (nowrap, same-row, no overflow) + @1280px (full labels preserved) + screenshot.

The two action chips in the "Start here tonight" header (**Personalize Your Picks** + **Your Taste DNA**) were wrapping and stacking vertically at ~375px. Now they stay on a **single horizontal line** next to the title with shortened mobile labels.

| Commit | Feature |
|--------|---------|
| `8d6a157` | **For You header one-row mobile fix** (`index.html`, HTML+CSS+i18n). **(1) Paired labels** — each `.foryou-refine` chip now holds two spans: `.refine-full` (`data-i18n="onboard.refine"`/`"dna.entry"`) + `.refine-short` (`data-i18n="onboard.refineShort"`/`"dna.entryShort"`). Default CSS hides `.refine-short`. **(2) Mobile rule** — the `@media (max-width:768px)` `.feed-row--primary .feed-row-header` changed from **`flex-wrap:wrap; row-gap:6px`** → **`flex-wrap:nowrap; gap:6px`**; title gets `min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap` (flexes/truncates); chips get `flex:none; padding:4px 8px; gap:4px`; `.dna-trigger` gets `margin-left:0` so only the first chip keeps the `margin-left:auto` gutter (pair stays grouped right); `.refine-full` hidden + `.refine-short` shown. **(3) i18n** — new `onboard.refineShort` (Picks/Elige/Choix/精选/اختياراتك/Добірка/Tipps/Tips/Tips) + `dna.entryShort` (DNA/ADN/ADN/基因/حمضك/ДНК/DNA/DNA/DNA) across all 9 dicts. **Verified:** @375px header `flex-wrap:nowrap`, both chips same top (328), labels "Picks"/"DNA", no overflow (right 346<375); @1280px full labels shown, short hidden. **Deliverable (Tailwind equiv):** header `flex flex-nowrap items-center gap-1.5`; title `min-w-0 truncate`; chips `shrink-0`; labels `<span class="hidden md:inline">Personalize Your Picks</span><span class="md:hidden">Picks</span>`. |

**New selectors/keys this session:** CSS `.foryou-refine .refine-full`/`.refine-short`; i18n `onboard.refineShort` + `dna.entryShort` ×9.

---

## ⚡ Session (2026-07-26) — Taste DNA (AI Cinematic-Personality Card)

All commits on `main`, live on https://findfilm.ai. First retention feature of a planned pair (Streaming Radar is PR #2 — deferred). Verified via preview eval (13/13 DNA IDs, 7/7 fns, i18n interpolation, teaser gate, card render, state machine, error path) + screenshot; backend `node --check` clean.

Adds a **shareable "Taste DNA"** card: the app logs the films a user engages with locally, and an AI curator distills them into a cinematic personality (archetype, 3 vibe tags, summary, 3-color palette, spirit film) rendered as a 4:5 screenshot-ready card with native share. **Purely additive** — reuses the existing curator model + `rk_taste_v1` signal; no search/voice/taste logic changed.

| Commit | Feature |
|--------|---------|
| `7c1c22c` | **Taste DNA** (`functions/api/[[path]].js` + `index.html`). **(1) Backend** — new `if (path === '/taste-dna') return handleTasteDna(...)` route (after `/vibe-check`). **`handleTasteDna(request, env, cors)`** is POST-only, reads `body.films` (compact `{title,year,rating,genres,director}` rows, sliced 40), **gates `<10` films → 422 `{error:'need_more', min:10, have}`**, compacts each film to a line `- Title (year) ★rating · dir X · g1, g2`, and calls **`env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast')`** with **`_TASTE_DNA_PROMPT`** (strict-JSON schema: `{archetype, vibeTags:[3], summary ≤45 words 2nd-person, palette:[3 hex], spiritFilm}`). Response parsed via `String(text).match(/\{[\s\S]*\}/)`, then **sanitized** — `archetype` ≤40, `vibeTags` 3×≤24, `summary` ≤320, `palette` 3× validated `/^#[0-9a-fA-F]{6}$/` uppercased, `spiritFilm` ≤80 — with defensive fallbacks (palette `['#6C1FE0','#0EA5E9','#F59E0B']`, vibeTags pad `'Cinephile'`). Returns `{ok:true, dna}`. No new binding — reuses `env.AI` (same curator model as `_llmFirstCuration`). **(2) Rated-films log** — new **`logRatedFilm(m)`** called inside **`recordInteraction(m)`** (after `saveTasteProfile`), writing a parallel **`rk_rated_films`** localStorage key (de-duped by `title\|year`, 40 most-recent, newest-first) — kept separate from the weighted `rk_taste_v1` aggregate. Consts `RATED_FILMS_KEY`/`RATED_FILMS_MAX=40`. **(3) Entry point** — a **`.dna-trigger`** button (`onclick="openTasteDna()"`, DNA-helix SVG + `data-i18n="dna.entry"`) added to the **For You row** header (after "Personalize Your Picks"). **(4) Modal** — new **`#dnaOverlay`** (`class="vibe-overlay dna-overlay"`, `onclick="dnaOverlayClick(event)"`) placed before the group picker, cloning the `.vibe-overlay` pattern. `#dnaModal` holds **4 mutually-exclusive states**: `#dnaTeaser` (+`#dnaTeaserSub`, shown when `<10` films, uses `t('dna.teaserSub',{n:remaining})`), `#dnaLoader` (`.dna-spinner`), `#dnaCard` (a 4:5 gradient artifact: `.dna-aura`×2 glows via `--dna-c1/-c2/-c3`, `.dna-kicker`, gradient-clip `#dnaArchetype`, `#dnaTags` pills, `#dnaSummary`, `#dnaSpirit`, `#dnaPalette` swatches), `#dnaError` (retry → `generateTasteDna()`). Share row `#dnaActions` (`.dna-share-btn`). **(5) JS** (after `_vibeRetry` ~L11749): `openTasteDna()` (open, lock scroll, `applyTranslations()`, then `generateTasteDna()`), `closeTasteDna()` (scroll-lock guard mirrors `closeVibeCheck`), `dnaOverlayClick(e)`, `_dnaShow(state)` (mutual-exclusive region toggle + `#dnaActions` only on `card`), `_dnaReadFilms()`, **`generateTasteDna()`** (teaser if `<DNA_MIN_FILMS=10`, else POST `{films}` → `renderTasteDna(dna)` or error; guarded by `_dnaLoading`), **`renderTasteDna(dna)`** (sets `--dna-c1/-c2/-c3` from palette, fills archetype/summary/spirit, injects `.dna-tag`/`.dna-swatch`, stashes `_lastDna`), **`shareTasteDna()`** (`navigator.share` with `t('dna.shareText',{archetype,tags})` + `https://findfilm.ai`, clipboard fallback → `t('dna.copied')`). **(6) CSS** — `.dna-modal/.dna-teaser/.dna-loader/.dna-spinner/.dna-card/.dna-aura(-1/-2)/.dna-archetype/.dna-tags/.dna-tag/.dna-summary/.dna-card-foot/.dna-spirit/.dna-palette/.dna-swatch/.dna-actions/.dna-error/.foryou-refine.dna-trigger` + `@media(max-width:480px)` + reduced-motion, added after `.vibe-msg.show`. **(7) i18n** — new **`dna.*`** namespace (12 keys: `entry`,`entryHint`,`teaserTitle`,`teaserSub`(`{n}`),`analyzing`,`kicker`,`spirit`,`share`,`shareText`(`{archetype}`/`{tags}`),`copied`,`error`,`retry`) in **all 9 dicts** (en/es/fr/zh/ar/uk/de/sv/no), inserted after `vibe.retry`. **Verified:** preview eval — 13/13 IDs present, 7/7 fns defined, `t()` interpolates `{n}`/`{archetype}`/`{tags}`; 4-film seed → teaser "Rate 6 more…"; `renderTasteDna(mock)` → card with 3 tags + 3 swatches + `--dna-c1` set, only `#dnaCard` visible; 12-film seed → `/api/taste-dna` (404 static) → error state shown, loader/card hidden; open locks `body.overflow`, close releases; no DNA console errors (only TMDb-404 noise). `node --check` on the Function passed. **Deliverables (Tailwind docs, live stays vanilla CSS):** card `class="relative aspect-[4/5] rounded-3xl p-6 bg-gradient-to-br from-[#0b0710] via-[#140a24] to-[#04060f] overflow-hidden"`; archetype `class="text-3xl font-black bg-gradient-to-r from-white to-indigo-300 bg-clip-text text-transparent"`; tag `class="px-3 py-1 rounded-full bg-white/10 text-sm"`; swatch `class="w-6 h-6 rounded-full"`; share btn reuses `.vibe-analyze-btn` gradient. |

**New selectors/keys this session:** backend `handleTasteDna`, `_TASTE_DNA_PROMPT` + `/api/taste-dna` route; frontend `logRatedFilm` (+ `RATED_FILMS_KEY`/`RATED_FILMS_MAX`, hooked in `recordInteraction`), `openTasteDna`/`closeTasteDna`/`dnaOverlayClick`/`_dnaShow`/`_dnaReadFilms`/`generateTasteDna`/`renderTasteDna`/`shareTasteDna` + vars `_dnaLoading`/`_lastDna`/`DNA_MIN_FILMS`; DOM `#dnaOverlay`/`#dnaModal`/`#dnaTeaser`/`#dnaTeaserSub`/`#dnaLoader`/`#dnaCard`/`#dnaArchetype`/`#dnaTags`/`#dnaSummary`/`#dnaSpirit`/`#dnaPalette`/`#dnaActions`/`#dnaError`; CSS `.dna-overlay`/`.dna-modal`/`.dna-teaser`/`.dna-loader`/`.dna-spinner`/`.dna-card`/`.dna-aura`/`.dna-archetype`/`.dna-tag`/`.dna-summary`/`.dna-spirit`/`.dna-palette`/`.dna-swatch`/`.dna-actions`/`.dna-error`/`.foryou-refine.dna-trigger`; localStorage key `rk_rated_films`; i18n `dna.*` ×12 in all 9 langs. **Next (PR #2 — deferred):** Streaming Radar (app-centric web push, PWA install nudge, D1 subscriptions table, VAPID keys, cron) — note Node `web-push` does NOT run on Cloudflare Workers; use `@block65/webcrypto-web-push`.

---

## ⚡ Session (2026-07-25) — Mobile Vertical-Space Tightening

All commits on `main`, live on https://findfilm.ai. Deployed `d3e21080.ratingkino.pages.dev`. Verified via preview eval at 375/402px (mobile) + 1280px (desktop unaffected).

Tightened the mobile homepage so the **Movies/TV Shows/Filters toggle sits closer to the vibe chips** and hid a redundant badge on phones. **CSS-only, mobile-scoped** — desktop layout byte-for-byte unchanged (badge stays `flex`, base paddings intact at 1280px).

| Commit | Feature |
|--------|---------|
| `baad910` | **Mobile spacing + badge hide** (`index.html`, CSS-only). **(1) Gap below vibe chips** — trimmed `.hero-search` bottom padding in the `@media (max-width:768px)` block (`12px 16px 20px` → `12px 16px 6px`) and `.filter-row-1` top/vertical padding in **both** the 768px block (`8px 14px` → `2px 14px 8px`) **and** the `@media (max-width:430px)` block (`7px 12px 0` → `2px 12px 0` — this ≤430px rule is the *effective* one on phones, overriding 768px by source order), pulling the toggle up (gap 13px → 8px at 375px). **(2) Hide taste badge** — added `#rowForYou .feed-row-badge { display:none; }` inside the 768px block so the "★ Based on your taste" pill disappears on phones while remaining `flex` on desktop (i18n JS at ~L7899 only sets its textContent, never display — CSS hide is safe). **Verified:** preview eval @375/402px → `badgeDisplay:"none"`, `heroPad:"12px 16px 6px"`, `row1Pad:"2px … 0"`, gap 8px; @1280px → `badgeDisplay:"flex"`, `heroPad:"10px 24px 22px"`, `row1Pad:"5px 24px 0"` (desktop untouched). **Deliverables (Tailwind equivalents, live stays vanilla CSS):** hero wrapper `max-md:pb-1.5`; toggle row `max-md:pt-0.5`; badge `hidden md:inline-flex`. |

---

## ⚡ Session (2026-07-25) — Vibe Check Backend Wiring (Real Photo/Music → Movies)

All commits on `main`, live on https://findfilm.ai. Deployed `ada60c67.ratingkino.pages.dev`. Verified live end-to-end (music + photo).

Connected the Vibe Check frontend (built the prior session) to a **real backend endpoint** so a dropped photo or pasted music link now actually returns curated movies. The mock timer is gone. **Does not touch the existing text/voice search** — the vibe flow only *reuses* the shared open-world renderer + curator helpers.

| Commit | Feature |
|--------|---------|
| `dd87857` | **Vibe Check → `/api/vibe-check`** (`functions/api/[[path]].js` + `index.html`). **(1) Backend route + handler** — new `if (path === '/vibe-check') return handleVibeCheck(...)` in `onRequest` (after the `/ai-search` route). **`handleVibeCheck(request, env, cors, waitUntil)`** branches on `Content-Type`: **photo** (`multipart/form-data`, field `image`, ≤6 MB) → **Cloudflare Workers AI vision `@cf/llava-hf/llava-1.5-7b-hf`** with prompt *"Analyze the mood, colors, and setting of this image. Suggest 3 movie genres or specific cinematic themes that perfectly match this vibe."* → a natural-language vibe string; **music** (`application/json` `{type,url}`) → **`_musicMeta(url)`** helper fetches the link's HTML and regex-extracts `og:title`/`og:description` (Spotify/YouTube expose the track/video name there) → vibe string (falls back to the raw URL). Both then **hand off to the existing curator path** — `_llmFirstCuration(vibeQuery, [], env)` → parallel `_tmdbFindMovie(title, year, env)` hydration — and return the **same `{aiCurated:true, movies, reasons, tags, vibeTags, suggestedRefinements, message}` payload shape** as the `/ai-search` open-world branch (plus `vibeCheck/vibeMode/vibeSource` metadata). Needs ≥3 hydrated films or returns 404. No new API key — uses the existing `env.AI` (Workers AI) + `env.TMDB_KEY` bindings (there is **no** OpenAI/Anthropic binding; LLaVA is the vision model). **(2) Frontend `simulateVibeAnalysis(mode)` rewritten** (was mock-only): reads the File from `#vibeFile.files[0]` (packages as **`FormData`** `image`) or the link from `#vibeLink` (packages as **JSON** `{type:'music',url}`), **`POST`s to `/api/vibe-check`**, keeps the cinematic loader cycling (dedicated `_vibeTimer`, now *holds* on the final phrase instead of auto-closing) while the request is in flight, then on success `closeVibeCheck()` + **`_renderVibeResults(data, label)`**. **`_renderVibeResults`** mirrors the `aiSearch()` open-world path: `fromTMDb()` each raw movie into `MOVIES`, populate `_aiMatchReasons`/`_aiMatchTags`/`_aiVibeTags`, `setSearchMode('ai')`, hide `#feedSections`, `applyBrowseCollapse()`, `showAIBanner('',false)` + `typewriterBanner(vibe.resultsBanner)`, `renderGrid(results,false)`, scroll top, `renderFollowUps()`. **(3) Error/validation UX** — **`_vibeHint(msg)`** (transient `#vibeMsg` `.vibe-msg` under the analyze btn, keeps input visible) for missing photo/link; **`_vibeError(msg,mode)`** (shows `.vibe-error` + a Try-again button in `#vibeLoader`) for fetch/curation failure; **`_vibeRetry()`** restores the input region (file/link preserved). New module var `_vibeHintTimer`; CSS `.vibe-msg`(`.show`) + `.vibe-status.vibe-error` added after `.vibe-status`. **(4) i18n** — 7 new `vibe.*` keys in **all 9 dicts** (added after `vibe.ph.match`): `srcPhoto`, `srcMusic`, `resultsBanner` (`{n}`/`{src}` vars), `errNoPhoto`, `errNoLink`, `errFail`, `retry`. **Verified:** preview eval — all fns + keys resolve, banner var-substitution ok; `_renderVibeResults(mock)` renders 3 cards + typewriter banner + `ai-active`; validation hint shows w/ input visible; network-error path shows error+retry, `_vibeTimer` cleared, retry restores input; **fetch payloads confirmed** (music=JSON `application/json`, photo=FormData keys `[type,image]`); no vibe JS errors (only TMDb-404 static noise). `node --check` on the Function passed; `wrangler` "Compiled Worker successfully". **Live curl e2e:** music link → real curated films (Enter the Void, Requiem for a Dream); photo upload → LLaVA description in `vibeSource` + curated films (The Handmaiden…). **Deliverables (docs):** frontend `fetch('/api/vibe-check',{method:'POST',body:formData})` (photo) / `fetch(..,{headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'music',url})})` (music); backend handoff = `vision/ogMeta → vibeQuery → _llmFirstCuration → _tmdbFindMovie → aiCurated payload`. |

**New selectors/keys this session:** backend `handleVibeCheck`, `_musicMeta` + `/api/vibe-check` route; frontend `_renderVibeResults`, `_vibeHint`, `_vibeError`, `_vibeRetry` + var `_vibeHintTimer`; CSS `.vibe-msg`(`.show`), `.vibe-status.vibe-error`; DOM `#vibeMsg`; i18n `vibe.srcPhoto`/`srcMusic`/`resultsBanner`/`errNoPhoto`/`errNoLink`/`errFail`/`retry` ×9. **`simulateVibeAnalysis` is no longer a mock** — it is a live fetch to `/api/vibe-check`. **Note:** YouTube `og:title` extraction can return empty (bot UA / JS-rendered page) → `vibeSource` falls back to the raw URL, curation still succeeds. **Future:** optionally add Spotify/YouTube oEmbed for reliable track metadata; cache vibe results in KV.

---

## ⚡ Session (2026-07-25) — Vibe Check Frontend Scaffold (Photo / Music Search)

All commits on `main`, all live on https://findfilm.ai. Deployed `4fe8d35b.ratingkino.pages.dev`.

Added the **frontend UI layer** for a new viral "Vibe Check" feature — search movies by uploading a **photo** (future: Vision AI) or pasting a **music link** (future: Audio metadata). **Purely additive UI + a mock cinematic loader**; the existing text/voice search and all APIs are **untouched** (real analyze routing is a future task). Live check on the deploy confirmed the overlay opens with an opaque backdrop and localized copy.

| Commit | Feature |
|--------|---------|
| `d9539db` | **Vibe Check frontend scaffold** (`index.html`). **(1) Search-bar entry icons** — two new buttons inserted in `#searchWrap` **after `#searchMicBtn`, before `.search-icon`**: **`#searchPhotoBtn`** (camera SVG, `onclick="openVibeCheck('photo')"`) + **`#searchMusicBtn`** (music-note SVG, `onclick="openVibeCheck('music')"`), both `class="search-vibe-btn"`. CSS `.search-vibe-btn` (added after the hero `.search-mic-btn` rule ~L619): 38px round, `color:var(--muted)`→`#fff` hover w/ `rgba(99,102,241,.16)` bg, **`position:relative; z-index:2`** so the `.search-wrap::before` gradient ring (z-index:0) doesn't intercept clicks. Tooltips via `data-i18n-title`/`data-i18n-aria`. **(2) Vibe Check modal** — new `#vibeOverlay`/`#vibeModal` placed right after `#wizardOverlay` (~L4920), cloning the **`.wiz-overlay`** pattern (`position:fixed; inset:0; z-index:250; opacity/pointer-events` fade, `rgba(0,0,0,.82)`+`backdrop-filter:blur(10px)` backdrop, backdrop-click dismiss). One modal, **two modes** toggled by `.vibe-mode-photo`/`.vibe-mode-music` on `#vibeModal`: *photo* → dashed drag-&-drop zone `#vibeDrop` (hidden `<input type=file id=vibeFile accept=image/*>` + `#vibePreview` thumb/name) w/ copy "Show us your mood. Drop a photo or click to upload."; *music* → `#vibeLink` text input w/ copy "Paste a Spotify or YouTube link to set the tone." Shared header (`.vibe-head` ✨ + `.vibe-title--photo`/`--music`, only active one shown) + prominent **`.vibe-analyze-btn`** ("Analyze Vibe", indigo→violet gradient) + `#vibeLoader` region. CSS block `.vibe-overlay/.vibe-modal/.vibe-drop/.vibe-drop.dragover/.vibe-link/.vibe-analyze-btn/...` added after `.wiz-loading` (~L1406). **(3) JS** (added after `wizardOverlayClick` ~L11164, **no existing search/voice fn touched**): `openVibeCheck(mode)` (set mode class, reset, `.open`, lock body scroll, `applyTranslations()`), `closeVibeCheck()` (clears `_vibeTimer`, restores scroll only if `#overlay` not open), `vibeOverlayClick(e)` (backdrop dismiss); fresh drag-&-drop wiring `_initVibeDropzone()` (on `DOMContentLoaded`) + `_vibeShowFile()` (`URL.createObjectURL` thumb, no upload/network); **`simulateVibeAnalysis(mode)`** — hides input, shows `#vibeLoader` = `cineReelSVG()` + `#vibeStatus`, cycles **3 phases every ~1.5s** (photo: "Scanning colors and mood…" / music: "Extracting audio signature…" → "Translating vibe into cinematic elements…" → "Finding the perfect match…") via a **dedicated `_vibeTimer`** (NOT the shared `_aiStatusTimer`) reusing the `.ai-status-out` 260ms fade, then **auto-closes ~4.6s**. **(4) i18n** — new **`vibe.*`** namespace (12 keys: `photoTip`,`musicTip`,`titlePhoto`,`titleMusic`,`photoPrompt`,`musicPrompt`,`linkPlaceholder`,`analyze`,`ph.scan`,`mu.scan`,`ph.translate`,`ph.match`) added after `ai.status.posters` in **all 9 dicts** (en/es/fr/zh/ar/uk/de/sv/no). **Verified (preview eval + live JS):** icons resolve once in `#searchWrap` at z-index:2; open/close + body-lock + mode-switch (panels+titles) correct; dropzone `.dragover` toggles on dragover/dragleave, `#vibePreview` renders blob thumb+filename; loader cycles all 3 phases and auto-closes with `_vibeTimer` cleared and `_aiStatusTimer` untouched; `toggleDesktopVoice`/`clearSearchInput`/`setSearchMode` intact, no JS errors (only TMDb-404 static noise); de + ar(RTL, `dir=rtl`) copy renders live; modal fits at 375px. (Note: `preview_screenshot` can't composite the dynamically-shown fixed overlay — confirmed opaque via computed styles + `elementFromPoint` + live-browser eval on the deploy.) **Deliverables (Tailwind docs, live stays vanilla CSS):** icons `class="text-gray-400 hover:text-white transition-colors cursor-pointer w-9 h-9 rounded-full relative z-[2]"`; dropzone `class="border-2 border-dashed border-gray-600 bg-gray-900/50 rounded-xl p-6 text-center cursor-pointer hover:border-indigo-400"`; modal card `class="bg-gray-800/50 rounded-2xl p-6 max-w-md border border-indigo-400/25"`; overlay `class="fixed inset-0 z-[250] flex items-center justify-center bg-black/80 backdrop-blur-md"`; analyze btn `class="w-full mt-5 py-3.5 rounded-xl font-extrabold text-white bg-gradient-to-r from-violet-600 to-indigo-500"`. |

**New selectors/keys this session:** `.search-vibe-btn`; `#searchPhotoBtn`, `#searchMusicBtn`; `#vibeOverlay`, `#vibeModal`, `#vibeInput`, `#vibePhotoPanel`, `#vibeDrop`, `#vibeFile`, `#vibePreview`, `#vibeMusicPanel`, `#vibeLink`, `#vibeAnalyzeBtn`, `#vibeLoader`, `#vibeStatus`; `.vibe-overlay`, `.vibe-modal`, `.vibe-mode-photo`/`-music`, `.vibe-head`, `.vibe-spark`, `.vibe-title--photo`/`--music`, `.vibe-panel`, `.vibe-drop`(`.dragover`), `.vibe-drop-ic`/`-txt`, `.vibe-preview`, `.vibe-link`, `.vibe-hint`, `.vibe-analyze-btn`, `.vibe-loader`, `.vibe-status`; JS `openVibeCheck`/`closeVibeCheck`/`vibeOverlayClick`/`_initVibeDropzone`/`_vibeShowFile`/`simulateVibeAnalysis` + module vars `_vibeTimer`/`_vibePreviewUrl`; i18n `vibe.*` ×12 in all 9 langs. **Future task:** wire `simulateVibeAnalysis` to a real photo/music → search API (Vision/Audio) — currently mock-only.

---

## ⚡ Session (2026-07-23) — Bento-Style Movie Modal (Decision-Engine Grid)

All commits on `main`, all live on https://findfilm.ai. Deployed `37e826a4.ratingkino.pages.dev`.

Redesigned the movie-detail modal (`#overlay > #modal`) from a linear editorial scroll into a modern **Bento Box / Smart Grid "Decision Engine"** layout — dominant verdict header, prominent action bar, and a responsive grid of rounded translucent cards. **Pure DOM-reorg + CSS**; no data-fetching, affiliate, QR, or review logic touched. All element IDs, the `.m-body` scroll region, `.m-sec` nesting (needed by `_setSecVisible`'s `.closest('.m-sec')`), and `#mDesc` in-flow layout (synopsis `scrollHeight` clamp) preserved → every ID-based handler works unchanged.

| Commit | Feature |
|--------|---------|
| `a31a390` | **Bento-style movie modal** (`index.html`). **(1) Bento grid** — the modal `.m-body` (L~4664) now wraps its 5 sections in `<div class="bento-grid">`; each `<section class="m-sec …">` gains a **`.bento-card`** modifier (rounded `border-radius:20px`, `rgba(30,32,40,.5)` bg, hairline border). Grid is **1 col → 2 col (≥700px) → 3 col (≥980px)**; full-width cards use `grid-column:1/-1` (default). **Details** card (`.m-sec--details`, holds `#mMeta`) = `.bento-2`, **Awards** card (`.m-sec--awards`, holds `#mAwards`) = `.bento-1`: they're full-width on mobile, **pair side-by-side** at ≥700px (`grid-column:auto`) and at ≥980px span 2/1 of the 3-col row. `.m-sec--overview/--ai/--watch/--reviews/--related` stay full-width. Cards ARE the `.m-sec` nodes (not wrappers) so `_setSecVisible('mFitSummary'/'similarScroll', …)` section-hide is untouched. **(2) AI TL;DR** — the old "About" `.section-lbl` + `#mDesc` were reframed: new **`.ai-tldr-head`** (✨ `.ai-tldr-spark` + `data-i18n="modal.aiTldr"`) over a **`.ai-tldr-panel`** glassmorphism box (`backdrop-filter:blur(8px)`, translucent) wrapping `#mDesc` + `#mDescToggle` (IDs + in-flow layout kept for the clamp read). **(3) Big Badge** — enlarged the unified score in `#mRatings`: `.mr-score-card` gains an orange neon gradient/glow, `.mr-avg-num` 36px→**46px** (text-shadow), `.mr-star` 17px→20px (mobile keeps its compact 17px row override at L~2875). **(4) Action bar** — `.m-actions` (holds `#btnTrailer`, `#streamingCtAs`, Share, `#btnWatchlist`) gets a dedicated-bar look: `margin-top:14px; padding-top:14px; border-top` separator. **(5) Frosted close** — `.m-close` 36→40px, `blur(14px) saturate(160%)`, lighter translucent glass, `z-index:12`, shadow. (True viewport-sticky not possible: `.modal` has `transform`+`overflow:hidden` which contains/clips `position:fixed` descendants — button stays `absolute` at modal top-right, already frosted.) **(6) i18n** — added **`modal.aiTldr`** to all 9 dicts (en "AI TL;DR", es "Resumen IA", fr "Résumé IA", zh "AI 摘要", ar "ملخص الذكاء الاصطناعي", uk "Стисло від ШІ", de "KI-Kurzfassung", sv "AI-sammanfattning", no "AI-sammendrag"). **Verified (preview eval + screenshots @375/768/desktop):** all 41 modal IDs resolve once, no dupes; 7 `.bento-card`s all still `.m-sec`; grid 336px(1col)/354×2(2col)/318×3(3col) with **no horizontal overflow**; Details+Awards side-by-side at ≥700; `_setSecVisible` shows/hides `.m-sec--ai`/`.m-sec--related` correctly; `toggleSynopsis()`, `openShare()` (`#sharePanel` sibling opens), `toggleWatchlistModal()` all fire without error; only expected TMDb-404 static noise. **Deliverables (Tailwind docs, live site stays vanilla CSS):** grid `class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"`; card `class="bg-gray-800/50 rounded-2xl p-4 border border-white/5"` (Details `lg:col-span-2`, Awards `lg:col-span-1`); AI TL;DR panel `class="backdrop-blur-md bg-white/5 border border-white/10 rounded-2xl p-4"`; close `class="w-10 h-10 rounded-full backdrop-blur bg-black/40 border border-white/20"`. |

**New selectors/keys this session:** `.bento-grid`, `.bento-card`, `.bento-1`, `.bento-2`, `.ai-tldr-head`, `.ai-tldr-spark`, `.ai-tldr-panel`; new `.m-sec--details` / `.m-sec--awards` section classes (split out of `.m-sec--overview`); i18n key `modal.aiTldr` ×9.

---

## ⚡ Session (2026-07-23) — UX Declutter: Card Badge, Trust Text, Copy Humanization

All commits on `main`, all live on https://findfilm.ai. Deployed `ee3def5c.ratingkino.pages.dev`.

Presentation-only pass to shift from a "database" feel to a "curator" feel: stripped per-card rating clutter, removed a promotional trust banner, and rewrote catalog/sort copy to be outcome-based. No API params, `toggleSrc` bindings, button IDs, `<option value>`s, or JS state logic changed.

| Commit | Feature |
|--------|---------|
| `ed53638` | **UX declutter + copy humanization** (`index.html`). **(1) Feed-card badge declutter** — `miniRatingPill()` (L~7923) reduced to a single dynamic-colored score badge: removed the `.mc-rating-tag` (UNIFIED/TMDB label), `.mc-rating-info` ("i" icon), and the `.mc-rating-tip` tooltip carrying `rating.tmdbTip` ("Temporary TMDB score until critic reviews arrive"). Kept star+score and the confidence **color state** (`.mc-rating--unified` green / `.mc-rating--tmdb` grey) + `aria-label`; parent `.mini-card` `onclick="openMovie()"` untouched. (Now-unused `.mc-rating-tag/-info/-tip` CSS + `rating.tmdbTip`/`rating.unifiedTip` keys left in place, harmless.) **(2) Removed promo trust banner** — deleted the entire `#trustProof` `<div class="ai-status">` node (was "✨ AI Engine Active: 3 Sources Merged • Unbiased Data • 100% Ad-Free", `data-i18n="ai.status"`) that sat between `#scrollBest` and `#rowPopular`; removed the whole node (no empty wrapper/gap) and deleted the orphan `'ai.status'` key from en/uk/de/sv/no dicts (the loader keeps `ai.status.scan/analyze/verdict/posters`). **(3) "Hidden Gems" → "All-Time Classics"** — kept the JS/i18n key **`feed.hiddenGems`** (row `#rowPopular`/`#scrollPopular` data logic unchanged); updated HTML default (L~4555) + values in all 9 langs (en "⭐ All-Time Classics", es "Clásicos de todos los tiempos", fr "Classiques intemporels", zh "永恒经典", ar "كلاسيكيات كل العصور", uk "Класика на всі часи", de "Zeitlose Klassiker", sv "Tidlösa klassiker", no "Tidløse klassikere"); added the key to es/fr/zh/ar/uk which previously fell back to EN. **(4) Humanized SORT labels** — the 4 `.src-btn` in the Filters drawer (`.fd-sort`, L~12585) kept `id="btnIMD/RT/MC/AVG"`, `onclick="toggleSrc('imd'/'rt'/'mc'/'avg')"`, and `.imd/.rt/.mc/.avg` color classes; only visible text changed via new `data-i18n="sort.imdb/rt/mc/avg"` keys added to **all 9 langs** — EN: IMDb→"Audience favorite", RT→"Critics love it", MC→"Critics' choice" (distinct from RT to avoid duplicate labels), Avg★→"Best overall". `.fd-sort` `flex-wrap:wrap` (L810) lets the longer labels reflow. **Verified (preview eval + screenshot):** `#trustProof` gone, no "AI Engine Active"/"Ad-Free" text anywhere; `miniRatingPill` output has no tag/info/tip in both critic & TMDB states; `⭐ All-Time Classics` + localized sort labels render for en/de/fr/ar/no; clicking "Critics love it" still fires `toggleSrc('rt')` → adds `.on`; `Best overall` shows default-active indigo. **Deliverables (docs):** card = `<div class="mc-rating {unified|tmdb}" role="img" aria-label="…"><span class="mc-rating-star">★</span><span class="mc-rating-score">{avg}</span></div>` (Tailwind: `class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-bold {emerald-400 bg-emerald-500/15 | slate-400 bg-slate-900/85}"`); sort `<button>`s unchanged except inner text + `data-i18n`; `TRANSLATIONS` gains `sort.imdb/rt/mc/avg` ×9 and updated `feed.hiddenGems` ×9, loses `ai.status` ×5. |

---

## ⚡ Session (2026-07-23) — Localization Expansion (no/de/sv) + IP Auto-Language

All commits on `main`, all live on https://findfilm.ai. Deployed `70d8920b.ratingkino.pages.dev`.

Added three new UI languages (Norwegian, German, Swedish) at full key-parity, backfilled recently-added hero/vibe keys across every existing language, and made first-visit language auto-detection resilient with a client-side IP fallback layered on top of the existing Cloudflare geo path.

| Commit | Feature |
|--------|---------|
| `69c4d06` | **Localization expansion + IP auto-language** (`index.html` + `functions/api/[[path]].js`). **(1) 3 new languages** — added `de` (Deutsch), `sv` (Svenska), `no` (Norsk) to the `.lang-option` dropdown (L~4269) and to all support maps: `TMDB_LANG` (`de-DE`/`sv-SE`/`nb-NO`), `LANG_NATIVE`, `_i18nLocale` (`de`/`sv`/`nb` for `Intl.DisplayNames`). Added **three full `TRANSLATIONS` dictionaries** (`de`/`sv`/`no`), each **291 keys = exact parity with `en`** (verified `missingVsEn:0`), all `{placeholder}`/`<strong>`/`<span>` tokens preserved. **(2) Audit backfill** — the recently-added hero/vibe keys were missing in older dicts; added `hero.h1`, `hero.unified`, `ratings.howLink`, `search.modePlot` to `es`/`fr`/`zh`/`ar`/`uk` where absent (uk already had unified+modePlot). Verified **zero `englishSame`** (no untranslated English fallbacks) across the audited keys in every language. **(3) Server geo map** — `functions/api/[[path]].js` `/api/geo-lang` (L64): added `DE_COUNTRIES=['DE','AT','CH','LI']→de`, `NO_COUNTRIES=['NO']→no`, `SV_COUNTRIES=['SE']→sv`; **moved `CH` out of `FR_COUNTRIES`** into DE; new branches ordered before FR/ES. **(4) Client IP fallback** — new module-scope `COUNTRY_LANG` map + rewritten `detectLang()` (L~7550): tries `/api/geo-lang` (Cloudflare `request.cf.country`, primary) → **`https://ipapi.co/json/`** (HTTPS, no-key, reads `country_code`, adblock-safe via try/catch) → `navigator.language`; on success **persists to `localStorage.rk_lang`** so auto-detect runs only on the first visit; explicit `switchLang()` choice still always wins. **Verified (preview eval):** all 9 langs load with no JS parse error; `de`/`sv`/`no` render native hero (`h1`, `#heroTitle` unified line, `.how-ratings-link`) + native `#langBtn` label on live switch; only expected TMDb-404 static noise. **Deliverables (docs):** lang-selector `<button class="lang-option" data-lang="de" onclick="switchLang('de')">Deutsch</button>` (+sv/no); IP-detection JS = the layered `detectLang()` above; `TRANSLATIONS` gains full `de`/`sv`/`no` objects + the 4 backfilled keys in `es`/`fr`/`zh`/`ar`/`uk`. |

---

## ⚡ Session (2026-07-23) — Mobile Hero Type Compaction + Search Clear-Button Fix

All commits on `main`, all live on https://findfilm.ai. Deployed `18160251.ratingkino.pages.dev`.

Two mobile fixes: the hero value-prop was wrapping to 4–5 lines and pushing the search bar down, and the in-bar "X" (clear) button did nothing when tapped.

| Commit | Feature |
|--------|---------|
| `b1562b1` | **Mobile hero type + clear-button fix** (`index.html`). **(1) Compact mobile typography** — in the `@media (max-width:768px)` block, replaced the low-specificity `.hero-title{font-size:12px}` (which lost to the base `.hero-vp .hero-title`) with `.hero-vp`-scoped rules: `.hero-vp{gap:2px}`, `.hero-vp .hero-h1{font-size:17px;line-height:1.18}` (2 lines), `.hero-vp .hero-title{font-size:11px;line-height:1.3;letter-spacing:0}` (2 lines), `.hero-vp .how-ratings-link{margin-top:1px;font-size:11px}`. Value-prop block shrank from ~4–5 lines to an 89px, 2+2-line block; desktop (`≥992`) unchanged at 26px/15px. **(2) Fixed the clear (X) button** — `#searchClearBtn`.`search-clear-btn` was `position:static; z-index:auto`, so it painted BELOW `.search-wrap::before` (the `position:absolute; inset:-2px; z-index:0` animated gradient ring); `document.elementFromPoint()` over the button returned `#searchWrap` (the ring), so taps never reached the button and `clearSearchInput()` never ran. Fix: added **`position:relative; z-index:2; pointer-events:auto`** to `.search-clear-btn` so it sits above the ring. (Handler/markup were already correct: `onclick="clearSearchInput()"` at L8285 → clears `#searchInput`, dispatches `input` to drop `.typing` + re-run `applyFilters`, refocuses; visibility via `.search-wrap--hero.typing .search-clear-btn{display:inline-flex}`.) **Verified (preview eval, 375 + 1280):** clear button `elementFromPoint` now hits the button/SVG (`hitTestPassesToBtn:true`), click empties `#searchInput` and removes `.typing` on both widths; mobile h1 17px/2-line, sub 11px/2-line, `bodyHorizOverflow:false`; desktop still 26px/15px. **Tailwind deliverable** (docs-only): headline `class="text-lg md:text-2xl font-bold leading-tight"`, subtitle `class="text-[11px] md:text-sm leading-tight"`, link `class="text-[11px] mt-px"`; clear button `class="relative z-[2] pointer-events-auto cursor-pointer"` with `onclick="document.getElementById('searchInput').value='';document.getElementById('searchInput').focus()"` (live site uses the richer `clearSearchInput()`). |

---

## ⚡ Session (2026-07-23) — Desktop Hero: Value-Prop Block, Widened Search, Icon-Only Mode

All commits on `main`, all live on https://findfilm.ai. Deployed `9adb80e0.ratingkino.pages.dev`.

Structural desktop-hero optimization: promoted the value proposition to a centered 3-line block directly above the search, widened + tightened the search bar, and stripped the mode-selector down to an icon so the input reclaims the space. Also fixed a stacking/source-order bug that was leaking the legend band onto desktop.

| Commit | Feature |
|--------|---------|
| `bd54518` | **Desktop hero optimization** (`index.html`). **(1) Value-prop block** — replaced the `.hero-eyebrow` `<p>` ("240,000 films · 3 rating sources · 1 verdict", plus its 6 `hero.eyebrow` locale keys) with a centered **`.hero-vp`** block at the top of `#heroSearch`, holding the single SEO **`<h1 class="hero-h1">`**, the dynamic **`#heroTitle`** subtext ("240K+ films • One score from IMDb, Rotten Tomatoes, and Metacritic."), and the **`.how-ratings-link`** (→`openRatingsInfo()`). These were **relocated** out of `.hero-band` (not duplicated) to keep exactly one H1 and preserve the JS-bound `#heroTitle`/`#heroUpdated` IDs. New CSS: `.hero-vp{display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center}`; `.hero-vp .hero-h1{font-size:22px;font-weight:800;color:#ece8ff}` (26px desktop); `.hero-vp .hero-title{justify-content:center;font-size:14px}` (15px desktop); `.hero-vp .how-ratings-link` restyled to a borderless indigo (`#818cf8`) text link (hover:underline). **(2) Widen + raise search** — `.search-wrap--hero` `max-width:680px`→**`820px`**; desktop (`@media min-width:992px`) `.hero-search` `max-width:720px`→**`880px`**, `padding-top:18px`→**`10px`**, `gap:12px`→`10px`. **(3) Icon-only mode selector** — added base **`.sw-mode-label{display:none}`** (was mobile-only) so the "Describe what you remember" label is hidden on ALL breakpoints, leaving icon + chevron; `.sw-input-zone` stays `flex:1` and fills the reclaimed width. **(4) Hero-band source-order fix** — the `≥992` `.hero-band{display:none}` rule sat BEFORE the base `.hero-band{display:flex}` (~L946), so equal specificity + later source order made the band render on desktop (would have leaked the source-badges). Fixed by flipping the **base rule to `display:none`** and opting back in only via **`@media (min-width:769px) and (max-width:991px){.hero-band{display:flex}}`** (tablet-only legend/freshness band); removed the now-redundant desktop + mobile `.hero-band{display:none}` overrides. **Verified (preview eval + screenshots):** desktop 1280 → `.hero-band` `display:none`, `h1Count:1`, h1 26px centered, `.hero-search` max 880px, search wrap 820px, `.sw-mode-label` `display:none`, input-zone `flex-grow:1`, link `rgb(129,140,248)` transparent bg, no h-overflow; tablet 900 → band `flex` w/ badges `flex`; mobile 375 → band `none`, label `none`, scrollW==375 (no h-scroll), h1 22px, sub 14px, mode dropdown still lifts wrap to `z-index:130` & hit-tests to `sw-mode-opt active` (not clipped). **Tailwind deliverable** (docs-only): value-prop `div class="flex flex-col items-center gap-1 text-center"` → `h1 class="text-xl md:text-2xl font-extrabold text-[#ece8ff]"`, `p class="text-sm md:text-base text-gray-400"`, `button class="text-xs text-indigo-400 hover:underline cursor-pointer mt-0.5 bg-transparent border-0"`; search container `class="w-full max-w-[820px] md:max-w-[880px] mx-auto"`; mode selector label `class="hidden"` + input `class="flex-1 w-full"`. |

---

## ⚡ Session (2026-07-22) — Fix iOS Safe Area (Dynamic Island Overlap)

All commits on `main`, all live on https://findfilm.ai. Deployed `d94cd8e1.ratingkino.pages.dev`.

The sticky top bar rendered under the iPhone Dynamic Island / status bar (buttons unclickable) because it ignored the iOS safe area. Fixed by growing the header by the top inset and padding it.

| Commit | Feature |
|--------|---------|
| `f29d7c8` | **iOS safe-area header fix** (`index.html`). Viewport `<meta>` already had `viewport-fit=cover` (required for `env()`) — no change. Base `header {}` rule (~L120): `height: 64px` → **`height: calc(64px + env(safe-area-inset-top))`** plus **`padding-top: env(safe-area-inset-top)`** and **`padding-left/right: env(safe-area-inset-left/right)`**. With global `box-sizing:border-box`, the grown height keeps the inner 64px content row intact while pushing it below the notch; horizontal insets protect landscape notches. Mobile `@media(max-width:768px) header{height:auto}` (~L2664) is unaffected — the base `padding-top` still applies and the header grows naturally. The existing **`syncFiltersTop()`** (~L11480; sets `.filters-bar.style.top` = header `getBoundingClientRect().height`, wired to a `ResizeObserver(header)` + `orientationchange`) auto-realigns the sticky `.filters-bar` to the taller header — zero JS changes needed. **Verified (preview eval):** desktop 1280 → header 64px, all safe-area paddings `0px` (Chrome insets=0), `.filters-bar` top syncs to 64px (`aligned:true`) — no regression; mobile 375 → header 52px auto, padding 0; **simulated 59px inset** (inline `paddingTop:59px` + `height:calc(64px+59px)` then `syncFiltersTop()`) → header 123px, inner content top-from-viewport = 59 (`contentClearsIsland:true`), inner row still 52px (not clipped), `.filters-bar` top synced to 123px; reverted cleanly to 52px. **Tailwind deliverable** (docs-only): meta `content="width=device-width, initial-scale=1.0, viewport-fit=cover"`; header `class="pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] h-[calc(64px+env(safe-area-inset-top))]"` (optional extra breathing room via `pt-[calc(env(safe-area-inset-top)+0.5rem)]` — NOT used here so desktop height stays exactly 64px). |

---

## ⚡ Session (2026-07-22) — Mobile UI Declutter: Drop FAB, Disclaimer, H1 Brand

All commits on `main`, all live on https://findfilm.ai. Deployed `8901fc1b.ratingkino.pages.dev`.

Final mobile polish removing three clutter/redundancy items. The floating Random FAB was fully redundant with the header shuffle icon (`hdr-feat--rnd`, now visible on all viewports), so it was deleted outright rather than just hidden.

| Commit | Feature |
|--------|---------|
| `e0686b1` | **Mobile UI declutter** (`index.html`). **(1) Removed floating Random FAB** — deleted the `.fab-random` `<button onclick="randomMovie()">` (was after the mobile search overlay) AND all its CSS: the base `.fab-random` block, `.fab-random::before`, `@keyframes fabAuraPulse`, `.fab-random:active`, the `@media(max-width:768px)` `.fab-random{display:flex}` override, and its entry in the mobile tap-highlight selector list. Random is still reachable via the header shuffle discovery icon (`.hdr-feat--rnd` → `randomMovie()`). **(2) Removed disclaimer** — deleted the `<p class="trust-note" data-i18n="trust.aggregated">Ratings are aggregated independently. Ads do not affect scores.</p>` element (sat between the "Best Available Now" feed and `#trustProof`), its orphaned `.trust-note` CSS, and the now-unused **`trust.aggregated`** key from ALL 6 locales (en/es/fr/zh/ar/uk). **(3) Stripped brand from H1** — `<h1 class="hero-h1" data-i18n="hero.h1">` and the English `'hero.h1'` TRANSLATIONS value changed from "FindFilm — AI Movie Assistant & Unified Ratings" → **"AI Movie Assistant & Unified Ratings"** (hero.h1 is only defined in the `en` dict; other locales fall back to it via `t()`). **Verified (preview eval + screenshot, 375px):** `.fab-random`/`​.trust-note` don't exist, "Ads do not affect" absent from `body.innerText`, `.hero-h1` == "AI Movie Assistant & Unified Ratings" (no "FindFilm"), `bodyHorizOverflow:false`; `switchLang('uk'/'fr'/'en')` round-trips with no errors and H1 stays brand-free; screenshot shows no bottom-right FAB. **Tailwind deliverable** (docs-only): to hide instead of delete, add `hidden md:flex` to the FAB button; H1 `class="text-center"` text now `AI Movie Assistant &amp; Unified Ratings`. |

---

## ⚡ Session (2026-07-22) — Hero Declutter: Pin Search, Header Icons, Centered Filters

All commits on `main`, all live on https://findfilm.ai. Deployed `f30dc713.ratingkino.pages.dev`.

Surgical above-the-fold declutter. The AI search bar now stays centered in the hero on **all** viewports (previously it reparented into the header on desktop), the 3 discovery icons live in the top bar everywhere, the redundant text tabs are gone, and the Movies/TV + Filters controls sit on one centered row. User-approved via AskUserQuestion: (1) center search in hero on all sizes, (2) logo left · Lang+Watchlist(+Install) right, (3) keep header discovery icons only. The SEO `<h1>` was intentionally left in `.hero-band`; the hero eyebrow value-prop was re-enabled on desktop instead.

| Commit | Feature |
|--------|---------|
| `e67c0d1` | **Declutter hero** (`index.html`). **(1) Pin search to hero** — `syncSearchPlacement()` (~L8384) simplified to always keep `#searchWrap` inside `#heroSearchAnchor` and strip `.sw-in-header` (removed the `_searchDesktopMQ` ≥992px reparent-into-`#headerSearchSlot` branch + its `matchMedia change` listener); the now-unused empty `<div id="headerSearchSlot">` was deleted from `.header-inner`. **(2) Header discovery icons on all viewports** — `.hdr-feats` (L418) `display:none`→**`display:flex`** so the 3 discovery icons (screen/group/shuffle) show in the top bar at every width (was mobile-only). **(3) Drop text tabs** — removed the `.nav-feats` (Tonight/Group/Surprise) text-tab block from `.filter-row-1` markup. **(4) Center filters row** — `.filter-row-1` (~L848) gained `justify-content:center` (gap `8px`→`10px`); `.btn-filters` (~L728) lost `margin-left:auto` so Movies/TV toggle + Filters button center together. **(5) Desktop eyebrow** — in the ≥992px block (L683+) replaced the dead `.header-search-slot`/`.sw-in-header` rules with `.btn-search-toggle{display:none!important}` + `.hero-search{max-width:720px;padding:18px 0 22px;gap:12px}` + `.hero-band .source-badges{display:none}`, and **removed** the old `.hero-eyebrow{display:none}` so the "240,000 films · 3 rating sources · 1 verdict" value-prop shows on desktop. **Verified (preview eval + screenshots):** desktop 1280 / tablet 768 / mobile 375 & 640 all `bodyHorizOverflow:false`, `header-inner` scrollW==clientW (no overflow), `filter-row-1` justify `center`, `#searchWrap` parent == `#heroSearchAnchor`, `.hdr-feats` `display:flex` w/ 3 icons, eyebrow `display:block`; mobile dropdown still lifts wrap to `z-index:130` and hit-tests to `sw-mode-opt active` (Task-C fix intact). Mobile touch targets remain 34–36px (below 44px ideal but no h-scroll — the hard constraint won). **Tailwind deliverable** (docs-only): top bar `header class="w-full px-4 py-3 flex items-center gap-3"` → logo, then `<div class="ml-auto flex items-center gap-2">` for hdr-feats/install/watchlist/lang; hero `section class="mx-auto max-w-3xl flex flex-col items-center gap-3 pt-[18px] pb-[22px] text-center"`; filters row `div class="flex justify-center items-center gap-2.5"`. |

---

## ⚡ Session (2026-07-22) — Vibe Chips: Localize + Single Compact Row

All commits on `main`, all live on https://findfilm.ai. Deployed `c8a1bf80.ratingkino.pages.dev`.

The 4 AI **Vibe Chips** under the hero search wrapped onto a 2nd line on desktop and were English-only. Now fully i18n'd across all 6 languages and forced onto one compact, subordinate single row.

| Commit | Feature |
|--------|---------|
| `c79f588` | **Localize + compact vibe chips** (`index.html`). **i18n:** 4 new `TRANSLATIONS` keys **`vibe.brain` / `vibe.night` / `vibe.chaos` / `vibe.soul`** added to ALL 6 locales (en/es/fr/zh/ar/uk), each inserted right after that locale's `hero.eyebrow` (~L5044 en). EN = "Turn off my brain / Late night aesthetic / Pure chaos & twists / Good for the soul"; UK = "Вимкнути мозок / Нічна естетика / Суцільний хаос / Для душі"; plus es/fr/zh/ar (fr uses curly `’` in "Bon pour l’âme" to stay inside the single-quoted value). **Markup (`#vibeChips` ~L4374):** each `.vibe-chip` keeps its hardcoded emoji as a text node, and the inner `<span>` now carries `data-i18n="vibe.*"` (picked up by `applyTranslations()` L6600 on load + `switchLang()` L6692); `onclick` changed from a hardcoded English literal to **`vibeSearch(t('vibe.*'))`** so the search auto-fills with the active-locale string. **CSS (`.vibe-chips`/`.vibe-chip` ~L489):** `flex-wrap:wrap`→**`nowrap`**, `max-width:680px`→**`none`**, kept `justify-content:center` → chips stay on ONE centered row on desktop; compacted to `padding:5px 12px`, `font-size:13px`, `font-weight:500`, `gap:5px`; **subordinate styling** `color:#94a3b8` (slate-400) → `#fff` on hover, `bg rgba(255,255,255,.05)`, hover `bg .10` / `border .18`, **dropped the neon glow/translateY** (now `transition: background,border-color,color`). Mobile `@media(max-width:768px)` rail (`flex-nowrap; justify-content:flex-start; overflow-x:auto; .vibe-chip{flex:0 0 auto}` ~L2744) unchanged → horizontal scroll on phones. **Verified (preview eval + screenshot):** desktop 1280 → `flex-wrap:nowrap`, `justify:center`, 1 row, no body overflow (EN 633px / longest FR 737px both single-row, FR fits w/o page scroll); all 4 locales (fr/uk/ar/zh) render translated text on 1 row; `onclick` = `vibeSearch(t('vibe.brain'))`; `switchLang` round-trips back to EN correctly; mobile 402 → single scroll rail. **Tailwind deliverable** (docs-only): container `class="flex justify-center gap-2 md:flex-nowrap max-md:overflow-x-auto max-md:justify-start [scrollbar-width:none]"`; chip `class="inline-flex items-center gap-1.5 px-3 py-1 text-[13px] font-medium rounded-full whitespace-nowrap text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 transition-colors"`; span `data-i18n="vibe.brain"`. |

---

## ⚡ Session (2026-07-22) — Fix Mobile Search Bar (Squished Input)

All commits on `main`, all live on https://findfilm.ai. Deployed `b1e7cf9d.ratingkino.pages.dev`.

The humanized mode label ("Describe what you remember") made the search **mode trigger** eat most of the bar on phones, squishing the `#searchInput` so the typed query was invisible; the mode dropdown was also clipped by the sticky Movies/TV bar.

| Commit | Feature |
|--------|---------|
| `7a0bc1e` | **Unsquish mobile search + fix dropdown clipping** (`index.html`). **(1) Collapse mode label ≤768px** — new `@media(max-width:768px)` rule `.sw-mode-label { display: none; }` (near the existing `.search-wrap--hero .sw-mode-trigger` mobile override ~L2747) so the trigger (`#swMode` → `.sw-mode-trigger`, label span `#smLabel`/`.sw-mode-label`) shows only the active **icon (★/🔍) + chevron**; trigger padding tightened to `0 8px 0 9px; gap:4px`. Result: trigger 46px, freeing the `.sw-input-zone` (`flex:1; min-width:0` — already correct, equiv. `flex-1 min-w-0`) to 206px on a 375px viewport. **(2) Fix dropdown z-index clipping** — root cause was `.search-wrap { position:relative; z-index:1 }` (L153) capping the `.sw-mode-menu` (internal `z-index:250`) stacking context **below** the sticky `.filters-bar` (`z-index:99`, Movies/TV) on mobile, where `#searchWrap` lives in the hero (desktop is fine — wrap sits in the header at z-index 100). Added `.search-wrap--hero:has(.sw-mode.open) { z-index: 130; }` (after `.search-wrap--hero:focus-within` ~L536) to lift the whole wrap above the filters bar **only while the menu is open**. **Verified (preview eval + screenshot, static preview, 375px mobile):** `#smLabel` `display:none`, trigger 46px, input zone 206px; opening `#swMode` → wrap `z-index:130`, `elementFromPoint` at menu center = `sw-mode-opt active` (dropdown on top, not clipped); screenshot shows icon-only trigger, full-width input ("Pure chaos & twists" visible), menu overlaying vibe chips + Movies/TV bar. **Tailwind deliverable** (docs-only): mode label span `class="hidden sm:inline"`; input `class="flex-1 min-w-0"`; open dropdown menu `class="absolute z-50 top-[calc(100%+9px)] left-0"` on a wrapper that becomes `class="relative z-[130]"` while open (e.g. via `has-[.open]:z-[130]`). |

---

## ⚡ Session (2026-07-22) — Deep Emotional "Vibe" Search

All commits on `main`, all live on https://findfilm.ai. Deployed `ff4fc5ff.ratingkino.pages.dev`. Live API confirmed returning `vibeTags` (e.g. "Late night aesthetic" → Tokyo Nights / Neon Dreams / City Noir).

Full-stack "search by how you want to FEEL" upgrade. The LLM now curates on emotional resonance + labels each pick with a punchy mood tag, the homepage teaches this via **Vibe Chips**, and cards show the mood as a badge.

| Commit | Feature |
|--------|---------|
| `caa3f88` | **Deep emotional vibe search (full-stack).** **Backend (`functions/api/[[path]].js`):** rewrote `_CURATOR_SYSTEM_PROMPT` (~L784) as a *deep emotional film curator* — analyses VIBE/emotional resonance, PACING, COLOUR PALETTE, TONE; `ai_verdict` now explains the FEELING match (not plot). New per-pick **`vibe_tag`** (punchy 1-2 word mood label, Title Case) added to the curator JSON schema + parsed in `_llmFirstCuration` (`vibe_tag` field, `.slice(0,24)`) → built into a **`vibeTags{id:tag}`** map in the curated payload (~L1090). Same `vibe_tag` added to the **KV-catalog fallback** path: systemPrompt instruction (~L1150), userPrompt `results[]` schema, parse loop (`vibeTags[id]`, ~L1245), and `payload = { ids, reasons, tags, vibeTags, ... }`. Both `/api/ai-search` shapes now carry `vibeTags`. **Frontend (`index.html`):** new global **`_aiVibeTags` Map** (tmdbId→mood, ~L6902); populated from `data.vibeTags` in EVERY `aiSearch` branch (curated + KV) + cleared at top / in `clearAISearch()`. `renderCardHTML` (~L7714) renders a **`.card-vibe-tag`** badge (`✦ {tag}`, soft indigo pill `rgba(99,102,241,.20)` / `#c7d2fe`, `margin-left:auto`, next to genre in `.movie-meta`). New hero **Vibe Chips** row `<div class="vibe-chips hide-scrollbar" id="vibeChips">` after `#heroSearchAnchor` — 4 emotion prompts (🛋️ Turn off my brain · 🌃 Late night aesthetic · 🎢 Pure chaos & twists · ❤️‍🩹 Good for the soul) as compact glassmorphic `.vibe-chip` pills. New **`vibeSearch(text)`** (before `aiSearch`) auto-fills `#searchInput`, dispatches `input`, calls `setSearchMode('ai')`, smooth-scrolls top, then `aiSearch(text)`. **CSS:** `.vibe-chips` (flex-wrap center, desktop) → mobile `@media(max-width:768px)` becomes `flex-nowrap; overflow-x:auto` horizontal rail; reusable **`.hide-scrollbar`** utility (`scrollbar-width:none` + `::-webkit-scrollbar{display:none}`); `.vibe-chip` glass pill + hover lift; `.card-vibe-tag`. **Verified:** `node --check` backend OK; live API returns 7 films + fitting vibeTags; preview eval — 4 chips render, `vibeSearch` fills input + mode→ai + fires search, card badge renders indigo pill "✦ Neon Noir", mobile chips scroll (686px in 343px, scrollbar hidden). **Tailwind deliverable** (docs-only): chip row `class="flex flex-wrap justify-center gap-2 max-md:flex-nowrap max-md:overflow-x-auto max-md:justify-start [scrollbar-width:none]"`, chip `class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full bg-white/5 border border-white/10 hover:bg-white/20 transition-all cursor-pointer whitespace-nowrap"`; card badge `class="ml-auto shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30"`. |

---

## ⚡ Session (2026-07-22) — Humanize UX Microcopy

All commits on `main`, all live on https://findfilm.ai. Deployed `a703adeb.ratingkino.pages.dev`.

Shifted microcopy from system-centric labels to natural, outcome-based language (**English locale only** — es/fr/zh/ar/uk untouched). All keys in the flat `TRANSLATIONS.en` dict + their hardcoded HTML span fallbacks.

| Commit | Feature |
|--------|---------|
| `df6337d` | **Humanized microcopy.** AI-discovery chips: `tonight.launch` "Movie for Tonight"→**"Find something great for tonight"**, `group.launch` "Watch with Friends"→**"Pick a movie together"** (both `data-i18n` spans in `.nav-feat` desktop chips L4450/4454 + i18n values L4981/5118; `.hdr-feat` icon buttons L4207/4210 aria/title fallbacks also updated — these collapse to icon-only ≤768px via `.hdr-feats`, so longer copy never crowds mobile). Search mode `search.modePlot` "By Plot"→**"Describe what you remember"** (`data-i18n` span L4285 + value L5086). Empty-state score fallbacks: `score.noData` "No ratings available"→**"Critic ratings haven't arrived yet"**, `score.tmdbOnly` "TMDB · no critic data yet"→**"TMDB · critic ratings haven't arrived yet"** (curly apostrophe ’, U+2019; reads as anticipated release not DB error; rendered in `.mr-hero-lbl` + srcLbl of the modal rating card, ~L9511/9520). **Verified (preview eval + screenshot, static preview, 1280 desktop + 375 mobile):** desktop `.nav-feats` = 855px, 3 chips (288/203/131px) no-wrap, `scrollWidth==clientWidth` (0 overflow); mobile `.nav-feats` `display:none` + `.hdr-feats` `display:flex` (icon collapse); plot chip "Describe what you remember" 196–242px no-wrap; no horizontal body overflow. **Tailwind deliverable** (docs-only): chip label spans are plain text — no class changes needed; the flex row `.nav-feats` ≈ `class="flex items-center gap-2 flex-wrap"` already absorbs the longer labels; mobile icon collapse ≈ `class="max-md:hidden"` on `.nav-feats` + `class="hidden max-md:flex"` on `.hdr-feats`. |

---

## ⚡ Session (2026-07-22) — Movie Detail Modal: 5-Section Editorial Layout

All commits on `main`, all live on https://findfilm.ai. Deployed `742c89ee.ratingkino.pages.dev`.

Restructured the movie detail modal (`#overlay`/`#modal`, `index.html` ~L4606) from one long stack into **5 scannable editorial sections** (vertical single column), each a `.m-sec` wrapper with generous padding + a hairline divider (`.m-sec + .m-sec { border-top }`). **All wired IDs preserved** — zero changes to `populateModal`/`refreshModalRatings`/`refreshModalDetails`/`_refreshStreamingCtAs`/`refreshWatchProviders`/`renderReviews`/`submitReview`.

| Commit | Feature |
|--------|---------|
| _(code)_ | **5-section editorial modal.** `.m-body` changed from 2-col grid (`1fr 300px`, old `.m-left`/`.m-right` **removed**) to `display:block` single column holding five `<section class="m-sec m-sec--…">`. **§1 Overview** `.m-sec--overview` — pinned hero `.m-info-strip` (poster/title/`#mOrig`/`#aiMatchPill`/`#mStarring`/`#mRatings` + quick actions Share/`#btnWatchlist`; `#btnTrailer`+`#streamingCtAs` stay here) then `#trailerWrap` + About(`#mDesc`/`#mDescToggle`) + Details(`#mMeta`) + Awards(`#mAwards`). **§2 AI Insights** `.m-sec--ai` — soft indigo tint band; header repurposed: `#mFitLbl` is now `.ai-sec-head` (`✨ .ai-sec-spark` + `.ai-sec-title` `data-i18n="modal.aiInsights"` = "Why It Fits You") + existing `#mFitSummary` glass card (`#fitFor`/`#fitSkip`/`#fitVibe`). **§3 Where to Watch** `.m-sec--watch` — `#watchLbl`/`#watchProviders`/`#vpnBanner` + **new trust micro-copy** `<p class="affiliate-note" data-i18n="modal.affiliateNote">Affiliate links do not influence scores.</p>` (slate-500 `#64748b`, 11px). **§4 Community & Reviews** `.m-sec--reviews` — barely-there lift `rgba(255,255,255,.014)`; `#reviewCompose`+`#mReviews` now full-width (was 300px sidebar). **§5 Keep Exploring** `.m-sec--related` — `#similarLbl`/`#similarScroll`. **New helper `_setSecVisible(childId, show)`** (before `_renderFitSummary`): toggles the `.closest('.m-sec')` wrapper so conditional sections (AI Insights, Related) never leave an empty tinted band + divider. Wired into `_renderFitSummary`/`refreshFitSummary` (reset/skeleton/success/no-data/catch → toggle `'mFitSummary'`) and `loadSimilarMovies` (start/no-results/catch → toggle `'similarScroll'`); `.m-sec--ai` + `.m-sec--related` start `style="display:none"`. **New CSS** `.m-sec`/`.m-sec--ai`/`.m-sec--reviews`/`.ai-sec-head`/`.ai-sec-spark`/`.ai-sec-title`/`.affiliate-note` (~L1819); mobile `@media(max-width:768px)` `.m-body`(flex scroll region, no grid)/`.m-sec{padding:14px}` replace old `.m-left`/`.m-right` rules (~L2741). **New i18n keys** `modal.aiInsights` + `modal.affiliateNote` across all 6 langs (en/es/fr/zh/ar/uk). **Verified (preview eval + screenshot, static preview):** 5 `.m-sec` in order (overview·ai·watch·reviews·related); all 24 tracked IDs present, no dupes; affiliate note text + `rgb(100,116,139)`; AI header "✨ Why It Fits You"; `_setSecVisible` toggles wrappers; mobile pinned-hero + `.m-body` scroll + sticky NordVPN footer preserved; desktop full-width column (modal 1020px, overlay scrolls). **Tailwind deliverable** (docs-only — live site is vanilla CSS): section wrapper `class="px-7 py-6 [&+&]:border-t [&+&]:border-white/[0.06]"`; AI band `class="bg-gradient-to-b from-indigo-500/[0.06] to-transparent"` with header `class="flex items-center gap-2 mb-3"`→`<span>✨</span><span class="font-extrabold text-[15px] text-violet-300">Why It Fits You</span>`; affiliate note `class="mt-1 text-[11px] leading-snug text-slate-500">Affiliate links do not influence scores.`; reviews band `class="bg-white/[0.014]"`. |

---

## ⚡ Session (2026-07-21) — Mobile Responsiveness Audit & Polish

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `866485b` | **Made the recent desktop UX overhaul translate cleanly to touch/mobile** (3-area audit). Deployed `a597afd2.ratingkino.pages.dev` → findfilm.ai. **Area 1 — Card touch-target / hover fallback:** the `.card-hover-overlay` (with `.card-ov-view` + `.card-ov-share`) was fully hidden on touch (`@media (hover:none)` set `opacity:0`), so **Share was unreachable on phones**. Rewrote that block (`index.html` ~L2627): on `@media (hover:none)` the overlay drops its full-poster blur (`background:none; backdrop-filter:none; opacity:1; pointer-events:none; inset:auto 7px 7px auto`), **`.card-ov-view` is hidden** (tap the card = View Details) and **`.card-ov-share` becomes a persistent 44×44 bottom-right corner button** (`pointer-events:auto`, glass `rgba(10,0,26,0.72)` + `blur(6px)`, violet border — mirrors the top-left `.card-wl-btn` which is already 44×44 on `≤768px`). Both secondary actions (Watchlist top-left, Share bottom-right) now reachable with ≥44px touch targets, poster art unobscured. **Area 2 — Swipeable rows:** `.feed-scroll` gained **`scroll-snap-type:x mandatory` + `scroll-padding-left:18px`** (~L2940) and `.mini-card` gained **`scroll-snap-align:start`** (~L2954, already `flex:0 0 130px` = shrink-0). Per-gutter `scroll-padding-left` overrides added: `20px` for `.feed-row--primary .feed-scroll` (~L3147), `28px` for `@media(min-width:992px) .feed-scroll` (~L2947). Cards now snap to the left gutter and never shrink. **Area 3 — Hero/nav compacting:** `body` already had `overflow-x:hidden`; added `.feed-row--primary .feed-row-header { flex-wrap:wrap; row-gap:6px }` inside `@media(max-width:768px)` (~L3153) so the right-aligned "✦ Personalize Your Picks" chip wraps to its own line instead of cramming/overflowing on narrow screens. **Verified (preview eval + CSSOM = ground truth; static preview can't emulate `hover:none`, so touch rules read back from `document.styleSheets` + simulated via forced classes for the screenshot):** feed-scroll `x mandatory`/mini-card `start`/shrink `0` confirmed via computed style; hover:none block confirms overlay `op:1 inset:auto 7px 7px auto bg:none`, share `44×44 pe:auto`, view `display:none`; 768 block confirms header `flex-wrap:wrap` + wl `44×44`; `documentElement.scrollWidth ≤ innerWidth` (no horizontal body scroll). Simulated-mobile screenshot shows the 3-card grid with watchlist corner + trust badge + persistent share corner, no blur overlay. **Tailwind deliverable equivalents** (docs-only — live site is vanilla CSS): swipe row `class="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-pl-[18px] [scrollbar-width:none] [-webkit-overflow-scrolling:touch]"`, each card `class="shrink-0 basis-[130px] snap-start"`; card `class="group relative"`, overlay desktop `class="... group-hover:opacity-100"` + mobile override `max-sm:opacity-100 max-sm:bg-transparent max-sm:backdrop-blur-none max-sm:inset-auto max-sm:bottom-1.5 max-sm:right-1.5`, view button `class="max-sm:hidden"`, share button `class="max-sm:h-11 max-sm:w-11 max-sm:pointer-events-auto max-sm:bg-[#0a001a]/70 max-sm:backdrop-blur"`, watchlist `class="h-11 w-11 sm:h-7 sm:w-7"`; For You header `class="flex flex-wrap items-center gap-2.5 gap-y-1.5"` with chip `class="ml-auto"`. |

---

## ⚡ Session (2026-07-21) — Clarify "Personalize Your Picks" UX + Micro-copy

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `49b3888` | **Made the "For You" personalization control action-oriented + self-explanatory** (UX-audit copy pass). Deployed `ddb32351.ratingkino.pages.dev` → findfilm.ai. The control is the **`.foryou-refine`** button inside the `#rowForYou` `.feed-row-header` (`index.html` ~L4471, `onclick="openOnboardQuiz()"`) — it already carried a sparkle icon (`.foryou-refine-spark`) but the label/guidance were vague. **(1) Action-oriented label** — i18n **`onboard.refine`** retitled to **"Personalize Your Picks"** (EN title-case; ES "Personaliza tus elecciones", ZH "个性化你的推荐" tightened; FR/AR/UK already imperative). **(2) New explanatory micro-copy** — new i18n key **`onboard.refineSub`** = **"Rate at least 3 movies to let our AI learn your taste."** added across all 6 langs (en/es/fr/zh/ar/uk, right after each `onboard.refineHint`). Rendered as a new subtitle **`<p class="foryou-hint" id="forYouHint">`** inserted directly under the header (~L4476, before `#scrollForYou`), leading with a small **`.foryou-hint-spark`** sparkle SVG + `<span data-i18n="onboard.refineSub">`. **(3) Visual cue** — sparkle on both the button (existing) and the new hint line signals AI personalization; doubles as the empty-state instruction (the row is `display:none` until enough interactions). **New CSS `.foryou-hint`** (~L2928, after `.foryou-refine` rules): `display:flex; gap:6px; margin:-4px 18px 12px; font-size:12px; color:#94a3b8` (**slate-400** per spec) + `.foryou-hint-spark { color:#a78bfa }`. **Verified (preview eval = ground truth; forced `#rowForYou` visible on static preview):** main label resolves "Personalize Your Picks"; hint text exact; computed `color:rgb(148,163,184)` (=slate-400), `font-size:12px`, `display:flex`; both button + hint sparkles present; all 6 langs resolve `onboard.refine` + `onboard.refineSub` via `TRANSLATIONS[l]`. Screenshot confirms clean header (`🌙 Start here tonight` · `Based on your taste` badge · right-aligned `✦ Personalize Your Picks`) with the muted micro-copy line beneath and no layout break. **Tailwind deliverable equivalent** (docs-only — live site is vanilla CSS): button `class="ml-auto inline-flex items-center gap-1.5 rounded-md border border-violet-600/40 px-2.5 py-1 text-[10px] font-bold tracking-wide text-violet-300 hover:bg-violet-600/15"` with a sparkle `<svg class="text-violet-400">` + `Personalize Your Picks`; micro-copy `<p class="flex items-center gap-1.5 -mt-1 mx-[18px] mb-3 text-sm text-slate-400"><svg class="shrink-0 text-violet-400">…</svg><span>Rate at least 3 movies to let our AI learn your taste.</span></p>`. |

---

## ⚡ Session (2026-07-21) — Movie Card Hover Overlay: Backdrop-Blur Actions + Share

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `6fa943a` | **Upgraded the movie grid card hover state into a modern backdrop-blur action overlay with a new Share action.** Deployed `23ac9b36.ratingkino.pages.dev` → findfilm.ai. **Context:** a prior commit (`3ad23e5`, 2026-07-20) already delivered the *simplified card* (Poster/Title/Year/Genre + one badge — bulky metadata blocks removed) and the *color-coded trust badges* (`.rb.avg.unified` indigo gradient vs `.rb.avg.tmdb-only` neutral+border+"TMDB"+tooltip). This session filled the genuine gap: the hover state was just a corner watchlist icon + a plain "VIEW DETAILS" text label with **no Share action and no proper button overlay**. **(1) New `.card-hover-overlay`** (`index.html` CSS ~L1143) — now a `rgba(6,8,16,0.60)` + **`backdrop-filter:blur(4px)`** column overlay (`z-index:3`, `pointer-events:none` at rest → `auto` on `.movie-card:hover`) holding two compact buttons: **`.card-ov-view`** (primary indigo→violet gradient pill "View Details", `onclick=openMovie(id)`) + **`.card-ov-share`** (34px circular ghost icon button, share-nodes SVG, `onclick=shareMovie(id)`). Markup built in **`renderCardHTML(m)`** (~L7622, replaced the old `<span>` overlay). **(2) Trust badge stays above the overlay on hover** — `.poster-ratings` given **`z-index:4`** (~L1069) so the score badge (z3 overlay < z4 badge) remains visible + interactive (tooltip still fires). **(3) New `shareMovie(id)`** (~L10498, right before `openShare`): `navigator.share({title,url})` with deep link `${location.origin}${location.pathname}?movie=${id}` (title from `MOVIES.find(x=>x.id===id)`); desktop fallback = `openMovie(id)` then `setTimeout(openShare,380)` to open the full share panel. Both overlay buttons `event.stopPropagation()` so they don't trigger the card's `openMovie`. **Mobile fallback unchanged** — existing `@media (hover:none)` (~L2608) keeps `.card-hover-overlay` `opacity:0` on touch; corner `.card-wl-btn` stays `opacity:1` and tap-anywhere still opens the modal. **Verified (preview eval = ground truth; static preview, injected a fake card):** `typeof shareMovie==='function'`; overlay has `.card-ov-view`+`.card-ov-share`, computed `backdrop-filter:blur(4px)`, overlay `z-index:3` vs poster-ratings `z-index:4`; forced-open screenshot shows neutral "7.7 · TMDB" badge above the blurred overlay + purple VIEW DETAILS + share icon. **Tailwind deliverable equivalent** (docs-only — live site is vanilla CSS): card `class="group relative"`, poster `class="relative overflow-hidden rounded-xl"`, overlay `class="absolute inset-0 z-[3] flex flex-col items-center justify-center gap-2 bg-black/60 backdrop-blur-sm opacity-0 pointer-events-none transition-opacity duration-200 group-hover:opacity-100 group-hover:pointer-events-auto"`, View button `class="px-4 py-2 rounded-lg text-[11px] font-extrabold uppercase tracking-wide bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/50"`, Share button `class="h-[34px] w-[34px] rounded-lg bg-white/15 border border-white/20 text-white hover:bg-white/25 flex items-center justify-center"`, unified badge `class="bg-indigo-500 text-white ..."`, tmdb-only badge `class="bg-white/10 text-slate-300 border border-white/20 ..."`. |

---

## ⚡ Session (2026-07-21) — Refine Movie Details: Branded FindFilm Rating Chip + Compact NordVPN

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c8a5f9e` | **Refined the movie modal ratings panel + streaming action row.** Deployed `b6b9b22f.ratingkino.pages.dev` → findfilm.ai. **Phase 1 — Branded FindFilm rating chip:** replaced the old full-width secondary pill (`.ff-local-wrap`/`.ff-local-pill`/`.ffp-*`, now removed) with a glassmorphic **`.ff-score-card`** that sits **adjacent** to the aggregated `.mr-score-card` inside `#mRatings` (`.m-ratings-row` flex) for a unified ratings panel. Built in **`refreshModalRatings(m)`** (`index.html` ~L9309, `localBadge`): brand icon **`.ff-brand-ico`** (cyan→violet→magenta gradient rounded square) holding **`.ff-brand-f`** ("F") + **`.ff-brand-spark`** (sparkle SVG, top-right), large **`.ff-score-num`** (36px, matches `.mr-avg-num`), **`.ff-score-lbl`** (`rating.findfilmUser` = "FindFilm User Rating"), **`.ff-score-sub`** ("(N reviews)"). CSS ~L1604; mobile collapse to inline pill mirrors `.mr-score-card` (~L2720, row layout, 17px num, label hidden). **Phase 2 — Compact NordVPN button:** `.btn-nordvpn` CSS (~L1696) dropped `flex-basis:100%` (no longer forces its own row) → now a compact inline grey utility button (38px, uppercase Montserrat) complementing `.btn-shr`/`.btn-wl-modal`, living in the `.m-actions` row. Copy shortened via **new i18n key `vpn.nordvpnShort`** ("🌍 Unlock with NordVPN") used by **`_refreshStreamingCtAs(m)`** (~L9507) — which now always writes `container.innerHTML = nordvpnBtn` (into `#streamingCtAs`, inside the action row) and routes the stream label / provider buttons / "Streaming links not available yet" (`stream.disabled`) note into a **new `#streamingInfo` div below the action row** (markup after `.m-actions` ~L4548) via a `setInfo()` helper. New CSS `#streamingInfo`/base `.stream-row`/`.stream-on-lbl` (~L1628); mobile `.stream-row` given `flex-wrap:nowrap` to keep horizontal scroll. Sticky mobile footer `#mNordvpnFooter` (long `vpn.nordvpn`) unchanged. **i18n:** `vpn.nordvpnShort` + `rating.findfilmUser` added across all 6 langs (en/es/fr/zh/ar/uk). **Verified (preview eval = ground truth):** seeded 3 local reviews → chip renders adjacent to TMDB card (avg 3.7, "FindFilm User Rating", "(3 User Reviews)", F+spark); NordVPN in action row with `flex-basis:auto`, text "🌍 Unlock with NordVPN"; disabled note in `#streamingInfo` (not in `.m-actions`). Overlay screenshot confirms clean single action row `[▶ TRAILER][🌍 UNLOCK WITH NORDVPN][↗ SHARE][🔖 + WATCHLIST]` + note below. |

---

## ⚡ Session (2026-07-21) — Declutter Homepage: Collapse Explore Grid + Browse CTA + Trust Note

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `adeda17` | **Curated the default movie homepage to a premium-streaming feel** — lead with the curated carousels only and hide the giant infinite "Explore Collection" grid behind a ghost CTA. Deployed `deda6166.ratingkino.pages.dev` → findfilm.ai. **The `#movieGrid` is dual-purpose** (homepage explore feed AND search/filter/AI results container), so it is **collapsed via a CSS class, not removed**. **(1) Browse CTA** — new `#browseMoreWrap`/`.browse-more-btn` ("Browse full collection", `onclick="expandBrowse()"`) injected at the bottom of `#feedSections` (after `#rowPopular`, `index.html` ~L4405); glassmorphism ghost pill (`border-radius:999px`, `rgba(255,255,255,.2)` border, slate-300 `#cbd5e1`→white hover, `rgba(255,255,255,.1)` hover bg, chevron nudges down on hover). **(2) Trust note** — new `.trust-note` `<p>` under "Best Available Now" (`#rowBest`, ~L4384): "Ratings are aggregated independently. Ads do not affect scores." (centered, `max-width:460px`, slate-500 `#64748b`). **(3) Collapse logic** (JS, after `loadMore()` ~L7990): `let BROWSE_EXPANDED=false`; **`applyBrowseCollapse()`** toggles `main.browse-collapsed` (CSS hides `main > .count-row`, `.results-zone`, `.load-wrap`) when `feedSections` is visible AND `!AI_SEARCH_ACTIVE` AND `!BROWSE_EXPANDED`, and shows/hides `#browseMoreWrap` inversely; **`expandBrowse()`** sets `BROWSE_EXPANDED=true` (session-persistent), re-applies, smooth-scrolls to `#countRow`. **Wired** into `loadMovies` (right after the feedSections toggle block ~L7873 — covers first load + browse filters + clearing search), `aiSearch` (after it hides feedSections ~L8509 — AI always uses full grid), and `_restoreFeedSections` (re-collapse on AI-clear / zero-result recovery ~L8285). Grid stays intact for search/filter/AI/TV; **only the clean movie homepage collapses**. **(4) i18n** — `browse.more` + `trust.aggregated` added across all 6 langs (en/es/fr/zh/ar/uk, after each `grid.explore`). **Requirement #1 (trim rows) was already satisfied** — the curated rows are single horizontal carousels truncated to `FEED_ROW_LIMIT` 6 mobile / `FEED_ROW_LIMIT_DESKTOP` 10 desktop with a "See all" end-cap (`renderTruncatedRow` L6952) — left unchanged. **Verified (preview eval = ground truth; static preview can't populate the KV feed so screenshots use the error state):** collapsed → `main.browse-collapsed=true`, CTA `flex`, countRow/results-zone/load-wrap all `none`; after `expandBrowse()` → class removed, CTA `none`, grid zone `flex`/`block`; all 6 langs resolve both keys; live curl confirms `browse-more-wrap`/`trust-note`/copy deployed. |

---

## ⚡ Session (2026-07-21) — LLM-First Open-World "By Plot" Search

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `95f9738` | **Rebuilt the "By Plot" (`SEARCH_MODE='ai'`) backend as an agentic, open-world "LLM-First" pipeline** so vibe/plot/trope queries are answered from the model's own deep film knowledge instead of the closed-world KV catalog. Deployed `5528c56a.ratingkino.pages.dev` → findfilm.ai. **Provider:** Cloudflare Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (no new secrets). **Backend** (`functions/api/[[path]].js`): **(1) `_CURATOR_SYSTEM_PROMPT`** (~L784) — elite-curator prompt forcing STRICT JSON `{picks:[{title,year,ai_verdict,tags}],suggestedRefinements,message}`, emphasises subtext/tone/scenes over plot recap, 5-7 real films, no invented titles. **(2) `_llmFirstCuration(query,exclude,env)`** (~L812) — Phase 1 brain: calls llama-3.3-70b (`max_tokens:900,temperature:0.4`), extracts JSON via `text.match(/\{[\s\S]*\}/)`, sanitizes picks (title≤120, year int, ai_verdict≤160, 2-3 tags) + up to 4 dedup refinements; throws on hard failure so caller can fall back. **(3) `_tmdbFindMovie(title,year,env)`** (~L874) — Phase 2 hydration: TMDB `/search/movie` with `primary_release_year`, retries w/o year if empty, scores exact-title(+4)/prefix(+2)/year-exact(+3)/±1(+1)+popularity, requires `poster_path`, returns best raw TMDB object or null. **(4) `handleAISearch`** (~L913): LLM-First block runs **after** the actor-search block, **before** the `if(!env.MOVIES_CACHE)` KV path; `Promise.all` hydrates picks, dedups by TMDB id, and **only returns `{aiCurated:true,movies,reasons,tags,suggestedRefinements,message}` when ≥3 films hydrate** — else logs + falls through to the closed-world KV catalog (never returns empty). **Cache key bumped `ais:v1:`→`ais:v2:`** (~L952) to avoid colliding with old closed-world payloads (6h TTL). **Client** (`index.html`, `aiSearch()` ~L8432): the open-world branch condition is now `(data.actorQuery \|\| data.aiCurated) && data.movies?.length` — reuses the proven `fromTMDb(raw)`→MOVIES hydration + `_aiMatchReasons`/`_aiMatchTags` maps; banner branches: actor→`ai.foundForActor`, aiCurated→`✦ `+`data.message` or `ai.found`/`ai.foundPlural`. **Live-tested (curl vs findfilm.ai):** "slow-burn neo-noir…rain-soaked and lonely" → Blade Runner/Chinatown/Se7en/The Big Sleep…; "feel-good unlikely friendships…happy tears" → Amélie/The Intouchables/Harold and Maude/The Straight Story/Central Station/My Life as a Zucchini/Marigold Hotel — 7 films each, real ai_verdict reasons + 2-3 tags per film + 4 refinements. **Note:** preview server is static (no API) so backend verification is curl-against-live; KV fallback keeps closed-world ranking intact for the "Pick for tonight" wizard + edge cases where <3 curated films resolve on TMDB. |

---

## ⚡ Session (2026-07-20) — Clarify "For You" Refine CTA

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `37e75ad` | **Reworked the vague "Improve recommendations" button in the `#rowForYou` header into an actionable, self-explanatory CTA.** Deployed `54820aca.ratingkino.pages.dev` → findfilm.ai. **Element:** `.foryou-refine` button (`index.html` ~L4368, in the "🌙 Start here tonight" `feed-row-header`; `onclick="openOnboardQuiz()"` → opens the 5-question taste quiz). **(1) Copy** — `onboard.refine` relabeled `Improve recommendations`→`Personalize your picks` across all 6 langs (en/es/fr/zh/ar/uk ~L4940/5199/5453/5707/5961/6224). **(2) Micro-copy** — new i18n key `onboard.refineHint` ("Answer a few quick questions so our AI learns your taste.") surfaced as a `data-i18n-title` tooltip on the button (cleanest fit for the compact row-header pill; no layout break). **(3) Visual cue** — added a 2-path sparkle SVG (`.foryou-refine-spark`, violet `#a78bfa`, brightens to `#c4b5fd` on hover) to signal AI personalization. **i18n gotcha (again):** moved `data-i18n` off the `<button>` onto an inner `<span data-i18n="onboard.refine">` so `applyTranslations()` (L6313; `data-i18n-title` handled L6327; lang var `CURRENT_LANG` L6299) doesn't wipe the SVG. **CSS** (~L2860): `.foryou-refine` now `display:inline-flex; align-items:center; gap:5px`; added `.foryou-refine-spark`. **Verified (preview):** button children stay `[svg, SPAN]` through es/ar/en switches; label + title localize correctly; svg color `#a78bfa`; overlay screenshot shows "✨ Personalize your picks" glass pill in the row header. **Note for next session:** `#rowForYou` is `display:none` until `TASTE_THRESHOLD` (3) interactions via `recordInteraction` (L6563, fired in `openMovie` L8689) — so there is currently NO visible empty-state instruction for brand-new users on how to start building a taste profile (the card action is a bookmark/watchlist, not a star rating). Adding that empty state remains an open opportunity. |

---

## ⚡ Session (2026-07-20) — Clean Movie Cards + Score Trust Badges

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `3ad23e5` | **Decluttered the default movie card and split the score pill into two trust-badge states.** Deployed `76edf2b3.ratingkino.pages.dev` → findfilm.ai. **(1) Simplified default card** (`renderCardHTML` `index.html` ~L7483): removed the `${confidenceBadgeHTML(m)}` pill and the `${cardRatingsHTML(m)}` IMDb/RT/MC/TMDB chip row from the card body — a card now shows only Poster · Title · Year · Genre · one score badge (plus AI why-reason/tags when present). Deleted the now-dead `cardRatingsHTML()` fn and its `.card-ratings`/`.cr*` CSS (was L1120–1135); also stripped the fake ratings-row placeholders from `skeletonCard()` so the loading skeleton matches the leaner card (no layout shift). `confidenceBadgeHTML()` **kept** — still used by the movie modal (`.mr-conf` ~L9249). **(2) Score trust badges** (`avgBadgeHTML` ~L7457): branches on `hasCritic = (parseFloat(m.imdb)>0)||(parseInt(m.rt)>0)||(parseInt(m.mc)>0)`. Unified state → `<span class="rb avg unified" title="Unified score from IMDb, Rotten Tomatoes & Metacritic">★ {calcAvg}</span>`; TMDB-only state → `<span class="rb avg tmdb-only" title="TMDB-only score — critic reviews not in yet">{tmdbScore} · TMDB</span>`. Both keep the existing `showRatingTooltip`/`hideRatingTooltip`/`toggleRatingTooltip` handlers. **CSS** (~L1077): base `.rb.avg` now layout-only (`cursor:help`); `.rb.avg.unified { background:linear-gradient(135deg,#6366f1,#7c3aed); color:#fff }` (vibrant indigo→violet), `.rb.avg.tmdb-only { background:rgba(255,255,255,.12); color:#cbd5e1; font-weight:800; border:1px solid rgba(255,255,255,.24) }` (subdued neutral). **(3) Touch a11y** (`@media (hover:none)` ~L2576): added `.card-wl-btn { opacity:1 }` so the bookmark action stays reachable on touch (no hover to reveal it). **Verified (preview):** `avgBadgeHTML` emits `.unified`/`.tmdb-only` correctly; card HTML no longer contains `conf-badge` or `card-ratings`; `cardRatingsHTML` undefined, `confidenceBadgeHTML` still a fn; computed styles — unified = indigo gradient/white/no-border/cursor help, tmdb-only = rgba(255,255,255,.12)/`#cbd5e1`/1px border/cursor help; screenshot of both cards shows clean Poster/Title/Year·Genre + distinct badges, actions (bookmark + VIEW DETAILS overlay) only on hover. |

---

## ⚡ Session (2026-07-20) — Restore Button Affordance: AI Sub-Nav Glass Chips

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `d525cad` | **Re-styled the 3 AI sub-nav actions from plain text-link tabs into compact glass action chips (icon + label) so they read as clickable tools.** Deployed `4ad41847.ratingkino.pages.dev` → findfilm.ai. **CSS** (`index.html` ~L621): `.nav-feat` now `display:inline-flex; align-items:center; gap:6px; height:30px; padding:0 13px; border:1px solid rgba(255,255,255,.1); background:rgba(255,255,255,.05); border-radius:999px; font 11px/700 uppercase 0.4px; color:#cbd5e1` (slate-300). New `.nav-feat svg { width:14px; height:14px; opacity:.85 }`; `.nav-feat:hover { color:#f1f5f9; background:rgba(255,255,255,.1); border-color:rgba(255,255,255,.2) }` + `.nav-feat:hover svg { opacity:1 }`; `.nav-feat--rnd:hover` cyan (`#22d3ee` / `rgba(34,211,238,.1)` bg / `rgba(34,211,238,.35)` border). `.nav-feats` gap `2px`→`8px`. **Markup** (~L4289): each `.nav-feat` now wraps the crisp header SVG icon (Movie for Tonight = screen/play, Watch with Friends = users, Surprise Me = shuffle w/ `class="rnd-spark"` for the spin) + a `<span>` label. **i18n gotcha:** moved `data-i18n` from the `<button>` onto the inner `<span>` (button keeps `data-i18n-aria`/`data-i18n-title`) because `data-i18n` sets `textContent` and would otherwise wipe the SVG icon on `applyTranslations()`. **Verified (preview):** 3 chips, each `borderRadius:999px` + 1px border + glass bg + 14px svg + slate-300 text, `.nav-feats` gap 8px, chip gap 6px; left/center/right order intact (ct-toggle 62–239 · nav-feats 247–1102 · filters 1110–1214); `.rnd-spark` present for spin; i18n kept `svg,SPAN` children (icon not wiped); desktop screenshot shows ▶ MOVIE FOR TONIGHT · 👥 WATCH WITH FRIENDS · ⇄ SURPRISE ME as pills. Mobile unchanged (`.nav-feats{display:none}` ≤768px → `.hdr-feats` icons). |

---

## ⚡ Session (2026-07-20) — Declutter Desktop Hero: Hide Eyebrow + Ratings Legend

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `0cf724e` | **Removed two secondary UI elements from the hero on desktop only.** Deployed `b25e76b9.ratingkino.pages.dev` → findfilm.ai. **Scope:** desktop-only (`@media (min-width:992px)`) — mobile/tablet untouched. **(1) Eyebrow tagline** — `.hero-eyebrow` (the `"240,000 films · 3 rating sources · 1 verdict"` `<p>` in the `.hero-search` section, `data-i18n="hero.eyebrow"`) now `display:none` on desktop; still shown ≤991px (mobile keeps its existing smaller-type rule at L2608). **(2) Ratings legend** — `.hero-band .source-badges` (the ⭐ IMDb / 🍅 Rotten Tomatoes / 🎯 Metacritic `.sbadge` row + `#heroUpdated` freshness stamp, in `.hero-band`) now `display:none` on desktop. Kept DOM intact (no markup deletion) so the elements remain for <992px; badges were already `display:none` ≤768px. **Gotcha:** the hide rules live in the `@media (min-width:992px)` block at ~L672; the `.source-badges` rule needed the `.hero-band` parent scope to out-specify the base `.source-badges{display:flex}` at L933 (which is later in source order and would otherwise win at equal specificity). Catalog freshness still surfaces via `#riUpdated` in the "How ratings work" modal (`openRatingsInfo()`). **Verified (preview):** 1280px → eyebrow `display:none` (0×0 box) + source-badges `display:none`; 375/537px → eyebrow `display:block` with original text + source-badges `none` (unchanged); desktop screenshot shows the hero band with only the h1 / `240K+ films · One score…` line / "How ratings work" — no eyebrow, no badges, no leftover right-side gap. |

---

## ⚡ Session (2026-07-20) — Merge AI Actions into the Sub-Nav Bar

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `e1bcc6a` | **Decluttered the hero: removed the standalone 3-glass-button row below the search and integrated the AI actions into the sub-navigation bar as text-link tabs.** Deployed `d6ff54e9.ratingkino.pages.dev` → findfilm.ai. **Markup** (`index.html`): deleted the `.hero-utils` block (the 3 `.feat-btn` glass buttons — Movie for Tonight/Watch with Friends/Surprise Me) from the `.hero-search` section; added a `.nav-feats` group inside `.filter-row-1` with 3 `.nav-feat` buttons (`.nav-feat--rnd` for Surprise Me), same `onclick`s (`openWizard()`/`openGroupPicker()`/`randomMovie()`) + i18n (`tonight.launch`/`group.launch`/`btn.random`). **Layout:** `.filter-row-1` children now `[.ct-toggle][.nav-feats][.btn-filters]` = **left [Movies/TV] · center features · right [Filters]**; `.nav-feats { flex:1 1 auto; justify-content:center }` grows to fill the middle so the features sit centered between the toggle and Filters (btn-filters `margin-left:auto` auto-collapses). **Styling:** `.nav-feat` copies the **inactive `.ct-btn`** typography exactly — `height:28px; 11px; weight700; letter-spacing:0.5px; text-transform:uppercase; color:#94a3b8; transparent bg`; hover `#f1f5f9`/`rgba(255,255,255,.06)`, `.nav-feat--rnd:hover` cyan `#22d3ee`. Icons dropped (pure text to match Movies/TV). **Responsive:** desktop/tablet (≥769px) show `.nav-feats`; `@media(max-width:768px)` hides `.nav-feats` and the existing header icon buttons (`.hdr-feats`) take over unchanged (mobile behavior preserved). Removed the now-dead `.hero-utils`/`.feat-btn`/`.feat-ic`/`.feat-title`/`.feat-btn--accent` CSS + the `@media(min-width:992px)` `.hero-utils` override + the `hover:none` `.feat-btn:hover` rule; `randomMovie()` spin selector `.feat-btn--accent` → `.nav-feat--rnd`. **Verified (preview):** `.hero-utils/.feat-btn` count 0; 3 `.nav-feat` with correct labels+onclicks; computed style of `.nav-feat` === `#ctTV` (font/weight/spacing/transform/color/bg all identical); row order left/center/right, Filters rightmost, no overflow; 768px→nav hidden+hdr-feats flex, 850px→nav flex+hdr hidden (no dup); clicking "Movie for Tonight" opens the wizard; full-width desktop screenshot shows the clean single sub-nav row. |

---

## ⚡ Session (2026-07-20) — Perf: KV-Cached AI Wizard/Group + Premium Skeleton Loader

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `2d02833` | **Cut perceived + actual latency for "Pick for tonight" (wizard) and "Choose with friends" (group picker).** Deployed `a887b0c4.ratingkino.pages.dev` → findfilm.ai. **(A) Backend KV response cache** (`functions/api/[[path]].js`): `handleAISearch` + `handleGroupPicker` now take `waitUntil` (wired in dispatch L43/L48). `handleAISearch` builds `cacheKey = ais:v1:{normalized-query}{|x:sorted-excludes}` (capped 480 chars) right after query validation, returns the cached JSON on hit (`{...,cached:true}`) — this skips **BOTH** the `_parseIntent` LLM call and the main generation call. Writes both the actor-path payload and the catalog-path payload via `cacheWrite()` → `waitUntil(env.MOVIES_CACHE.put(key, body, {expirationTtl:21600}))` (6h). `handleGroupPicker` mirrors it with `cacheKey = grp:v1:{sorted-lowercased-people joined |}` (order-independent). Pattern copied from existing `handleFitSummary` (`fit:{id}`). Wizard sends a **deterministic** query (`A {mood} movie, {time}, good for {company}`) so hit-rate is high. **(B) Premium frontend loader** (`index.html`): new `aiPremiumLoaderHTML(statusId,count)` (film-reel spinner via `cineReelSVG()` + `.ai-status-text` rotating caption + N `.ai-skel-card` glass skeletons), `startAiStatus(id)`/`stopAiStatus()` cycle 4 i18n captions (`ai.status.scan`/`analyze`/`verdict`/`posters`, all 6 langs) on a 1.65s interval with fade, single `_aiStatusTimer`. `runWizard` uses `aiPremiumLoaderHTML('wizStatus',3)`, `runGroupPicker` uses `('groupStatus',4)`; both call `stopAiStatus()` in success + catch. New CSS: `.ai-premium-loader`, `.ai-loader-head`, `.ai-status-text(.ai-status-out)`, `.ai-skel-grid/-card/-poster/-lines/-line(.w80/70/55/90)/-verdict`, `@keyframes aiSkelShimmer` (+ reduced-motion fallbacks). **Verified (static preview):** 4 fns defined; loader renders 3 skel cards + reel + gradient status; text rotates Scanning→Analyzing→Writing→Posters; `aiSkelShimmer` animation applied; `stopAiStatus` clears timer; desktop screenshot of the wizard modal shows the glass skeletons + spinner. |

---

## ⚡ Session (2026-07-20) — Search Bar: Ultra-Wide Static Width + Prominent Mic

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `dbc95a2` | **Made the desktop header search bar ultra-wide + fully static (no expand-on-focus) and turned the mic into a prominent clickable button.** Deployed `3373692b.ratingkino.pages.dev` → findfilm.ai. **(1) Static ultra-wide width** `.search-wrap--hero.sw-in-header` (`@media min-width:992px` ~L673): resting `max-width 600px → 800px`; **removed** the `:focus-within/.typing/.ai-active` `max-width:680px !important` line entirely (kept the glow box-shadow there) so width never changes on focus/typing; dropped `max-width` from the `transition` (now just `background`/`box-shadow`). Width was **CSS-only** — no JS width listeners exist (verified). `flex:1` inside the centered `.header-search-slot` still shrinks it to fit narrower desktops. **(2) Prominent mic** `.search-wrap--hero .search-mic-btn` (~L577): `34px → 40px`, `border-radius 9px → 50%` (circle), color **`#818cf8` (indigo-400)**; new `.search-wrap--hero .search-mic-btn svg { width:24px;height:24px }` + hover rule `color:#a5b4fc; background:rgba(99,102,241,.16); box-shadow:0 0 14px rgba(99,102,241,.35)`. In-header override (~L697) mic `30px → 40px`. Mic **SVG markup** (`#searchMicBtn`, ~L4130): `width/height 15 → 24`, `stroke-width 2 → 2.2`. Existing `.search-wrap.mode-ai .search-mic-btn:not(.listening)` purple pulse + `.listening` red state unchanged. **Verified (preview 1500):** wrap `width==800` + `maxWidth 800px`; **idle==focused==typing==ai-active==800** (`allEqual:true`); mic computed `display:flex`, `40×40`, `border-radius 50%`, `color rgb(129,140,248)`, inner `svg 24px`; full-desktop screenshot shows the wide bar with the bright indigo mic at the right edge. |

---

## ⚡ Session (2026-07-20) — Search Bar: Expansive Default Width + Brighter Contrast

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `d2fc8d5` | **Made the desktop header search bar expansive by default and higher-contrast** so the placeholder stops truncating (was "Try: 'A movie about spa…") and reads clearly on load. Deployed `f35c833a.ratingkino.pages.dev` → findfilm.ai. **(1) Resting width** `.search-wrap--hero.sw-in-header` (`@media min-width:992px` ~L673): `max-width 360px → 600px`; focus/typing/ai-active expand `620px → 680px`. Because `.search-wrap` is `flex:1` (base ~L152) inside the centered `.header-search-slot` (`flex:1 1 auto`), the bar shrinks to fill available space on narrower desktops → never overflows the header. **(2) Placeholder contrast:** `.search-ph-overlay` color (~L238) `rgba(167,139,250,0.55)` (dim purple) → **`rgba(203,213,225,0.85)`** (slate-300). This is the base overlay used everywhere (`#searchInput`'s native placeholder is transparent — the visible text is this overlay span). **(3) Mic icon:** `.search-mic-btn` color (~L3695) `rgba(167,139,250,0.5)` → **`rgba(203,213,225,0.85)`** to match; hover `#a78bfa` + `.listening` red unchanged. **Verified (preview 1440):** header search `getBoundingClientRect().width==600`, `phTruncated==false`, placeholder + mic computed color `rgb(203,213,225)` @ .85; full placeholder "Search movies by title…" visible; screenshot shows the wide, readable bar centered in the header. |

---

## ⚡ Session (2026-07-20) — AI Results: Curated Summary Panel + Visible Card Verdict

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c674873` | **Elevated the AI search results into a "curated report" — the AI's justification is now a core, visible UI element, not buried inline.** Site is a **SPA (no `results.html`)**; AI search renders into the existing `#movieGrid`, so this enhances the in-page experience. Deployed `4f9e7e1a.ratingkino.pages.dev` → findfilm.ai. **(1) `.ai-banner` → "AI Curated Summary" panel** (markup ~L4382): wrapped the spark into a new **`.ai-banner-head`** row (`.ai-banner-spark` + new **`.ai-banner-label`** gradient caption `data-i18n="ai.curatedSummary"` + `.ai-banner-clear` pushed right via `margin-left:auto`), with the verdict copy in `#aiBannerText` below. **CSS (~L298):** `.ai-banner` now `flex-direction:column`, padding 16/18, radius 14, `border rgba(99,102,241,.38)`, stronger glow `0 0 32px rgba(99,102,241,.18)` + backdrop-blur(10px); `.ai-banner-text` bumped to 15px `#e0e7ff`. **`typewriterBanner()` (~L8135)** now strips a leading `✦ ` (regex) so the head spark isn't duplicated in the body — the `ai.found*` i18n strings still embed `✦ `. **(2) Card `.ai-why-reason` → visible "AI Verdict" nested glass panel** (card template ~L7425): added an **`.ai-why-head`** row (`.ai-why-spark` + new **`.ai-why-label`** = `t('ai.verdictLabel')`) above `.ai-why-text`. **CSS (~L1172):** `.ai-why-reason` now `flex-direction:column`, padding 8/10, radius 9, inset+glow shadow; `.ai-why-text` 10→**11px**, dropped italic, `#dfe4ff`, line-clamp 2→**3**. **(3) i18n:** added **`ai.curatedSummary`** + **`ai.verdictLabel`** to all 6 langs (en/es/fr/zh/ar/uk, next to `ai.foundForActor`). **Wiring preserved:** `#aiBanner`/`#aiBannerText`/`#aiBannerSpark` IDs + `clearAISearch()` unchanged, so `showAIBanner`/`startThinkingText`/`aiSearch` untouched. **Verified (static preview, injected sample state):** "AI CURATED SUMMARY" gradient label + glowing panel renders; card shows "AI VERDICT" nested panel; `.ai-banner` computed `flex-direction:column` + 32px glow shadow; console only TMDb-404 noise. **NOTE:** the deliverable asked for `results.html` + Tailwind — clarified in-session that this is a vanilla-CSS SPA, so implemented natively in `index.html` (Tailwind = docs-only convention). |

---

## ⚡ Session (2026-07-20) — Mobile Header: Discovery Icons Integrated, Search Icon Removed

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `1825796` | **Moved the 3 discovery actions into the mobile header and deleted the standalone search magnifier.** Deployed `ca2b2073.ratingkino.pages.dev` → findfilm.ai. Mobile (≤768px) header now reads **`[logo · 📺 · 👥 · 🎲 · bookmark · lang]`**. **(1) Removed** the `.btn-search-toggle` magnifier button from `.header-btns` markup (~L3995) — the hero search bar already covers this on mobile; `toggleSearch()` remains (unused by header now). **(2) New `.hdr-feats` cluster** (markup in `.header-btns`, ~L3996): 3 icon buttons `.hdr-feat` (monitor-play `openWizard()` / users `openGroupPicker()` / shuffle `.hdr-feat--rnd` `randomMovie()`), each with `aria-label` + `title` + `data-i18n-aria`/`data-i18n-title` (keys `tonight.launch`/`group.launch`/`btn.random`). **CSS** (~L409): `.hdr-feats { display:none }` by default (desktop keeps the hero pills); `.hdr-feat` = 32px glass square (`rgba(255,255,255,.05)` + `border rgba(255,255,255,.12)` + radius 9, 18px svg), `.hdr-feat--rnd` neon-tint accent. **(3) Mobile block** (`@media max-width:768px` ~L2560): `.hdr-feats{display:flex}`, `.hdr-feat` bumped to 34px, **`.hero-utils{display:none}`** (old hero button row hidden — the earlier icon-only `.feat-*` mobile overrides were removed), `.header-btns{gap:6px}`, and **`.header-btns .btn-watchlist{width:34px;height:34px}`** (higher specificity — base `.btn-watchlist` 38px is defined *later* in source at ~L3373, so a plain `.btn-watchlist` mobile rule would lose). **(4) Spin fix:** broadened `.feat-btn--accent.spinning .rnd-spark` → **`.spinning .rnd-spark`** (~L432) and changed `randomMovie()` (~L8529) to `querySelectorAll('.feat-btn--accent, .hdr-feat--rnd')` so whichever "Surprise Me" is visible spins. **(5) i18n:** `applyTranslations()` already handles `data-i18n-aria`/`data-i18n-title` (added prior session). **Verified:** 375px → no horizontal overflow (`scrollWidth==375`), 3 header icons + 34px bookmark + lang, search toggle gone (`searchToggleExists:false`), `.hero-utils` display:none; desktop 1440 → `.hdr-feats` display:none, hero pills full-text visible; header "Movie for Tonight" click opens `#wizardOverlay` (`wiz-overlay open`); console only TMDb-404 noise. |

---

## ⚡ Session (2026-07-20) — Mobile: Icon-Only Hero Action Buttons

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `b87b0d5` | **Collapsed the 3 hero action buttons (`.feat-btn` in `.hero-utils`, markup ~L4104) to icon-only squares on mobile** so they stop wrapping to two lines at 375px. Deployed `b7c769c0.ratingkino.pages.dev` → findfilm.ai. **CSS (`@media max-width:768px` ~L2559):** `.hero-utils` → `flex-wrap:nowrap` + `justify-content:center` + `gap:12px` (single elegant row); `.feat-btn` → `padding:11px; gap:0` (equal padding → ~48-50px square touch target); `.feat-ic` 26×26; **`.feat-title { display:none }`** hides the label. Full text+icon pills return unchanged at ≥769px (base `.feat-btn` ~L592, desktop ≥992 ~L671). **Accessibility:** each button gained `aria-label` + `title` (Movie for Tonight / Watch with Friends / Surprise Me) plus new **`data-i18n-aria` / `data-i18n-title`** attributes; `applyTranslations()` (~L6217) extended with two loops (mirroring the `data-i18n-placeholder` pattern) that set `el.title` / `el.setAttribute('aria-label', …)` from the existing keys `tonight.launch` / `group.launch` / `btn.random`, so tooltips + screen-reader names stay translated across all 6 languages. **Verified:** mobile 375 = three 50×50 icon squares, one row (`top:164` all, `flex-wrap:nowrap`), `.feat-title` display:none, aria/title populated; desktop 1280 = full pills (194/208/155px, `.feat-title` display:block). |

---

## ⚡ Session (2026-07-20) — Filters: Touch-Device Genre-Chip Indigo Fix

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `236aeb3` | **Completed the Tech×Cinema filters modernization by fixing the one remaining inconsistency on touch devices.** Deployed `e5a7078b.ratingkino.pages.dev` → findfilm.ai. The desktop filters drawer was already fully modernized (glass container `#filtersDrawer` ~L716, indigo-500 `.gpill.active` ~L850, `appearance-none` glass `.filter-sel` + indigo chevron ~L865, ghost `.fd-reset` + solid `.fd-apply` ~L777) — but an `@media (hover: none)` override (~L2527) was **reverting `.gpill.active` to the old `--purple` (`#7C3AED`) with no glow**, so genre chips didn't match the indigo aesthetic on mobile/tablet. Fixed: touch `.gpill.active` → `#6366f1` indigo-500 + double glow (`0 0 0 1px rgba(99,102,241,.5), 0 2px 14px rgba(99,102,241,.45)`), matching the desktop rule; and `.gpill:hover` strip corrected from old `var(--muted)`/`var(--border)` to the new slate-300 inactive base (`#cbd5e1` / `rgba(255,255,255,.2)`). **Verified** via CSSOM read (confirmed the `@media (hover:none)` rule text now emits indigo) + mobile 375 screenshot: drawer reads as premium glass — GENRE/COUNTRY/MIN RATING/SORT uppercase slate headers, Drama chip indigo-glow active, glass dropdowns w/ indigo chevron, Avg★ sort chip indigo, ghost Reset + solid-indigo "Show results". |

---

## ⚡ Session (2026-07-20) — Hero→Sub-Nav Vertical Spacing Harmonize

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `44b962e7` | **Harmonized the vertical gap between the 3 hero action buttons (`.hero-utils`) and the MOVIES/TV + FILTERS sub-nav bar (`.filters-bar` / `.filter-row-1`).** Deployed `44b962e7.ratingkino.pages.dev` → findfilm.ai. **Investigation finding (professional-objectivity correction):** the reported "too much whitespace" was NOT a large void — the gap measured only **6px** on desktop (already tighter than the requested 24–32px target), confirmed via `curl https://findfilm.ai` that live==local. Rather than blindly reducing margins, surfaced the measured data; per user confirmation (AskUserQuestion → "Set gap to ~28px") **increased** `.hero-search` bottom padding across all 3 breakpoints: **desktop ≥992px (~L666) `padding-bottom:6px→24px`**, **base/tablet 769–991px (~L451) `padding:4px 24px 8px → 4px 24px 22px`**, **mobile ≤768px (~L2554) `padding:12px 16px 14px → 12px 16px 20px`**. **Verified:** desktop 1440 gap = 24px (to bar bg) / 32px (to toggle), tablet 800 = 22/30px, mobile 375 = 20/30px with the 3 utility buttons stacking to 3 rows unbroken; console only TMDb-404 static noise. |

---

## ⚡ Session (2026-07-20) — Filters Drawer: Tech×Cinema Glassmorphism Redesign

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| _code_ | **Modernized the classic Filters UI to match the premium dark-glass "Tech×Cinema" aesthetic of the header/hero.** Deployed `8dd11e70.ratingkino.pages.dev` → findfilm.ai. All work is pure CSS on the **existing** right slide-out filters drawer (`#filtersDrawer` / `#filtersBackdrop`, markup ~L11051, opened by `openFilters()` from `.btn-filters` in `.filter-row-1` ~L4221) — **zero markup/JS/ID changes**, so `setGenre`/`applyFilters`/`toggleSrc`/`updateFilterCount` wiring is untouched. **(1) Drawer container** (~L708): `--panel-bg` solid → `linear-gradient(180deg, rgba(20,18,38,.86), rgba(11,10,24,.9))` + `backdrop-blur(26px)` + triple box-shadow incl. `inset 0 0 90px rgba(99,102,241,.06)` indigo inner glow; backdrop darker `rgba(3,2,10,.7)`+`blur(8px)`; open transition → `cubic-bezier(.22,1,.36,1)`. **(2) `.btn-filters` trigger** (~L680): glass `rgba(255,255,255,.05)` + `blur(10px)`, indigo hover glow; `.filters-count` badge → `#6366f1` + `box-shadow` glow. **(3) `.gpill` genre chips** (~L819): taller 26→32px; inactive `transparent` + `1px rgba(255,255,255,.2)` border + `#cbd5e1` slate-300 text; **active `#6366f1` indigo-500 + double glow** (`0 0 0 1px rgba(99,102,241,.5), 0 2px 14px rgba(99,102,241,.45)`). **(4) `.filter-sel` dropdowns** (Country/Min-Rating, ~L841): glass `rgba(255,255,255,.05)`+`blur`, radius 8→10px, new indigo `#818cf8` chevron polyline SVG, focus ring `0 0 0 3px rgba(99,102,241,.18)`. **(5) `.src-btn` sort chips** (~L857): glass base 27→32px, brand-color active states kept (IMDb/RT/MC) + glow, `.avg.on` purple→`#6366f1`; **fixed left-alignment** — `.fd-sort` `margin-left:0` was overridden by later `.sort-wrap{margin-left:auto}` (source order), re-scoped to `.fd-body .fd-sort` (higher specificity) + `justify-content:flex-start`. **(6) `.ct-toggle`/`.ct-btn`** Movies/TV (~L790): glass shell, active → indigo→violet gradient + glow. **(7) Footer** (~L754): `.fd-reset` now a **subtle ghost** (transparent, slate-400 → white/6% hover, flex 0 0 34%); `.fd-apply` **solid primary** `linear-gradient(135deg,#6366f1,#7c3aed)` + lift + `rgba(99,102,241,.5)` shadow; `.fd-label` headers → 11px/600 uppercase `#94a3b8` Montserrat. **Verified on preview** (1280 + 375 via injected mock genre chips + seeded active states): drawer reads as premium glass, Drama chip indigo-glow active, dropdowns glass w/ indigo chevron, sort chips left-aligned (IMDb yellow / Avg indigo), Reset ghost + Show-results indigo gradient; mobile drawer 345/375 near-full-width, chips wrap, no overflow; console only TMDb-404 static noise. **Note:** Country + Min-Rating stay discrete `<select>` dropdowns (not range sliders) — there is no Year filter, and Min-Rating's `''`/"Any" + reset + filter-count semantics rely on a select value, so converting to a range input would break the "Any" state; kept as sleek glass dropdowns per the "Minimal Dropdown" treatment. |

---

## ⚡ Session (2026-07-20) — Header-Integrated Expanding Search · Dropdown Fix · Tech×Cinema Feature Buttons

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| _code_ | **Shrunk the 3 `.feat-btn` cards into sleek compact buttons — they were bulky cards with truncating copy.** Deployed `d7f30dd3.ratingkino.pages.dev` → findfilm.ai. CSS refactor (~L592): `.feat-btn` now `flex:0 0 auto` (hugs content, no more `min-width:210px`/`max-width:260px` stretch), `padding:9px 16px`, `border-radius:11px`, `gap:9px`; `.feat-ic` badge shrunk **40→30px** (radius 9px) with the inline SVGs dropped **20→16px**; `.hero-utils` now `flex-wrap:wrap; justify-content:center; gap:14px` to center the trio under the eyebrow. **Removed the subtitle `.feat-copy`/`.feat-title`/`.feat-sub` two-line structure** — each button is now a flat `.feat-ic` + single `.feat-title` row. Deleted the now-unused `.feat-copy`/`.feat-sub` CSS + the `tonight.sub`/`random.sub` i18n keys and the duplicate `group.sub` I'd added (kept the original `group.sub` at ~L4837 still used by the group picker `t('group.sub')` ~L9719). **Shortened copy** (glassmorphism + hover unchanged): EN `tonight.launch` "Movie for Tonight", `group.launch` "Watch with Friends", `btn.random` "Surprise Me"; UK `group.launch` "Дивитись з друзями", `btn.random` "Здивуй мене" (`tonight.launch` already "Фільм на вечір"). Mobile media query (~L2533) simplified: `.feat-btn` no min-width, `.feat-ic` 28px, `.hero-utils` centers+wraps. **Verified** 1440px (compact 50px-tall auto-width buttons 155–208px, centered, no truncation) + 375px (wrap to centered column, short labels fit). |
| _code_ | **Refactored the header + hero into a "command search" layout — the AI search bar now lives in the top nav on desktop and expands on focus; the 3 discovery actions became premium glass feature cards with Lucide icons.** Deployed `d35cc42c.ratingkino.pages.dev` → findfilm.ai. **(1) Header-integrated search (desktop ≥992px):** added an empty `.header-search-slot` **#headerSearchSlot** between the logo and `.header-btns`; new JS **`syncSearchPlacement()`** + `_searchDesktopMQ = matchMedia('(min-width:992px)')` (~L7940) **reparents the single `#searchWrap` node** into #headerSearchSlot on desktop (adds `.sw-in-header`) and back into `.hero-search-anchor` **#heroSearchAnchor** on mobile (removes it) — one DOM node, zero duplicate-ID breakage, all `#searchInput`/`setSearchMode`/`toggleModeMenu` wiring intact. Redundant header `.btn-search-toggle` is `display:none !important` on desktop (kept on mobile where the hero bar scrolls away). **(2) Expand-on-focus "AI effect":** `.search-wrap--hero.sw-in-header` rests at `max-width:360px`; on `:focus-within` / `.typing` / `.ai-active` it grows to **`max-width:620px !important`** with an indigo/cyan AI glow box-shadow (media block ~L642). ⚠️ **The `!important` is required** — with `flex:0 0 auto` + base `width:100%`, the flex-basis resolution pins the used width so a non-`!important` `max-width:620px` was silently overridden (rendered 360px); `!important` forces the expand. Transition on `max-width 0.5s cubic-bezier(0.22,1,0.36,1)`. **(3) Dropdown z-index fix (By Title/By Plot was unclickable):** raised `.sw-mode-menu` **z-index 40→250** (above `.search-suggestions` z-200 which covered it on focus) + `toggleModeMenu` now hides `#searchSuggestions` (`.ss-visible` removed) when the menu opens. **(4) Tech×Cinema feature buttons:** hero `.hero-utils` `.util-pill`→**`.feat-btn`** glass cards (`bg rgba(255,255,255,.05)`, `backdrop-blur(10px)`, `border rgba(255,255,255,.1)`, `.feat-btn--accent` for Surprise) each = `.feat-ic` badge + `.feat-copy`(`.feat-title`/`.feat-sub`). Icons swapped to thin-stroke (`stroke-width="1.5"`) **Lucide**: **monitor-play** (Pick for tonight/`openWizard`), **users** (Choose with friends/`openGroupPicker`), **shuffle** (Surprise me/`randomMovie`, keeps `.rnd-spark` class → `randomSpin` anim). Icon color **slate-400 #94a3b8 → indigo-400 #818cf8 on hover** (`.feat-btn:hover .feat-ic`). Added `.hero-eyebrow` caption (`hero.eyebrow` i18n) + `tonight.sub`/`group.sub`/`random.sub` subtitles across all 6 langs. Renamed refs: `.util-pill--accent`→`.feat-btn--accent` (spin anim L412, `randomMovie` querySelector ~L8418), touch + mobile media queries. **Verified on preview** (1440: search in header 360→620 on focus with glow, toggle hidden, dropdown clickable, 3 feat-btns with new icons; 375: search back in hero, toggle visible, buttons scroll). |

---

## ⚡ Session (2026-07-19) — Unified "Super Search Bar" (Embedded Selector · Clear · AI Voice)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c341e8c` | **Ultimate search-bar redesign — folded the standalone By Title/By Plot toggle + input + icons into one cohesive flex bar (`.search-wrap--hero` #searchWrap, ~L462 CSS / ~L3962 markup).** Deployed `e9d88663.ratingkino.pages.dev` → findfilm.ai. **(1) Embedded mode selector:** deleted the external `.search-mode` #searchMode segmented control; the mode now lives inside the bar's left as a dropdown — `.sw-mode` **#swMode** > `.sw-mode-trigger` **#smTrigger** (holds `.ic-title`/`.ic-plot` swap-icons + `.sw-mode-label` **#smLabel** + chevron) and `.sw-mode-menu` **#smMenu** listbox keeping the original `#smTitle`/`#smPlot` option IDs so `setSearchMode` wiring is unchanged. New JS **`toggleModeMenu(e)`** / **`closeModeMenu()`** (~L7782) toggle `.open` on #swMode; global outside-click + ESC listeners close it. `setSearchMode` extended to toggle `.is-ai` on #swMode + set #smLabel text + `closeModeMenu()`; `applyTranslations` (~L6144) now also refreshes #smLabel from `SEARCH_MODE` (#smLabel has **no** `data-i18n` so it tracks mode, not a fixed key). **(2) Clear (X) button:** new `.search-clear-btn` **#searchClearBtn** → **`clearSearchInput()`** (~L7810) — hidden by default, shown only when `#searchWrap.typing` (driven by the existing input handler L8326). Clears via `clearAISearch()` when `AI_SEARCH_ACTIVE` else dispatches an `input` event, then refocuses. **(3) AI voice icon:** `#searchMicBtn` mic upgraded to a sparkle-topped mic SVG; keeps the `.mode-ai` purple `micInvite` idle pulse + `.listening` red state (keyframe fixed to `scale()` only — mic is now static-flex, not absolute). **(4) Layout:** bar is `display:flex; height:52px; gap:4px` with children [mode · `.sw-input-zone`(input+overlay) · clear · mic · magnifier]; base `.search-wrap.has-mic` padding rules removed (conflicted). Desktop `@media(min-width:992px)`: `.hero-search max-width:720px`, bar→pills **14px** (`.hero-utils margin-top:14px`). Mobile `@media(max-width:768px)`: bar 54px, magnifier hidden. **Verified on preview** (1440 + 375): dropdown opens/closes (outside-click+ESC), mode switch updates #smLabel+`.is-ai`+closes menu, typing shows clear→clears+refocuses, mic 34px, bar→pills 14px; mobile bar 54px, magnifier `display:none`. Removed standalone `#aiIcon` (no JS refs). |

---

## ⚡ Session (2026-07-19) — Condense Desktop Hero Search Hub

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `ef2e6c3` | **Ultra-tight follow-up — the first pass left `bar→pills` at 18px (looser than the original ~12px), so the hero still read as "floating."** Deployed `4e9e5b43.ratingkino.pages.dev` → findfilm.ai. Reworked the `@media (min-width:992px)` block (~L546): `.hero-search { max-width:720px; padding-top:0 !important; padding-bottom:4px !important; gap:0 !important }`; `.search-mode { margin:0 auto 6px !important }` (toggle→bar **6px**, ≈mb-1.5); `.hero-utils { margin-top:12px !important; ... }` (bar→pills **12px**, ≈mt-3). `!important` defeats the base `.hero-search gap:10px` + element margins. **Verified on preview** (1440px): total hero height **136px** (was 149), toggle→bar 6px, bar→pills 12px; (375px mobile) untouched — padding 12/14, column gap 11px, toggle mb 4px, pills `nowrap`+`overflow-x:auto`, mt 2px. |
| `f77c344` | **Condensed the desktop hero (`.hero-search` #heroSearch, ~L3882 markup / ~L451 CSS) into one cohesive search hub — desktop-only, mobile untouched.** Deployed `cff1238f`. Added the `@media (min-width:992px)` block after `.util-pill--accent:hover` (~L546): tighter `max-width`, per-element spacing instead of the uniform 10px column gap, and `.hero-utils { flex-wrap:wrap; overflow-x:visible }` so the 3 discovery pills **wrap+center** instead of the mobile horizontal-scroll. (Superseded by the ultra-tight values above.) No JS/markup changes — pure CSS, all `#searchInput`/`setSearchMode`/util-pill wiring intact. |

---

## ⚡ Session (2026-07-19) — FindFilm Rating Pill: Full i18n (all 6 languages)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `dcdd782` | **Localized the compact FindFilm local-rating pill across all 6 supported languages.** Deployed `9e516260.ratingkino.pages.dev` → findfilm.ai. The pill markup/CSS/layout were already compact from a prior session (`.ff-local-wrap` + `.ff-local-pill` ~L1392, built by `localBadge` in `refreshModalRatings` ~L8816: `★ {avg} ({count} {word})`, a centered `<span>` chip — NOT a button — under `.mr-score-card`). Gap fixed this session: the `review.userReview` / `review.userReviews` keys existed only in **en** + **uk**, so **es/fr/zh/ar fell back to English**. Added translations to all 4 missing `TRANSLATIONS` blocks (each inserted right after that language's `'modal.noReviews'`): **es** `Reseña de usuario` / `Reseñas de usuarios`; **fr** `Avis utilisateur` / `Avis utilisateurs`; **zh** `用户评价` / `用户评价` (no plural form); **ar** `مراجعة مستخدم` / `مراجعات مستخدمين`. Also updated **uk** plural `Відгуки` → **`Відгуків`** (genitive) per the requested format `★ 5.0 (X Відгуків)`. Count-aware selection stays dynamic via `local.count === 1 ? t('review.userReview') : t('review.userReviews')` (L8822-8823). **Verified on preview** (seeded `rk_rev_<id>` reviews, drove real `refreshModalRatings`): pill renders as a 162px `<span>` (`isButton:false`), `bg rgba(255,255,255,.05)`, violet border `rgba(139,92,246,.32)`, `.ff-local-wrap` centered under the score card; all 6 languages output correctly — en `(3 User Reviews)`, es `(3 Reseñas de usuarios)`, fr `(3 Avis utilisateurs)`, zh `(3 用户评价)`, ar `(3 مراجعات مستخدمين)`, uk `(3 Відгуків)`; singular forms all correct too. (Note: uk uses a 2-form simplification per the requested spec — grammatically `2–4` would be `відгуки`; can add full 3-form Slavic rules on request.) |

---

## ⚡ Session (2026-07-18) — Balanced Desktop Feed Layout (Eliminate Void)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `2d05e53` | **Fixed the wide-monitor feed layout: rows were capped at 6 cards → massive black void on the right, and the "Explore Top Rated" CTA stretched into a giant banner via `flex-grow`.** Deployed `9e98f93b.ratingkino.pages.dev` → findfilm.ai. **(1) Centered max-width wrapper:** `.feed-sections` (~L2616) now `max-width:1400px; margin:0 auto` — anchors feed content on ultra-wide screens (verified 1920px → 1400px band, symmetric ~260px gutters). Zero effect <1400px so **mobile untouched**. Desktop-only gutter bump `@media (min-width:992px){ .feed-row-header, .feed-scroll { padding-left/right:28px } }` (≈ md:px-8). **(2) Responsive truncation:** new `feedRowLimit()` returns `FEED_ROW_LIMIT_DESKTOP=10` at `innerWidth>=992` else `FEED_ROW_LIMIT=6` (~L6607). New **`renderTruncatedRow(key)`** truncates a stashed `_FEED_FULL[key]` row to `feedRowLimit()` (Best row uses `cta:true` → `feedCtaCard()` end-cap; others → `feedSeeMoreCard()`). `renderFeedRow()` now stashes + delegates to it. Best row (`loadFeedSections` ~L6730) now keeps up to `FEED_ROW_LIMIT_DESKTOP` cards, marks them all in `renderedMovieIds` (dedup), stashes `_FEED_FULL['best']={elId:'scrollBest',cards,cta:true}`, calls `renderTruncatedRow('best')`. A debounced `resize` listener (`_feedBP`, ~L6656) re-truncates every stashed row when crossing the 992px breakpoint — no re-fetch. **(3) Non-stretch CTA:** `.feed-cta` (~L2755) `flex:1 1 240px; min-width:200px` → **`flex:0 0 240px`** (kills `flex-grow` stretch; mobile basis unchanged at 240px); `@media (min-width:992px){ .feed-cta { flex-basis:300px; max-width:320px } }` → sleek 300px card on desktop. **Verified on preview:** desktop 1280/1920 → 10 cards fill row, CTA 300px (≤320), feed centered no void; mobile 375 → fresh render 6 cards + visible see-more (`display:flex`) + 240px CTA; firing a real `resize` event re-truncates 10→6. `.feed-seemore` stays desktop-hidden (`@media min-width:769px`). (Note: `main` results grid remains its own `max-width:1200px` L825 — feed intentionally wider at 1400px per request.) |

---

## ⚡ Session (2026-07-18) — Search-Mode Toggle (Title vs Plot/AI) + Voice

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `1a411ac` | **Added a hero segmented control to switch between exact-title search and semantic plot/mood ("AI") search, plus made the existing voice dictation more prominent.** Deployed `48bc44c4.ratingkino.pages.dev` → findfilm.ai. **Markup:** `.search-mode#searchMode` (role=tablist) is the first child of `.hero-search`, holding `.sm-btn#smTitle` (`onclick="setSearchMode('title')"`, magnifier svg, `data-i18n="search.modeTitle"`) + `.sm-btn#smPlot` (`onclick="setSearchMode('ai')"`, sparkle svg, `data-i18n="search.modePlot"`). Active btn gets `.active` (purple gradient `#7c3aed→#4f46e5`). **State:** global `let SEARCH_MODE = 'title'` (~L6278). **`setSearchMode(mode)`** toggles `.active`/`aria-selected` on both btns, toggles `.mode-ai` on `#searchWrap`, swaps the placeholder (native + `#searchPhOverlay`), persists to `localStorage['rk_searchMode']`. **`searchModePlaceholder()`** returns `t('search.modePlotPh')` in ai mode else `t('search.modeTitlePh')`. **`initSearchMode()`** IIFE restores the saved mode on load. `_cycleDeskPh` now early-returns in title mode (static placeholder); rotates hints only in ai mode. **Enter-key handler** branches: ai mode + `CACHE_MOVIES.length` + `CONTENT_TYPE==='movie'` → `aiSearch(q)`, else `loadMovies(1,false)`. `applyTranslations` refreshes the mode placeholder on language change. **Voice** (already built via `toggleDesktopVoice()`/`#searchMicBtn`): in ai mode the idle mic turns purple `#a78bfa` with `@keyframes micInvite` pulse; `.search-wrap.mode-ai .search-mic-btn:not(.listening)` scoping ensures the red `#ef4444` `.listening` state always wins. **i18n** (EN + UK): `search.modeTitle` ("By Title"/"За назвою"), `search.modePlot` ("By Plot"/"За сюжетом"), `search.modeTitlePh` ("Search movies by title..."/"Пошук за назвою..."), `search.modePlotPh` ("e.g., DiCaprio on a sinking ship..."/"напр., Дікапріо на кораблі, що тоне..."). **Verified on preview:** toggle defaults to Title active; switching to Plot activates `#smPlot`, adds `.mode-ai`, placeholder → plot hint, mic goes purple-invite; Enter branches correctly (title→loadMovies, ai→aiSearch); mic listening state reads red `rgb(239,68,68)` in both modes (transition disabled before read); UK labels/placeholders swap on `switchLang('uk')`; desktop + AI-mode screenshots confirm clean segmented control. |

---

## ⚡ Session (2026-07-18) — Feed "See all" End-Cap: Mobile-Only

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `1e50e45` | **Made the horizontal-feed "See all" end-cap (`.feed-seemore`, dashed border + `→` icon, rendered by `feedSeeMoreCard(key)` L6532) mobile-only** — it read as a clunky extra tile in the desktop feed rows. Deployed `eace94a2.ratingkino.pages.dev` → findfilm.ai. Single CSS addition after `.feed-seemore-label` (~L2760): **`@media (min-width: 769px) { .feed-seemore { display: none; } }`** (exact complement of the site's `max-width:768px` mobile breakpoint). `display:none` removes the flex item from the row entirely, so no trailing empty gap on desktop; on ≤768px it stays `display:flex` (`flex:0 0 98px`). No JS/markup change — `renderFeedRow()` still appends the end-cap, CSS just governs visibility. **Verified on preview:** desktop 1280 → `getComputedStyle('.feed-seemore').display === 'none'`; mobile 375 → `display:flex`, 98×200px visible. (Note: the richer `.feed-cta` trophy card on Best Available Now is untouched — different component.) |

---

## ⚡ Session (2026-07-18) — AI Status Line (replaces 3-Pillar Trust Row)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `a120447` | **Replaced the bulky 3-column "Why trust FindFilm?" proof grid with an ultra-subtle single-line "AI status" pill** (felt too much like a marketing banner mid-scroll). Deployed `836083e5.ratingkino.pages.dev` → findfilm.ai. Markup at ~L4083 (inside `#feedSections`, between `#rowBest` and `#rowPopular`) is now `<div class="ai-status" id="trustProof" role="status" aria-live="off">` → `.ai-status-dot` (pulsing) + `.ai-status-text[data-i18n="ai.status"]`. Kept `id="trustProof"` for stability. **Copy** condensed to one string: EN **`✨ AI Engine Active: 3 Sources Merged • Unbiased Data • 100% Ad-Free`**, UK **`✨ ШІ Активний: 3 Джерела Зведені • Неупереджені Дані • Без Реклами`** — new i18n key **`ai.status`** (replaced the old `trust.title`/`trust.p1-3Title`/`trust.p1-3Text` keys in both EN + UK, now removed). **CSS** (replaced all `.trust-proof*`/`.trust-pillar*` rules ~L2760): `.ai-status` (`width:fit-content; margin:2px auto 26px` centered; glassmorphism `bg rgba(255,255,255,.02)` + `1px rgba(255,255,255,.055)` + `backdrop-filter:blur(6px)`; `border-radius:999px`; **`DM Mono` 11px**, `color:#64748b` slate-500) + `.ai-status-dot` (6px indigo-400 `#818cf8` dot, glow, `@keyframes aiStatusPulse` 1.8s — respects `prefers-reduced-motion`) + `.ai-status-text` (nowrap desktop). **@768px**: font 10px, `white-space:normal` (wraps 2 lines), dot top-aligned. **Verified on preview:** desktop pill 523×27px, mono, slate-500, centered (equal 376px gaps), pulsing indigo dot; `switchLang('uk')` swaps to Ukrainian string; mobile 375 → 351px wide, wraps to 42px, 10px, no overflow; screenshot confirms the terminal-status-bar aesthetic. |

---

## ⚡ Session (2026-07-18) — Compact FindFilm Rating Pill (Movie Details)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `f9a4086` | **Refactored the bulky full-width FindFilm local-rating badge in the movie-details modal into a compact, centered secondary pill.** Deployed `e0f71109.ratingkino.pages.dev` → findfilm.ai. In `refreshModalRatings(m)` (~L8712) the `localBadge` template was rewritten from the old `.mr.ff-local` block (`★ 5.0` + `FindFilm · 1 review`) to `<div class="ff-local-wrap"><span class="ff-local-pill"><span class="ffp-star">★</span>{avg}<span class="ffp-count">({count} {word})</span></span></div>`. Copy simplified to **"★ 5.0 (1 User Review)"**, i18n singular/plural via **`review.userReview`/`review.userReviews`** (EN `User Review`/`User Reviews`, UK `Відгук`/`Відгуки`; other locales fall back). **CSS:** removed old `.mr`, `.mr.loading`, `.mr.ff-local` rules; added `.ff-local-wrap` (`flex-basis:100%; display:flex; justify-content:center; margin-top:2px` — forces the pill onto its own line under `.mr-score-card` and centers it) + `.ff-local-pill` (`inline-flex; width:fit-content; padding:5px 12px; border-radius:999px; bg rgba(255,255,255,.05); 1px rgba(139,92,246,.32); 13px/800`) + `.ffp-star` (accent glow) + `.ffp-count` (11px cyan `#67e8f9`). **Verified on preview:** pill renders `★ 5.0 (1 User Review)`, sits below the score card (`pillBelowCard:true`), fit-content 128px centered in the 266px ratings row, no mobile overflow at 375; EN plural → "3 User Reviews", UK → "1 Відгук"/"3 Відгуки". |

---

## ⚡ Session (2026-07-18) — "Why Trust FindFilm?" 3-Pillar Proof Row

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `362f88e` | **Added a compact "Why trust FindFilm ratings?" value-prop proof row between two homepage feeds (frontend-only, `index.html`).** Deployed `b8428bfc.ratingkino.pages.dev` → findfilm.ai. New `<section class="trust-proof" id="trustProof">` inserted **inside `#feedSections`, between `#rowBest` (Best Available Now) and `#rowPopular` (Hidden Gems)** so it catches the eye mid-scroll (confirmed DOM order `rowBest → trustProof → rowPopular`). Subtle indigo→slate gradient container `linear-gradient(160deg, rgba(30,27,75,.5), rgba(15,23,42,.42))` + `1px rgba(51,65,85,.7)` border, `max-width:1200px; margin:auto` (matches `<main>`). Centered `h2.trust-proof-title` (22px) over a **3-column `.trust-proof-grid` (`repeat(3,1fr)`, collapses to 1 col ≤768px)**; each `.trust-pillar` = purple icon tile (`.trust-pillar-icon`, 46px, feather SVG — layers / shield-check / sparkle-star) + `.trust-pillar-title` + `.trust-pillar-text`. Pillars: **"3 Sources, 1 Score"**, **"Unbiased & Pure"**, **"100% Ad-Free"**. All copy i18n-keyed: **`trust.title`, `trust.p1Title`/`p1Text`, `trust.p2Title`/`p2Text`, `trust.p3Title`/`p3Text`** with EN + UK values (other locales fall back via `t()`). **New CSS** (after `.feed-seemore-label`, ~L2760): `.trust-proof`, `.trust-proof-title`, `.trust-proof-grid`, `.trust-pillar`, `.trust-pillar-icon`, `.trust-pillar-title`, `.trust-pillar-text` + `@media(max-width:768px)`. **Verified on preview:** section exists between the two feed rows, `max-width:1200px`, desktop grid = 3×364px cols with all EN pillar copy; `switchLang('uk')` swaps headline + pillar titles to Ukrainian; mobile 375 collapses to a single 321px column, section 359px wide, no page horizontal overflow; screenshots (desktop 3-col + mobile stacked) confirm the premium gradient card; console only TMDb-404 static noise. **Note:** section lives inside `#feedSections`, so it hides in TV mode / on feed-API error (same as the feed rows) — intended, it's a movies-feed proof row. |

---

## ⚡ Session (2026-07-18) — Feed-Row Truncation + "See all" End-Cap (Scroll-Fatigue Fix)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `b39b4aa` | **Capped the homepage horizontal collection rows to a single scannable row + in-place "See all" expander to cure scroll fatigue (frontend-only, `index.html`).** Deployed `703804bc.ratingkino.pages.dev` → findfilm.ai. New top-level const **`FEED_ROW_LIMIT = 6`**. Each of the 3 horizontal rows now builds its full card-HTML array, injects only the first 6 via the new reusable **`renderFeedRow(elId, key, cards)`** (stashes the full list in **`window._FEED_FULL[key] = {elId, cards}`**, reset at the top of `loadFeedSections` L6488), and when `cards.length > FEED_ROW_LIMIT` appends **`feedSeeMoreCard(key)`** — a slim dashed ghost end-cap `<button class="feed-seemore" onclick="expandFeedRow('<key>')">` (→ icon + "See all" label). **`expandFeedRow(key)`** re-renders the container from the stashed `cards` (no re-fetch, no pagination router). Wired into: **For You** (`renderForYouRow` → `renderFeedRow('scrollForYou','forYou',cards)`), **Hidden Gems / AI Curated** (`renderFeedRow('scrollPopular','popular',cards)`); **Best Available Now** slice reduced `20`→`FEED_ROW_LIMIT` and keeps its existing `feedCtaCard()` "Explore Top Rated" CTA as its own See-More affordance. The main `#movieGrid` browse grid (paginated "Showing X of Y") is deliberately left intact. **New CSS** `.feed-seemore` / `.feed-seemore-icon` / `.feed-seemore-label` (after `.feed-cta:hover .feed-cta-arrow svg`, ~L2739): `flex:0 0 98px; align-self:stretch` so the end-cap matches card height, dashed `rgba(148,163,184,.3)` border, muted→text hover with `translateY(-2px)` + icon nudge. **New i18n** `feed.seeMore` (EN "See all" / UK "Усі") + `feed.seeMoreAria` (EN/UK); other locales fall back via `t()`. **Verified on preview via mock injection:** 12 mock cards → 6 `.mini-card` + 1 `.feed-seemore` (7 children), `_FEED_FULL.popular.cards`=12; clicking `expandFeedRow('popular')` → 12 cards, end-cap gone; desktop screenshot shows the 6-card Hidden Gems row + dashed "→ See all" end-cap; mobile 375 → end-cap 98×225px (stretch-matched), row horizontally scrollable, no page-level horizontal overflow; console only TMDb-404 static noise. **Deliverable helpers to grep:** `FEED_ROW_LIMIT`, `renderFeedRow`, `feedSeeMoreCard`, `expandFeedRow`, `window._FEED_FULL`. |

---

## ⚡ Session (2026-07-18) — Value-Prop Microcopy Refresh (EN + UK i18n)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `d33858f` | **Sharpened the homepage value-proposition copy through the i18n system (no hardcoded English), EN + UK baseline (frontend-only, `index.html`).** Deployed `efcfe96f.ratingkino.pages.dev` → findfilm.ai. Four label changes, all via existing `data-i18n` keys / `t()` so languages still switch dynamically: **(1) Search placeholder** `search.ph0` — EN `"Describe a movie in your own words…"`, UK `"Опишіть фільм своїми словами…"` (the on-load resting placeholder in the `#searchPhOverlay` cycler `getDesktopPlaceholders()` L7418; ph1–ph3 examples unchanged). **(2) Hero trust text** `hero.unified` — EN `"One score from IMDb, Rotten Tomatoes, and Metacritic."`, UK `"Єдиний рейтинг з IMDb, Rotten Tomatoes та Metacritic."` (**added a NEW `uk` `hero.unified` key** — UK previously fell back to EN). Because the sources now live inside the string, **removed the redundant hardcoded `<span class="ht-src">(IMDb, RT, Metacritic)</span>` suffix** from the static `#heroTitle` markup (L3971) **and all 3 JS heroTitle renders** (`heroTitle.innerHTML = …` at L5929 + L6658/L6660). **(3) Discovery pills** (`.hero-utils`): `tonight.launch` EN `"Find a movie for tonight"` / UK `"Фільм на вечір"`; `btn.random` EN `"Surprise me with a movie"` / UK `"Здивуй мене фільмом"`. **(4) For-You refine button** `onboard.refine` (`.foryou-refine`, `onClick=openOnboardQuiz()` L4014) EN `"Improve recommendations"` / UK `"Покращити рекомендації"`. Other locales (es/fr/zh/ar) keep their own existing values or fall back via `t()`. **Verified on preview:** `t()` returns correct EN strings + `#heroTitle`.textContent = "240K+ films • One score from IMDb, Rotten Tomatoes, and Metacritic."; after `switchLang('uk')` all four render Ukrainian (heroTitle = "240K+ фільмів • Єдиний рейтинг з IMDb, Rotten Tomatoes та Metacritic.", ph0 = "Опишіть фільм своїми словами…", pills + refine localized); screenshot confirms the new pills + trust line. |

---

## ⚡ Session (2026-07-18) — Rating-Transparency Trust Pills

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `788d4f7` | **Two-state "trust pill" on feed mini-cards so users can tell a real critic-blended score from a TMDB placeholder (frontend-only, `index.html`).** Deployed `d7368944.ratingkino.pages.dev` → findfilm.ai. Replaced the old `.mini-card-score` (`★ 8.4`, plain yellow) with a stateful **`.mc-rating`** pill built by new helper **`miniRatingPill(m)`** (wired into `renderMiniCard` L6243: `const score = miniRatingPill(m)`). State detection reuses the `confidenceBadgeHTML` rule: `hasCritic = parseFloat(m.imdb)>0 || parseInt(m.rt)>0 || parseInt(m.mc)>0`. **State A — Unified** (`.mc-rating--unified`, green `#4ade80` on `rgba(34,197,94,.15)`, green border + soft glow, gold `#fde047` star, `UNIFIED` tag); **State B — TMDB fallback** (`.mc-rating--tmdb`, muted slate `#94a3b8` on `rgba(15,23,42,.86)`, `TMDB` tag). Each pill has an `.mc-rating-info` glyph (`i` in a circle) + a **contained CSS-only tooltip `.mc-rating-tip`** (shown on `:hover`/`:focus-within`, `max-width:116px` so it never triggers the `.feed-scroll overflow-x:auto` both-axis clip; `z-index:50`, dark `#0b1120` bg). Copy: Unified → "Combined critic score (IMDb, RT, Metacritic)", TMDB → "Temporary TMDB score until critic reviews arrive". Pill is keyboard-focusable (`tabindex="0"`, `role="img"`, full `aria-label`). New EN i18n keys `rating.unified`/`rating.tmdb`/`rating.unifiedTip`/`rating.tmdbTip` (others fall back via `t()`). **CSS selectors added** (replacing `.mini-card-score` block ~L2654): `.mc-rating`, `.mc-rating-star`, `.mc-rating-tag`, `.mc-rating-info`, `.mc-rating--unified`, `.mc-rating--tmdb`, `.mc-rating-tip`, `.mc-rating:hover/:focus-within .mc-rating-tip`. **Verified on preview via mock injection:** unified card → green pill + tooltip "Combined critic score (IMDb, RT, Metacritic)"; tmdb card → slate pill + "Temporary TMDB score…"; `matches(':focus-within')` true and tooltip opacity resolves to 1 (transition-disabled read); at mobile 375 both pills stay within their `.mini-card` bounds and the right-anchored tooltip stays within the viewport (no clip/overflow). |

---

## ⚡ Session (2026-07-18) — "Explore Top Rated" CTA Fills Best-Row Dead Space

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `9234d6c` | **Killed the wide-screen dead space in the "Best Available Now" row with a dynamically-sizing CTA card (frontend-only, `index.html`).** Deployed `503a72bd.ratingkino.pages.dev` → findfilm.ai. On wide monitors only ~6 cards populated `#scrollBest`, leaving ~60% of the row blank/black. Appended a **`.feed-cta` "🏆 Explore Top Rated"** card that uses `flex: 1 1 240px; min-width: 200px` to **grow and consume the leftover horizontal space** (premium `linear-gradient(135deg, rgba(49,46,129,.42), rgba(88,28,135,.20))` indigo→purple fill, `rgba(124,58,237,.28)` border, `-2px` hover lift + `.feed-cta-arrow` SVG nudge). On mobile the `.feed-scroll` overflows and the CTA collapses to a 200px end-cap in the horizontal scroller (no page-level horizontal overflow). **New JS:** `feedCtaCard()` (returns the CTA markup, near `renderMiniCard` L6236) and `exploreTopRated()` — sets `#fMinRating='8'`, enables `SORT_SRC='avg'` via `toggleSrc('avg')`, calls `applyFilters()`, and smooth-scrolls to `<main>` (reuses existing filter wiring, no new data path). Appended to the render at `#scrollBest.innerHTML = best.map(...).join('') + feedCtaCard()` (loadFeedSections L6413). New EN i18n keys `best.exploreTitle`/`best.exploreSub`/`best.exploreCta` (others fall back via `t()`). CSS block: `.feed-cta`, `.feed-cta-icon`, `.feed-cta-title`, `.feed-cta-sub`, `.feed-cta-arrow` (after `.mini-card-new-badge`). **Verified on preview:** desktop 1280 → 6 mock cards + CTA grows to 387px, row spans full 1275px container (no overflow); `exploreTopRated()` sets minRating 8 + Avg sort with no error; mobile 390 → CTA is 200px end-cap, no horizontal page bleed; screenshot shows the premium gradient CTA filling the right side. Note: `#feedSections` is `display:none` on the static preview when the feed API 404s (expected) — mock injection used to verify layout. |

---

## ⚡ Session (2026-07-18) — Ultra-Compact Modern Desktop Hero

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c317b91` | **Ultra-compact "command-palette" hero polish — reclaim vertical space so feeds sit higher (frontend-only, `index.html`).** Deployed `1b970a13.ratingkino.pages.dev` → findfilm.ai. **(1) Removed the floating `.hero-eyebrow` label** ("✨ Try AI search — describe any movie, mood, or plot"): deleted the `<p>` from `#heroSearch`, its `.hero-eyebrow` CSS (desktop L458 + mobile media-query rule), and the `hero.eyebrow` i18n key (EN only). Its intent is now merged into the **resting search placeholder** — `search.ph0` (EN) changed to `"✨ Try AI search — e.g., 'A 90s thriller with a massive plot twist'"` (the JS-driven `#searchPhOverlay` cycles ph0→ph3; ph0 is the on-load default). **(2) Slimmed the hero search input:** `.search-wrap--hero .search-input` height `56px`→**`46px`**, radius `14px`→`13px`; font-size stays 16px (readable); neon glow/box-shadow preserved. **(3) Tightened vertical rhythm:** `.hero-search` padding `10px 24px 12px`→**`4px 24px 8px`** (search now sits ~4px under the 64px sticky nav; `heroTop`=64 confirmed), gap `12px`→`10px`; `.hero-utils` margin-top `6px`→**`2px`** so the pills hug the search bar. **(4) Sleeker util pills** (`.util-pill`, "Pick for tonight"/"Choose with friends"/"Surprise me"): height `30px`→**`28px`**, border-radius `16px`→`999px` (full pill), font-weight `700`→`600`, icons pinned to 12px, hover lift softened to `-1px`. Mobile `.hero-search` also compacted (`22px 16px 16px`→`12px 16px 14px`) + dead `.hero-eyebrow` mobile rule removed. **Verified on preview (1280px desktop):** eyebrow gone, input 46px/16px, hero padding 4/8, gap 10, utils margin-top 2, pill 28px/999px/w600, `ph0` = new copy; console only TMDb-404 static noise; desktop screenshot shows the tight above-the-fold stack (search → pills → Movies/TV tabs → feed). |

---

## ⚡ Session (2026-07-18) — Remove Fresh Additions Feed Row

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `f72feae` | **Removed the "🔥 Fresh Additions" horizontal carousel entirely (frontend-only, `index.html`).** Deployed `e59ce13c.ratingkino.pages.dev` → findfilm.ai. Deleted the full `#rowFresh`/`#scrollFresh` markup block (comment + `.feed-row`), its `renderFeedSkeletons('scrollFresh', 8)` skeleton call, the `freshSorted` render block inside `loadFeedSections()`, the `freshTitle` translation line in `applyTranslations()`, and the `feed.fresh` i18n key from **all 6 language blocks** (en/es/fr/zh/ar/uk). **Preserved** the shared `const fresh` KV pool (L6401, `freshRes.value.map(fromKV)`) — it still feeds "Best Available Now" (`#rowBest`/`#scrollBest`) and `window._FEED_POOL` dedup. `#feedSections` now holds exactly **3 rows**: For You (`#rowForYou`), Best Available Now (`#rowBest`), Hidden Gems (`#rowPopular`) — clean single blank-line spacing, no orphaned wrapper divs. Updated stale comment ("For You" and discovery rows). **Verified on preview:** `preview_eval` confirms 3 feed rows, `#rowFresh`/`#scrollFresh` gone, console only TMDb-404 static noise (no JS ReferenceErrors). |

---

## ⚡ Session (2026-07-18) — Desktop Density Pass 2 (Tighter Spacing · 1200px)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `d620ef1` | **Second desktop-compaction pass — tighter vertical rhythm + narrower content column (frontend-only, `index.html`; no Tailwind — native CSS, Tailwind snippet handed to user).** Deployed `49fac5b8.ratingkino.pages.dev` → findfilm.ai. Builds on the prior polish session (`22321d2`). **(1) Condensed hero:** `.hero-search` padding `18px 24px 14px`→`10px 24px 12px` (top 18→10 so the search bar sits just under the 64px sticky nav with minimal breathing room), `gap:14px`→`12px`. **(2) Stricter max-width:** all 5 content containers `max-width:1280px`→**`1200px`** (`.header-inner`, `.hero-band`, `.filter-row-1`, `.filter-row-2`, `main`) — pulls H1 + IMDb/RT/MC badges further in from ultra-wide edges. **(3) Compacted title/stats block:** `.hero-h1` `line-height:1.25`→`1.15` + `margin:0 0 4px`→`0 0 2px`; `.hero-title` (trust badge row) `line-height:1.4`→`1.25`; `.hero-band` padding `10px 24px 8px`→`6px 24px 8px`, `gap:16px`→`14px`. **Verified on preview (reload required — server caches file):** at 1600px viewport all four rows compute width 1200 / left 198 / right 1398 (centered & aligned); `.hero-search` padding `10px 24px 12px`, gap 12px; `.hero-h1` line-height 17.25px + margin-bottom 2px; `.hero-band` padding `6px 24px 8px`; mobile 375 intact (own media-query padding preserved, 3 chips, no overlap); wide-desktop + mobile screenshots confirm the denser above-the-fold group. |

---

## ⚡ Session (2026-07-18) — Desktop Hero Layout Polish (Overlap · Whitespace · Max-Width)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `22321d2` | **Refined the desktop hero layout — 3 fixes (frontend-only, `index.html`; no Tailwind — native CSS, Tailwind snippet handed to user).** Deployed `d59336a9.ratingkino.pages.dev` → findfilm.ai. **(1) Removed text overlap:** deleted the absolutely-positioned NLP helper hint `#searchNlpHint` (`.search-nlp-hint`, `data-i18n="search.nlpHint"`, "✨ Can't remember the title? Just describe the plot!") — it sat `top:calc(100% + 7px)` below the search bar and overlapped the `.hero-utils` chip row. Removed the element **and** its dead CSS (`.search-nlp-hint`, the `.search-wrap.typing/.ai-active` fade rules, and the 768px `display:none`). Added `margin-top:6px` on `.hero-utils` for breathing room below the search bar. (`search.nlpHint` i18n keys left in all 7 langs, now unused/harmless.) **(2) Reduced vertical whitespace:** `.hero-search` padding `34px 24px 22px`→`18px 24px 14px`, `gap:16px`→`14px` so eyebrow + search + chips + Movies/TV tabs read as one compact group and the feed rises above the fold. **(3) Constrained max-width for wide screens:** changed ALL 5 content containers from `max-width:1600px`→**`1280px`** (max-w-7xl) — `.header-inner`, `.hero-band` (H1 + trust badge + IMDb/RT/MC source badges), `.filter-row-1` (Movies/TV + Filters), `.filter-row-2`, and `main` (feeds + grid) — so the H1 and rating badges no longer splay to the extreme edges; everything now shares one centered column. **Verified on preview:** at 1600px viewport all four rows compute to width 1280 / left 158 / right 1438 (perfectly aligned & centered); `#searchNlpHint` gone; `.hero-utils` margin-top 6px; `.hero-search` padding 18/24/14; mobile 375 intact (3 chips, no overlap, own media-query padding preserved); wide-desktop + mobile screenshots. |

---

## ⚡ Session (2026-07-18) — Compact Hero Trust Badge (Stats Condense)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `e4d7de0` | **Condensed the hero stats/trust block into a single-line muted trust badge (frontend-only, `index.html`; no Tailwind — native CSS, Tailwind snippet handed to user).** Deployed `dadab867.ratingkino.pages.dev` → findfilm.ai. Replaced the old 4-line `.hero-band-copy` block — `.hero-title` (`#heroTitle`, big 900-weight "240,000 films. / 3 sources. 1 rating." with `.c-p`/`.c-o`/`.c-y` colored numerals) **plus** the `.hero-sub` explanatory paragraph (`data-i18n="hero.subtitle"`) — with one ultra-compact row: **`240K+ films • Unified AI Rating (IMDb, RT, Metacritic)`**. `#heroTitle` **kept** (JS rewrites it) but restyled: `.hero-title` now `font-weight:700`, `font-size:13px` (desktop) / 12/11.5/11px at the 768/430/375 breakpoints, `color:var(--muted)`, `display:inline-flex; flex-wrap:wrap` single line. Accents kept subtle: `.c-p` "240K+" purple (weight 800), `.c-o` "Unified AI Rating" orange; new `.ht-dot` (faint `rgba(148,163,184,.45)` bullet separator) + `.ht-src` (dim `rgba(148,163,184,.6)` "(IMDb, RT, Metacritic)"). `.hero-sub` element **removed** (its `hero.subtitle` i18n keys left in place, now unused/harmless). **JS:** both `#heroTitle` rewrite sites updated to emit the compact format — the language/`applyTranslations` path (~L5890, `240K+`/`150K+` + `t('hero.films')`/`t('hero.shows')` + `t('hero.unified')`) and `setContentType()` (~L6597/6599 Movies/TV branches). New EN i18n key `hero.unified`="Unified AI Rating" (other langs fall back via `t()`). `.how-ratings-link` ("How ratings work" micro-modal trigger) retained directly beneath. **Verified on preview:** desktop 1280 → 13px single line (18px tall); mobile 375 → 11px single line (15px tall, fits, no wrap); Movies↔TV toggle keeps compact copy ("240K+ films…"/"150K+ shows…"); `.hero-sub` gone; purple/orange accents confirmed; desktop + mobile screenshots show the tight above-the-fold hierarchy (feed rises higher). |

---

## ⚡ Session (2026-07-18) — Compact Utility Chips (Hero Discovery Row)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `0a5a180` | **Refactored the hero `.hero-utils` utility row into a modern compact chip slider (frontend-only, `index.html`; no Tailwind — native CSS, Tailwind snippet handed to user).** Deployed `9bcf5d3f.ratingkino.pages.dev` → findfilm.ai. **(1) Dedup:** removed the **Voice** pill (`toggleDesktopVoice()` — mic already lives in `#searchMicBtn`) and **Watchlist** pill (`openWatchlist()` — bookmark already in header) from `.hero-utils`, leaving **3 discovery chips**: Pick for tonight (`openWizard()`), Choose with friends (`openGroupPicker()`), **Surprise me** (`.util-pill--accent` → `randomMovie()`, keeps `.rnd-spark`). Both removed handlers are still invoked elsewhere (search mic, header bookmark) so nothing breaks. Added `role="group" aria-label="Quick discovery actions"` on the row; chip SVG icons shrunk to 13–14px. **(2) Single scrollable row:** `.hero-utils` now `flex-wrap:nowrap` + `overflow-x:auto` + `-webkit-overflow-scrolling:touch` + `justify-content:safe center` (centers when the 3 chips fit, scrolls without left-clip when they overflow on narrow screens); **scrollbar fully hidden** (`scrollbar-width:none`, `-ms-overflow-style:none`, `.hero-utils::-webkit-scrollbar{display:none}`) — YouTube/Spotify chip-slider feel. **(3) Compact chip styling:** `.util-pill` → `flex-shrink:0` + `white-space:nowrap`, height 30px (was 36px), padding `0 12px` (was `0 15px`), border-radius 16px (was 20px), gap 6px, font 12px; `.util-pill--accent` neon gradient preserved. Mobile `@media(max-width:768px)`: `.hero-utils{gap:7px;justify-content:safe center}`, `.util-pill{height:29px;padding:0 11px;font-size:11.5px}`. `randomMovie()` (~L7916) spin selector `.util-pill--accent` unchanged. **Verified on preview:** exactly 3 chips render, `flex-nowrap`/`overflow-x:auto`/`scrollbar-width:none`/`safe center` computed; desktop (1280) row centered & fits (not overflowing), mobile (375) overflows to horizontal scroll with 0px scrollbar height (Surprise me peeks off the right edge); Surprise me retains accent; desktop + mobile screenshots. |

---

## ⚡ Session (2026-07-18) — iOS PWA Install UX (2-Stage Native-Look Flow)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `dc0e1ba` | **Rebuilt the iOS "Add to Home Screen" install prompt into a friction-free 2-stage flow (frontend-only, `index.html`; no Tailwind — native CSS, Tailwind snippets handed to user).** Deployed `1c26b96e.ratingkino.pages.dev` → findfilm.ai. Replaced the old text-heavy bottom banner (`.ios-pwa-prompt` slide-up bar with `#iosPwaClose`/`#iosPwaSteps`/`.ios-pwa-desc` + per-browser `pwa.safariTip`/`pwa.chromeTip` instructions) with: **Stage 1 — native-look "fake OS alert":** centered `#iosPwaPrompt` card (+ new `#iosPwaBackdrop`) styled like an iOS system alert — 62px app icon (reused `#iosG` gradient SVG), headline `pwa.addToHome` ("Add **FindFilm.ai** to Home Screen", `data-i18n-html` so the `<span>` renders), one blue primary `#iosPwaAdd` (`pwa.addBtn` "Add"), tiny gray `#iosPwaNotNow` ("Not now"). **Stage 2 — text-free visual simulation:** new full-screen `#iosPwaSim` modal (`.ios-sim`) containing a CSS-only phone mock (`.ios-sim-phone`) that loops a 5s GPU-friendly animation (`@keyframes simTap`/`simSheet`/`simSharePulse`/`simRowHi`, all transform/opacity) — a tap ring (`.sim-tap`) presses the highlighted Safari **Share** icon (`.sim-share`), then the share sheet (`.sim-sheet`) slides up and the **Add to Home Screen** row (`.sim-row-add`) highlights; `prefers-reduced-motion` freezes it with the sheet open. **JS (near `showIosPwaPrompt` ~L10021):** `showIosPwaPrompt()`/`hideIosPwaPrompt()` now also toggle the backdrop; new `openIosSim()` (hides Stage 1, shows Stage 2), `closeIosSim()`, `dismissIosPwa(e)` (sets `rk_ios_pwa_dismissed`, 15-day cooldown). **Interactions wired via inline `onclick` in markup (NOT `addEventListener`)** — critical because the async **Skimlinks** affiliate script re-renders DOM (wraps the "FindFilm.ai" brand text) and was wiping listeners bound in `initIOSPrompt()`; inline handlers survive. `initIOSPrompt()` (~L10159) trimmed to guards + `data-browser` + cooldown + auto-show (`showIosPwaPrompt` after 3500ms; 500ms under `#pwa-debug`). ESC listener (~L9814) closes Stage 2 first, else Stage 1. Header `#btnInstall` + `#mobileInstallBanner` still call `showIosPwaPrompt` unchanged. **i18n:** added `pwa.addToHome`/`pwa.addBtn` to all 7 langs; removed now-dead `pwa.title`/`pwa.desc`/`pwa.chromeTip`/`pwa.safariTip`. **Verified on preview (`#pwa-debug`):** Add-button + whole-card tap → Stage 2 opens & Stage 1 hides; Not-now dismisses + sets cooldown (no Stage 2); backdrop/X/ESC close correctly; UK localization renders ("Додати FindFilm.ai на головний екран"); single `#iosPwaSim`/`#iosPwaPrompt`, no dup IDs; console clean (only static-preview TMDb 404 noise); screenshots of both stages (native alert + share-sheet simulation). |

---

## ⚡ Session (2026-07-15) — Trust Signals, Feed Hierarchy & SEO (UX Audit Part 2)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `e87bc40` | **Rating transparency + feed hierarchy + SEO semantics (frontend-only, `index.html`; no Tailwind — native CSS, Tailwind snippets handed to user).** Deployed `e01dd88d.ratingkino.pages.dev` → findfilm.ai; live curl confirms `hero-h1`/"Start here tonight"/"Hidden Gems"/"How ratings work" + `/api/cache/status` returns a real `timestamp`. **(1) Rating transparency — "How ratings work" micro-modal:** new `.how-ratings-link` (ⓘ pill) in the `.hero-band` opens `#ratingsInfoModal` (+ `#ratingsInfoBackdrop`) via `openRatingsInfo()`/`closeRatingsInfo()` (added after `updateFilterCount` ~L8236). Modal explains the IMDb+RT+Metacritic blend with two tiers — `.ri-dot-full` "Full Critic Data" (green) / `.ri-dot-early` "Early Metadata" (gray, "newer titles may temporarily show TMDB-only scores until full reviews drop"). ESC listener (~L9670) extended to close it. **Catalog-freshness stamp:** `loadCatalogFreshness()` (fire-and-forget in `init()` ~L10230) fetches `/api/cache/status` (KV `last-sync`), parses `.timestamp`, renders `↻ {relative}` in `#heroUpdated` (hero band) + fills `#riUpdated` in the modal via `relativeUpdated(d)` (mins/hrs/days/date buckets). CSS `.ri-backdrop`/`.ri-modal`/`.ri-head`/`.ri-title`/`.ri-close`/`.ri-body`/`.ri-tiers`/`.ri-tier`/`.ri-dot*`/`.ri-updated` after `.sbadge.mc` (~L738); `.how-ratings-link`/`.hero-updated` after `.hero-sub`. **(2) Feed hierarchy — dominant primary row + rename:** top row `#rowForYou` renamed **"🌙 Start here tonight"** (i18n `feed.forYou` EN updated; applyTranslations L5629 sets it) and given class `.feed-row--primary` (framed purple gradient band, 18px gradient-clip title, 158px cards) so it dominates. Middle row `#rowPopular` renamed **"💎 Hidden Gems"** (`feed.hiddenGems`): removed old `#rowPopularTitle` dynamic "🧠 AI Curated: {theme}" title; the daily `CURATED_THEMES[dayIdx].label` now shows in a `#rowPopularTheme` badge (set in `loadFeedSections` ~L6270). Visual order = Start here tonight → Best Available Now → Hidden Gems → Fresh Additions. **(3) SEO semantics:** added one `<h1 class="hero-h1" data-i18n="hero.h1">FindFilm — AI Movie Assistant & Unified Ratings</h1>` in the hero band (kept `#heroTitle` "240,000 films…" as the JS-driven tagline below it); all four feed-row titles converted `<span>`→`<h2 class="feed-row-title">` (added `margin:0` reset); `hero.subtitle` EN rewritten to a stronger value-prop paragraph. New i18n EN keys: `hero.h1`, `ratings.howLink/title/body1/tierFull/tierEarly/updated/updatedMins/updatedHrs/updatedDays`, `feed.best/bestBadge/hiddenGems` (other langs fall back to EN via `t()`). `ratings.body1/tierFull/tierEarly` use `data-i18n-html` (contain `<strong>`). **Verified on preview:** exactly 1 `<h1>`, 4 feed `<h2>`s in order, `.feed-row--primary` on rowForYou, modal opens/closes (ESC + backdrop + X) with `<strong>` rendered + 2 tiers, seeded-card screenshot shows the framed dominant "Start here tonight" vs plain "Best Available Now". |

---

## ⚡ Session (2026-07-15) — Hero Declutter & UI Hierarchy (UX Polish)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `8d11f28` | **Above-the-fold declutter — dominant search, utility row, filters drawer (frontend-only, `index.html`; no Tailwind — native CSS, Tailwind snippets handed to user).** Deployed `ccb45174.ratingkino.pages.dev` → findfilm.ai. **(1) Slim sticky header:** removed the inline `#searchWrap`, `.btn-tonight`, `.btn-group`, `.btn-random` from `.header-inner`; header now = logo · spacer · `.btn-search-toggle` (search icon) · `#btnInstall` · `.btn-watchlist` · `.lang-switch`. Made `.btn-search-toggle` visible at base (`display:flex`, 40px, was `display:none`). Deleted orphaned `.btn-random`/`.btn-tonight`/`.btn-group` CSS + `@keyframes randomShimmer`/`aiAuraPulse` (~L423-482); kept `@keyframes randomSpin`, now applied via `.util-pill--accent.spinning .rnd-spark`. **(2) New hero band** `<section class="hero-search" id="heroSearch">` inserted right after `</header>` (scrolls away with page): `.hero-eyebrow` microcopy ("✨ Try AI search — describe any movie, mood, or plot"), the relocated `#searchWrap` **intact** (all inner IDs unchanged: `#searchInput`/`#aiIcon`/`#searchPhOverlay`/`.search-icon`/`#searchMicBtn`/`#searchNlpHint`/`#searchSuggestions`) enlarged via `.search-wrap--hero` (56px input), and `.hero-utils` row of 5 `.util-pill`s → Voice (`toggleDesktopVoice()`), Pick for tonight (`openWizard()`), Choose with friends (`openGroupPicker()`), **Surprise me** (`.util-pill--accent` → `randomMovie()`), Watchlist (`openWatchlist()`). `randomMovie()` (~L7703) spin selector updated `.btn-random`→`.util-pill--accent`. **(3) Filters bar slimmed** to `.ct-toggle` (Movies/TV `#ctMovies`/`#ctTV` inline) + `<button class="btn-filters" onclick="openFilters()">` with live badge `<span class="filters-count" id="filtersCount">`. **(4) Filters drawer** (mirrors watchlist `.wl-*` pattern) — `#filtersBackdrop` + `<aside class="filters-drawer" id="filtersDrawer">` (right slide-out, `translateX(110%)`→`.open` `translateX(0)`); `.fd-header`/`.fd-body`/`.fd-footer`; body holds the **moved** `#genrePills`, `#fCountry`, `#fMinRating`, sort buttons `#btnIMD/#btnRT/#btnMC/#btnAVG` (all IDs preserved → `loadGenres`/`setGenre`/`setContentType`/`toggleSrc`/`applyFilters` unchanged); footer `.fd-reset` (`resetAllFilters()`+`updateFilterCount()`) / `.fd-apply` (`closeFilters()`). **(5) New JS** (after `closeWatchlist` ~L8036): `openFilters()`/`closeFilters()` (`.open` toggle + guarded body scroll-lock, only restores overflow if movie `#overlay` not open), `updateFilterCount()` (counts `ACTIVE_GENRE`, `#fCountry`, `#fMinRating`, `SORT_SRC`; toggles `.filters-count.on`) — called inside `setGenre`/`setContentType`/`toggleSrc`/`applyFilters`; ESC listener (~L9452) extended to close the drawer; `toggleSearch()` desktop branch repointed to `window.scrollTo({top:0,behavior:'smooth'})` + focus `#searchInput`. **(6) i18n EN** (fallback covers other langs): `btn.random`→"Surprise me", `tonight.launch`→"Pick for tonight", `group.launch`→"Choose with friends"; new keys `util.voice`/`util.watchlist`/`hero.eyebrow`/`filter.filters`/`filter.genre`/`filter.reset`/`filter.showResults`. **(7) CSS** added before `/* FILTER BAR */`: `.hero-search`/`.hero-eyebrow`/`.search-wrap--hero`/`.hero-utils`/`.util-pill`(+`--accent`)/`.btn-filters`/`.filters-count`/`.filters-backdrop`/`.filters-drawer`/`.fd-*`; 768px mobile block rewritten (dead search/tonight/group/filter-row-2 rules removed; hero-utils wraps, drawer `width:min(400px,92vw)`). **Verified on preview:** DOM (1× `#searchInput` in hero, 5 util-pills, drawer holds all 4 sort btns + country + min-rating), drawer open/close + body-lock + count badge (RT persisted sort → shows "1"), all handlers resolve, desktop + mobile 375 screenshots (drawer near-full-width on mobile). |

---

## ⚡ Session (2026-07-15) — Trust Signals & UX Clarity (Stage 2 Final Polish)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `421993f` | **Three trust/clarity polish features on the vanilla stack (`index.html` only; no Tailwind — implemented natively, Tailwind snippets handed to user separately). Deployed `71f6b127.ratingkino.pages.dev` → findfilm.ai; live curl confirms `confidenceBadgeHTML`/`conf-full`/`conf-early`/`has-tip`/`mcr-spark`/tooltip strings present.** **(1) Confidence badges (data-quality signal on cards + modal):** new helper `confidenceBadgeHTML(m)` (index.html ~L6527, just before `avgBadgeHTML`) returns a pill — `✓ Full Critic Data` (`.conf-full`, green) when `imdb\|rt\|mc > 0`; else `TMDB Rated` (`.conf-tmdb`, cyan) when `tmdbVotes >= FEED_QUALITY.minVotes` (60); else `Early Metadata` (`.conf-early`, gray). Each has a `title=` tooltip explaining the tier. Wired into `renderCardHTML()` movie-info block (after `.movie-meta`, before `whyReasonHTML`) and into `refreshModalRatings()` (appended as `<div class="mr-conf">` inside the populated `.mr-score-card`). CSS `.conf-badge`/`.conf-full`/`.conf-tmdb`/`.conf-early`/`.mr-conf` after the `.cr.mc-*` rules (~L778). **(2) Pure-CSS nav tooltips (zero JS):** `.has-tip` class + `data-tip` attr on the two header CTAs — `.btn-tonight` → "Find a movie for right now", `.btn-group` → "Pick a movie with friends" (markup ~L3393-3400). CSS `.has-tip{position:relative}` + `::after` (pill: dark `rgba(13,0,32,.97)` bg, violet border, Montserrat 10.5px) + `::before` (caret) shown on `:hover`/`:focus-visible`, after `.btn-group:hover` (~L482); `prefers-reduced-motion` guard. **(3) For You explanation sparkle:** the reason label already existed (`renderMiniCard` `opts.reason` → `.mini-card-reason`, fed by `genRecommendReason()` — only used by `renderForYouRow()`); added a `<span class="mcr-spark">✨</span>` prefix (index.html:5974) + `.mcr-spark` CSS (after `.mini-card:hover .mini-card-reason` ~L2529) so labels like "Fan of Nolan"/"Top Action Pick"/"90s Thriller" read as AI match explanations. **Verified on preview:** `confidenceBadgeHTML` returns conf-full (critic), conf-tmdb (120 votes), conf-early (12 votes / zero) with correct labels; demo `renderCardHTML` card shows green "✓ FULL CRITIC DATA" pill; tooltip `::after` resolves `content:"Find a movie for right now"` + `opacity:1` on hover (screenshotted); `renderMiniCard` output contains `mcr-spark`; console clean (only expected static-preview TMDb 404 noise). **Tailwind deliverable snippets** for badge/tooltip/reason handed to user. No backend/D1/sync-worker changes. |

---

## ⚡ Session (2026-07-15) — UI Polish: Neon Share Button + Cinematic Loader

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `15494ef` | **Two visual upgrades on the vanilla-CSS stack (`index.html` only; project has no Tailwind — implemented natively, Tailwind snippets handed to user separately).** **(1) Charismatic Share button (`.btn-shr`, CSS ~L1244, markup L3699 `<button class="btn-shr" onclick="openShare()">`):** replaced the muted purple-outline pill (the core viral-loop CTA that was blending in) with a neon "AI action" — `linear-gradient(120deg,#22d3ee,#7c3aed,#d946ef)` (cyan→violet→magenta) w/ `background-size:200% 200%`, near-black text `#0b0713` for contrast, uppercase Montserrat 800. **Always-on** `@keyframes shrGlow` (breathing dual cyan+magenta `box-shadow`) + `shrFlow` (gradient drift) + `shrSheen` (light-sweep via `::before`). **Hover** = `transform:scale(1.06)` + `filter:brightness(1.08) saturate(1.15)` — deliberately on `filter` (not box-shadow) so it never clashes with the breathing animation's box-shadow. Adds `:active` scale-down, `:focus-visible` cyan ring, `@media (prefers-reduced-motion)` guard (static glow), and touch override (`@media (hover:none)` ~L2075 now `transform:none;filter:none` to keep the gradient, not the old flat purple). **(2) Cinematic loader (replaces plain-text spinners):** new JS helper `cineLoaderHTML(label)` (before `renderWizard()` ~L8543) returns a glowing SVG **film reel** (ring + hub + 6 spoke-holes, `url(#cineGrad)` cyan→purple, dual `drop-shadow`) that spins via `@keyframes cineSpin` (2.6s linear) above a **flickering** neon caption (`@keyframes cineFlicker` — film-gate opacity dip + cyan/purple `text-shadow`); `role="status" aria-live="polite"`, label `esc()`-escaped (XSS-safe against i18n). CSS `.cine-loader`/`.cine-reel`/`.cine-text` after `.wiz-loading` (~L918) + `prefers-reduced-motion` guard. Wired into `runWizard()` (~L8565, "Finding your perfect picks…" `wiz.loading`) and `runGroupPicker()` (~L8703, "Finding the perfect overlap…" `group.loading`), replacing `<div class="wiz-loading">`/`<div class="group-loading">` text. SVG+CSS only, no external assets. Old `.wiz-loading`/`.group-loading` rules kept (still used for empty/`needTwo` text states). **Verified on preview:** computed styles (gradient/color/box-shadow/animation-name), both button states + loader screenshotted, `hasSvgCircles:8`, label HTML-escaping, no console errors. **Deployed** (`627b3cd1.ratingkino.pages.dev` → findfilm.ai); live curl confirms `shrGlow`/`shrSheen`/`cineLoaderHTML`/`cine-reel`/`@keyframes cineSpin` present. **Punchier caption alts offered (not applied):** "Rolling the reels…" / "Rolling cameras…" / "Now screening your matches…". |

---

## ⚡ Session (2026-07-14) — Feed Quality Gate: "Best Available Now" vs "Fresh Additions"

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `1acb2d9` | **Feed ranking upgrade — filter "thin" metadata + split quality vs recency (frontend-only, `index.html`).** Problem: the homepage mixed freshness with quality; new low-vote titles cluttered "For You" and weakened trust in AI curation. **Data reality:** all 119 `/api/cache/new-releases` movies have `imdb/rt/mc = null` (sync-worker deliberately skips OMDb), 99/119 have <100 TMDB votes (median 19) — so a literal "exclude if `critic_score` null" would empty the feed. Chose a **confidence heuristic** using signals we have. **(1) Modular quality helpers** (after `scoredForProfile()` ~L5709): tunable `const FEED_QUALITY = {minVotes:60, minScore:6.0, requireDirector:true, priorVotes:60, priorMean:6.3}`; `isThinRecord(m,cfg)` → thin if blank director, OR (no critic data AND (`tmdbVotes<minVotes` OR `tmdbScore<minScore`)); real `imdb/rt/mc>0` always trusted (critic data is a **bonus, not a gate**); `qualityScore(m,cfg)` → critic-avg-or-tmdbScore base, Bayesian vote-confidence damping `conf=votes/(votes+priorVotes)` toward `priorMean`, `+0.5` critic bonus. **(2) Preserve confidence fields:** `fromKV()` (~L5872) + `fromDiscover()` (~L5895) now carry `tmdbScore`/`tmdbVotes` (previously dropped) so the client can judge confidence; display unchanged. **(3) New row + reorder:** added `#rowBest`/`#scrollBest` ("🏅 Best Available Now" + "Certified by ratings & votes" badge, hardcoded English like other feed titles); DOM order now **`#rowForYou` → `#rowBest` → `#rowPopular` (AI Curated) → `#rowFresh`**. **(4) `loadFeedSections()` refactor (~L6009) pool-first:** fetch fresh (KV→`fromKV`) + curated (TMDB discover→`fromDiscover`) via `Promise.allSettled`, build `window._FEED_POOL=[...fresh,...curated]` deduped **first**, then render in priority order each honoring `renderedMovieIds`: **For You** (`renderForYouRow()`) → **Best** = `fresh.filter(!isThinRecord).filter(!dup).sort(qualityScore desc).slice(0,20)` rendered with visible score (`avg: tmdbScore.toFixed(1)`) → **AI Curated** = themed discover `slice(0,20)` (independent source, untouched) → **Fresh** = `[...fresh].sort(year desc)` thin-allowed, `{showNew:true}` NEW badge. Each success branch now resets `row.style.display=''` (fixes a row staying hidden after a prior empty/failed load). **(5) For You strict-filter:** `renderForYouRow()` (~L5995) adds `.filter(m => !isThinRecord(m))`. Rationale: newest 2026 titles are low-vote (thin) so they naturally stay in **Fresh**, higher-confidence titles surface in **Best** — clean split, no duplicate cards. **Verified on preview:** helper edge cases (blank dir→thin, votes<60 no-critic→thin, votes≥60+score≥6→not-thin, weak score→thin, any critic→not-thin), `qualityScore` ranks 800-vote/7.5 above 5-vote/8.0 (damping works), DOM order `rowForYou,rowBest,rowPopular,rowFresh`, mock render → Best=[high-conf ids], Fresh=[thin ids w/ NEW], AI-Curated dedups a duplicate id out, **zero cross-row dupes**, all rows `display:block`, Best card shows "★ 7.8". **Against live 119-movie cache:** 25 pass `!isThinRecord` (Best non-empty but meaningfully smaller); tunability confirmed — `minVotes:200` drops passable to 12 (one-line threshold change shifts Best/Fresh membership). **Deployed** `npx wrangler pages deploy` → live; curl confirms `#rowBest`/"Best Available Now"×5 + `isThinRecord`/`qualityScore`/`FEED_QUALITY` present. No backend/D1/sync-worker changes. |

---

## ⚡ Session (2026-07-14) — Stage 2 Pass 2: "Movie Pitch" (Shared Voting + Discussion, Cloudflare D1)

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `81136b5` | **Stage 2 Pass 2 — "Movie Pitch": the first persistent, cross-device social feature.** Turn any movie into a shareable `/pitch/:id` link where friends vote 👍/🤷/👎 (live tallies) and leave comments. Introduces **Cloudflare D1** (`findfilm-pitch`, binding `DB`) + ~3s polling (no WebSockets). **Infra:** `schema.sql` (new) — 3 tables `pitches(id PK 8-char base62, movie_id, title, year, poster, created_at)` / `votes(pitch_id, voter, vote CHECK yes\|maybe\|no, created_at, PK(pitch_id,voter))` / `comments(id AUTOINC, pitch_id, name, body, created_at)` + `idx_votes_pitch`/`idx_comments_pitch`; created via `npx wrangler d1 create findfilm-pitch` + applied `--remote --file=schema.sql`; `wrangler.toml` adds `[[d1_databases]] binding="DB" database_name="findfilm-pitch" database_id="261cc44d-36e9-4913-a1c9-b61e1aed949e"`. **Backend (`functions/api/[[path]].js`):** route dispatch after `/fit-summary` — `POST /pitch → handlePitchCreate`, `/pitch/* → handlePitchSub(rest,…)`. Handlers at EOF, all D1 via parameterized `.bind()` (never interpolate), each with local `pitchJson()`: `genPitchId(8)` (base62 via `crypto.getRandomValues`); `handlePitchCreate` (validates `movieId` int + `title`≤200, `INSERT OR IGNORE` with retry-once on PK collision, returns `{id}`, guard `if(!env.DB) 503`); `handlePitchSub` (validates id `/^[A-Za-z0-9]+$/` sliced 16; GET→`pitchGet`, POST `/vote`→`pitchVote`, POST `/comment`→`pitchComment`, else 404); `pitchTallies(id,env)` (`GROUP BY vote` → `{yes,maybe,no,total}`); `pitchGet` (SELECT pitch or 404 "Pitch not found", tallies, comments `LIMIT 200 DESC` → `{id,movie:{movieId,title,year,poster},votes,comments}`); `pitchVote` (voter≤64 + vote∈yes/maybe/no, verify pitch exists, **upsert** `ON CONFLICT(pitch_id,voter) DO UPDATE` → one vote/person, returns fresh tallies); `pitchComment` (name≤40 default "Guest", body≤500 required + control-char strip, cap 200/pitch→429, returns `{ok:true,comment}`). **Pitch page (`pitch/index.html`, new standalone, clones `/tv/` shell — dark, blurred `#bg`, `noindex`, English-only, self-contained CSS+JS IIFE):** `getPitchId()` (`/\/pitch\/([A-Za-z0-9]+)/`), anon voter `localStorage ff_pitch_voter` (`crypto.randomUUID`), remembered choice `ff_pitch_vote_<id>`; `init()` GET `/api/pitch/:id` → `renderMovie` (poster via `posterUrl(p,size)` handling TMDB-path-or-full-URL, blurred backdrop), parallel `loadTrailer` (TMDB `videos` → YouTube click-to-play thumb `#playThumb`/`playTrailer()` injects autoplay iframe) + `loadFit` (POST `/api/fit-summary` → `#fitBlock` 3 rows, hidden on error); vote bar `#voteBlock` (3 `.vote-btn[data-v]` w/ `#cntYes/#cntMaybe/#cntNo`, `.sel` highlight), `window.vote()` optimistic + persist; comments `#cmtList` + `window.sendComment()` (name `ff_pitch_name`); `poll()` every 3000ms re-renders tallies + merges comments (only re-renders list when count changes), **paused on `document.hidden`** via `visibilitychange` + immediate poll on resume; `esc()` escapes all user strings. **Routing:** `_redirects` adds `/pitch/*  /pitch/  200` (mirrors `/tv`; static assets under `/pitch/` take precedence). **Entry point (`index.html`):** `#sharePitch` button in `#sharePanel` after `#shareCast` (violet accent `.share-pitch`, two-line label + spinner + `.loading`/`.copied` states, reset in `openShare()`); `pitchToFriends()` (after `copyLink()` ~L9093) guards `ACTIVE_MOVIE`, POST `/api/pitch {movieId,title,year,poster}`, builds `${location.origin}/pitch/${id}`, copies via clipboard (legacyCopy fallback), swaps button to "✓ Link copied — send it!"; i18n ×6 langs `share.pitch`/`pitchSub`/`pitchCopied`/`pitchFail`. **Verified:** D1 remote lists 3 tables; **live curl** (findfilm.ai/api/pitch) — create `{id}`, GET fresh `votes:{0}`+`comments:[]`, vote yes→`yes:1`, same voter no→`no:1` (upsert, no double-count), 2nd voter maybe→`total:2`, comment persists, bogus id→404; live `/pitch/:id` serves page (200, noindex, all element IDs, title "FindFilm.ai — Movie Pitch"); preview confirms `pitch/index.html` JS parses clean (`window.vote/sendComment/playTrailer` defined) + main app `pitchToFriends`/`#sharePitch`/`t('share.pitch')` all present, no SyntaxError. ⚠️ Browser MCP was disconnected this session → interactive click/poll verification deferred (logic mirrors proven `/tv` pattern + curl covers the API path). ⚠️ If `DB` binding fails to attach via `wrangler.toml` on future deploys, bind in Cloudflare **Pages → Settings → Functions → D1 bindings** (`DB`→`findfilm-pitch`). |

---

## ⚡ Session (2026-07-14) — Stage 2 Pass 1: Onboarding Quiz, Group Picker, Spoiler-Free Fit Summary

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `09eb6a0` | **Stage 2 "Retention & Social" Pass 1 — three no-database features on the existing vanilla stack (`index.html` + `functions/api/[[path]].js` + KV `MOVIES_CACHE` + Workers AI llama-3.3-70b). Reuses the `.wiz-overlay`/`.wiz-modal` modal pattern and the `rk_taste_v1` taste profile.** **(A) Taste Onboarding Quiz (cold-start):** 5-question single-choice quiz seeds the taste profile on first visit so "For You" lights up immediately. `ONBOARD_QUESTIONS` (pace/ending/realism/tone/era — each option carries a `genres:{}` weight map using TMDB genre names incl. 'Science Fiction'), state `ONBOARD_STATE`/`ONBOARD_STEP`. Overlay `#onboardQuizOverlay .onboard-quiz-overlay` w/ `#onboardProgress` dots + `#onboardBody`. Fns (all after `runGroupPicker`, ~L8618): `startOnboardFromIntro`/`openOnboardQuiz`/`closeOnboardQuiz`/`onboardOverlayClick`/`onboardSelect(qKey,optKey)` (auto-advance)/`onboardGoStep`/`_onboardProgressHTML`/`renderOnboardQuiz`/`finishOnboardQuiz`/`finishOnboardDone`. `finishOnboardQuiz()` writes `p.prefs={pace,ending,realism,tone,era}` + seeds `p.genres` weights + bumps `p.total` past `TASTE_THRESHOLD`, sets `localStorage.rk_onboard_quiz_done='1'`, renders "All set!" done step (`.onboard-done`) with disabled Letterboxd "coming soon" row (`.onboard-lb`) + gradient `.onboard-finish` button. **`getTasteProfile()` extended** with non-breaking `prefs:{}` default (+ full genres/directors/total validation). Trigger: first-visit intro CTA replaced with `.fv-cta` "Personalize in 30s" (`onclick="startOnboardFromIntro()"`) + `.fv-skip-link` "Skip — just browse". Re-entry: `.foryou-refine` chip in the For You row header (`onclick="openOnboardQuiz()"`). **(B) Group Picker (taste overlap):** input 2–5 people's tastes as free text → LLM finds the catalog intersection. Backend **`POST /api/group-picker`** → `handleGroupPicker(request,env,cors)` (`[[path]].js` ~L1067): sanitizes `body.people` (2–5 strings ≤120 chars), loads `new-releases` catalog, llama-3.3-70b (temp 0.2, max_tokens 1400) system="group movie-night matchmaker … maximize *shared* appeal", parses `{results:[{id,overlap,appeals}], groupSummary}`, validates ids against catalog, caps 6, returns `{ ids, reasons(=overlap text), appeals(=person labels), groupSummary, message }`. Frontend: header `.btn-group` (cyan, users-group SVG, `onclick="openGroupPicker()"`, mobile icon-only) after `.btn-tonight`; overlay `#groupOverlay .group-overlay` → `#groupBody`; state `GROUP_PEOPLE=['','']`; fns `openGroupPicker`/`closeGroupPicker`/`groupOverlayClick`/`_syncGroupInputs`/`addGroupPerson`(max 5)/`removeGroupPerson`(min 2)/`renderGroupInputs`/`runGroupPicker` (~L8446). `runGroupPicker()`: `_syncGroupInputs()`, needs ≥2 (else `t('group.needTwo')`), POST → resolves `data.ids` against **`CACHE_MOVIES`** (wizard pattern), pushes picks into `MOVIES`, maps `data.reasons`→`_aiMatchReasons`/`data.appeals`→`_aiMatchTags`, renders `.group-summary` header + `renderCardHTML()` cards into `.group-results` (3-col, 1-col mobile). CSS: `.group-modal`/`.group-people`/`.group-person`/`.group-add`(dashed cyan)/`.group-find`(cyan gradient)/`.group-summary`/`.group-restart`. **(C) Spoiler-Free Fit Summary (movie modal):** on-demand LLM block "For you / Skip if / The experience", KV-cached, visually distinct from synopsis. Backend **`POST /api/fit-summary`** → `handleFitSummary(request,env,cors,waitUntil)` (~L1205): body `{id,title,year,genres,overview}` (client sends what it has → no TMDB subrequest); KV cache `fit:{id}` in `MOVIES_CACHE` → returns `{...data,cached:true}` on hit; miss → llama-3.3-70b (temp 0.3, max_tokens 350, "NEVER reveal plot twists/fates/ending"), parses `{forYou,skipIf,experience}` (each cleaned ≤160 chars), `waitUntil`-writes with `expirationTtl 60*60*24*30` (30-day TTL), returns `{...payload,cached:false}`. Frontend: block after `#mDescToggle` — `#mFitLbl` ("SPOILER-FREE FIT") + `#mFitSummary` w/ 3 `.fit-row` (`.fit-for` 👍 `#fitFor` / `.fit-skip` ⏭️ `#fitSkip` / `.fit-vibe` ✨ `#fitVibe`). `refreshFitSummary(m)` + `_renderFitSummary(m,data)` (before `populateModal`): sessionStorage `ff_fit_{id}` cache-first, `.fit-loading` skeleton, POST `/api/fit-summary` `{id,title,year,genres,overview:m.desc}`, race-guard `ACTIVE_MOVIE.id===m.id`, hides `#mFitLbl`+`#mFitSummary` on error/empty. Called from `openMovie()` after `populateModal(m)`. CSS: `.fit-summary` (indigo linear-gradient panel, `rgba(129,140,248,0.28)` border), `.fit-row`/`.fit-ico`/`.fit-role` (color variants #86efac/#fca5a5/#c4b5fd)/`.fit-val`, `.fit-loading` shimmer, `@keyframes fitFade`/`fitShimmer`. **i18n:** ~41 keys ×6 langs (en/es/fr/zh/ar/uk) — `modal.fit*` (5), `group.*` (12), `onboard.*` quiz keys (24 incl. `q.pace/ending/realism/tone/era` + 15 option labels). **Verified on preview** (mocks + screenshots, console clean): quiz seeds `prefs`+genres (Drama:8/Comedy:8…)+total4>threshold3+`rk_onboard_quiz_done=1`; Group Picker renders groupSummary+3 cards+overlap reasons+appeals chips; Fit Summary renders 3 rows, sessionStorage cache blocks refetch (calls stay 1), block hidden on API error. **Live `curl` confirmed:** `POST /api/group-picker` → ids/reasons/appeals/groupSummary; `POST /api/fit-summary` → `{forYou,skipIf,experience,cached:false}` then `cached:true` on repeat (KV working). ⚠️ **Pass 2 (deferred):** Movie Pitch (shared voting/comments) needs Cloudflare D1 + polling + `/pitch/` page — outlined in plan, not implemented. |

---

## ⚡ Session (2026-07-14) — Stage 1 AI Features: Vibe Search, Tonight Wizard, Why-Match Tags

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `2495f35` | **Stage 1 "must-have" AI features — three trust/choice-paralysis additions on the existing closed-world `/api/ai-search` 119-movie catalog.** **(F1) Vibe Search & natural negative filters:** new `parseVibeQuery(query)` (`index.html`, before `aiSearch()`) regex-extracts exclusion clauses `/\b(?:no\|not\|without\|avoid\|except\|minus)\s+([^,.;]+)/gi` → `{ cleanQuery, exclude[] }` (clauses stripped from cleanQuery so they don't double as positive signal, deduped, ≤8, each ≤40 chars). `aiSearch()` now POSTs `{ query: cleanQuery, exclude }`. Backend `handleAISearch()` (`functions/api/[[path]].js`) reads/sanitizes `exclude` from body, injects a **HARD EXCLUSIONS** block into the user prompt + system-prompt instruction "never recommend a movie whose tone/content matches any hard exclusion; prefer omitting borderline titles." ⚠️ Closed-world/no-runtime-field limit: duration/numeric excludes are soft LLM hints only; theme/vibe/genre excludes are honored. **(F2) "What Should I Watch Tonight?" wizard:** header launcher `.btn-tonight` (`onclick="openWizard()"`, before `.btn-random`, mobile icon-only). New overlay `#wizardOverlay .wiz-overlay` (z-250, between movie-modal z-200 and share z-300) → `.wiz-modal` w/ `#wizProgress` dots (`.wiz-dot`/`.wiz-dot.done`) + `#wizBody`. State `WIZARD_STATE{mood,time,company}` / `WIZARD_STEP` / `WIZ_STEPS` / `WIZ_OPTIONS` (mood ×6, time ×3, company ×4 — each `{key,emoji,q}` w/ English query fragment). Fns: `openWizard`/`closeWizard`/`wizardOverlayClick`/`wizardSelect(key,val)` (stores + auto-advances)/`wizGoStep(n)`/`wizardRestart`/`_wizProgressHTML`/`renderWizard`/`runWizard()`. `runWizard()` composes `"A ${mood.q} movie, ${time.q}, good for ${company.q}"`, runs it through `parseVibeQuery`, POSTs to `/api/ai-search`, resolves top-3 `data.ids` against **`CACHE_MOVIES`** (or `data.movies` for actorQuery branch via `fromTMDb`), pushes picks into `MOVIES` so a card click resolves in `openMovie()`, populates reason/tag maps, renders 3 cards via `renderCardHTML()` into `.wiz-results` (`grid-template-columns:repeat(3,1fr)`, 1-col mobile bottom-sheet). `openMovie()` dismisses `#wizardOverlay` (like the actor-overlay pattern). **(F3) "Why This Matches" tags:** new `_aiMatchTags` Map (`tmdbId → ["Slow-burn mystery",…]`) next to `_aiMatchScores`/`_aiMatchReasons`. `handleAISearch()` system+user prompts request per-result `"tags": [2-3 labels, 1-3 words each]`; parsing loop builds `tags{}` (each `String(t).slice(0,26)`, `.slice(0,3)`); response adds `tags` field (both main and actor-search branches). `renderCardHTML()` builds `whyTagsHTML` chips injected after `whyReasonHTML`; new `.ai-why-tags`/`.ai-why-tag` CSS (indigo-tinted pills, 9.5px, after `@keyframes aiWhyFadeIn`). Empty Map on normal browsing → no chips (no clutter). `aiSearch()` clears/populates `_aiMatchTags` in both branches. i18n: 24 wizard/tonight keys ×6 langs (`tonight.launch`, `wiz.qMood/qTime/qCompany`, `wiz.step` w/ `{n}`/`{total}` vars, `wiz.back/results/restart/loading/empty`, `wiz.mood.*` ×6, `wiz.time.*` ×3, `wiz.company.*` ×4). Verified on preview: `parseVibeQuery` excludes extraction, tag chips render (3 chips) on AI cards + absent on normal cards, full wizard flow (step nav + auto-advance + back + loading + error + 3-card results w/ reasons+chips, desktop 3-col + mobile bottom-sheet), no JS syntax errors. Live `curl` confirms `tags[]` per result + `exclude` accepted. |

---

## ⚡ Most Recent Session (2026-07-13) — Cast to TV: Leanback Receiver + State Machine + QR Fallback

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `124d369` | **Cast to TV upgrade — second-screen experience, not a mirror.** Four parts. **(1) Action clarity:** share `#shareCast` button restructured to two-line layout — bold title `#castBtnText` (`share.cast` = "Cast Trailer to TV") + `<small>` `#castBtnSub` (`share.castSub` = "Watch trailer & AI rating on the big screen"); TV icon `.cast-ico-tv` + hidden stop icon `.cast-ico-stop` + `.cast-spinner` (`#castSpinner`). **(2) State machine `_castSetState(state)`** (`index.html` ~L7680): `idle` / `connecting` (adds `.connecting`, spinner shown via `.share-cast.connecting .cast-spinner{display:block}`, `disabled=true`) / `connected` (`.connected`, solid `var(--cyan)` bg, stop icon, "Connected — Tap to Disconnect" + "Casting to your TV" sub). `castToTV()` rewritten: if already `.connected` → `_castDisconnect()` (terminates `_castConn`); else builds `tvUrl = ${location.origin}/tv/${ACTIVE_MOVIE.id}`, `_castSetState('connecting')`, `new PresentationRequest([tvUrl]).start()` with 12s `_castTimer` → QR fallback on timeout; on success wires `close`/`terminate` listeners back to idle; catch differentiates user-cancel (`NotAllowedError`/`AbortError` → silent idle) vs failure (→ QR). No Presentation API → `openCastQr()` directly. **(3) QR failsafe modal** `#castQrOverlay` (z-index 500) / `.cast-qr-modal`: `openCastQr(url)` renders via vendored **MIT qrcode-generator** (inlined `var qrcode=function` before main `<script>`, ~L3453) → `qrcode(0,'M').addData(url).make().createSvgTag({cellSize:6,margin:2,scalable:true})` into `#castQrCode`; `#castQrLink` + `copyCastTvLink()` (`#castQrCopy`, `.copied` state). `closeCastQr()`/`castQrOverlayClick()`. **(4) New `/tv/index.html` Leanback receiver** (standalone, ~12KB, NOT a mirror): fullscreen dark, `#bg` blurred backdrop (`blur(34px) brightness(0.42)`, `.ready` fade-in), centered unified rating `.unified`/`#uNum` (replicates `calcAvg` via `unifiedRating(r)` + `scoreColor(v)`), autoplay muted trailer `#player` iframe, `#srcChips`, `#overview`, `#brand` watermark. `getMovieId()` reads `/tv/(\d+)` path OR `?m=`; fetches `/api/tmdb/movie/{id}?append_to_response=videos,external_ids` + `/api/omdb?i={imdb_id}`; `showError()` fallback. **Routing:** `_redirects` rewrites `/tv/*  /tv/  200` (200 = rewrite, URL stays `/tv/:id`). ⚠️ Destination is canonical `/tv/` **not** `/tv/index.html` — the latter 308-redirects to `/tv/`, which broke the internal rewrite (served root SPA index.html instead). Static assets under `/tv/` still take precedence, so the rule only fires for dynamic `/tv/:id`. i18n keys added ×6 langs: `share.cast`, `share.castSub`, `share.castConnecting`, `share.castConnectedSub`, `share.lookingDevices`, `share.castConnected`, `share.castNone`, `cast.qrTitle`, `cast.qrSub`, `cast.qrCopy`. Verified: state text/class/disabled swaps, QR SVG renders (178×178, scannable, screenshot), TV page serves at live `/tv/27205` (Inception — TMDB proxy returns title/backdrop/imdb_id/trailer key `cdx31ak4KbQ`). |

---

## ⚡ Session (2026-07-13) — Actor Filmography Dedupe

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `ca6a1dd` | **Fix: duplicate cards in actor filmography grid** — `openActorProfile()` (`index.html` ~L7293) mapped `combined_credits.cast` straight to cards, but TMDB returns one object per credit/role so the same title recurs (multi-episode TV, dual cast+crew, recurring award-show appearances) — e.g. "Golden Globe Awards" ×4, "Jimmy Kimmel Live!" ×2 rendered as separate cards. Fix: after the `poster_path` filter, collapse into a `Map` keyed by `` `${c.media_type}:${c.id}` `` (`_seenFilm`, keeps movie vs TV id namespaces distinct), then `Array.from(_seenFilm.values())` before the existing `popularity` sort — sort/render logic otherwise unchanged. Verified via real `openActorProfile()` flow with a stubbed `tmdbGet` returning 8 dupe-laden credits → exactly 3 unique cards (no-poster item filtered, sort order 90→80→50 intact). |

---

## ⚡ Most Recent Session (2026-07-11) — Synopsis Overflow: Grid Blowout Fix

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `132af4c` | **Fix: synopsis text overflowing off-screen as one continuous line (persisted after `80b4ce7`)** — The prior `80b4ce7` wrap/clamp fix was correct on `.m-desc` itself but the real defect lived in its parent grid. `.m-body` is `display:grid; grid-template-columns:1fr 300px` (`index.html` ~L1076); the desktop `.m-left`/`.m-right` grid items (~L1079-1080) lacked `min-width:0` (only the mobile `@media` override at ~L1870 had it). Default `min-width:auto` let a wide child inside `.m-left` (the `#similarScroll` horizontal `.feed-scroll` and/or the trailer `iframe`) force the `1fr` track past the modal width → `.m-desc` then laid out at that oversized width and the synopsis rendered as a single non-wrapping horizontal line running off the viewport (no clamp/button visible because the element was wider than its text). Fix: add `min-width:0` to desktop `.m-left` and `.m-right` so the `1fr` track can shrink and inner scrollers scroll instead of expanding the track. Verified via the **real** `openMovie()` flow (not isolated textContent): `docScrollW === winW` (no horizontal page overflow), `.m-desc` constrained to 595px desktop / 323px mobile, clamp `-webkit-line-clamp:4` active (`clientH 95 < scrollH 143`), `#mDescToggle` "Read more" appended + visible, `toggleSynopsis()` expand→"Show less"/collapse→"Read more" both correct. Lesson: earlier preview test measured `.m-desc` in isolation with `.open` pre-applied, so it missed the sibling-driven grid blowout — always drive the real `openMovie` path. |

---

## ⚡ Most Recent Session (2026-07-09) — Synopsis "Read More" + Wrap Fix

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `80b4ce7` | **Modal synopsis wrap fix + Read more/Show less** — `.m-desc` (`#mDesc`, the About synopsis, `index.html` ~L1086) gained `overflow-wrap:anywhere; word-break:break-word` so no long token can push the modal layout off-screen. Long text now collapses to 4 lines via a new `.m-desc.clamped` (`display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden`) with a subtle toggle `<button class="m-desc-toggle" id="mDescToggle" onclick="toggleSynopsis()">` (new HTML after `#mDesc` ~L3368). New JS: `_setupSynopsisClamp()` runs after every synopsis text set (all three branches of `refreshDescTranslation()` — English/no-desc, cached translation, async translation) and measures `scrollHeight > clientHeight` to decide whether to keep the clamp + show the toggle (adds `.has-more` for tight 6px spacing) or drop it for short text; `toggleSynopsis()` flips the `.clamped` class + swaps button label. New i18n keys `modal.readMore` / `modal.showLess` (6 languages). Verified via preview: long→clamp+"Read more", toggle→"Show less"/expand, short→no button, 400-char unbroken token→no horizontal overflow. |

---

## ⚡ Most Recent Session (2026-07-09) — Genre Filter Fix

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `e0889f1` | **Fix: genre/country/rating filters looked broken** — Root cause was NOT the fetch: `setGenre(id)` → `applyFilters()` → `loadMovies(1,false)` → `fetchPage()` already appended `with_genres` correctly (verified against live `/api/tmdb/discover/movie?with_genres=27` → all Horror), `tryCache()` already bypassed the KV cache when a genre is set, and the grid re-rendered with filtered results. The disconnect: `loadMovies()` (`index.html` ~L5732 + ~L5847) only hid the discovery feed rows (`#feedSections`: For You / Fresh / Masterpieces) and scrolled `#movieGrid` into view **when a search query was present** (`if (sq)`). Selecting a genre (no query) left the unfiltered feed rows pinned above the grid and never scrolled down → the filter appeared to do nothing. Fix: new shared `_browseFilter = !!(sq \|\| ACTIVE_GENRE \|\| _country \|\| _rating > 0)` flag now drives both the feed-hide and the scroll-into-view (mirroring search behavior); clearing to "All" (`_browseFilter` false) restores the feed with no scroll. `_isFiltered` (count-row "searching" class) now derives from `_browseFilter \|\| AI_SEARCH_ACTIVE`. Same fix also repairs the identical latent issue for Country + Min-Rating filters. |

---

## ⚡ Most Recent Session (2026-07-09) — Modal History Stack & Back Button

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `5b76e35` | **Modal view-history stack + Back button UX** — Deep `Movie ➔ Actor ➔ Movie ➔ Actor` navigation now has a modern Back step alongside the X close. New state after `TRAILER_OPEN` (`index.html` ~L4709): `VIEW_STACK` (`[{type:'movie'\|'actor', id}]`), `CURRENT_VIEW`, `_navBack` flag. Helpers (~L7204): `_recordNavigation(view)` pushes the outgoing view when navigating deeper / resets the trail on a fresh open from grid/search / consumes a pending Back re-render via `_navBack`; `_updateBackBtns()` toggles `.show` on `#mBack`/`#actorBack` when `VIEW_STACK.length>0`; `goBack()` pops the last view, sets `_navBack=true`, and re-opens it in place (`openMovie`/`openActorProfile`). Wired: `_recordNavigation({type:'movie',id})` at the top of `openMovie()` (after the `if(!m)` resolve, before the infinite-loop clean-switch), `_recordNavigation({type:'actor',id})` at the top of `openActorProfile()`. Unified `closeModal()` now closes BOTH overlays, clears the stack, resets `CURRENT_VIEW`; `closeActorProfile()` removed entirely; `actorOverlayClick()` (backdrop) + both modal X buttons call `closeModal()`. `popstate` handler also clears the stack. New Back buttons (← chevron SVG, `<button class="m-back" id="mBack"/"actorBack" onclick="goBack()">`) top-left of both modals, X stays top-right. CSS `.m-back` (base ~L871: absolute top/left 12px, 36×36 blur circle, `display:none`; `.m-back.show{display:flex}`; hover → accent + scale; mobile ~L1846 → 44×44). |

---

## ⚡ Most Recent Session (2026-07-09) — Interactive Actor Avatars, Filmography Modal & AI Actor Search

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `fe917ab` | **Clickable actor avatars** — `castPhotos` (`[{id,name,photo}]`) now carries real TMDB `person_id`, added in `mergeMovieData()` (`index.html` ~L5148) and `enrichOne()` (`sync-worker.js` ~L277). `refreshModalDetails()` (`index.html` ~L6718) restructured: each actor is its own clickable `<button class="m-starring-actor" onclick="openActorProfile(id)">` (avatar+name together); actors without an `id` (pre-existing KV-cached data) degrade to a non-interactive `<span class="m-starring-static">` until the next sync. CSS reworked from overlapping-avatar-stack to per-actor chips: `.m-starring-actor`, `.m-starring-static`, `.m-starring-sep`, `.m-starring-name` (base ~L873, mobile override ~L1829 — negative-margin overlap rule removed). |
| `fe917ab` | **Actor Filmography Modal** — New nested overlay `.actor-overlay`/`#actorOverlay` (`z-index:400`, stacks above the main `.overlay` at 200 and `.share-panel` at 300 — first nested-modal precedent in the codebase). Opens via `openActorProfile(personId)` (`index.html`, near `closeModal()`): fetches `/person/{id}` + `/person/{id}/combined_credits` via the existing generic `tmdbGet()` proxy (zero backend changes needed), shows photo/name/bio, and renders filmography using the **existing** `renderCardHTML()` `.movie-grid` component (inherits Unified Ratings + AI hover states for free). New `fromPersonCredit(raw)` normalizer (`index.html`, next to `fromTMDb()`) — needed because `combined_credits.cast[]` mixes movie/TV via `raw.media_type`, unlike `fromTMDb()` which reads the global `CONTENT_TYPE`. `closeActorProfile()` guards `document.body.style.overflow` so closing the actor overlay doesn't re-enable scroll if the main movie modal is still open underneath; wired into `closeModal()` alongside the existing `closeShare()` call. New `TIMG_W185` image-size constant. Mobile: bottom-sheet slide-up (`@media max-width:768px`, mirrors `.overlay` mobile pattern). New i18n key `actor.filmography` (6 languages). |
| `fe917ab` | **AI Search actor-query support** — `_parseIntent()` (`functions/api/[[path]].js` ~L259) extended with a 3rd intent value `actor_search` + `actor_name` field. New `_actorMovies(actorName, env)` helper (~L305, next to `_keywordsToGenreIds()`): 2 direct TMDB calls (`/search/person` → `/person/{id}/movie_credits`, same one-off-fetch pattern as the existing `/discover/movie` call), filters `vote_count>=20`, top 12 by `vote_average`. `handleAISearch()` (~L746) now calls `_parseIntent()` unconditionally at the top; on `actor_search` intent with a resolved actor, branches into a dedicated flow — bypasses the closed-world `CACHE_MOVIES` KV catalog entirely (an actor's real filmography is almost never a subset of the ~119-movie AI-search cache), generates "why recommended" reasons via a small scoped LLM prompt (same model, mini catalog of ≤12 candidates), and returns `{ actorQuery:true, personName, movies, reasons, suggestedRefinements, message:null }`. Any failure (intent parse, actor not found, reason-gen) falls through unchanged to the existing catalog-embedding flow — zero behavior change for non-actor queries. Frontend `aiSearch()` (`index.html` ~L6197) branches on `data.actorQuery`: pushes raw TMDB movies through the existing `fromTMDb()` + `MOVIES.push()` pattern (safe here since `movie_credits` never returns TV items, matching `fromTMDb()`'s `CONTENT_TYPE==='movie'` assumption), sets `_aiMatchReasons`, and shows the typewriter banner via new i18n key `ai.foundForActor` (6 languages, e.g. en `"Top movies starring {name}"`). |
| `be1ba47` | **Fix: Starring row invisible on homepage feed** — Root cause of "actor features not visible in live UI": the 119 homepage feed movies come from KV pre-marked `enriched:true` but their data predates the `castPhotos` feature (KV never re-synced), so `castPhotos` is absent. `openMovie()` (`index.html` ~L6485) skips `enrichNow()` for `enriched` movies, so `mergeMovieData()` never ran → `refreshModalDetails()` hid the Starring row (`if (m.castPhotos?.length)`) → clickable actors never rendered for any homepage movie. Added a backfill block in `openMovie()`: for any `enriched` movie lacking `castPhotos`, fetch `/movie/{id}?append_to_response=credits` via `tmdbGet()`, populate `castPhotos` (with `person_id`) + `actors`, then `refreshModalDetails(m)`. Self-healing — stops firing once the nightly sync repopulates KV with `castPhotos`. No extra fetch for movies that already have `castPhotos` (verified: only `/recommendations` fires from `loadSimilarMovies`). |
| `0784274` | **Infinite-loop UX (Movie ➔ Actor ➔ Movie ➔ Actor)** — Filmography grid cards already call `openMovie(id)` via `renderCardHTML()`'s `onclick`, and `populateModal()` already resets all per-movie state (ratings, cast, watch providers, trailer iframe `src=''`+`.active` removal, reviews, similar section) on every switch. The only broken piece was z-index layering: `openMovie()` opens `#overlay` (z-index 200) but the actor overlay `#actorOverlay` (z-index 400) stayed on top, hiding the new movie modal. Fix: `openMovie()` (`index.html` ~L6454) now dismisses the actor overlay when open (Option A clean-switch) — clicking a filmography card seamlessly reveals that movie's modal, enabling endless Movie➔Actor cycling. Single reused `#overlay`+`#actorOverlay` elements (no modal stacking/leak); shared 0.22s opacity transitions crossfade smoothly; body scroll stays locked throughout (`openMovie` re-sets `overflow:hidden`). TV items from `combined_credits` enrich correctly via `doEnrich()`'s `isTV ? 'tv' : 'movie'` endpoint. Verified full 5-step loop + fresh-cast reset via preview mock injection. |

---

## ⚡ Most Recent Session (2026-07-09) — "Starring" Row with Micro-Avatars

All commits on `main`. Deployed via manual `wrangler pages deploy` (no git-integration auto-deploy).

| Commit | Feature |
|--------|---------|
| `004cdb5` | **Top-2 cast micro-avatars in modal hero** — New `castPhotos` field (`[{name, photo}]`, top 2 cast members) populated alongside existing `actors` in `mergeMovieData()` (`index.html` ~L5147, frontend live-enrichment) and `enrichOne()` (`sync-worker.js` ~L276, nightly cron). Passthrough/default added to `fromTMDb()`, `fromDiscover()`, `fromCache()` (`index.html`) and `basicMovie()` (`sync-worker.js`) so un-enriched movies simply render nothing until populated. New `<div class="m-starring" id="mStarring">` in modal hero (`index.html` ~L3252), between `#aiMatchPill` and `.m-ratings-row`. Render logic inline at the top of `refreshModalDetails()` (`index.html` ~L6694): shows overlapping circular avatars (`<img>` when `profile_path` exists, else 2-letter initials fallback `<div class="m-starring-initials">`) + `"Starring: Name1, Name2"` label, single-line with ellipsis truncation; `display:none` (no reserved space) when `castPhotos` is empty, avoiding CLS. New i18n key `modal.starring` in all 6 languages. CSS: `.m-starring`, `.m-starring-avatars`, `.m-starring-avatar`, `.m-starring-initials`, `.m-starring-names` (base rules ~L872 + `@media (max-width:768px)` override ~L1814 with smaller avatars/gaps). Existing `actors` string array (used by the Details/Cast row) left untouched. |

---

## ⚡ Most Recent Session (2026-07-08) — Mobile Modal Overflow Fix + AI Match Reasons Restored

All commits on `main`. Deployed live via manual `wrangler pages deploy` (see **Deployment**
section below — this project has **no git-integration auto-deploy**, discovered this session).

| Commit | Feature |
|--------|---------|
| `8548c7c` | **Mobile modal overflow fix** — Root cause: `.m-body { display:grid }` gives its columns (`.m-left`/`.m-right`) an implicit `min-width:auto`, so wide descendants (long cast list, `.provider-chip` "Where to Watch" buttons, `.vpn-banner` text) forced the column wider than the viewport instead of wrapping; `.modal{overflow:hidden}` then silently clipped the overflow instead of showing a scrollbar. Fixed by adding `min-width:0` to `.m-left`/`.m-right` inside `@media (max-width:768px)` (`index.html` ~L1781-1782), plus `overflow-wrap/word-break:break-word` on `.meta-item span, .provider-chip span`. `.providers-row`/`.awards` already had `flex-wrap:wrap` and needed no changes once the parent stopped over-expanding. |
| `8548c7c` | **Restored AI "why recommended" labels on similar movies** — `loadSimilarMovies()` (`index.html` ~L6587) rewritten to build a light card-view object per TMDB recommendation (`poster`→full URL, `avg`→string, `genres`) and call the shared `renderMiniCard(card, { reason: matchInsight(m, raw), listName:'Similar', style })` helper instead of hand-rolling markup — restoring the heuristic (non-LLM) match-reason logic (`matchInsight()`/`calcMatchScore()`/`AIM_VIBES`, `index.html` ~L6398-6435, originally built for the retired vertical `.aim-list` UI) via the already-built-but-unused `.mini-card-reason` CSS component (static always-visible subtitle on mobile, hover tooltip on desktop). `renderMiniCard()` gained an optional `opts.style` param (backward-compatible) to preserve the staggered fade-in animation. |

---

## ⚡ Most Recent Session (2026-07-08) — Mobile Movie Modal Compact Redesign

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `535aa39` | **Compact mobile movie modal** — Mobile hero area (rating box, full-width trailer toggle, stacked watch-provider buttons, full-width Share/Watchlist) condensed to fit poster/title/rating/actions + start of trailer without scrolling. `_refreshStreamingCtAs()` (`index.html` ~6862) success path now emits `<span class="stream-on-lbl">` + provider `<a class="btn-stream">` wrapped in a new `<div class="stream-row">`, with visible label moved into `<span class="btn-stream-label">` and an `aria-label` added per link (a11y-safe when label is hidden on mobile). Loading/disabled fallback branches unchanged. New i18n key `stream.streamOn` ("Stream on:") added to all 6 languages (en/es/fr/zh/ar/uk). CSS — all scoped to `@media (max-width:768px)`, desktop untouched (`#streamingCtAs{display:contents}` at L912 passes new wrappers through as flex items of `.m-actions`): rating card (`.mr-score-card`) now single-line inline pill (`flex-direction:row`, smaller fonts, `.mr-breakdown` gets a left divider); `.btn-trailer`/`.btn-shr`/`.btn-wl-modal` become small `order:1-3` auto-width pills (34px height); `.stream-on-lbl` (order 4) + `.stream-row` (order 5, horizontally scrollable, `.btn-stream` 42×42px icon-only via `.stream-row .btn-stream` specificity override) replace the old full-width stacked provider buttons; `.btn-stream`/`.btn-stream-disabled` fallback (no providers / still loading) keeps full-width readable style. General spacing: `.m-backdrop` 110→90px, `.m-info-strip` padding/margin tightened, `.m-meta-col` padding-top 22→16px, `.m-left` padding-top 10→8px. |

---

## ⚡ Most Recent Session (2026-07-06) — Conversational Query Refinement Chips

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `c62a5da` | **Conversational query refinement (dynamic chips)** — Backend `handleAISearch()` now returns `suggestedRefinements` (3-4 short, 1-3 word follow-up tweaks e.g. "Darker tone", "More recent", tailored to the query + returned movies), sanitized/deduped/capped at 4 (30-char hard cap). API response now `{ ids, reasons, suggestedRefinements, message }`. Frontend `renderFollowUps(query, dynamicChips)` (pre-existing static keyword-pool function, `index.html` ~5872) now prefers AI-generated chips passed from `aiSearch()`, falling back to the static `_followUpPool()` heuristic only when the backend supplies none. Chip icon changed `↳`→`↺` on `.ai-sug-chip` to match new spec. Reused pre-existing `applyFollowUp()` click-to-search logic unchanged (appends chip to `_lastQuery`, re-triggers `aiSearch()`) — no new CSS needed, `.ai-sug-chip`/`.ai-suggestions` styling (bordered pill, hover lift, `chipFadeIn` animation) already existed from the earlier follow-up-chips feature. |

---

## ⚡ Most Recent Session (2026-07-06) — AI "Why Recommended" Match Reasons

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `e620a3e` | **AI "why recommended" match reasons** — Backend `handleAISearch()` (`functions/api/[[path]].js`) system/user prompts now ask the LLM for a personalized `reason` (max 10-15 words) per movie, returned as `{ results:[{id,reason}], message }` (backward-compat fallback to legacy `{ids:[...]}` shape). Parsing dedupes/validates ids against catalog, caps at 20, sanitizes `reason` (strips newlines, caps 140 chars). `max_tokens` 400→1600. API response now `{ ids, reasons, message }`. Frontend: new `_aiMatchReasons` Map (tmdbId → reason string), cleared alongside `_aiMatchScores` in `resetAllFilters()`, `clearAISearch()`, `applyFilters()`, and start of `aiSearch()`; populated in `aiSearch()` after `buildMatchScores()`. `renderCardHTML()` renders `.ai-why-reason` pill (✨ sparkle + italic text) under the title/meta row when a reason exists. CSS: `.ai-why-reason`, `.ai-why-spark`, `.ai-why-text` (2-line clamp), `@keyframes aiWhyFadeIn`. |

---

## ⚡ Most Recent Session (2026-07-06) — AI Loading Micro-copy + Rating Tooltip

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `4275155` | **AI loading micro-copy** — `getThinkingPhrases()` now returns 4 phrases (indices 0–3, dropped 4). English `ai.thinking.0-3` updated to: "Analyzing your prompt…" / "Scanning 240,000+ films…" / "Calculating unified ratings…" / "Finding the perfect matches…". Cycle interval `startThinkingText()`: 2600 → 1800ms. Fade CSS unchanged (`.ai-banner-text { transition: opacity 0.22s, transform 0.22s }` / `.fading { opacity:0; translateY(5px) }`). |
| `f5cb18a` | **Unified rating breakdown tooltip** — `#rtip.rtip` (`position:fixed` on `<body>`, escapes `.movie-card { overflow:hidden }`). Triggered by `onmouseenter`/`onmouseleave`/`ontouchstart` on `.rb.avg` badge. `avgBadgeHTML()` updated to inject `data-mid` + handlers. Functions: `showRatingTooltip(mid,el)`, `hideRatingTooltip()`, `toggleRatingTooltip(mid,el)`, `_buildRtipRows(m)`. Shows IMDb (yellow `#F5C518`), RT (red `#ff7055`), MC (green/amber/red by score), TMDB fallback (blue). Viewport-clamped + flip-below-if-no-room-above. Document click listener dismisses on outside tap (mobile). CSS: `.rtip`, `.rtip.show`, `.rtip-header`, `.rtip-row`, `.rtip-src`, `.rtip-imdb`, `.rtip-rt`, `.rtip-mc-good/mid/bad`, `.rtip-tmdb`, `.rtip-val`, `.rtip-denom`. `.rb.avg` gets `pointer-events:auto` to override `.poster-ratings { pointer-events:none }`. |

---

## ⚡ Most Recent Session (2026-07-05) — Mobile Modal UX + Project Memory

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `fda50d0` | **Project memory** — `CLAUDE.md` (auto-loaded every session, defines HANDOFF.md protocol). `.claude/settings.json` Stop hook: checks `last_handoff_commit != HEAD`, outputs reminder, self-terminates once HANDOFF.md is at HEAD. |
| `61fe1da` | **llms.txt** — AEO/GEO file at `https://findfilm.ai/llms.txt`. H1 + blockquote summary, feature bullets, data sources, limitations. Served as static file by Cloudflare Pages. |
| `61a0af1` | **Similar movies horizontal scroll** — `loadSimilarMovies()` rewritten: renders `mini-card` poster strip directly into `#similarScroll` (`.feed-scroll.m-similar-scroll`), replacing vertical `aim-list` inside `ai-matches-wrap`. `_SIM_SKEL` const for skeleton. `#similarLbl` now shown/hidden alongside scroll. `openMovie()` adds `.m-body?.scrollTo({top:0,behavior:'instant'})` after `populateModal()`. `.m-similar-scroll` CSS: removed `display:block;overflow-x:visible` overrides that defeated `.feed-scroll`. Mobile: `.trailer-wrap` → `aspect-ratio:16/9; padding-bottom:0; height:auto`. |
| `94bb0d6` | **Aggressive mobile hero compaction** — Hero section −130px on 375px phones; ABOUT now above fold. `.m-backdrop` 160→110px. `.m-info-strip` margin-top −52→−28px. `.m-poster` 80→66px. `.m-meta-col` padding-top 58→22px. `.m-title` 18→16px. Rating card: `.mr-avg-num` 36→24px, `.mr-hero-lbl` hidden, padding 6/9px. `.m-orig` margin 14→3px. `.m-ratings-row` margin 14→5px. Buttons reordered via CSS `order`: Trailer(1)\|Watchlist(2) row 1, Streaming(3) full-width row 2, Share(4) full-width row 3. `.m-actions` now `display:flex;flex-wrap:wrap;gap:6px`. |

---

## ⚡ Most Recent Session (2026-07-04) — Product Hunt Pre-Launch Polish

All commits on `main`, all live on https://findfilm.ai.

| Commit | Feature |
|--------|---------|
| `840cd31` | **Session continuity** — `saveSession()` / `restoreSession()` hook into `applyFilters()`, `toggleSrc()`, `clearAISearch()`, `init()`. Persists query/genre/country/rating/sort to `sessionStorage['ff_session']`. |
| `addfadb` | **NordVPN affiliate CTA** — `.btn-nordvpn` in `_refreshStreamingCtAs()` (all 3 branches). Affiliate URL: `https://go.nordvpn.net/aff_c?offer_id=15&aff_id=151623&url_id=902`. `vpn.nordvpn` i18n key in all 6 languages. Footer disclosure added. |
| `3cc2e62` | **Animated NLP placeholder** — `#searchPhOverlay` span (hides native `::placeholder`), `_cycleDeskPh()` cycles 4 strings with fade. `initDesktopPlaceholder()` starts the 3.8s interval. `.search-nlp-hint` bar below search. All 6 languages. |
| `d70b67d` | **Empty + error states** — `_showNoResultsState()`, `_showErrorState()`, `resetAllFilters()`, `retryLastFetch()`. HTML: `#emptyResetBtn`, `#emptyRetryBtn`. CSS: `.state-btn`, `.state-btn-retry`. `applyTranslations()` updated to re-apply correct i18n on lang change. |
| `a0c1629` | **Search suggestion pills** — `#searchSuggestions` glass dropdown on empty-input focus. `getSuggestions()`, `renderSuggestionPills()`, `showSuggestions()`, `hideSuggestions()`, `_applySuggestion()`, `initSearchSuggestions()`. Uses `mousedown` (not `click`) to fire before `blur`. Hidden on mobile. |
| `a8b2153` | **Mobile modal UX** — `.modal` becomes flex column (`overflow: hidden`) on ≤768 px. `.m-body` scrolls independently (`flex:1; overflow-y:auto; min-height:0`). `.m-close` already 44×44 px. Inline `.btn-nordvpn` hidden on mobile. New `<a class="m-nordvpn-footer" id="mNordvpnFooter">` sticky bottom bar: full-width, `min-height:44px`, bold, `box-shadow` above. Desktop: `display:none`. |
| `a5b6533` | **Search state machine + CLS fix** — `showSuggestions()` now guards `inp.value.length > 0 \|\| IS_LOADING \|\| AI_SEARCH_ACTIVE`. `_cycleDeskPh()` adds same fetch guards. Focus handler also checks `!IS_LOADING && !AI_SEARCH_ACTIVE`. CLS: `<div class="results-zone">` wraps `#movieGrid` + `#emptyState` (`min-height:60vh`); `.movie-grid:empty { min-height:0 }`. |

---

## Live Site

- **Production:** https://findfilm.ai (custom domain) — also https://ratingkino.com
- **Cloudflare Pages fallback:** https://ratingkino.pages.dev
- **Cloudflare account:** `e8eeb644ca96a2d4cb2a9674ea599e79`
- **Pages project:** `ratingkino`
- **GitHub repo:** https://github.com/Bashtan/ratingkino

---

## What This Is

Single-file movie discovery platform — one `index.html` (~7 500 lines) plus a Cloudflare Pages Function and a daily sync Worker. No build step, no framework, no dependencies.

Users browse movies fetched from KV (pre-enriched nightly) or live TMDB/OMDb, filter by genre/year, search with AI semantic search, open a modal with ratings + trailer + watch providers, and share deep links.

---

## File Structure

```
ratingkino/
├── deploy.sh             ← THE deploy command. PUBLIC allowlist → dist/ → Pages,
│                           with pre-ship guards + post-deploy live verification.
│                           Never run `wrangler pages deploy .` — see the 🔴 section.
├── dist/                 ← generated by deploy.sh, gitignored. Never edit or commit.
├── .githooks/pre-commit  ← blocks secret filenames + values from entering git
├── index.html            ← Classic: CSS + JS + HTML (~9 300 lines since the 2026-12-18 redesign; UI strings in assets/i18n*.js)
├── assets/i18n.js        ← shared by index.html + cinematic/index.html: window.FF_I18N with English
│                           (Classic's keys + Cinematic's 'cin.*') and the loader window.FFI18n.
│                           Loaded synchronously in <head> as ?v=<hash>.
├── assets/i18n-<lang>.js ← es, fr, zh, ar, uk, de, sv, no: one file per language, fetched only
│                           when used (FF_LANG_FILES in both heads). Tests: tools/i18n-test.mjs
├── assets/ff-ui.css      ← shared design tokens (--ff-*) and components (.fx-btn, .fx-chip, .fx-field…)
├── assets/fonts/         ← self-hosted Noto Serif Display, Golos Text, Martian Mono (woff2 + OFL)
├── assets/layers.js      ← FFLayers (Esc / Back close the top layer, focus, scroll lock) + FFLazy
├── assets/hero.js / .css ← FFHero: the hero stills, the pause button (sessionStorage ff_hero_paused)
├── assets/inputs.js / .css ← FFInputs: voice, photo and song search, shared by both layouts
├── assets/roulette.js / .css ← FFRoulette, "Pick 1 for me" (replaces Random)
├── assets/share-card.js / .css ← FFShareCard: the Share Card sheet (cards from /og/)
├── assets/mail.js / .css ← FFMail: Notify Me and the Friday Digest forms (shown only when switched on)
├── assets/titles.js      ← FFTitles: film titles in the page's language (/api/titles)
├── assets/foot.css       ← the trust footer of both layouts
├── assets/pages.js / .css + pages-i18n-<lang>.js ← the text pages below
├── about/ ratings/ privacy/ affiliates/ contact/ ← the trust footer's pages; all in PUBLIC
├── docs/mail-switch-on.md ← the owner's steps to switch email on (not published)
├── assets/layout-switch.css / .js ← shared by index.html + cinematic/index.html: the
│                           logo + Classic | Cinematic toggle (.ffl), page scrollbar,
│                           header centring, switch handler. Linked as ?v=<hash>.
├── assets/touch.css / .js ← shared by index.html + cinematic/index.html: touch baseline
│                           (tap highlight, double-tap zoom, long-press, overscroll, iOS
│                           16px fields), iOS :active, FFSheet drag-to-dismiss. ?v=<hash>.
├── assets/score.js / .css ← shared by index.html + cinematic/index.html: the FindFilm score
│                           (FFScore: 50/25/25, the mix line, the one-time tip). ?v=<hash>.
├── assets/dial.js / .css ← shared by index.html + cinematic/index.html: FFDial, the mood sliders. ?v=<hash>.
├── assets/move.js       ← shared: the move from ratingkino.com; load after watchlist.js. Tests: tools/move-test.mjs
├── assets/store.js      ← shared: FFStore, the guest's dated data; load before watchlist.js. ?v=<hash>. Tests: tools/store-test.mjs
├── assets/account.js    ← shared: FFAccount, keeps a signed-in browser in step; load after watchlist.js. Tests: tools/account-sync-test.mjs
├── assets/account-ui.js / .css ← shared: FFAccountUI, sign-in sheet and prompts; load after account.js. ?v=<hash>.
├── privacy/index.html   ← the privacy policy; published (in deploy.sh's PUBLIC).
├── assets/tonight.js / .css ← shared by index.html + cinematic/index.html: FFTonight, the three picks. ?v=<hash>.
├── assets/closest.js     ← shared by index.html + cinematic/index.html: FFClosest, the closest
│                           films when a search finds nothing (/api/vibe-search). ?v=<hash>.
├── assets/social.css / .js ← shared by index.html + cinematic/index.html: corner mascot
│                           (#ffm), footer band "Watch FindFilm on" (.ffs-band), the mascot's
│                           moods (.ffb). The phone strip (#ffsFeed, .ffs) went 2026-12-18. ?v=<hash>.
├── assets/ff-bot.png     ← mascot source (transparent, 624×750). Pages load the WebPs:
│                           ff-bot.webp (186×320). ff-bot-sm.webp (70×120) is unused since 2026-12-18.
├── assets/ff-bot-moods.webp ← the mascot's AI moods (window.FFBot): 4 × 256×320 frames,
│                           think · idea · success · confused. Built by tools/mascot/cut.sh.
├── assets/ff-bot-reactions.webp ← the trailer bot's own poses (FFBot.watch): 4 × 256×320,
│                           shocked · laughing · teary · hyped. Fetched only once a trailer plays.
├── raw/ff-bot-emotions.jpg ← the 2×2 pose sheet the moods are cut from (checkerboard
│                           painted in, no real alpha). raw/ is not published.
├── raw/ff-bot-reactions.png ← the owner's 2×2 reactions sheet (shocked TL, laughing TR,
│                           teary BL, hyped BR; checkerboard painted in too).
├── tools/mascot/         ← cut.sh + checker.py / matte.py / checker_matte.py / slice.py:
│                           pose sheets → both sprites, and the ?v= bumps. Not published.
├── tools/vibe/           ← vibe-search ingest + benchmark: ingest.mjs (TMDB → tags → Vectorize),
│                           film-doc.mjs (a film's text, metadata, tags, embedding: shared with
│                           sync-worker.js's nightly syncVibeIndex; bundled by wrangler),
│                           worker.js + wrangler.toml (dev-only Worker, remote AI + Vectorize),
│                           bench.mjs + bench-queries.json; .cache/ gitignored. Not published.
├── tools/icons/          ← make.py + og.html: raw/ff-bot-clapper.png → favicon.ico, all
│                           assets/ icons (incl. icon-maskable-*), og-image.jpg, the manifest's
│                           icons list, and every ?v= on them. Not published.
├── assets/watchlist.js   ← shared by index.html + cinematic/index.html: window.FFWatchlist,
│                           the one typed watchlist (localStorage rk_watchlist_v2). Loaded
│                           synchronously in <head> as ?v=<hash>.
├── cinematic/index.html  ← the Cinematic layout (/cinematic/), a separate document from
│                           index.html; chosen by the layout router at the top of
│                           index.html's <head> (localStorage ff_layout). In PUBLIC.
├── sw.js                 ← Service Worker (PWA offline cache + install prompt trigger);
│                           HTML network-first, /api/ and /build.json network-only
├── assets/fresh.js       ← shared by index.html + cinematic/index.html: reloads a page
│                           that comes back after 10+ min away when /build.json (written
│                           by deploy.sh into dist/, a new id per deploy) has changed.
├── functions/
│   ├── _lib/dial.js      ← the Vibe Dial's ranking (no route); also imported by tools/vibe/dial-bench.mjs
│   ├── _lib/tonight.js   ← Tonight's Three: the picking rules (no route); also tested by tools/vibe/tonight-bench.mjs
│   ├── _lib/account.js   ← sign-in, sessions, deletion (no route); tests: tools/account-test.mjs
│   ├── _lib/sync.js      ← merging saved data, newest change wins (no route); tests: tools/sync-test.mjs
│   ├── _lib/limit.js     ← tooMany(): per-connection AI limits in D1 rate_limits; tests: tools/guard-test.mjs
│   ├── _lib/mail.js, mail-text.js ← Notify Me + Friday Digest via Resend (off by default); tests: tools/mail-test.mjs
│   ├── _lib/music.js     ← song links (Spotify/YouTube only) for the song search
│   ├── _lib/fit.js       ← "FindFilm AI's take" (DeepSeek V4.1 Flash, backup Llama 3.3 70B)
│   ├── _lib/titles.js    ← GET /api/titles: titles in the page's language; tests: tools/titles-test.mjs
│   ├── api/mail/[[path]].js ← /api/mail/*: config, sign up, confirm, unsubscribe
│   ├── api/auth/[[path]].js, api/me/[[path]].js ← account routes, separate so they carry no CORS
│   ├── index.js          ← Pages Function for "/" only: link-preview tags for /?movie= · /?TVShows=
│   ├── og/[[path]].js    ← /og/v1/<movie|tv>/<id>.jpg: the 1200×630 preview card (satori → resvg → mozjpeg)
│   └── api/[[path]].js   ← Cloudflare Pages Function (API proxy + KV reader + AI)
├── package.json          ← npm deps of the Functions only (exact versions); deploy.sh runs npm ci.
│                           node_modules/ is gitignored and never published.
├── assets/og/            ← the preview and Share Card fonts (display-500, text-400/600, num-500) + OFL.txt
├── migrations/users/     ← D1 findfilm-users migrations; 0004_mail.sql (mail_subs, rate_limits) must run before the redesign's deploy
├── sync-worker.js        ← Cloudflare Worker — nightly data sync (deployed separately)
├── sync-worker.toml      ← wrangler config for sync Worker
├── wrangler.toml         ← wrangler config for Pages (KV + D1 + AI; [env.preview] = preview KV/D1)
├── .dev.vars             ← TMDB_KEY / OMDB_KEY. Gitignored, hook-blocked, not in PUBLIC.
├── spotify-worker/       ← Spotify Client-Credentials Worker (+ its own .dev.vars)
├── www-redirect/         ← Worker findfilm-www-redirect: www.findfilm.ai → https://findfilm.ai (301)
├── redirect-worker/      ← ratingkino.com → findfilm.ai Worker, never deployed (latent `main` path bug)
├── assets/               ← static assets (icons, webmanifest, og-image)
│   ├── site.webmanifest  ← PWA manifest (display: standalone, start_url: /)
│   ├── icon-192.png      ← PWA icon 192×192
│   ├── icon-512.png      ← PWA icon 512×512
│   └── apple-touch-icon.png  ← 180×180 for iOS home screen
├── HANDOFF.md            ← this file
└── .claude/
    └── launch.json       ← local dev: python3 http.server port 8282
```

---

## Local Dev

```bash
# Static preview only — API endpoints won't work (need Cloudflare Workers runtime)
python3 -m http.server 8282 --directory /Users/bashtan/Projects/ratingkino
# open http://localhost:8282

# Full local dev with Pages Functions + KV + AI.
# NO directory argument — it picks up pages_build_output_dir = "dist" so localhost
# serves exactly what production serves. Passing `.` instead re-exposes .dev.vars
# and wrangler.toml on localhost (verified). Re-run --stage-only after editing.
./deploy.sh --stage-only && npx wrangler pages dev --port 8282
```

The `workerd` process (Cloudflare's local runtime) runs at port 8282 — if it's already running, the Pages Function routes (`/api/*`) will work locally.

To test PWA install prompt debug mode: open `http://localhost:8282#pwa-debug` — bypasses standalone/cooldown guards, shows iOS prompt after 500ms.

---

## Deployment

**IMPORTANT — no git integration.** `wrangler pages project list` confirms this Pages
project has `Git Provider: No`. `git push origin main` does **not** auto-deploy — it
only updates the GitHub repo. Confirmed 2026-07-08: the live site was ~1 week/several
sessions of commits stale until a manual deploy was run. **Every session that changes
`index.html` or `functions/` must end with a manual deploy, not just a git push.**

```bash
git push origin main   # updates GitHub only, does NOT deploy
./deploy.sh            # actually deploys to findfilm.ai — allowlist → dist/ → Pages
./deploy.sh --branch fix-something   # extra args are forwarded to wrangler (preview branch)
```

**Never `wrangler pages deploy .`.** That published `/.dev.vars` with the live TMDB and
OMDB keys. `deploy.sh` refuses to ship if anything sensitive is staged and, after
deploying, fetches the live URL to prove the sensitive paths are unpublished. If it
prints `deploy: FAILED`, the deployment is already live — fix and redeploy immediately,
do not assume it rolled back.

**Deploy / update the www → apex redirect Worker** (`findfilm-www-redirect`, Custom Domain `www.findfilm.ai`):
```bash
npx wrangler deploy --config www-redirect/wrangler.toml
```

**Deploy / update sync Worker** (`--env=""` = the top level; `[env.preview]` is for `wrangler dev` only):
```bash
npx wrangler deploy --config sync-worker.toml --env=""
```

**Secrets:**
```bash
# Pages
npx wrangler pages secret put TMDB_KEY --project-name ratingkino
npx wrangler pages secret put OMDB_KEY --project-name ratingkino

# Sync Worker: name its config. In the repo root, `--name ratingkino-sync` alone fails:
# wrangler reads wrangler.toml (the Pages project) and refuses Workers commands.
npx wrangler secret put TMDB_KEY --config sync-worker.toml --env=""
npx wrangler secret put OMDB_KEY --config sync-worker.toml --env=""
```

---

## Known Environment Quirk (Stop Hook)

Three **unrelated** preview servers trigger the verification stop-hook on every `index.html` edit:

| Server name | Port | Project |
|-------------|------|---------|
| `ratingkino` (misleading name) | 8181 | bakalo-site |
| `design-preview` | 4321 | starbook |
| `nextjs-dev` | 3000 | starbook |

**Workaround:** After each edit, run `preview_list` — confirm none are in `/Users/bashtan/Projects/ratingkino/` — then verify production with:
```bash
curl -sf https://findfilm.ai | grep -c "<landmark_string>"
```

---

## Infrastructure

### Cloudflare Pages — `ratingkino`
- Serves `index.html` + runs `functions/api/[[path]].js`
- Bindings (wrangler.toml), production: `MOVIES_CACHE` (KV `9b1ddd3f…`) + `DB` (D1 `findfilm-pitch`) + `AI` (Workers AI)
- Bindings, **preview** (`[env.preview]`, since `6369bf8`): `MOVIES_CACHE` → KV `ratingkino-preview-cache` (`c2367fa6…`), `DB` → D1 `findfilm-pitch-preview`, `AI`. A new binding must be added in both places
- Secrets (production env only; preview has none): `TMDB_KEY`, `OMDB_KEY`, `WATCHMODE_API_KEY`, `FIRECRAWL_API_KEY`, `SPOTIFY_CLIENT_SECRET`, `AXIOM_API_TOKEN`

### Cloudflare Worker — `ratingkino-sync`
- Deployed separately: `npx wrangler deploy --config sync-worker.toml --env=""` (https://ratingkino-sync.dimabashtan.workers.dev)
- Cron: `55 23 * * *` (phase 0), `0 0 * * *`, `5 0 * * *`, `10 0 * * *` (phases 1–3), **`20 0 * * *` (trailer arcs, `syncTrailerArcs`)**, **`30 0 * * *` (new releases into vibe search, `syncVibeIndex`)**, **`40 0 * * *` (the listed titles' preview cards, `syncPreviewCards`)** **`* * * * *`** (every minute: `sweepTransfers`, deletes expired guest-data transfers).
- Writes to `MOVIES_CACHE` KV: keys `popular`, `new-releases`, `random-pool`, `last-sync` (incl. `.rx` and `.vibe` stats), **`rx:v1:<type>:<id>`**; and to **Vectorize `findfilm-films`**
- Bindings: `MOVIES_CACHE`, **`AI`** (the arcs' 70B; the vibe tags and bge-m3), **`VECTORIZE`** (`findfilm-films`). Manual runs: `/sync-now?phase=popular|0|1|2|rx|vibe` (`rx` and `vibe` wait and answer with their stats; `vibe&dry=1`, `vibe&max=N`)
- The account is on **Workers Paid** (the Shorts bot's Containers need it): 10,000 subrequests per invocation, so the "50 subrequests" notes in `sync-worker.js`'s header are stale
- Secrets: `TMDB_KEY`, `OMDB_KEY` (set on `ratingkino-sync` Worker, not Pages)

### KV Namespace — `MOVIES_CACHE`
- ID: `9b1ddd3fe25446c390304fd3a460606e`
- Keys: `popular` (100 movies), `new-releases` (~100), `random-pool` (500 lightweight), `last-sync` (timestamp), `rx:v1:<movie|tv>:<id>` (FF Bot's trailer arc, 30 days; `/api/rx/…`)

---

## Pages Function Routes (`functions/api/[[path]].js`)

| Route | Method | Description |
|-------|--------|-------------|
| `GET /api/cache/popular` | GET | 100 pre-enriched popular movies from KV |
| `GET /api/cache/new-releases` | GET | Recent releases from KV |
| `GET /api/cache/random-pool` | GET | 500 lightweight movies for roulette |
| `GET /api/cache/status` | GET | Last sync timestamp + stats |
| `GET /api/geo-lang` | GET | Detect language from visitor's country (`request.cf.country`) |
| `POST /api/translate` | POST | Translate text via `@cf/meta/m2m100-1.2b`; body: `{text, targetLang}` |
| `POST /api/ai-search` | POST | Semantic search via `@cf/meta/llama-3.3-70b-instruct-fp8-fast`; body: `{query}` |
| `POST /api/vibe-search` | POST | Vibe search over Vectorize `findfilm-films` (`handleVibeSearch()`, see the 2026-10-30/31 block); body `{query, exclude}`; same `aiCurated` payload plus `vibeSearch`, `match`; `?debug=1` adds parse / timings / scores and skips the cache |
| `GET /api/title-search` | GET | Cinematic's exact title search (`handleTitleSearch()`, see the 2026-10-31f block); params `q`, `type` (`movie` or `tv`), `lang`; TMDB title match, then translated-title check and the 70B's typo / other-language fix (KV `tsr:v1:*`, 7 days); returns `{results, corrected, via}`; `?debug=1&fx=8b\|70b` |
| `POST /api/fit-summary` | POST | FF Bot's spoiler-free take (70B JSON mode, grounded in TMDB details fetched server-side by `_fitFacts`; KV 30 days); body `{id, title, year?, genres?, overview?, type?, lang?}`; `fit:v2:<type>:<id>:<lang>` for both layouts |
| `GET /api/search` | GET | Title-first tiered search (Classic; Cinematic uses `/api/title-search`); params `q`, `type` (`movie` or `tv`), `page`, `lang`. Tier 1 title/name match (sub-sorted by `_serverTitleScore`), Tier 2 overview match, Tier 2b other TMDB hits, Tier 3 movie-only semantic (KV catalog + Llama; page 1, only when Tier 1 has < 3 hits and the query has ≥ 3 words). Returns TMDB-shaped `results` plus `_tiers`; matching reads `title` / `original_title` for movies and `name` / `original_name` for TV (`_resultTitles`) |
| `GET /api/tmdb/*` | GET | Proxy to `api.themoviedb.org/3/*` (injects `TMDB_KEY`) |
| `GET /api/omdb` | GET | Proxy to `www.omdbapi.com` (injects `OMDB_KEY`) |

---

## Key JS Functions Reference

| Function | Purpose |
|----------|---------|
| `setCtype(next, {reload})` / `applyTypeCopy()` / `typeCfg(type)` + `TYPES` (Cinematic) | The Movies \| TV Shows tab: state `ctype`, persisted in `sessionStorage.ff_ctype`; `TYPES` holds the per-tab endpoints, chips (`CHIPS` / `TV_CHIPS`), typewriter prompts (`tryPrompts(type)` over `TRY`) and copy; views capture `ctype` in `view.ctype` |
| `runTitle(q)` / `searchOtherTab(q)` (Cinematic) | The search box on both tabs: `/api/title-search`, the "✦ Matched by AI" note from `corrected` + `via`, the no-match state; a miss offers the other tab's title search with the same words |
| `loadTake(it, token)` + `TAKES` (Cinematic) | Quick view "FindFilm AI's take" (`.qv-take`, `data-slot="take"`) for every title: `/api/fit-summary` with `type` + `lang` |
| `FFBot.welcome(target, onTry)` (`assets/social.js`) + `welcomeToAISearch()` (Classic) | A first visit's tip (`.ffw`) under the AI search, once per browser (`ff_welcome_seen`), shown when the target is on screen and uncovered; Classic calls it from `dismissFirstVisit()` / `startOnboardFromIntro()`, Cinematic on `DOMContentLoaded` when `firstVisit` (no `rk_lang` at boot) |
| `egg()` (corner mascot, `assets/social.js`) | Five quick clicks on `.ffm-bot` (≤500ms apart): `.ffm.is-egg` spin + the `success` pose, GA `mascot_egg` |
| **REMOVED 2026-11-08 (hero cleanup):** `heroUp()` / `hello()` / `sayHello(out)` (hero mascot `#ffh`, `assets/social.js`) + `tryAISearch()` (Classic) | Classic's desktop hero mascot (≥1200px): `.is-ready` once the sprite is in; the one-off hello `.is-hi` (6s, `ff_hello_seen`), never on a page view that had the welcome tip; its click (and the tip's "Try it") → AI mode + focus; GA `mascot_click` `hero` |
| `duck()` / `soon()` (peeking mascot `.ffp`, `assets/social.js`) | The mascot over "Your Taste DNA" (≥1024px): `.is-in` / `.is-hop` the first time the button is on screen, `.is-ducked` while `data-ffp-edge` (`#rowForYou`) is under `data-ffp-under` (`.filters-bar`); GA `mascot_click` `dna` |
| `_voiceRead(e)` / `_voiceFold(segs, text)` / `_voiceMerge(base, seg)` / `_voiceCommit()` (Classic voice) | Transcript assembly for `toggleVoiceSearch()` (phone) + `toggleDesktopVoice()` (desktop): `_voiceRead` folds ALL results of the session into one string (`_voiceSession`), `_voiceFold` replaces a result that restates the previous one (iOS snapshots) and appends new speech, `_voiceMerge` joins across engine restarts dropping word overlap (Android replays), `_voiceCommit` banks `_voiceSession` into `_finalTranscript` |
| `FFBot.set(mood)` / `FFBot.found(hasSuggestions)` / `FFBot.warm(then)` / `FFBot.mood()` (`assets/social.js`) | The mascot's AI moods on every `[data-ffb]` host + `#ffm`: `think` while the AI works, `found()` = idea → success → idle (+ an idea nudge when refinements are offered), `confused` on no results / errors. Sprite `ff-bot-moods.webp` loads on first intent; called as `window.FFBot?.…` from Classic's `showAiLoader()` / `renderAiResults()` / `showAiResultsError()` / `closeAiResults()` and Cinematic's `startView()` / `runAI()` / `titleFallback()` / `runTitle()` |
| `FFBot.watch(iframe, {genres, seed, film})` (`assets/social.js`) | FF Bot reacting to a YouTube trailer from its bottom-left corner (`.trb` > `.ffb.trb-bot[data-rx][data-arc]`), synced over YouTube's postMessage protocol. Reactions come from the film's own arc when it has one (`filmArc()`, `/api/rx/<type>/<id>`, `data-arc="film"`), else from `ARCS` by genre (`arcFor`): watch, curious, tense, wow, hyped, laughing, shocked, teary, the same names as the Shorts bot. Poses come from `RX` via `poseOf()`. The 4 reaction poses are in `ff-bot-reactions.webp` (`REACTIONS`, `warmRx()`, `html.ffr-on`, `STAND_IN` until it loads). Called from Cinematic's and Classic's `toggleTrailer()`; the embed needs `enablejsapi=1&origin=` |
| `FFWatchlist.*` (`assets/watchlist.js`) | The one watchlist, typed `{id, type}`; `toggle(id, type)` returns whether the title is saved afterwards; `onChange(fn)` also fires for other tabs |
| `toggleWatchlist(id, btn, type)` / `isWatchlisted(id, type)` (Classic) | Wrappers over `FFWatchlist`; `_wlType(id, type)` resolves the type for id-only callers; the listener in `initWatchlist()` repaints badge, `.card-wl-btn`, modal button and drawer |
| `renderWatchlistDrawer()` + `_hydrateWatchlist()` + `_openWatchlisted(id, type)` (Classic) | Drawer lookup by id+type; fetches saved titles missing from `MOVIES`; opens one (prepends it to `MOVIES`, like the deep link) |
| `toggleWL(it)` / `syncWL()` / `showWatchlist()` / `wlTogHTML(it)` (Cinematic) | Toggle from a tile or the Quick View; repaint every control; the Watchlist grid view; the `.wl-tog` markup |
| `loadMovies(page, append)` | Main paginated fetch; sets/clears `IS_LOADING`; calls `renderGrid()` |
| `aiSearch(query)` | AI semantic search; sets `AI_SEARCH_ACTIVE`; calls `renderGrid()` |
| `renderGrid(movies, append)` | Renders cards or calls `_showNoResultsState()`; removes `.show` from `#emptyState` |
| `showSkeletons(n)` | Fills grid with skeleton placeholders; hides empty state |
| `_refreshStreamingCtAs()` | Builds streaming provider buttons + NordVPN CTA inside `#streamingCtAs` |
| `applyTranslations()` | Walks DOM for `[data-i18n]`; re-renders suggestion pills on lang change |
| `saveSession()` / `restoreSession()` | Read/write `sessionStorage['ff_session']` |
| `showSuggestions()` | Guards: `inp.value.length > 0 \|\| IS_LOADING \|\| AI_SEARCH_ACTIVE` |
| `_cycleDeskPh()` | Pause: `inp.value \|\| IS_LOADING \|\| AI_SEARCH_ACTIVE` |
| `resetAllFilters()` | Clears all 5 filter dimensions + AI state + sessionStorage → `loadMovies(1,false)` |
| `retryLastFetch()` | Alias for `loadMovies(1, false)` |
| `_applySuggestion(text)` | Populates input, hides pills, triggers `aiSearch()` or `loadMovies()` |
| `initSearchSuggestions()` | Wires focus/input/mousedown; focus guard: `!inp.value && !IS_LOADING && !AI_SEARCH_ACTIVE` |
| `initDesktopPlaceholder()` | Sets first placeholder text; starts 3.8s `_cycleDeskPh` interval |
| `_showNoResultsState()` | Sets emptyState to 🍿 + no-results copy + reset CTA |
| `_showErrorState()` | Sets emptyState to ⚠️ + error copy + retry CTA; hides load spinner |
| `openActorProfile(personId)` / `closeActorProfile()` | Opens/closes the nested Actor Filmography Modal (`#actorOverlay`); fetches `/person/{id}` + `/person/{id}/combined_credits` via `tmdbGet()` |
| `fromPersonCredit(raw)` | Normalizes a `combined_credits.cast[]` item (mixed movie/TV via `raw.media_type`) into a card-renderable movie object |
| `resolveGenreParam(id)` / `resolveGenreIds(id)` | Translate `ACTIVE_GENRE` through `CUSTOM_GENRES` (currently just `detective` → Mystery+Crime) — pipe-joined string for TMDB's `with_genres`, array of ids for client-side matching |
| `syncRatingSlider()` | Reads `#fMinRating`'s range value → updates `#ratingSliderVal` badge + `--rating-pct` fill; call after any programmatic `.value` set |
| `toggleCountrySelect()` / `selectCountryOption()` / `buildCountryOptionsUI()` / `syncCountrySelectUI()` | Custom `#fCountry` combobox — `#countryTrigger`/`#countryPanel` UI layer over the real (hidden) `<select>` |
| `_setupHeroMedia(m)` | Builds `#mHeroMedia`'s content — muted/looping YouTube iframe on desktop/tablet with a trailer, else the 3-tier backdrop-image fallback. Also re-run by the `resize` listener on a 769px breakpoint crossing while the modal is open |
| `toggleHeroMute()` | postMessage `mute`/`unMute` to `#mHeroFrame` (resent twice over ~1s in case the embed's script hadn't finished booting yet) |
| `_trailerKeyOf(m)` / `heroMatchPercent(m)` / `_runtimeLabel(m)` | Bare YouTube id (prefers `m.trailerKey`, else parses `m.trailer`) / deterministic-per-title "Match" % from `calcAvgNum(m)` / `"Xh Ym"` runtime string |
| `_renderHeroMeta(m)` | Fills `#mHeroMetaRow` (year·runtime·Match%) and `#mGenreRow` (genre pills) |
| `parseMediaDeepLink(search)` | `location.search` → `{type:'movie'\|'tv', id}` or `null`; recognises `?movie=` and `?TVShows=` (case-insensitive key, first valid wins). Used by `init()` |
| `mediaTypeOf(m)` / `mediaQuery(type,id)` / `mediaShareUrl(type,id)` / `MEDIA_QUERY_KEY` | `m.isTV` → `'tv'\|'movie'` / `?movie=<id>` or `?TVShows=<id>` / absolute share URL / the two canonical key names. Single source for every URL the app writes |
| `activeShareUrl()` | Canonical link for `ACTIVE_MOVIE`, used by `openShare()`, `nativeShare()`, `copyLink()`. `shareMovie(id, type)` is the grid-card equivalent (type passed by `renderCardHTML()`) |
| `fromTMDb(raw)` / `fromTMDbAs(raw, type)` | Normalize a TMDB list/detail item; the first uses the active tab's `CONTENT_TYPE` (keep it single-arg — it is passed bare to `.map()`), the second takes an explicit `'movie'\|'tv'` |
| `syncContentTypeUI(type)` | Movies/TV toggle + hero copy + feed-section visibility for a media type; called by `setContentType()` and by `init()` for `?TVShows=` links |
| Layout router (inline IIFE, first `<script>` in `<head>`) | Picks Classic vs Cinematic before anything renders: `localStorage.ff_layout` \|\| `DEFAULT_LAYOUT`; on Cinematic at `/` it runs `window.stop()` then `location.replace('/cinematic/'+query)`. Also handles `?layout=`, the bfcache `pageshow` re-check, and the `ff_layout_vt` crossfade opt-in |
| `assets/layout-switch.js` (shared, IIFE) | The Classic ⇄ Cinematic switch for both layouts: a delegated click on `.ffl-opt[data-layout]` (not the pressed one) saves `ff_layout` + `ff_layout_vt`, slides `.ffl-thumb`, opts into `@view-transition`, sends GA `layout_switch`, then `location.replace(HOME[layout] + search + hash)` after 260 ms (0 with reduced motion). Replaced `switchLayout()` / `switchToClassic()` |
| `FFSheet.attach({sheet, scroller, handle?, isActive, onDismiss})` (`assets/touch.js`) | Drag-down-to-dismiss for bottom sheets (Classic `#modal` ≤768px, Cinematic `#qv` ≤767px): from anywhere while the scroller is at the top, or from `handle`; long pull or flick dismisses, else springs back via CSS |
| `openDeepLink()` / `shareItem(it, btn)` (in `cinematic/index.html`) | Opens `?movie=`\|`?TVShows=` in the Quick View and cleans the URL / Quick View Share: native sheet, else it copies the layout-agnostic `/?movie=` link |

Backend (`functions/api/[[path]].js`): `_actorMovies(actorName, env)` resolves an actor name → top 12 movie credits via TMDB `/search/person` + `/person/{id}/movie_credits`; used by `handleAISearch()`'s actor-query branch (triggered by `_parseIntent()`'s `actor_search` intent). `_resultTitles(m)` returns a TMDB search result's lower-cased `[title, original title]` (falling back to `name` / `original_name` for TV shows); `handleSearch`'s Tier bucketing and `_serverTitleScore` both use it.

---

## CSS Architecture (selected additions from 2026-07-04)

```css
/* Results zone — prevents footer CLS */
.results-zone        { min-height: 60vh; }
.empty-state         { min-height: 60vh; display: none; flex-direction: column;
                       align-items: center; justify-content: center; }
.empty-state.show    { display: flex; }
.movie-grid:empty    { min-height: 0; }   /* zone owns the floor */

/* Animated search placeholder */
#searchInput::placeholder         { color: transparent; -webkit-text-fill-color: transparent; }
.search-ph-overlay                { position: absolute; left: 40px; right: 44px;
                                    opacity transitions on .ph-fading }
.search-wrap.typing .search-ph-overlay,
.search-wrap:focus-within .search-ph-overlay,
.search-wrap.ai-active .search-ph-overlay { opacity: 0; }

/* Search suggestions dropdown */
.search-suggestions               { position: absolute; glass effect; z-index: 200; }
.search-suggestions.ss-visible    { opacity: 1; pointer-events: auto; transform: translateY(0); }
.ss-pill                          { border-radius: 20px; purple-tinted }
@media (max-width: 768px) { .search-suggestions { display: none; } }

/* NordVPN — desktop inline vs mobile sticky footer */
.btn-nordvpn         { flex-basis: 100%; height: 36px; blue border #4687FF }
.m-nordvpn-footer    { display: none; }   /* hidden on desktop */
@media (max-width: 768px) {
  .btn-nordvpn       { display: none; }
  .m-nordvpn-footer  { display: flex; flex-shrink: 0; min-height: 44px;
                       font-weight: 700; box-shadow: 0 -4px 18px rgba(0,0,0,0.42); }
  /* Modal becomes scrollable flex column */
  .modal   { display: flex; flex-direction: column; overflow: hidden; max-height: 90vh; }
  .m-body  { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .m-close { width: 44px; height: 44px; }
}

/* Mascot moods (assets/social.css, shared): a fixed box per spot, layers cross-fade */
.ffb                { position: relative; }            /* host [data-ffb]; img.ffb-idle sets the size */
.ffb-m              { position: absolute; bottom: 0; left: 50%; translate: -50% 0;
                      height: calc(100% / 0.85); aspect-ratio: 256 / 320; opacity: 0;
                      background: no-repeat 0 0 / 400% 100%; }   /* frame per [data-m] */
html.ffb-on .ffb-m:not(.ffb-r) { background-image: url("/assets/ff-bot-moods.webp?v=…"); }
html.ffr-on .ffb-r  { background-image: url("/assets/ff-bot-reactions.webp?v=…"); }  /* the trailer bot's own poses */
.ffb[data-mood="think"] > [data-m="think"] { opacity: 1; animation: ffb-think …; }  /* idea, success, confused alike */
.ffb--panel 56px · .ffb--empty 120px · .ffb--head 60px   (panel 46 / head 48 at ≤768px)

/* Classic desktop mascots (assets/social.css): absolute, nothing moves */
(removed 2026-11-08) .ffh  (≥1200px + hover)  absolute in .hero-search-anchor, inset-inline-end: calc(50% + 418px); bottom: -40px
(removed 2026-11-08)       .ffh-bot::before = idea frame minus bulb · ::after = the bulb · .ffh-bubble centred over the head
      .is-ready fade-in · :hover / :focus-visible / .is-hi → bubble + ffh-wave · html:has(.ffw.is-in) → wave + bulb
.ffp  (≥1024px + hover)  inside .dna-trigger, overflow:hidden box above it, z 99 (over .filters-bar) / .is-ducked z 98
      .ffp-bot success frame, translate 100% → (--ffp-h − --ffp-peek) on .is-in · .is-hop · .dna-trigger:hover −14px
```

---

## i18n System

9 languages: **English, Español, Français, 中文, العربية, Українська, Deutsch, Svenska, Norsk**

- Geo-IP auto-detection via `/api/geo-lang` on first load
- Language stored in `localStorage['rk_lang']` — **shared by Classic and Cinematic**
- All static strings use `data-i18n="key"` attributes; dynamic strings call `t('key')`
- **Dictionaries:** English in `assets/i18n.js` (`window.FF_I18N`, loaded synchronously in both `<head>`s, `?v=<hash>`); every other language in its own `assets/i18n-<lang>.js` since 2026-12-18, loaded by `window.FFI18n.load(lang)` (the saved language's file is written into the head before the stylesheets). Classic aliases `FF_I18N` as `TRANSLATIONS`. The text pages use `assets/pages-i18n-<lang>.js`. Cinematic's strings are the `cin.*` keys at the end of each language; counted phrases are `cin.n.<thing>.<CLDR category>`
- Cinematic has its own engine (`t`, `tn`, `setLang`, `switchLang`, `relabel`, `translateStatic`; `[data-i18n]` + `[data-i18n-aria]`) and a globe menu `#langMenu`; RTL via logical properties + a few `[dir="rtl"]` rules (see the 2026-10-27c session)
- Arabic sets `document.documentElement.dir = 'rtl'`; `[dir="rtl"]` CSS handles layout flip
  - Absolutely-positioned popovers anchored to a physical side need their own `[dir="rtl"]` flip: `.lang-menu`, `.sw-mode-menu`, `.voice-lang-menu` (2026-10-27). In RTL only overflow past the left edge scrolls.
  - A popover sized to its label grows with the locale. Closed, it's only `opacity: 0`, so it still widens the page. `.sw-mode-menu` is capped on phones at `calc(100vw - 40px)` and its options wrap (French at 320px, 2026-10-28b).
- Movie description translation: `translateDesc(movieId, text, lang)` calls `/api/translate`
  - 3-tier cache: `Map` (in-memory) → `sessionStorage` (key: `rk_tr_{id}_{lang}`) → network

Key JS functions: `t(key, vars)`, `detectLang()`, `switchLang(lang)`, `applyTranslations()`, `toggleLangMenu(e)`, `translateDesc()`, `refreshDescTranslation(m)`

---

## Feed Architecture

**2026-11-09:** the first row is Tonight's Three (`#rowTonight`, `FFTonight`), for every visitor. The old For You carousel (`#rowForYou`, `renderForYouRow`) is gone; anything below that describes it is history.

Three horizontal scroll rows above the main grid:

| Row | Data source | Condition to show |
|-----|------------|-------------------|
| "Fresh Additions" | `GET /api/cache/new-releases` | Always |
| "Masterpieces" | `GET /api/cache/popular` filtered to avg ≥ 7.0 | Always |
| "For You" | KV popular, scored by taste profile | After 3+ interactions |

Taste profile stored in `localStorage['rk_taste_v1']`: `{ genres: {}, directors: {}, total: 0 }`.
`recordInteraction(m)` called on every `openMovie()`. `scoredForProfile(movies)` sorts by taste score.

---

## Movie Object Shape

```js
{
  id, title, titleOrig, year, genres, genre, country,
  director, actors, awards, desc, trailer,
  imdb,           // 0–10 float (OMDb imdbRating)
  rt,             // 0–100 int  (OMDb Rotten Tomatoes %)
  mc,             // 0–100 int  (OMDb Metascore)
  imdbV, rtV, mcV,// vote counts for weighted avg
  tmdbScore, tmdbVotes,
  poster, backdrop, imdbId,
  enriched,       // bool — has live OMDb data been fetched?
  fromKV,         // bool — came from KV cache (pre-enriched)
  grad, emoji, genreIds,
  watchProviders, // {flatrate:[{name,logo}], rent:[...], buy:[...]}
}
```

---

## Key localStorage Keys

| Key | Contents |
|-----|---------|
| `rk_lang` | Current language code (`en`, `es`, `fr`, `zh`, `ar`, `uk`, `de`, `sv`, `no`) — shared by Classic and Cinematic |
| `rk_taste_v1` | Taste profile: `{genres:{}, directors:{}, total:0}` |
| `rk_filters_v1` | Last-used filter state |
| `rk_visited` | Set to `'1'` after first-visit overlay is dismissed |
| `rk_watchlist_v2` | Watchlist shared by Classic + Cinematic (`assets/watchlist.js`): `[{id, type:'movie'\|'tv'}]`, oldest first |
| `rk_watchlist` | Legacy Classic watchlist: bare TMDB ids. Imported once into v2 when v2 is missing; never written again |
| `ff_layout` | `classic` \| `cinematic` — read by the layout router at the top of `index.html` |
| `ff_mascot_off` | `'1'` once the corner mascot's × was clicked (`assets/social.js`); `#ffm` is removed on load in both layouts |
| `ff_welcome_seen` | `'1'` once the mascot's first-visit tip has been shown (`FFBot.welcome`, `assets/social.js`) |
| `ff_flag_vibe` | `'0'` = this browser opted out of vibe search (`?vibe=0`; `?vibe=1` clears it). Read by Classic (`readVibeFlag()` / `vibeSearchOn()`) and Cinematic (`runAI()`). Missing = on, the default since 2026-10-31 |
| **REMOVED 2026-11-08 (hero cleanup):** `ff_hello_seen` | `'1'` once Classic's hero mascot has said "Need a recommendation?" by itself, or the search was already in use (`hello()`, `assets/social.js`) |
| `ff_search_mode` | `'title'` or `'ai'`, only when the visitor picks a mode in Classic's search menu (`chooseSearchMode()`); absent = vibe search. |
| `ff_t3_shuffle` | `{day, n}`: how many times today "Show me three others" was pressed (`assets/tonight.js`). |
| `ff_flag_auth`, `ff_acct_nudged`, `ff_store_meta` | `ff_flag_auth`: sign-in UI on for this browser before it's public (`?auth=1`). `ff_acct_nudged`: the 5th-film note was shown. `ff_store_meta`: `signedIn`, `owner`, `cursor`, `tasteSent`. |
| `ff_store_watchlist`, `ff_store_reviews`, `ff_store_prefs` | The guest's data with dates and tombstones (`assets/store.js`). `rk_watchlist_v2` and `rk_rev_<id>` are still written, for rollback. |
| `ff_fresh_reload` (**sessionStorage**) | The `/build.json` build `assets/fresh.js` last reloaded the page for — it never reloads twice for the same build |
| `rk_ios_pwa_dismissed` | Timestamp of last iOS PWA bottom-sheet dismiss (15-day cooldown). Since 2026-12-18 the sheet waits for a closed film or a second visit (`initIOSPrompt`). |
| `ff_roul_services` | "Pick 1 for me": the streaming services the visitor chose (`assets/roulette.js`) |
| `ff_notify` | The films this browser asked to be told about (`assets/mail.js`, at most 300); only the button's wording depends on it |
| `ff_hero_paused`, `ff_mail`, `ff_ctype`, `ff_layout_vt` (**sessionStorage**) | The hero stills paused; the mail switches as `/api/mail/config` gave them; Cinematic's Movies/TV tab; a layout switch's view transition |
| `rk_install_banner_dismissed` | Timestamp of last mobile install banner dismiss (7-day cooldown) |

Session storage: `ff_session` (query/genre/country/rating/sort), `rk_tr_{movieId}_{lang}` (translated descriptions).

---

## CSS Color Palette

Since 2026-12-18 both layouts take their colours from `assets/ff-ui.css`. The purple palette below it is history; only the mascot's artwork keeps its violet.

```css
--ff-canvas: #09090B;  --ff-card: #121215;  --ff-raised: #1A1A1F;
--ff-line: rgba(255,255,255,.08);  --ff-line-2: rgba(255,255,255,.18) /* hover */;  --ff-line-3: rgba(255,255,255,.36) /* text fields */
--ff-ink: #F4F4F0;  --ff-ink-2: #ABA69C;  --ff-ink-3: #8F8A81
--ff-lamp: #F0A93B  /* the one accent: main button, active state, top ratings */;  --ff-on-lamp: #1B1204
--ff-ok: #8CC6A0;  --ff-bad: #F2806F
```

Before 2026-12-18: `--purple #7C3AED`, `--orange #F97316`, `--bg #0D0020`; `--imdb #F5C518`, `--rt #FA320A`, `--mc #FFCC34`.

---

## PWA (Progressive Web App)

The site is fully installable as a PWA on all platforms.

### Architecture
- **`sw.js`** at origin root — registered in `<head>` with scope `/`
  - Navigation requests → network-first, cache fallback
  - Static assets (icons, fonts, manifest) → stale-while-revalidate
  - External API calls → network-only (never cached)
- **`assets/site.webmanifest`** — `display: "standalone"`, `start_url: "/"`

### Install UX

**Mobile (≤768px) — `#mobileInstallBanner`**
- Full-width top banner; iOS shows after 1.2s, Android on `beforeinstallprompt`
- 7-day cooldown: `rk_install_banner_dismissed`

**Desktop (>768px) — `#btnInstall` (header button)**
- Glassmorphism gradient-border button; captured `_deferredInstallPrompt`

**iOS bottom-sheet — `#iosPwaPrompt`**
- Slide-up panel, auto-shows after 3.5s; 15-day cooldown: `rk_ios_pwa_dismissed`
- `z-index: 10500`; `#pwa-debug` URL hash bypasses all guards

---

## Pending / Next Steps

- [x] **Redesign shipped** 2026-12-18: Pages `c01337ab`, worker `827a751d`, migration 0004 on both databases.
- [x] **`SYNC_KEY`** on `ratingkino-sync`: set by the owner and verified 2026-12-18 (listed by `npx wrangler secret list --config sync-worker.toml --env=""`; `/sync-now` without it still answers 404). To change it, run the same `secret put` as in the deploy steps.
- [ ] **MX records for findfilm.ai** (owner): Email Routing for support@ and hello@ isn't on yet (no MX at the authoritative nameservers on 2026-12-18).
- [ ] **Email on** (Notify Me, Friday Digest): Resend account and domain, `RESEND_API_KEY`, `MAIL_SECRET`, `MAIL_POSTAL`, the privacy page's mail section, then the switches. `docs/mail-switch-on.md` §1–5.
- [ ] **After launch:** watch real 429s from the AI limits (60 per 10 min per connection) before changing them; one cleanup PR for the list in the 2026-12-18 block ("Post-launch cleanup").

- [x] **Hero cleanup** (`0bb42c7`, `c71c486`, `6180cf6`), live on Pages `16d8d494`. Owner to review the new `search.modePlotPh`, `search.modePlotPhShort` and `cin.heroTitle` translations.
- [x] **Music vibe on phones:** `.ss-music` in the search panel (`7055509`, live; real-phone tap being checked by the owner).
- [x] **Tonight's Three** live and phone-approved (owner, 2026-11-09). Owner reviewing the `t3.*` translations at their own pace.
- [x] **Phase 3, Stages 1–4** live and public on findfilm.ai (`203ed0b3`, 2026-11-09).
- [ ] **Phase 3, Stage 5: Apple sign-in.** On hold: the owner is getting the $99 Apple Developer membership and will provide the credentials and domain setup. The server route exists (`APPLE_CLIENT_ID` empty = off); the button doesn't.
- [ ] **Phase 3, Stage 6: `ratingkino.com`.** Deployed switched off (`4f1c92a`, Pages `23d5d2dd`). Per-minute cleanup of expired `transfers` rows is live (`2bc46a4`). Owner testing `?move=1` signed in on findfilm.ai. Unexplained flicker in the installed macOS app must be resolved before switch-on. At switch-on (`LIVE = true`): test the installed iPhone app in the simulator. True 301 about 3 months after that.

- [x] **UX Phase 1.2, no dead-end searches** and **1.1, the score explained** (`134e232`, live 2026-11-08 as `6981e386`, sync `486e7ed8`).
- [x] **Phase 1 on a real phone** (owner, 2026-11-08): tip placement, animation and the fallback approved.
- [ ] **Owner's review of the Phase 1 strings** in `assets/i18n.js` (`score.*`, `closest.*`), 8 non-English languages.
- [x] **Vibe Dial 30-film test** (`7894f75`): passed, no axis backfill needed.
- [x] **Vibe Dial live** (`3b9bfbd`, Pages `276fca60`, 2026-11-08).
- [ ] **Owner's phone test of the sliders** (feel under a thumb, the UI), and their review of the `dial.*` strings.
- [ ] **After that test (owner agreed):** narrow topic + a mood it doesn't suit: search more films per query (`topK` above 50 needs a metadata fetch; a little slower).
- [ ] **UX Phase 3 (Guest-First):** `assets/store.js` first (per-item dates, so merges can work), remove the first-visit quiz; then Google + Apple sign-in, `/api/me/import` (idempotent, newest change per film wins), ongoing sync. Needs a privacy policy page and the Apple Developer membership.
- [ ] **`ratingkino.com`:** 301 to `findfilm.ai`, with a one-time transfer of guest data first.
- [x] **Trailer reactions, Step 1** (`1a40069`): FF Bot watches trailers in Cinematic's quick view and Classic's Trailer player, synced to YouTube, genre arcs on today's 5 poses; live 2026-11-01 (production `d247140a`)
- [x] **Deploy `8e62b9e`** (trailer reactions, step 2): live 2026-11-02 as `92baa7e5`.
- [x] **Trailer reactions, Step 2: the owner's new poses** (`8e62b9e`): shocked, laughing, teary, hyped in their own sprite `ff-bot-reactions.webp`. `tense` wears think until it has art. The reaction names are shared with the Shorts bot.
- [ ] **Art: a `tense` pose** for the reactions sheet (today it wears think), and ideally the reactions sheet as a real transparent PNG
- [x] **Trailer reactions, Step 3, option (b)** (`561ba23`, live 2026-11-03): an arc per film from the 70B, nightly for Trending + Top Rated (`syncTrailerArcs`, `/api/rx`, `filmArc`). See the 2026-11-03 block.
- [ ] **Trailer reactions: viewers' own reactions (option c)**, to layer on later (the owner's idea). Aggregated per title, they could time beats to real moments.
- [x] **The Shorts bot renders from TMDB stills** (in `findfilm-tiktok-bot`, 2026-11-03 evening): Ken Burns scenes, an AI voiceover (70B script, Aura-2 voice), the FF Bot reacting per script line (the script picks each reaction, so it doesn't need `rx:v1:`).
- [ ] **Trailer reactions, Step 3 as first planned (2026-11-02):** per-trailer timelines. Blocked on a data source; option (b) shipped instead.
  - **Owner's rules:**
    - No `yt-dlp` and no downloading YouTube video, to stay within YouTube's Terms and avoid IP bans.
    - No vision model: too slow and costly.
    - A nightly batch for Trending + Top Rated only.
    - An unmapped trailer falls back to `arcFor()`.
  - **Planned shape:** KV `rx:<youtubeKey>` = `[{t, rx}]` with the 8 reactions; `FFBot.watch` takes `beats`, else `arcFor()`.
  - **Checked: neither proposed source exists.**
    - **TMDB:** `/{movie|tv}/{id}/videos` lists the video only by its YouTube `key` (fields: `id, iso_3166_1, iso_639_1, key, name, official, published_at, site, size, type`), with no file URL. Trending movies + Top Rated + trending TV (60 titles, 55 with a Trailer) have 1 388 videos, all `site: "YouTube"`.
    - **YouTube Data API:** `captions.list` (50 units) returns track metadata only, no text. `captions.download` (200 units) needs OAuth (`youtube.force-ssl` / `youtubepartner`) and edit permission on the video, so a studio's trailer returns 403 `forbidden`.
  - **The owner is choosing between:**
    - (a) a paid licensed trailer feed with files;
    - (b) a per-title arc from TMDB overview + keywords + genres via the 70B, still not timed to the real cuts;
    - (c) viewers' own reactions while watching, aggregated per `youtubeKey`;
    - (d) stopping at the genre arcs.
- [x] **Merge and deploy the phone overflow fixes** (`615bb8f` RTL popovers + `31a26d5` 320px header): on `main` and live 2026-10-27 (production `db17c4dd` from `3026fac`); verified on findfilm.ai at 320/375 in en and ar
- [x] **Social links + mascot** (`168b9cd`) — TikTok + YouTube Shorts strip, corner mascot, footer band in both layouts; live 2026-10-27 (production `3efde451`)
- [x] **Cinematic i18n** — done in `cec4746` (shared `assets/i18n.js`, 9 languages, Arabic RTL); live 2026-10-27 (production `f1121318`)
- [ ] **Native-speaker review of the `cin.*` translations** (Arabic and Ukrainian first) — written in-session, see the 2026-10-27c block
- [x] **Mascot AI moods** (`902d701`) — think / idea / success / confused in both layouts + the corner, sprite cut from the owner's pose sheet by `tools/mascot/cut.sh`; live 2026-10-27 (production `545b03b9`)
- [x] **iOS voice duplication, AI summary over the posters, stale open pages** (`cb8606c`) — live 2026-10-28 (production `3c0f6647`); see the 2026-10-28 block
- [ ] **Owner's iPhone check of voice dictation** on the live site (the fix was verified with a replayed iOS result pattern, not a real mic)
- [x] **Mascot easter egg + first-visit welcome tip** (`bee9a23`) — both layouts; live 2026-10-28 (production `43639d72`); GA event `mascot_egg`
- [ ] **Native-speaker pass on `mascot.welcome` / `mascot.try` / `mascot.hello`** (written in-session, 9 languages) — together with the `cin.*` review
- [x] **FF Bot icons and previews:** live 2026-10-31 (`9934a25`, production `829e4a59`), made from `assets/ff-bot.png` (crop B).
- [ ] **The owner:** Facebook Sharing Debugger and LinkedIn Post Inspector on `/`, `/cinematic/` and a `/pitch/<id>` link (X refreshes within ~7 days)
- [ ] **Optional: per-pitch previews**: `/pitch/:id` links could show the pitched film's poster and title (the Function would rewrite the static OG tags for that route); today every pitch shares the generic preview
- [x] **Classic desktop mascots** (`dfe397a`): `#ffh` beside the hero search (≥1200px) and `.ffp` peeking over "Your Taste DNA" (≥1024px); GA `mascot_click`; live 2026-10-29 (production `c131bc9a`)
- [x] **Deploy `dfe397a`** — live 2026-10-29 (production `c131bc9a` from `2ec4256`); checked on findfilm.ai at 1280 / 1440 and at 375 / 390 / 768 (hidden)
- [x] **Main checkout must pull `main` before its next deploy**: pulled `e3754be` (stash → `pull --ff-only` → pop, clean) before the `3efde451` deploy, which therefore keeps the RTL/320px fixes
- [x] **Header overflows at 320px (both languages)**: fixed in `31a26d5` (`@media (max-width: 340px)`: `.header-btns` 213 → 181px)
- [x] **Header right padding at 341–350px**: the trimmed-header block now applies up to 350px (`ed90300`); 12px of right padding at 345, live 2026-10-29
- [x] **French page overflow at 320px** (`scrollWidth` 325): `#smMenu` capped on phones in `fa85d62`; live 2026-10-28 (production `7865a70b`), verified on findfilm.ai at 320/375 in en, fr, de, es, uk and ar
- [x] **Missing i18n keys (fall back to English)**: really 28 keys in es/fr/zh/ar and 23 in uk; all translated in `ed90300`, live 2026-10-29. All 9 languages now match `en` key for key
- [ ] **Native-speaker pass on the 2026-10-29 translations** (the 28 keys above, es/fr/zh/ar/uk) — together with the `cin.*` review
- [x] **Deploy the touch pass** (`7c8bcb1`) — live 2026-10-16 (production `7155501b`)
- [x] **Owner's on-phone check of the touch pass** — confirmed 2026-10-16: swipe-to-close smooth, no sticky hovers, no focus zoom or text highlights; task closed
- [ ] **Swipe-to-dismiss for Classic's other sheets** (actor profile, Tonight wizard, AI results) — needs a transform transition on each before `FFSheet` can spring them back
- [x] **Old preview deployments can still write to production** — done 2026-10-28 (see the 2026-10-28d block): all 27 previews and 202 old production deployments deleted (newest 5 kept), previews bound to their own KV/D1 via `[env.preview]` (`6369bf8`), isolation verified with a throwaway preview. Delete command: `npx wrangler pages deployment delete <id> --project-name ratingkino --force` (**without `--force` it deletes nothing**); the list command only shows the newest 25, so re-list until empty
- [x] **Security cleanup complete — keys deliberately not rotated** (owner decision 2026-10-29). The TMDB and OMDb keys were publicly downloadable from old deployments' `/.dev.vars` for ~2 months; those deployments are deleted, so they're no longer exposed, and the owner accepts the risk that copies were taken. If a key is ever revoked or abused (TMDB/OMDb errors, OMDb daily quota exhausted), rotate: new keys from the TMDB and OMDb account pages, then: `npx wrangler pages secret put TMDB_KEY --project-name ratingkino` and the same for `OMDB_KEY`; `npx wrangler secret put TMDB_KEY --config sync-worker.toml --env=""` (and `OMDB_KEY` if set there); the repo's `.dev.vars`; `TMDB_API_KEY` in the TikTok bot's `.dev.vars`. Then revoke the old keys and redeploy (`./deploy.sh`) so the Functions pick up the new secrets
- [ ] **Prune old production deployments now and then** — each one stays reachable at its hash URL with production bindings; keep the newest ~5
- [ ] **Optional: Cloudflare Access on preview deployments** (Pages project → Settings → "Enable access policy"), so preview URLs need a login
- [ ] **Preview-environment secrets** — the Pages preview env has none, so real full-stack previews (branch deploys running their own Functions) can't work. Either set TMDB_KEY/OMDB_KEY/WATCHMODE_API_KEY for `--env preview`, or keep using the pass-through recipe in the 2026-09-28 session block
- [x] **Deploy the layout switch** (`e9e186e` + `181aaab`) — live since 2026-09-28 (production `f7503b66`) Classic stays the default; to make Cinematic the default instead, change `DEFAULT_LAYOUT` in the router at the top of `index.html`
- [x] **Ship the Watchlist** (`89d2a3c`) — pushed and deployed 2026-10-08 (production `643bc588`); verified on findfilm.ai, including a Cinematic → Classic round trip
- [x] **Watchlist in Cinematic** — done in `89d2a3c` (shared typed list, `rk_watchlist_v2`)
- [x] **Ship the Cinematic TV tab** (`3a93af7` + `723c905`) — pushed and deployed 2026-10-08 (production `9ffb108d`); verified on findfilm.ai
- [x] **TV Shows tab in Cinematic** — done in `3a93af7` (trending, 12 chips, title search, Quick View, deep-link tab)
- [x] **TV ranking bug in `/api/search`** — fixed in `ca02d1f` (`_resultTitles`): TV results are bucketed and scored by `name` / `original_name`; "the bear" 4th → 1st, "succession" 3rd → 1st. Classic's TV tab benefits; Cinematic still calls TMDB `/search/tv` directly
- [x] **Ship the `/api/search` TV ranking fix** (`ca02d1f`) — merged, pushed and deployed 2026-10-08 (production `6ce11eb0`); verified on findfilm.ai and ratingkino.com
- [ ] **Diacritic-insensitive title matching in `/api/search`** — fold accents on the query and on `_resultTitles()` output so "shogun" finds *Shōgun* and "amelie" finds *Amélie* in Tier 1; it changes movie ranking too, so it needs the owner's go-ahead
- [ ] **Vibe search, next**:
  - [x] **Speed:** streaming (SSE) and a split read, `d8203ed`, live 2026-10-31 (production `be052c2c`). Cards at **3.5s** median and the reply at 7.5s on production; before, about 10s for everything.
  - [x] **The 8B's reasons:** re-prompted in `eef37a3` (pitch before fit, genres in the candidates, no examples; every candidate graded), live 2026-11-01 (production `c7be3b09`). Llama 4 Scout was 13.5s, so the 8B stays.
  - [x] **Nightly ingest** (`ad2b429`, live 2026-11-04): `syncVibeIndex`, 00:30 UTC, the Shorts' pool + trending + the 300 most popular of the last 120 days; plus a typed-title lookup, a recent-releases lane and `newest` in `/api/vibe-search`. Not from `/movie/changes` (~7,300 edits a day, no votes). See the 2026-11-04 block.
  - [x] **Parasite (`plot-9`) misses:** the pick schema asked for `kind` before `guesses` (since `d8203ed`); fixed in `a2c496b`, live 2026-11-04 (production `3fa7fda6`).
  - [x] **The 70B pick's deadline:** 8s since `bc80a46` (production: p99 4.9s, 1 in 120 over 5s).
  - [x] **FF Bot contradicting a found film** (`bc80a46`): the Found line, the guard and the salvage; see the 2026-11-04 block.
  - [ ] **The 8B reply invents a fit when the results miss** (judges: *Taken* "defending his hometown", *Bourne* as "an ex-cop", *Zip Wire* as "space survival"); both prompt versions do it. A stricter "only what the overview says" rule for the message, or the 70B for the line alone.
  - [ ] **Remaining confident-wrong case:** the 70B names an older film it knows for a 2026 plot (*The Bourne Identity* for *Model Citizen*). Nothing in the search contradicts it.
  - [ ] **A 3rd judge round** should include `newest` queries ("the new X movie", "new horror movies") and loose descriptions of this week's films.
  - [ ] **TV shows, next (the owner's call, 2026-11-04):** in the index (a namespace or `type`), which also closes the AI-search-for-TV item below. `syncVibeIndex` and `film-doc.mjs` are the place to start: the Shorts bot promotes series too.
  - [ ] **"More like this":** on every card (query by the film's own vector), and **Taste DNA** as the average of liked films' vectors.
  - [ ] **The owner tries it** on findfilm.ai with `?vibe=1`.
  - [ ] **A 3rd judge round** after `7e5b645`'s last fixes.
  - [x] **Rollout:** the default for everyone since 2026-10-31 (`c6a3248`, production `81ff66b7`); `?vibe=0` opts a browser out.
  - [x] **Stream in Cinematic too:** `17e4ad6`, deployed 2026-10-31 with `ab19ca9` (production `a5991434`); removed with the AI chips in `eef37a3`, so vibe search is Classic's alone.
  - [ ] **Watch Workers AI usage and rate limits** now that every AI search makes 3 text-generation calls.
- [x] **Cinematic = AI-powered exact title search** (`ab19ca9`, live 2026-10-31, production `a5991434`): no Beta label, title-only copy in 9 languages, `/api/title-search` with AI typo / other-language matching, the quick view's AI take
- [x] **Cinematic's AI chips → categories** (`eef37a3`, live 2026-11-01, production `c7be3b09`): Trending, Top Rated, New Releases / New Series, Coming Soon + the collections; no vibe search left in Cinematic
- [ ] **Native-speaker pass on the 2026-10-31f `cin.*` copy** (title search, AI take) — together with the `cin.*` review
- [x] **Fit-summary text is generic**: grounded in TMDB facts with FF Bot's voice in `eef37a3`, live 2026-11-01 (production `c7be3b09`)
- [ ] **Native-speaker pass on the 2026-11-01 chip labels** (13 keys × 8 languages) and a look at the AI take in uk / fr, where the 70B slips (see the 2026-11-01 block)
- [ ] **AI search for TV shows** — `/api/ai-search` is films-only (LLM curation + `search/movie` lookups + movie KV catalog); Cinematic and Classic fall back to title search on the TV tab
- [ ] **Cinematic gaps vs Classic**: voice search (the 9-language UI, TV browsing, TV deep links and the Watchlist are done)
- [ ] **Beta UI prototype feedback** (now `cinematic/index.html`; old preview https://beta-ui.ratingkino.pages.dev) — collect the owner's feedback, then decide: ship it at `/beta/` (add `beta` to `PUBLIC`), port pieces into `index.html`, or iterate. Not yet in it: voice (the watchlist landed in `89d2a3c`, the TV tab in `3a93af7`, i18n in `cec4746`)
- [x] **Deploy `ffa7e37`** (`?movie=` / `?TVShows=` deep links) — live (deployment `29034af3`)
- [ ] **Cast-to-TV receiver for TV shows** — `/tv/:id` (`tv/index.html`) only fetches `/movie/{id}`; needs a media-type signal in its URL and a TV-aware fetch
- [ ] **Media type through id-only lookups** — `MOVIES.find(x => x.id === id)` sites (`openMovie`, `enrichNow`, `updateCardInGrid`, card `onclick`s; the watchlist itself is typed since `89d2a3c`, but `_openWatchlisted()` still ends in `openMovie(id)`) can still collide across movie/TV ids via actor filmographies
- [ ] **Product Hunt listing** — confirm title, tagline, description, and gallery screenshots are ready
- [ ] **SEO** — `<meta name="description">`, Open Graph tags, `<link rel="canonical">` minimal — expand before marketing push. Shared titles now get their own preview tags (`functions/index.js`, `d7edaa8`) and a 1200×630 card (`functions/og/`, `6adaf02`); canonical, `<title>` and JSON-LD are still site-wide.
- [x] **`www.findfilm.ai` redirect** — it had no DNS record at all; now the Worker `findfilm-www-redirect` (`www-redirect/`, `d834fe8`) on the Custom Domain 301s to `https://findfilm.ai` + path + query, live 2026-10-29
- [ ] **Sync Worker monitoring** — no alerting if nightly cron fails; consider health-check script against `/api/cache/status`
- [ ] **AI description translation quality** — m2m100-1.2b; consider switching to llama-3.3-70b-instruct for translation
- [ ] **OMDb rate limit** — free tier 1000 req/day; monitor under traffic spike
- [x] **Mobile RTL layout**: Arabic at 375px and 320px has no horizontal overflow, and the filter bar and feed rows render correctly (2026-10-27, `615bb8f` + `31a26d5`)
- [ ] **Star hover state bug** — dual CSS + inline colour on review stars; can leave stuck state on rapid mouse exit (pre-existing)
- [ ] **Admin password on mobile modal** — client-side toggle only, no real auth
- [ ] **Cross-device watchlist** — currently localStorage only (it is now a single typed key, `rk_watchlist_v2`, behind `FFWatchlist`, so syncing it means changing one file)

---

## Suggested Skills for Next Session

- **`web-perf`** — run Lighthouse / Core Web Vitals audit; the CLS fix (`results-zone`) from this session should be measurable. Good to do before Product Hunt.
- **`cloudflare`** or **`wrangler`** — if touching Pages Functions, D1, KV, or deployment config.
- **`handoff`** — at end of next session to produce the next handoff doc (`/handoff`).
