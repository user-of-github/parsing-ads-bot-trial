import { createServer, type ServerResponse } from 'node:http';

import { loadConfig } from '../config/config.js';
import { describeError } from './http.js';
import { runOnce } from './run.js';

/** HTTP entry point for cloud schedulers. Port: PORT (default 8080). */

const PORT = Number.parseInt(process.env.PORT ?? '8080', 10);

const server = createServer((request, response) => {
  const path = request.url?.split('?')[0] ?? '/';

  if (request.method === 'GET' && (path === '/' || path === '/health' || path === '/healthz')) {
    respond(response, 200, { status: 'ok', service: 'job-listing-radar' });

    return;
  }

  if (path !== '/run') {
    respond(response, 404, { error: 'not found', hint: 'используй POST /run или GET /health' });

    return;
  }

  // Schedulers may send GET; manual runs send POST. Both are accepted.
  if (request.method !== 'POST' && request.method !== 'GET') {
    respond(response, 405, { error: 'method not allowed' });

    return;
  }

  handleRun().then(
    payload => respond(response, 200, payload),
    error => {
      console.error('Ошибка прогона:', describeError(error));
      respond(response, 500, { error: describeError(error) });
    }
  );
});

async function handleRun(): Promise<Record<string, unknown>> {
  const config = loadConfig([], process.env);

  if (!config.apiKey) throw new Error('DASHSCOPE_API_KEY не задан');

  console.log(`Ключевые слова: ${config.keywords.join(', ')}`);
  console.log(`Регион: ${config.area} · порог: ${config.threshold}%`);

  const result = await runOnce(config);

  return {
    foundTotal: result.foundTotal,
    candidates: result.candidates,
    matches: result.matches.length,
    deferred: result.deferred,
    unscored: result.unscored,
    telegramSent: result.telegramSent,
    telegramErrors: result.telegramErrors
  };
}

function respond(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

server.listen(PORT, () => {
  console.log(`Сервер слушает порт ${PORT}: GET /health, POST /run`);
});
