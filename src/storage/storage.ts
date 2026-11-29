import type { Config } from '../config/config.ts';
import { SupabaseSeenStorage } from './storage-supabase.ts';

export const createStorage = (config: Config): SupabaseSeenStorage =>
  new SupabaseSeenStorage(config.supabaseUrl, config.supabaseServiceKey);

export const describeStorage = (config: Config): string =>
  `Supabase ${config.supabaseUrl}, таблица radar_seen`;
