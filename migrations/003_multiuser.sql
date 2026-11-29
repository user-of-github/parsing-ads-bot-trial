-- Multi-user support: shared seen-state, per-chat subscription list.
-- Replace OWNER_CHAT_ID with your own chat id (from TELEGRAM_CHAT_ID)
-- in both places below before running.

-- Subscribers: who receives the digest. New users join via /start to the bot.
create table if not exists public.radar_subscribers (
  chat_id text primary key,
  created_at timestamptz not null default now(),
  active boolean not null default true
);

alter table public.radar_subscribers enable row level security;

-- The LLM score is kept with the seen row: the listing is never re-scored.
alter table public.radar_seen
  add column if not exists score integer;

-- The owner stays subscribed without sending /start.
insert into public.radar_subscribers (chat_id, active) values ('OWNER_CHAT_ID', true)
on conflict (chat_id) do nothing;
