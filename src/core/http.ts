import { setTimeout as delay } from 'node:timers/promises';

import {
  CAPTCHA_BACKOFF_MS,
  DEFAULT_ACCEPT,
  REQUEST_RETRIES,
  REQUEST_TIMEOUT_MS,
  RETRY_DELAY_MS,
  USER_AGENT
} from '../config/constants.ts';

/** Bot-check page marker: the site serves it with HTTP 200. */
const CAPTCHA_MARKER = 'Подтвердите, что вы не робот';

/**
 * GET with timeout and retries: the site intermittently answers 5xx
 * or drops the connection.
 *
 * The bot-check page arrives with HTTP 200 and a normal HTML length,
 * so a marker check is mandatory; on captcha the request is retried
 * with a growing delay.
 *
 * Browser-like headers are only sent to HTML pages: Supabase rejects
 * secret keys coming from browser user agents.
 */
export const fetchText = async (
  url: string,
  headers: Record<string, string> = {}
): Promise<string> => {
  let lastError: unknown;

  for (let attempt = 1; attempt <= REQUEST_RETRIES; attempt++) {
    try {
      const text = await requestOnce(url, headers);

      if (isCaptcha(text)) {
        lastError = new Error(`капча вместо страницы: ${url}`);
        if (attempt < REQUEST_RETRIES) await delay(CAPTCHA_BACKOFF_MS * attempt);
        continue;
      }

      return text;
    } catch (error) {
      lastError = error;
      if (attempt < REQUEST_RETRIES) await delay(RETRY_DELAY_MS * attempt);
    }
  }

  throw new Error(`Не удалось загрузить ${url}: ${describeError(lastError)}`);
};

export const fetchJson = async <T>(
  url: string,
  headers: Record<string, string> = {}
): Promise<T> => {
  const text = await fetchText(url, { Accept: 'application/json', ...headers });

  return JSON.parse(text) as T;
};

export const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The site returned a bot-check page instead of content. */
export const isCaptcha = (html: string): boolean => html.includes(CAPTCHA_MARKER);

const requestOnce = async (url: string, headers: Record<string, string>): Promise<string> => {
  const browserLike = headers.Accept === 'application/json';
  const siteHeaders = browserLike
    ? headers
    : {
      'User-Agent': USER_AGENT,
      Accept: DEFAULT_ACCEPT,
      'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      ...headers
    };

  const response = await fetch(url, {
    headers: siteHeaders,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
  }

  return response.text();
};
