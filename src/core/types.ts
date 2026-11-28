/** Domain types. */

export interface Listing {
  /** Listing id on the source site. */
  id: string;
  /** Source site key, e.g. `rabota_by`. Comes from config. */
  site: string;
  title: string;
  company: string;
  url: string;
  publishedAt: Date;
  area: string;
  experience: string;
  workFormat: string;
  /** Keywords the listing was found by. */
  keywords: string[]
}

/** Listing with a match score. `score = null` means scoring failed. */
export interface RatedListing extends Listing {
  score: number | null
}

export interface SeenRecord {
  title: string;
  /** ISO string: when the listing was first processed. */
  foundAt: string
}

export interface SeenState {
  version: number;
  seen: Record<string, SeenRecord>
}

/** State storage: local file, GCS or Supabase. */
export interface SeenStorage {
  load(): Promise<SeenState>;
  save(state: SeenState): Promise<void>
}
