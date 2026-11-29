import type { Config } from '../config/config.ts';
import { runPipeline, type PipelineResult } from './pipeline.ts';
import { loadRemoteConfig } from '../storage/remote-config.ts';
import { renderMessages, renderTable } from '../report/report.ts';
import { createStorage } from '../storage/storage.ts';
import { loadSubscribers } from '../storage/subscribers.ts';
import { sendMessages } from '../telegram/telegram.ts';

/**
 * Shared scenario for every entry point: onboard subscribers, run the
 * pipeline, deliver the digest to every active chat.
 */
export const runOnce = async (config: Config): Promise<RunOnceResult> => {
  const storage = createStorage(config);
  const remote = await loadRemoteConfig(config.supabaseUrl, config.supabaseServiceKey);

  const subscribers = await loadSubscribers(
    config.supabaseUrl,
    config.supabaseServiceKey,
    config.telegram.token,
    remote
  );
  const chatIds = subscribers.map(subscriber => subscriber.chatId);

  console.log(`подписчиков: ${chatIds.length}`);

  const result = await runPipeline(config, storage);

  const messages = renderMessages(result.matches);
  let telegramSent = 0;
  const telegramErrors: string[] = [];

  const shouldSend = messages.length > 0 && config.telegram.token && chatIds.length > 0;

  if (shouldSend) {
    const delivery = await sendMessages(messages, { token: config.telegram.token, chatIds });

    telegramSent = delivery.sent;
    telegramErrors.push(...delivery.errors);
  }

  return { ...result, messages, telegramSent, telegramErrors };
};

export interface RunOnceResult extends PipelineResult {
  /** Ready-to-send messenger messages. */
  messages: string[];
  telegramSent: number;
  telegramErrors: string[]
}

export const printResult = (result: RunOnceResult, config: Config): void => {
  console.log('');
  console.log(renderTable(result.matches));
  console.log('');

  for (const message of result.messages) {
    console.log(message.replace(/<[^>]+>/g, ''));
    console.log('');
  }

  console.log(
    `Итог: найдено ${result.foundTotal}, проверено ${result.candidates}, `
    + `подходит ${result.matches.length}, отложено ${result.deferred}, без оценки ${result.unscored}`
  );

  if (config.telegram.token) {
    console.log(`Telegram: отправлено ${result.telegramSent} сообщений, ошибок ${result.telegramErrors.length}`);
  }

  if (config.dryRun) console.log('DRY_RUN: состояние не сохранено');
};
