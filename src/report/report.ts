import { TELEGRAM_MESSAGE_LIMIT } from '../config/constants.ts';
import type { RatedListing } from '../core/types.ts';

const COLUMN_WIDTHS = {
  date: 10,
  score: 5,
  title: 42,
  company: 24,
  format: 12
};

export const renderTable = (listings: RatedListing[]): string => {
  if (listings.length === 0) return 'Нет новых подходящих объявлений.';

  const header = row('Дата', 'Матч', 'Объявление', 'Компания', 'Формат');
  const divider = Object.values(COLUMN_WIDTHS).map(width => '─'.repeat(width)).join('─┼─');

  const body = listings.map(listing => row(
    formatDate(listing.publishedAt),
    `${listing.score ?? '—'}%`,
    listing.title,
    listing.company,
    listing.workFormat
  ));

  return [header, divider, ...body].join('\n');
};

const row = (date: string, score: string, title: string, company: string, format: string): string =>
  [
    pad(date, COLUMN_WIDTHS.date),
    pad(score, COLUMN_WIDTHS.score),
    pad(title, COLUMN_WIDTHS.title),
    pad(company, COLUMN_WIDTHS.company),
    pad(format, COLUMN_WIDTHS.format)
  ].join(' │ ');

const pad = (value: string, width: number): string => {
  const flat = value.replace(/\s+/g, ' ').trim();

  if (flat.length <= width) return flat.padEnd(width);

  return `${flat.slice(0, width - 1)}…`;
};

const formatDate = (date: Date): string => date.toISOString().slice(0, 10);

/** Time-of-day greeting in Minsk time (UTC+3). */
export const greeting = (at: Date = new Date()): string => {
  const hour = Number.parseInt(
    new Intl.DateTimeFormat('ru-RU', { hour: 'numeric', hour12: false, timeZone: 'Europe/Minsk' }).format(at),
    10
  );

  if (hour >= 4 && hour < 12) return 'Доброе утро!';
  if (hour < 18) return 'Добрый день!';

  return 'Добрый вечер!';
};

export const renderHeader = (listings: RatedListing[]): string => {
  if (listings.length === 0) return 'Привет! Новых вакансий по твоим критериям пока нет.';

  return `${greeting()} Вот подборка вакансий: ${listings.length}`;
};

export const renderListingBlock = (listing: RatedListing, index: number): string => {
  const parts = [
    `${index}. <b>${escapeHtml(listing.title)} — ${listing.score ?? '—'}%</b>`,
    `${escapeHtml(listing.company)} · ${escapeHtml(listing.experience)}`
  ];

  parts.push(`Опубликована: ${formatDate(listing.publishedAt)}`);
  parts.push(`<a href="${escapeHtml(listing.url)}">Ссылка</a>`);

  return parts.join('\n');
};

/** Splits listings into messages that fit the Telegram limit. */
export const renderMessages = (listings: RatedListing[]): string[] => {
  if (listings.length === 0) return [];

  const messages: string[] = [];
  let current = renderHeader(listings);
  let index = 0;

  for (const listing of listings) {
    index++;
    const block = `\n\n${renderListingBlock(listing, index)}`;

    if (current.length + block.length > TELEGRAM_MESSAGE_LIMIT) {
      messages.push(current);
      current = block.trimStart();
      continue;
    }

    current += block;
  }

  messages.push(current);

  return messages;
};

/** Escaping for Telegram HTML markup. */
export const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
