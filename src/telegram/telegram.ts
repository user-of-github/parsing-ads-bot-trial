import { setTimeout as delay } from 'node:timers/promises';

import { describeError } from '../core/http.ts';

const TELEGRAM_API = 'https://api.telegram.org';

export interface TelegramOptions {
  token: string;
  chatIds: string[];
  /** API base override; tests only. */
  apiBase?: string
}

export interface TelegramResult {
  sent: number;
  errors: string[]
}

/** Sends each text to each chat as a separate message. */
export const sendMessages = async (
  texts: string[],
  options: TelegramOptions,
  log: (message: string) => void = console.log
): Promise<TelegramResult> => {
  const result: TelegramResult = { sent: 0, errors: [] };
  const apiBase = options.apiBase ?? TELEGRAM_API;

  for (const chatId of options.chatIds) {
    for (const text of texts) {
      try {
        await sendOne(text, chatId, options.token, apiBase);
        result.sent++;
        await delay(300);
      } catch (error) {
        const message = `chat ${chatId}: ${describeError(error)}`;

        result.errors.push(message);
        log(`Telegram: ${message}`);
      }
    }
  }

  return result;
};

const sendOne = async (
  text: string,
  chatId: string,
  token: string,
  apiBase: string
): Promise<void> => {
  const response = await fetch(`${apiBase}/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    }),
    signal: AbortSignal.timeout(30_000)
  });

  if (!response.ok) {
    const body = await response.text();

    throw new Error(`HTTP ${response.status}: ${body.slice(0, 300)}`);
  }
};
