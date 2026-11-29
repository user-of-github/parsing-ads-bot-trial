/** Environment-driven settings. Supabase is required for keywords, profile and prompt. */

import {
  DEFAULT_AREA,
  DEFAULT_BASE_URL,
  DEFAULT_MATCH_THRESHOLD,
  DEFAULT_MODEL,
  DEFAULT_SEARCH_BASE_URL,
  DEFAULT_SITE_ALIAS,
  LLM_CONCURRENCY,
  MAX_CANDIDATES_TO_RATE,
  MAX_PAGES_PER_KEYWORD
} from './constants.ts';
import type { SiteConfig } from '../listings/listings.ts';

export interface Config {
  keywords: string[];
  /** Region code: 1002 — Minsk, 16 — all of Belarus. */
  area: string;
  threshold: number;
  maxPages: number;
  maxCandidates: number;
  concurrency: number;
  site: SiteConfig;
  supabaseUrl: string;
  supabaseServiceKey: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Skip writing state; useful for test runs. */
  dryRun: boolean;
  telegram: TelegramConfig
}

export interface TelegramConfig {
  token: string;
  /** Recipients; multiple ids are comma-separated. */
  chatIds: string[]
}

export const loadConfig = (argv: string[], env: NodeJS.ProcessEnv): Config => {
  return {
    keywords: splitList(env.KEYWORDS) ?? [],
    area: argv.length > 0 ? argv[0]! : (env.AREA ?? DEFAULT_AREA),
    threshold: toInt(env.MATCH_THRESHOLD, DEFAULT_MATCH_THRESHOLD),
    maxPages: toInt(env.MAX_PAGES, MAX_PAGES_PER_KEYWORD),
    maxCandidates: toInt(env.MAX_CANDIDATES, MAX_CANDIDATES_TO_RATE),
    concurrency: Math.max(1, toInt(env.LLM_CONCURRENCY, LLM_CONCURRENCY)),
    site: {
      baseUrl: env.SEARCH_BASE_URL ?? DEFAULT_SEARCH_BASE_URL,
      site: env.SITE_ALIAS ?? DEFAULT_SITE_ALIAS
    },
    supabaseUrl: (env.SUPABASE_URL ?? '').replace(/\/$/, ''),
    supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    apiKey: env.DASHSCOPE_API_KEY ?? '',
    baseUrl: env.DASHSCOPE_BASE_URL ?? DEFAULT_BASE_URL,
    model: env.DASHSCOPE_MODEL ?? DEFAULT_MODEL,
    dryRun: env.DRY_RUN === '1' || env.DRY_RUN === 'true',
    telegram: {
      token: env.TELEGRAM_BOT_TOKEN ?? '',
      chatIds: splitList(env.TELEGRAM_CHAT_ID) ?? []
    }
  };
};

const splitList = (raw: string | undefined): string[] | null => {
  if (!raw) return null;

  const items = raw.split(',').map(item => item.trim()).filter(Boolean);

  return items.length > 0 ? items : null;
};

const toInt = (raw: string | undefined, fallback: number): number => {
  const value = Number.parseInt(raw ?? '', 10);

  return Number.isFinite(value) ? value : fallback;
};
