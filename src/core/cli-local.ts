import { loadConfig } from '../config/config.ts';
import { printResult, runOnce } from './run.ts';
import { describeStorage } from '../storage/storage.ts';

/** Local console entry point: full run with a table printed to the terminal. */
const main = async (): Promise<number> => {
  const config = loadConfig(process.argv.slice(2), process.env);

  console.log(`Ключевые слова: ${config.keywords.join(', ')}`);
  console.log(`Регион: ${config.area} · порог: ${config.threshold}% · страниц на слово: ${config.maxPages}`);
  console.log(`Состояние: ${describeStorage(config)}`);

  if (!config.apiKey) {
    console.error('DASHSCOPE_API_KEY не задан: отбирать объявления нечем.');

    return 1;
  }

  if (config.telegram.token) {
    console.log('Подписчики берутся из Supabase (radar_subscribers); новые подключаются командой /start боту.');
  }

  const result = await runOnce(config);

  printResult(result, config);

  return result.telegramErrors.length > 0 ? 1 : 0;
};

main().then(
  code => {
    process.exitCode = code;
  },
  error => {
    console.error('Ошибка прогона:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
);
