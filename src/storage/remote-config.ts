import { fetchJson } from '../core/http.js';

/**
 * Remote config in Supabase, table `radar_config`: key -> text.
 * Lets you change the profile, prompt, keywords and site address
 * without touching code.
 */

export interface RemoteConfig {
  keywords: string[] | null;
  profileShort: string | null;
  systemPrompt: string | null;
  searchBaseUrl: string | null;
  siteAlias: string | null
}

interface ConfigRow {
  key: string;
  value: string
}

/** Throws when Supabase is configured but unreachable: a run must fail loudly, not fall back silently. */
export async function loadRemoteConfig(supabaseUrl: string, serviceKey: string): Promise<RemoteConfig> {
  const rows = await fetchJson<ConfigRow[]>(
    `${supabaseUrl}/rest/v1/radar_config?select=key,value`,
    { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  );

  const map = new Map(rows.map(row => [row.key, row.value]));

  return {
    keywords: parseList(map.get('keywords')),
    profileShort: map.get('profile_short') ?? null,
    systemPrompt: map.get('system_prompt') ?? null,
    searchBaseUrl: map.get('search_base_url') ?? null,
    siteAlias: map.get('site_alias') ?? null
  };
}

function parseList(raw: string | undefined): string[] | null {
  if (!raw) return null;

  const items = raw.split(',').map(item => item.trim()).filter(Boolean);

  return items.length > 0 ? items : null;
}
