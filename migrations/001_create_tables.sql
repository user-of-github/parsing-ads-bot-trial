-- radar_config: key-value config (profile, prompt, keywords, site address).
create table if not exists public.radar_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.radar_config enable row level security;

-- radar_seen: processed listings. site + vacancy_id dedup key.
create table if not exists public.radar_seen (
  site text not null default 'rabota_by',
  vacancy_id text not null,
  title text not null,
  found_at timestamptz not null default now(),
  primary key (site, vacancy_id)
);

alter table public.radar_seen enable row level security;
