import { fetchJson } from '../core/http.ts';
import { sendMessages } from '../telegram/telegram.ts';
import type { RemoteConfig } from './remote-config.ts';

export interface Subscriber {
  chatId: string;
  createdAt: string;
  active: boolean
}

interface SubscriberRow {
  chat_id: string;
  created_at: string;
  active: boolean
}

interface TelegramUpdate {
  update_id: number;
  message?: { chat?: { id?: number }; text?: string };
  edited_message?: { chat?: { id?: number } }
}

interface TelegramUpdatesResponse {
  ok?: boolean;
  result?: TelegramUpdate[]
}

/**
 * Active subscribers from `radar_subscribers`. Before reading, new users
 * are onboarded: Telegram keeps sent updates for 24 h, and the bot runs
 * at least twice a day, so every /start is picked up without a webhook.
 */
export const loadSubscribers = async (
  supabaseUrl: string,
  serviceKey: string,
  telegramToken: string,
  remote: RemoteConfig
): Promise<Subscriber[]> => {
  const fresh = await onboardNewUsers(supabaseUrl, serviceKey, telegramToken, remote);

  const rows = await fetchJson<SubscriberRow[]>(
    `${supabaseUrl}/rest/v1/radar_subscribers?select=chat_id,created_at,active&active=eq.true`,
    { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  );

  if (fresh.length > 0) console.log(`новых подписчиков: ${fresh.length}`);

  return rows.map(row => ({ chatId: row.chat_id, createdAt: row.created_at, active: row.active }));
};

/** Reads pending bot updates, saves and greets chats that sent /start or any message. */
const onboardNewUsers = async (
  supabaseUrl: string,
  serviceKey: string,
  telegramToken: string,
  remote: RemoteConfig
): Promise<string[]> => {
  if (!telegramToken) return [];

  const payload = await fetchJson<TelegramUpdatesResponse>(
    `https://api.telegram.org/bot${telegramToken}/getUpdates?limit=100`,
    {}
  );
  const updates = payload.result ?? [];

  const chats = new Set<string>();
  const stopped = new Set<string>();

  for (const update of updates) {
    const chat = update.message?.chat ?? update.edited_message?.chat;
    if (chat?.id === undefined) continue;

    const text = update.message?.text ?? '';

    if (text.startsWith('/stop')) {
      stopped.add(String(chat.id));
      await deactivate(supabaseUrl, serviceKey, String(chat.id));
      continue;
    }

    // /start and any plain text subscribe; other commands are ignored.
    if (text.startsWith('/start') || !text.startsWith('/')) chats.add(String(chat.id));
  }

  // Confirm processed updates so Telegram drops them: without the offset
  // every run would re-read the same 24-hour backlog and re-send replies.
  if (updates.length > 0) {
    const lastUpdateId = updates[updates.length - 1]!.update_id;
    await fetchJson<TelegramUpdatesResponse>(
      `https://api.telegram.org/bot${telegramToken}/getUpdates?offset=${lastUpdateId + 1}&limit=1`,
      {}
    );
  }

  // A chat that sent both /stop and a follow-up message counts as active again.
  for (const chatId of stopped) chats.delete(chatId);

  // Deactivation happened in the database; confirm it to the user's chat.
  if (stopped.size > 0) {
    const confirmed = [...stopped].filter(chatId => !chats.has(chatId));

    if (confirmed.length > 0) {
      await sendMessages(
        ['Отписал. Подборки приходить больше не будут. Захочешь вернуться — просто напиши мне что-нибудь.'],
        { token: telegramToken, chatIds: confirmed }
      );
    }
  }

  if (chats.size === 0) return [];

  const existing = await fetchJson<SubscriberRow[]>(
    `${supabaseUrl}/rest/v1/radar_subscribers?select=chat_id,created_at,active`,
    { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  );

  // Greet only genuinely new chats; existing subscribers get the digest instead.
  const fresh = [...chats].filter(chatId => {
    const row = existing.find(item => item.chat_id === chatId);

    return row === undefined || !row.active;
  });

  if (fresh.length === 0) return [];

  const response = await fetch(`${supabaseUrl}/rest/v1/radar_subscribers`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates'
    },
    body: JSON.stringify(fresh.map(chatId => ({ chat_id: chatId, active: true }))),
    signal: AbortSignal.timeout(30_000)
  });

  if (!response.ok) {
    console.error(`подписка новых чатов не удалась: HTTP ${response.status}: ${await response.text()}`);

    return [];
  }

  const welcome = renderWelcome(remote);

  await sendMessages([welcome], { token: telegramToken, chatIds: fresh });

  return fresh;
};

const deactivate = async (supabaseUrl: string, serviceKey: string, chatId: string): Promise<void> => {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/radar_subscribers?chat_id=eq.${chatId}`,
    {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify({ active: false }),
      signal: AbortSignal.timeout(30_000)
    }
  );

  if (!response.ok) {
    console.error(`отписка чата ${chatId} не удалась: HTTP ${response.status}`);
  }
};

/** Welcome text built from the live Supabase config: keywords and profile. */
const renderWelcome = (remote: RemoteConfig): string => {
  const keywords = remote.keywords ?? [];
  const profile = remote.profileShort ?? 'профиль пока не заполнен';
  const parts = [
    'Привет! Я поищу для тебя вакансии и буду присылать подборку два раза в день, утром и в обед.',
    `Ищу по словам: ${keywords.join(', ')}.`,
    `Прикидываю соответствие под такой профиль: ${profile}`,
    'Если что-то из этого не про тебя — скажи владельцу бота, он поменяет настройки.',
    'Отписаться можно в любой момент, просто напиши /stop.'
  ];

  return parts.join('\n\n');
};
