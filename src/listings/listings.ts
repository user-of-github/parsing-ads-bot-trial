import { setTimeout as delay } from 'node:timers/promises';
import { load } from 'cheerio';

import { MAX_PAGES_PER_KEYWORD, REQUEST_DELAY_MS, SEARCH_PATH } from '../config/constants.js';
import { fetchJson, fetchText } from '../core/http.js';
import type { Listing } from '../core/types.js';

interface RawListing {
  vacancyId: number;
  name: string;
  company?: { visibleName?: string; name?: string };
  compensation?: {
    from?: number;
    to?: number;
    currencyCode?: string;
    noCompensation?: unknown
  };
  publicationTime?: { $: string };
  creationTime?: string;
  area?: { name?: string };
  workExperience?: string;
  workFormats?: Array<{ workFormatsElement?: string[] }>;
  links?: { desktop?: string }
}

interface SearchResponse {
  searchCounts?: { value?: number };
  vacancySearchResult?: { vacancies?: RawListing[] }
}

const EXPERIENCE_LABELS: Record<string, string> = {
  noExperience: 'без опыта',
  between1And3: '1-3 года',
  between3And6: '3-6 лет',
  moreThan6: 'более 6 лет'
};

const WORK_FORMAT_LABELS: Record<string, string> = {
  ON_SITE: 'офис',
  REMOTE: 'удалёнка',
  HYBRID: 'гибрид',
  FIELD_WORK: 'разъездная'
};

export interface SiteConfig {
  baseUrl: string;
  site: string
}

export async function searchByKeyword(
  keyword: string,
  area: string,
  maxPages: number,
  site: SiteConfig
): Promise<Listing[]> {
  const totalPages = Math.min(maxPages, MAX_PAGES_PER_KEYWORD);
  const found: Listing[] = [];

  for (let page = 0; page < totalPages; page++) {
    const url = buildSearchUrl(keyword, area, page, site);
    const response = await fetchJson<SearchResponse>(url);
    const raw = response.vacancySearchResult?.vacancies ?? [];

    if (raw.length === 0) break;
    found.push(...raw.map(item => normalizeListing(item, keyword, site)));

    if (raw.length < 20) break;
    await delay(REQUEST_DELAY_MS);
  }

  return found;
}

export function buildSearchUrl(keyword: string, area: string, page: number, site: SiteConfig): string {
  const params = new URLSearchParams({
    text: keyword,
    area,
    order_by: 'publication_time',
    page: String(page)
  });

  return `${site.baseUrl}${SEARCH_PATH}?${params.toString()}`;
}

function normalizeListing(raw: RawListing, keyword: string, site: SiteConfig): Listing {
  return {
    id: String(raw.vacancyId),
    site: site.site,
    title: raw.name,
    company: raw.company?.visibleName ?? raw.company?.name ?? '—',
    url: raw.links?.desktop ?? `${site.baseUrl}/vacancy/${raw.vacancyId}`,
    publishedAt: new Date(raw.publicationTime?.$ ?? raw.creationTime ?? Date.now()),
    area: raw.area?.name ?? '—',
    experience: EXPERIENCE_LABELS[raw.workExperience ?? ''] ?? raw.workExperience ?? '—',
    workFormat: formatWorkFormats(raw.workFormats),
    keywords: [keyword]
  };
}

function formatWorkFormats(workFormats: RawListing['workFormats']): string {
  const codes = workFormats?.flatMap(item => item.workFormatsElement ?? []) ?? [];
  if (codes.length === 0) return '—';

  return codes.map(code => WORK_FORMAT_LABELS[code] ?? code).join(', ');
}

/**
 * Listing description text, extracted from the listing page HTML.
 * Throws when the description is missing: scoring by title alone is random.
 */
export async function fetchDescription(listingUrl: string): Promise<string> {
  const html = await fetchText(listingUrl);
  const $ = load(html);
  const text = $('[data-qa="vacancy-description"]').text().replace(/\s+/g, ' ').trim();

  if (text.length < 50) {
    throw new Error(`описание объявления не найдено (${text.length} символов): ${listingUrl}`);
  }

  return text;
}
