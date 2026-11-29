import { describeError, fetchJson } from '../core/http.ts';
import { STATE_RETENTION_DAYS } from '../config/constants.ts';
import type { SeenState, SeenStorage } from '../core/types.ts';

interface SeenRow {
  site: string;
  vacancy_id: string;
  title: string;
  score: number | null;
  found_at: string
}

interface NewSeenRow {
  site: string;
  vacancy_id: string;
  title: string;
  score: number | null;
  found_at: string
}

/**
 * State in Supabase, table `radar_seen`. The dedup key is
 * `${site}:${vacancy_id}`, matching the key in `SeenState`.
 * Fields are kept via a constructor instead of parameter properties:
 * native type stripping does not support them.
 */
export class SupabaseSeenStorage implements SeenStorage {
  private readonly url: string;
  private readonly key: string;

  public constructor(supabaseUrl: string, serviceKey: string) {
    this.url = supabaseUrl;
    this.key = serviceKey;
  }

  public async load(): Promise<SeenState> {
    const rows = await fetchJson<SeenRow[]>(
      `${this.url}/rest/v1/radar_seen?select=site,vacancy_id,title,score,found_at`,
      this.headers()
    );

    const seen: SeenState['seen'] = {};

    for (const row of rows) {
      seen[seenKey(row.site, row.vacancy_id)] = { title: row.title, score: row.score, foundAt: row.found_at };
    }

    return { version: 1, seen };
  }

  public async save(state: SeenState): Promise<void> {
    const existing = await this.load();
    const fresh = Object.entries(state.seen).filter(([key]) => !(key in existing.seen));

    if (fresh.length > 0) {
      await this.insert(fresh.map(([key, record]) => ({
        ...splitKey(key),
        title: record.title,
        score: record.score,
        found_at: record.foundAt
      })));
    }

    await this.prune();
  }

  /** Inserts rows in a batch; duplicate keys are merged, not an error. */
  private async insert(rows: NewSeenRow[]): Promise<void> {
    const response = await fetch(`${this.url}/rest/v1/radar_seen`, {
      method: 'POST',
      headers: {
        ...this.headers(),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates'
      },
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(30_000)
    });

    if (!response.ok) {
      throw new Error(`Supabase insert HTTP ${response.status}: ${await response.text()}`);
    }
  }

  /** Deletes rows older than the retention period; failure is not fatal. */
  private async prune(): Promise<void> {
    const cutoff = new Date(Date.now() - STATE_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

    const response = await fetch(
      `${this.url}/rest/v1/radar_seen?found_at=lt.${cutoff}`,
      {
        method: 'DELETE',
        headers: this.headers(),
        signal: AbortSignal.timeout(30_000)
      }
    );

    if (!response.ok && response.status !== 404) {
      console.error(`чистка radar_seen не удалась: ${describeError(new Error(`HTTP ${response.status}`))}`);
    }
  }

  private headers(): Record<string, string> {
    return {
      apikey: this.key,
      Authorization: `Bearer ${this.key}`
    };
  }
}

const seenKey = (site: string, vacancyId: string): string => `${site}:${vacancyId}`;

const splitKey = (key: string): { site: string; vacancy_id: string } => {
  const separator = key.indexOf(':');

  return { site: key.slice(0, separator), vacancy_id: key.slice(separator + 1) };
};
