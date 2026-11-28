# Job Listing Radar

Telegram-бот для ежедневного мониторинга вакансий: сканирует rabota.by по
ключевым словам, отбирает подходящие с помощью LLM и присылает подборку
в Telegram.

## Как работает

1. Ищет объявления по списку ключевых слов.
2. Сливает результаты, убирает дубликаты и уже просмотренные объявления.
3. LLM оценивает каждое объявление от 0 до 100 по профилю кандидата.
4. Всё, что выше порога (по умолчанию 60), уходит в Telegram.
5. Обработанные объявления запоминаются — повторных сообщений нет.

Профиль, ключевые слова, промпт и состояние просмотренных объявлений
хранятся в Supabase, а не в коде. Репозиторий публичный, приватных данных
в нём нет.

## Технологии

| Слой | Технология |
|---|---|
| Язык | TypeScript 6, Node.js 22+ (ESM) |
| Запуск | tsx (без сборки), GitHub Actions cron (2 раза в день) |
| Парсинг | нативный fetch + cheerio (HTML-страницы вакансий) |
| LLM | Alibaba Cloud DashScope, модель deepseek-v4.1-flash (OpenAI-совместимый API) |
| Хранение | Supabase: REST API через fetch (radar_config, radar_seen), RLS без политик |
| Доставка | Telegram Bot API (HTML-разметка, лимит 4096 символов на сообщение) |
| Код качества | ESLint (Google TS Style, 130 колонок), tsc --noEmit, node:test |
| Инфраструктура | GitHub Actions, Dockerfile для Google Cloud Run (альтернатива) |

## Переменные окружения

Скопируй `.env.example` в `.env` и заполни:

| Переменная | Обязательна | Описание |
|---|---|---|
| `DASHSCOPE_API_KEY` | да | ключ Alibaba Cloud (DashScope) |
| `SUPABASE_URL` | да | URL проекта Supabase, Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | да | Secret-ключ (service_role), обходит RLS. Хранить только в секретах |
| `TELEGRAM_BOT_TOKEN` | да | токен бота от @BotFather |
| `TELEGRAM_CHAT_ID` | да | id чата-получателя, несколько через запятую |

Необязательные: `MATCH_THRESHOLD` (60), `AREA` (1002 — Минск),
`MAX_CANDIDATES` (40), `DASHSCOPE_MODEL`, `KEYWORDS` (переопределяет
список из Supabase), `DRY_RUN` (1 — не писать состояние).

Пример `.env`:

```dotenv
DASHSCOPE_API_KEY=sk-...
SUPABASE_URL=https://xxxxxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
TELEGRAM_BOT_TOKEN=123456:ABC-...
TELEGRAM_CHAT_ID=123456789
```

## Запуск

```bash
npm install
cp .env.example .env   # заполнить ключи
npm run start:local-console
```

## Supabase

Миграции в `migrations/`: `001_create_tables.sql` (таблицы + RLS) и
`002_seed_config.sql` (конфиг). Применить один раз через SQL Editor.
Редактирование профиля и ключевых слов — через Table Editor, без коммитов.

Подробности: [AGENTS.md](AGENTS.md).
