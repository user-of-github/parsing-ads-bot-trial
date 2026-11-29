import type { Config } from '../config/config.ts';
import { runPipeline, type PipelineResult } from './pipeline.ts';
import { renderMessages, renderHeader, renderTable } from '../report/report.ts';
import { createStorage } from '../storage/storage.ts';
import { sendMessages } from '../telegram/telegram.ts';

/** Shared scenario for every entry point: run the pipeline, print and send the result. */
export const runOnce = async (config: Config): Promise<RunOnceResult> => {
  const storage = createStorage(config);
  const result = await runPipeline(config, storage);

  const messages = renderMessages(result.matches);
  // An empty list renders as a short "nothing new yet" note, so it is sent too.
  if (messages.length === 0) messages.push(renderHeader(result.matches));
  let telegramSent = 0;
  const telegramErrors: string[] = [];

  const shouldSend = messages.length > 0 && config.telegram.token && config.telegram.chatIds.length > 0;

  if (shouldSend) {
    const delivery = await sendMessages(messages, config.telegram);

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
