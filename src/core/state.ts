import { STATE_VERSION } from '../config/constants.js';
import type { Listing, SeenState } from './types.js';

/**
 * Pure state operations. Storage (file, GCS or Supabase) lives separately.
 * The dedup key is `${site}:${id}`: identical ids on different sites do not collide.
 */

export function emptyState(): SeenState {
  return { version: STATE_VERSION, seen: {} };
}

export function seenKey(site: string, id: string): string {
  return `${site}:${id}`;
}

export function isSeen(state: SeenState, site: string, listingId: string): boolean {
  return Object.hasOwn(state.seen, seenKey(site, listingId));
}

export function markSeen(state: SeenState, listing: Listing, at = new Date()): void {
  state.seen[seenKey(listing.site, listing.id)] = { title: listing.title, foundAt: at.toISOString() };
}

/** Keeps only listings that are not in the state yet. */
export function filterUnseen(state: SeenState, listings: Listing[]): Listing[] {
  return listings.filter(listing => !isSeen(state, listing.site, listing.id));
}

/** Drops entries older than `maxAgeDays`; returns the number removed. */
export function pruneState(state: SeenState, maxAgeDays: number): number {
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  let removed = 0;

  for (const [key, record] of Object.entries(state.seen)) {
    const foundAt = Date.parse(record.foundAt);

    if (Number.isFinite(foundAt) && foundAt < cutoff) {
      delete state.seen[key];
      removed++;
    }
  }

  return removed;
}

/** Merges per-keyword results, deduplicating by site+id. */
export function mergeListings(lists: Listing[][]): Listing[] {
  const merged = new Map<string, Listing>();

  for (const list of lists) {
    for (const listing of list) {
      const existing = merged.get(seenKey(listing.site, listing.id));

      // The first entry wins: it is fresher by search order. Others only add keywords.
      if (!existing) {
        merged.set(seenKey(listing.site, listing.id), { ...listing, keywords: [...listing.keywords] });
        continue;
      }

      for (const keyword of listing.keywords) {
        if (!existing.keywords.includes(keyword)) existing.keywords.push(keyword);
      }
    }
  }

  return [...merged.values()];
}
