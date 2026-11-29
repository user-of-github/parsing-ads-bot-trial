# AGENTS.md

A guide for AI agents and anyone opening the project for the first time.
Project: a job listing scanner (currently rabota.by) with LLM filtering
and Telegram delivery of matching listings.

## What it does

1. Searches listings by a list of keywords.
2. Merges results, drops duplicates and already processed listings.
3. Asks an LLM (Alibaba Cloud, `deepseek-v4.1-flash`) to score each
   listing from 0 to 100 against the candidate profile.
4. Keeps everything above the threshold (`MATCH_THRESHOLD`, default 60).
5. Sends the result to Telegram.

One launch = one pass. State (which listings were already shown) persists
between launches, so there are no repeat messages.

## Where the data lives

The candidate profile, keywords, prompt, search site URL and the list of
processed listings are stored in **Supabase** (tables `radar_config` and
`radar_seen`), not in code. These are private data; the repository is public.

Supabase is **required**: without `SUPABASE_URL` and a service role key the
run fails immediately. The schema and seed data live in `migrations/` —
apply them in the Supabase SQL Editor once per project. Config edits go
through the Table Editor, no code changes or commits needed.

## Quick start

```bash
npm install
cp .env.example .env       # fill in DASHSCOPE_API_KEY, SUPABASE_*, TELEGRAM_*
npm run start:local-console
```

For scheduled runs without your own server see the
"GitHub Actions deployment" section.

## Commands

| Command | What it does |
|---|---|
| `npm run start:local-console` | Full run with a table printed to the terminal. Telegram sends too, if configured. |
| `npm run start:ci` | Same, but without `.env`: parameters come from the environment only. For GitHub Actions. |
| `npm test` | Tests (`node:test`, native type stripping). |
| `npm run lint` / `lint:fix` | ESLint with stylistic rules. |
| `npm run typecheck` | `tsc --noEmit`. |

## File structure

```
src/
  config/
    config.ts           reading settings from the environment
    constants.ts        numeric and string constants
  core/
    cli-local.ts        local console entry point
    run.ts              shared scenario: pipeline + report + Telegram
    pipeline.ts         search -> dedup -> filter -> LLM scoring -> threshold
    state.ts            pure state operations (dedup, prune, merge)
    http.ts             fetch with timeout and retries
    types.ts            domain types
  listings/
    listings.ts         site requests, normalization, description fetching
  llm/
    matcher.ts          LLM scoring, concurrency limiting
  storage/
    remote-config.ts    reads radar_config from Supabase
    storage.ts          storage entry point (Supabase)
    storage-supabase.ts state in Supabase (radar_seen)
  report/
    report.ts           console table and Telegram messages
  telegram/
    telegram.ts         message delivery
migrations/             SQL for Supabase (schema + seed data)
test/                   tests grouped by meaning, not by files
.github/
  workflows/
    radar.yml           workflow triggered by Supabase pg_cron via repository_dispatch
```

## Environment variables

The full list with comments is in `.env.example`.

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `DASHSCOPE_API_KEY` | yes | — | Alibaba Cloud key. No key, no scoring. |
| `SUPABASE_URL` | for Supabase | — | Project URL from Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | for Supabase | — | service_role key, bypasses RLS. Secrets only |
| `TELEGRAM_BOT_TOKEN` | for delivery | — | token from @BotFather |
| `MATCH_THRESHOLD` | no | `60` | match threshold |
| `DASHSCOPE_MODEL` | no | `deepseek-v4.1-flash` | cheap model, replies with one number |
| `DRY_RUN` | no | `0` | `1` — do not write state |

## Subscribers

Recipients live in the `radar_seen`-adjacent table `radar_subscribers`
(Supabase), not in the environment. A user subscribes by sending any
message or `/start` to the bot; the next run picks the chat up from
`getUpdates`, stores it and sends a welcome text built from the live
config (keywords + profile). `/stop` deactivates the chat and sends a
confirmation. Digests go to all active subscribers.

## Supabase

Three tables, accessed via REST (`fetch`, no SDK) with the service_role key.
Schema and seed data are in `migrations/`: `001_create_tables.sql` (tables +
RLS), `002_seed_config.sql` (config rows, idempotent) and `003_multiuser.sql`
(subscribers + the `score` column). Apply all via SQL Editor when setting
up a new project.

### radar_config

Key-value config. Edited via Table Editor, no commits needed:

| Key | Meaning |
|---|---|
| `keywords` | search keywords, comma-separated |
| `profile_short` | candidate profile for the prompt |
| `system_prompt` | system prompt for the model |
| `search_base_url` | search site base URL, e.g. `https://rabota.by` |
| `site_alias` | site key for dedup, e.g. `rabota_by` |

### radar_seen

| Column | Meaning |
|---|---|
| `site` | site key, logically references `site_alias` |
| `vacancy_id` | listing id on the site |
| `title` | title at processing time |
| `score` | LLM score; already-scored listings are never re-scored |
| `found_at` | when it was processed |

Primary key `(site, vacancy_id)`: identical ids on different sites do not
collide. The state is shared between subscribers; a scored listing is
never sent to the LLM again. Rows older than 90 days are pruned on every
save.

### radar_subscribers

| Column | Meaning |
|---|---|
| `chat_id` | Telegram chat id of a subscriber |
| `created_at` | when they subscribed |
| `active` | `false` after `/stop` |

### RLS

RLS is enabled on all three tables with no policies. The anon key reads
nothing; the bot uses service_role, which bypasses RLS.

### Settings priority

`KEYWORDS` from the environment > Supabase. Everything else:
Supabase > environment variables > constants. Supabase is mandatory: without
it the run fails immediately rather than falling back to defaults.

