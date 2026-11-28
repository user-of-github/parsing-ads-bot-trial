# Job Listing Radar

A Telegram bot that scans ads listings, scores them with an LLM and sends matches to Telegram. Configs and prompts are stored in Supabase project (Postgres DB tables)

## Tech Stack

- _TypeScript, Node.js_
- _cheerio (HTML parsing)_
- _Alibaba Cloud Model Studio API (deepseek v4.1-flash)_
- _Supabase_
- _Telegram Bot API_
- _GitHub Actions (cron)_
- _ESLint Stylistic_

## .env Structure

```dotenv
# Alibaba Cloud (DashScope) API key
DASHSCOPE_API_KEY=

# Supabase project URL
SUPABASE_URL=

# Supabase service role key (bypasses RLS, keep in secrets only)
SUPABASE_SERVICE_ROLE_KEY=

# Telegram bot token from @BotFather
TELEGRAM_BOT_TOKEN=

# Recipient chat ids, comma-separated
TELEGRAM_CHAT_ID=
```

Optional: `MATCH_THRESHOLD`, `AREA`, `MAX_CANDIDATES`, `DASHSCOPE_MODEL`, `KEYWORDS`, `DRY_RUN`.
