import type { Config } from '../config/config.js';
import { STATE_RETENTION_DAYS } from '../config/constants.js';
import { describeError } from './http.js';
import { mapWithConcurrency, scoreListing } from '../llm/matcher.js';
import { loadRemoteConfig, type RemoteConfig } from '../storage/remote-config.js';

import { filterUnseen, markSeen, mergeListings, pruneState } from './state.js';
import type { Listing, RatedListing, SeenStorage } from './types.js';
import { fetchDescription, searchByKeyword } from '../listings/listings.js';

export interface PipelineResult {
  /** Listings that passed the threshold. */
  matches: RatedListing[];
  /** Total listings found, before dedup and filters. */
  foundTotal: number;
  /** New listings left after excluding processed ones. */
  candidates: number;
  /** New listings that did not fit into this run's limit. */
  deferred: number;
  /** Listings that could not be scored. */
  unscored: number
}

/**
 * Full pass: search by keywords, dedup, exclude processed listings,
 * score via LLM with bounded concurrency, filter by threshold.
 *
 * State is marked right after scoring: if Telegram delivery fails,
 * the listings are already in this run's report and will not be lost.
 */
export async function runPipeline(
  config: Config,
  storage: SeenStorage,
  log: (message: string) => void = console.log
): Promise<PipelineResult> {
  const remote = await loadRemoteSettings(config, log);

  // Environment KEYWORDS overrides Supabase: handy for one-off tests.
  const keywords = process.env.KEYWORDS === undefined ? remote.keywords! : config.keywords;
  const site = { ...config.site };

  if (remote.searchBaseUrl) site.baseUrl = remote.searchBaseUrl;
  if (remote.siteAlias) site.site = remote.siteAlias;

  const state = await storage.load();

  const results: Listing[][] = [];
  for (const keyword of keywords) {
    try {
      const found = await searchByKeyword(keyword, config.area, config.maxPages, site);
      log(`поиск «${keyword}»: ${found.length}`);
      results.push(found);
    } catch (error) {
      log(`поиск «${keyword}»: ошибка — ${describeError(error)}`);
    }
  }

  const foundTotal = results.reduce((sum, list) => sum + list.length, 0);
  const merged = mergeListings(results);
  const unseen = filterUnseen(state, merged).sort(byPublicationDate);
  const candidates = unseen.slice(0, config.maxCandidates);
  const deferred = unseen.length - candidates.length;

  log(`найдено ${foundTotal}, уникальных ${merged.length}, новых ${unseen.length}, к оценке ${candidates.length}`);
  if (deferred > 0) log(`остальные ${deferred} останутся на следующий запуск`);

  log(`оценка через ${config.model}, параллельно ${config.concurrency}`);
  const started = Date.now();

  const rated = await mapWithConcurrency(
    candidates,
    config.concurrency,
    (listing, index) => rateOne(listing, config, remote, log, index + 1, candidates.length)
  );

  const matches = filterByThreshold(rated, config.threshold);

  for (const listing of rated) {
    if (listing.score === null) continue;
    markSeen(state, listing);
  }

  const unscored = rated.filter(item => item.score === null).length;
  log(`оценено за ${((Date.now() - started) / 1000).toFixed(1)}с, подходит ${matches.length}, без оценки ${unscored}`);

  const pruned = pruneState(state, STATE_RETENTION_DAYS);
  if (pruned > 0) log(`из состояния удалено старых записей: ${pruned}`);

  if (!config.dryRun) await storage.save(state);

  return { matches, foundTotal, candidates: candidates.length, deferred, unscored };
}

/** Keeps listings at or above the threshold; unscored ones are dropped. */
export function filterByThreshold(rated: RatedListing[], threshold: number): RatedListing[] {
  return rated.filter(item => item.score !== null && item.score >= threshold);
}

/** Supabase is mandatory: keywords, profile and prompt come only from there. */
async function loadRemoteSettings(config: Config, log: (message: string) => void): Promise<RemoteConfig> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    throw new Error('SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY обязательны: профиль и ключевые слова берутся из Supabase');
  }

  const remote = await loadRemoteConfig(config.supabaseUrl, config.supabaseServiceKey);
  const filled = [remote.profileShort, remote.systemPrompt, remote.keywords, remote.searchBaseUrl, remote.siteAlias]
    .filter(Boolean).length;
  log(`конфиг из Supabase: ${filled} из 5 ключей`);

  if (!remote.profileShort) throw new Error('radar_config.profile_short не заполнен в Supabase');
  if (!remote.keywords || remote.keywords.length === 0) throw new Error('radar_config.keywords не заполнен в Supabase');

  return remote;
}

/** Fetches the description and scores it; one failed request must not kill the run. */
async function rateOne(
  listing: Listing,
  config: Config,
  remote: RemoteConfig,
  log: (message: string) => void,
  position: number,
  total: number
): Promise<RatedListing> {
  try {
    const description = await fetchDescription(listing.url);
    const score = await scoreListing(listing.title, description, {
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model,
      profile: remote.profileShort!,
      systemPrompt: remote.systemPrompt ?? undefined
    });

    log(`[${position}/${total}] ${score ?? '—'}% ${listing.title} — ${listing.company}`);

    return { ...listing, score };
  } catch (error) {
    log(`[${position}/${total}] ошибка для ${listing.url}: ${describeError(error)}`);

    return { ...listing, score: null };
  }
}

function byPublicationDate(a: Listing, b: Listing): number {
  return a.publishedAt.getTime() - b.publishedAt.getTime();
}