## GitHub Actions deployment (recommended)

Works from Belarus, no card needed, state lives in Supabase.
The file is already in the project: `.github/workflows/radar.yml`.

### Why it fits

The bot is not a server: it wakes up, works for 40 s, dies. GitHub Actions
gives a disposable Ubuntu VM on cron — exactly this scenario. Public
repositories have unlimited free minutes; private ones spend ~$0.04 per run
from the $12 monthly credit (about 300 runs).

### Step 1. Repository

```bash
git init
git add .
git commit -m "init"
git remote add origin https://github.com/USER/radar.git
git push -u origin main
```

### Step 2. Secrets

**Settings → Secrets and variables → Actions → Secrets**:

| Name | Value |
|---|---|
| `DASHSCOPE_API_KEY` | Alibaba Cloud key |
| `TELEGRAM_BOT_TOKEN` | token from @BotFather |
| `SUPABASE_URL` | Project URL from Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key |

The **Variables** tab (optional) overrides settings:
`MATCH_THRESHOLD`, `AREA`, `MAX_CANDIDATES`, `DASHSCOPE_MODEL`.

Secrets are masked as `***` in logs.

Repository write permissions are no longer needed: state lives in Supabase,
the workflow commits nothing.

### Step 3. First run

**Actions → Radar → Run workflow**. The `dry-run` checkbox is a test without
Telegram delivery and without state changes.

Watch the log: it should say `конфиг из Supabase: 5 из 5 ключей`, then
`Итог: найдено ..., подходит ...`.

### Step 4. Schedule

Scheduling lives in Supabase, not in GitHub: `pg_cron` calls the GitHub
`repository_dispatch` API twice a day (07:00 and 12:00 UTC = 10:00 and
15:00 Minsk). The workflow itself has no `schedule` trigger: GitHub's
native cron turned out unreliable at peak hours.

Setup (one time, in the Supabase SQL Editor):

1. Enable `pg_net`: `create extension if not exists pg_net;`
2. Store a fine-grained PAT (Contents: Read and write on this repo only)
   in `radar_config` under the key `github_token`.
3. Create the function `trigger_radar_run()` and the cron jobs:
   `cron.schedule('radar-morning', '0 7 * * *', ...)` and
   `cron.schedule('radar-noon', '0 12 * * *', ...)`.

Cron expressions in pg_cron are UTC-based. Minsk is UTC+3.

### Limitations

| | |
|---|---|
| pg_cron accuracy | runs within a minute of the schedule |
| Repository activity | GitHub disables workflows after 60 days without commits |

## Gotchas

**Site API.** The public `api.rabota.by/vacancies` returns 403 without an
app OAuth token. The search page's internal endpoint `/shards/vacancy/search`
is used instead. It is undocumented and may change. If search breaks, look
here first.

**Accept header.** The site returns 406 for a composite `Accept` like
`text/html,application/json`. That is why `constants.ts` has `DEFAULT_ACCEPT`
with HTML only. Do not change it without a reason.

**Base URL for token-plan keys.** The regular
`dashscope-intl.aliyuncs.com/compatible-mode/v1` answers 401 to token-plan
keys. The working address is in `DEFAULT_BASE_URL`.

**`enable_thinking: false` is mandatory.** Without it `deepseek-v4.1-flash`
goes into reasoning mode and returns an empty string at `max_tokens: 8`.

**Captcha with HTTP 200.** The main trap. The site serves a "Подтвердите,
что вы не робот" page with HTTP 200 and a normal HTML length. If undetected,
`fetchDescription` reports "no description" and the listing silently drops
out of the report. `http.ts` checks for the marker and retries with
3/6/9 s delays. The captcha clears itself in 10-30 s. Covered by tests in
`test/http.test.ts`.

Log signature: the `капча вместо страницы` line instead of `описание
объявления не найдено`.

**Empty description.** When the parser finds no description, `fetchDescription`
throws. Such a listing gets `score: null`, does not enter the report and is
not remembered — it will be retried next launch. Scoring by title alone is
random, so it is never done.

**Traffic.** One run ≈ 12 MB (1.3 MB search + 10.6 MB descriptions,
~272 KB per listing page). At 1 TB/month that is tens of thousands of runs.

**Supabase free tier.** Projects sleep after 7 days of inactivity; the daily
run keeps it awake. The database limit is 500 MB; `radar_seen` rows are pruned
after 90 days, so there is plenty of headroom.

## Development rules

- No invented abstractions: code is split into functions and small classes
  only where a second implementation plausibly exists.
- Comments are minimal, in English, explaining "why", not "what".
- Style is enforced by ESLint (Google TypeScript Style guide basis):
  single quotes, no trailing commas, semicolons, 2-space indent,
  max line length 130. Arrow functions over `function` declarations.
- Node runs TypeScript natively (type stripping, `--experimental-strip-types`):
  no tsx, no build step. Imports must use `.ts` extensions; parameter
  properties are not supported.
- New constants go to `constants.ts`, not inline.
- New settings go to `config.ts` plus a line in `.env.example`.
- New Supabase keys go to the `radar_config` table, read in `remote-config.ts`.
- A test for every non-obvious rule: threshold, escaping, message length
  limit, deduplication.

## Candidate profile

The profile lives in Supabase (`radar_config`, key `profile_short`); there is
no fallback in the repository. Profile edits go to the database, no commits.
The scoring prompt lives there too (key `system_prompt`). The prompt is tuned
for **recall**: better to show an extra listing than to miss a fitting one.
Hence the low threshold (60) and the fact that unfamiliar technologies next
to the main stack do not cut the score.
