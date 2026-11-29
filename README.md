# Job Listing Radar

A Telegram bot that scans job listings, scores them with an LLM and sends matches to Telegram.

## Tech Stack

- TypeScript, Node.js 22.18+ (native type stripping, no build step)
- cheerio (HTML parsing)
- Alibaba Cloud DashScope LLM (deepseek-v4.1-flash)
- Supabase (config + state, REST via fetch)
- Telegram Bot API
- GitHub Actions (triggered by Supabase pg_cron)
- ESLint, node:test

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
