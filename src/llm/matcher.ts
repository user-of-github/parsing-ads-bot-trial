import { setTimeout as delay } from 'node:timers/promises';

import { MAX_DESCRIPTION_CHARS } from '../config/constants.js';
import { describeError } from '../core/http.js';

export interface MatcherOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Candidate profile; comes from Supabase (radar_config, key `profile_short`). */
  profile: string;
  /** System prompt; comes from Supabase (radar_config, key `system_prompt`). */
  systemPrompt?: string
}

interface ChatResponse {
  choices?: Array<{ message?: { content?: string } }>
}

/**
 * Scores a listing against the profile. The model replies with a single
 * number, so an answer costs ~2 tokens. Returns null when scoring fails.
 */
export async function scoreListing(
  title: string,
  description: string,
  options: MatcherOptions
): Promise<number | null> {
  if (!options.apiKey) return null;

  const system = options.systemPrompt;
  if (!system) return null;
  const userContent = [
    `Кандидат: ${options.profile}`,
    `Объявление: ${title}`,
    description.slice(0, MAX_DESCRIPTION_CHARS)
  ].join('\n\n');

  try {
    const response = await fetch(`${options.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`
      },
      body: JSON.stringify({
        model: options.model,
        temperature: 0,
        max_tokens: 8,
        enable_thinking: false,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userContent }
        ]
      }),
      signal: AbortSignal.timeout(60_000)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }

    const payload = await response.json() as ChatResponse;

    return parseScore(payload.choices?.[0]?.message?.content ?? '');
  } catch (error) {
    console.error(`оценка не удалась (${title}): ${describeError(error)}`);

    return null;
  }
}

/** Extracts the score: "72", "72%", "72 out of 100" all yield 72. */
export function parseScore(content: string): number | null {
  const match = content.match(/\d{1,3}/);

  if (!match) return null;

  return Math.max(0, Math.min(100, Number.parseInt(match[0], 10)));
}

/** Runs tasks with a concurrency limit, preserving result order. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]!, index);
      if (cursor < items.length) await delay(100);
    }
  });

  await Promise.all(runners);

  return results;
}
