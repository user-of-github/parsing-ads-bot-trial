/** Constants that do not depend on environment. */

// Overridden by Supabase (search_base_url, site_alias).
export const DEFAULT_SEARCH_BASE_URL = 'https://rabota.by';
export const DEFAULT_SITE_ALIAS = 'rabota_by';

export const SEARCH_PATH = '/shards/vacancy/search';

export const USER_AGENT
  = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// The site returns 406 for composite Accept headers, so we ask for HTML only.
export const DEFAULT_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

export const REQUEST_TIMEOUT_MS = 30_000;
export const REQUEST_RETRIES = 4;
export const RETRY_DELAY_MS = 1_500;

// The site serves its bot-check page with HTTP 200; only waiting helps.
export const CAPTCHA_BACKOFF_MS = 3_000;
export const CAPTCHA_RETRIES = 3;

export const REQUEST_DELAY_MS = 500;

export const MAX_PAGES_PER_KEYWORD = 2;

// Deliberately low: a false positive is cheaper than a missed match.
export const DEFAULT_MATCH_THRESHOLD = 60;

export const DEFAULT_AREA = '1002';

// Cheap model; answers with a single number, ~2 tokens per reply.
export const DEFAULT_MODEL = 'deepseek-v4.1-flash';

export const DEFAULT_BASE_URL = 'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1';

export const MAX_DESCRIPTION_CHARS = 4_000;

export const MAX_CANDIDATES_TO_RATE = 40;

export const LLM_CONCURRENCY = 6;

// The site serves a bot-check page when hit too hard; descriptions stay gentle.
export const DESCRIPTION_CONCURRENCY = 3;

export const STATE_VERSION = 1;

export const STATE_RETENTION_DAYS = 90;

// Telegram splits messages at 4096 chars; keep a safety margin.
export const TELEGRAM_MESSAGE_LIMIT = 3_800;
