import type { Config } from '../config/config.ts';
import { DESCRIPTION_CONCURRENCY, STATE_RETENTION_DAYS } from '../config/constants.ts';
import { describeError } from './http.ts';
import { mapWithConcurrency, scoreListing } from '../llm/matcher.ts';
import { loadRemoteConfig, type RemoteConfig } from '../storage/remote-config.ts';
import { filterUnseen, markSeen, mergeListings, pruneState } from './state.ts';
import type { Listing, RatedListing, SeenStorage } from './types.ts';
import { fetchDescription, searchByKeyword } from '../listings/listings.ts';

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
 * Scoring runs in two phases. Descriptions are fetched with low
 * concurrency (the site serves a bot-check page when hammered);
 * LLM calls run with higher concurrency — the API has no captcha.
 */
export const runPipeline = async (
  config: Config,
  storage: SeenStorage,
  log: (message: string) => void = console.log
): Promise<PipelineResult> => {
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

  log(`загрузка описаний, параллельно ${DESCRIPTION_CONCURRENCY}`);
  const descriptions = await mapWithConcurrency(candidates, DESCRIPTION_CONCURRENCY, async listing => {
    try {
      return { listing, description: await fetchDescription(listing.url) };
    } catch (error) {
      log(`описание не получено ${listing.url}: ${describeError(error)}`);

      return { listing, description: null };
    }
  });

  const toScore = descriptions.filter(item => item.description !== null);
  const unscoredDescriptions = descriptions.length - toScore.length;

  log(`оценка через ${config.model}, параллельно ${config.concurrency}`);
  const started = Date.now();
  const total = toScore.length;
  let position = 0;

  const rated: RatedListing[] = await mapWithConcurrency(toScore, config.concurrency, async item => {
    const score = await scoreListing(item.listing.title, item.description, {
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model,
      profile: remote.profileShort!,
      systemPrompt: remote.systemPrompt ?? undefined
    });

    position++;
    log(`[${position}/${total}] ${score ?? '—'}% ${item.listing.title} — ${item.listing.company}`);

    return { ...item.listing, score };
  });

  const matches = filterByThreshold(rated, config.threshold);

  // Remember with the score: an already-scored listing is never re-scored,
  // new subscribers simply receive it from the shared state.
  for (const listing of rated) {
    markSeen(state, listing, listing.score);
  }

  // Failed descriptions are retried next run: they are not remembered.
  const unscored = unscoredDescriptions + rated.filter(item => item.score === null).length;
  log(`оценено за ${((Date.now() - started) / 1000).toFixed(1)}с, подходит ${matches.length}, без оценки ${unscored}`);

  const pruned = pruneState(state, STATE_RETENTION_DAYS);
  if (pruned > 0) log(`из состояния удалено старых записей: ${pruned}`);

  if (!config.dryRun) await storage.save(state);

  return { matches, foundTotal, candidates: candidates.length, deferred, unscored };
};

/** Keeps listings at or above the threshold; unscored ones are dropped. */
export const filterByThreshold = (rated: RatedListing[], threshold: number): RatedListing[] =>
  rated.filter(item => item.score !== null && item.score >= threshold);

/** Supabase is mandatory: keywords, profile and prompt come only from there. */
const loadRemoteSettings = async (
  config: Config,
  log: (message: string) => void
): Promise<RemoteConfig> => {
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
};

const byPublicationDate = (a: Listing, b: Listing): number =>
  a.publishedAt.getTime() - b.publishedAt.getTime();
