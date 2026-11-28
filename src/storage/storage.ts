import type { Config } from '../config/config.js';
import { FileSeenStorage } from './storage-file.js';
import { GcsSeenStorage } from './storage-gcs.js';
import { SupabaseSeenStorage } from './storage-supabase.js';
import type { SeenStorage } from '../core/types.js';

/** Picks the storage backend: Supabase, GCS or a local file. */
export function createStorage(config: Config): SeenStorage {
  if (config.supabaseUrl && config.supabaseServiceKey) {
    return new SupabaseSeenStorage(config.supabaseUrl, config.supabaseServiceKey);
  }

  if (config.stateBucket) return new GcsSeenStorage(config.stateBucket, config.stateObject);

  return new FileSeenStorage(config.statePath);
}

export function describeStorage(config: Config): string {
  if (config.supabaseUrl && config.supabaseServiceKey) {
    return `Supabase ${config.supabaseUrl}, таблица radar_seen`;
  }

  return config.stateBucket
    ? `GCS gs://${config.stateBucket}/${config.stateObject}`
    : `файл ${config.statePath}`;
}
