-- ===== Provably fair + game history + Crash + Contract =====
-- Per-user fair seeds: the server seed stays secret (only its SHA-256 hash is public) until the player rotates it.
create table if not exists public.fair_seeds (
  telegram_id text primary key check (telegram_id ~ '^[0-9]{1,15}$'),
  server_seed text not null,
  server_seed_hash text not null,
  client_seed text not null,
  nonce integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.fair_history (
  id bigint generated always as identity primary key,
  telegram_id text not null,
  server_seed text not null,
  server_seed_hash text not null,
  client_seed text not null,
  games integer not null,
  revealed_at timestamptz not null default now()
);
create index if not exists fair_history_user_idx on public.fair_history (telegram_id, revealed_at desc);

-- One row per finished game of any type (Upgrade, Crash, Contract).
create table if not exists public.game_history (
  id uuid primary key default gen_random_uuid(),
  telegram_id text not null check (telegram_id ~ '^[0-9]{1,15}$'),
  game text not null check (game in ('upgrade', 'crash', 'contract')),
  win boolean not null,
  stake_rub numeric(14,2) not null default 0,
  payout_rub numeric(14,2) not null default 0,
  detail jsonb not null default '{}'::jsonb,
  seed_hash text,
  client_seed text,
  nonce integer,
  created_at timestamptz not null default now()
);
create index if not exists game_history_user_idx on public.game_history (telegram_id, created_at desc);

create table if not exists public.crash_rounds (
  id uuid primary key default gen_random_uuid(),
  telegram_id text not null check (telegram_id ~ '^[0-9]{1,15}$'),
  bet numeric(14,2) not null check (bet > 0),
  crash_point numeric(12,2) not null check (crash_point >= 1),
  status text not null default 'active' check (status in ('active', 'cashed', 'crashed')),
  multiplier numeric(12,2),
  payout numeric(14,2) not null default 0,
  seed_hash text,
  client_seed text,
  nonce integer,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index if not exists crash_one_active on public.crash_rounds (telegram_id) where status = 'active';

do $$ declare t text; begin
  foreach t in array array['fair_seeds', 'fair_history', 'game_history', 'crash_rounds'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end $$;

-- Takes the next nonce atomically (creates the seed pair on first use).
create or replace function public.fair_take(p_telegram_id text, p_seed text, p_hash text, p_client text)
returns table (r_seed text, r_hash text, r_client text, r_nonce integer) language plpgsql as $$
begin
  insert into public.fair_seeds (telegram_id, server_seed, server_seed_hash, client_seed)
  values (p_telegram_id, p_seed, p_hash, p_client) on conflict (telegram_id) do nothing;
  return query
    with u as (
      update public.fair_seeds s set nonce = s.nonce + 1 where s.telegram_id = p_telegram_id
      returning s.server_seed as a, s.server_seed_hash as b, s.client_seed as c, s.nonce - 1 as d
    ) select u.a, u.b, u.c, u.d from u;
end $$;

-- Reveals the current server seed and starts a new one.
create or replace function public.fair_rotate(p_telegram_id text, p_seed text, p_hash text)
returns public.fair_history language plpgsql as $$
declare old public.fair_seeds; h public.fair_history;
begin
  select * into old from public.fair_seeds where telegram_id = p_telegram_id for update;
  if found then
    insert into public.fair_history (telegram_id, server_seed, server_seed_hash, client_seed, games)
    values (old.telegram_id, old.server_seed, old.server_seed_hash, old.client_seed, old.nonce) returning * into h;
    update public.fair_seeds set server_seed = p_seed, server_seed_hash = p_hash, nonce = 0, created_at = now() where telegram_id = p_telegram_id;
  else
    insert into public.fair_seeds (telegram_id, server_seed, server_seed_hash, client_seed) values (p_telegram_id, p_seed, p_hash, substr(p_hash, 1, 12));
  end if;
  return h;
end $$;

create or replace function public.crash_bet(p_telegram_id text, p_bet numeric, p_crash numeric, p_hash text, p_client text, p_nonce integer)
returns public.crash_rounds language plpgsql as $$
declare r public.crash_rounds;
begin
  update public.user_stats set balance = balance - p_bet, updated_at = now() where telegram_id = p_telegram_id and balance >= p_bet;
  if not found then raise exception 'insufficient_funds'; end if;
  insert into public.crash_rounds (telegram_id, bet, crash_point, seed_hash, client_seed, nonce)
  values (p_telegram_id, p_bet, p_crash, p_hash, p_client, p_nonce) returning * into r;
  return r;
end $$;

create or replace function public.crash_finish(p_round_id uuid, p_telegram_id text, p_status text, p_mult numeric, p_payout numeric)
returns public.crash_rounds language plpgsql as $$
declare r public.crash_rounds;
begin
  select * into r from public.crash_rounds where id = p_round_id and telegram_id = p_telegram_id for update;
  if not found then raise exception 'not_found'; end if;
  if r.status <> 'active' then raise exception 'round_closed'; end if;
  if p_status not in ('cashed', 'crashed') then raise exception 'bad_status'; end if;
  update public.crash_rounds set status = p_status, multiplier = p_mult, payout = p_payout, finished_at = now() where id = r.id returning * into r;
  if p_payout > 0 then
    update public.user_stats set balance = balance + p_payout, updated_at = now() where telegram_id = p_telegram_id;
  end if;
  return r;
end $$;

-- Contract: 3–10 of your gifts go to the market at their floors, you get one gift from the house.
create or replace function public.play_contract(p_telegram_id text, p_gift_ids uuid[], p_values numeric[], p_target_id text, p_target_price numeric)
returns public.market_gifts language plpgsql as $$
declare g public.user_gifts; t public.market_gifts; fl numeric; n integer := coalesce(array_length(p_gift_ids, 1), 0); i integer; house_id text;
begin
  if n < 3 or n > 10 or n <> coalesce(array_length(p_values, 1), 0) then raise exception 'bad_selection'; end if;
  select * into t from public.market_gifts where id = p_target_id and seller_id is null and price_rub is not null for update;
  if not found then raise exception 'target_not_found'; end if;
  if abs(t.price_rub - p_target_price) > 0.01 then raise exception 'price_changed'; end if;
  for i in 1..n loop
    select * into g from public.user_gifts where id = p_gift_ids[i] and telegram_id = p_telegram_id for update;
    if not found then raise exception 'gift_not_found'; end if;
    if g.price_rub is not null then raise exception 'gift_listed'; end if;
    select floor_rub into fl from public.collection_floors where collection_key = lower(g.collection);
    if fl is null then raise exception 'no_floor'; end if;
    if abs(fl - p_values[i]) > 0.01 then raise exception 'price_changed'; end if;
    delete from public.user_gifts where id = g.id;
    house_id := regexp_replace(lower(g.serial), '[^a-z0-9_-]', '', 'g');
    insert into public.market_gifts (id, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source, serial, price_rub, seller_id)
    values (house_id, g.collection, g.gift_number, g.model, g.model_rarity, g.backdrop, g.backdrop_rarity, g.symbol, g.symbol_rarity, g.image, g.source, g.serial, fl, null)
    on conflict (id) do update set price_rub = excluded.price_rub, seller_id = null;
  end loop;
  delete from public.market_gifts where id = t.id;
  insert into public.user_gifts (telegram_id, serial, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source)
  values (p_telegram_id, coalesce(nullif(t.serial, ''), t.id), t.collection, t.gift_number, t.model, t.model_rarity, t.backdrop, t.backdrop_rarity, t.symbol, t.symbol_rarity, t.image, t.source);
  return t;
end $$;

revoke all on function public.fair_take(text, text, text, text) from public, anon, authenticated;
revoke all on function public.fair_rotate(text, text, text) from public, anon, authenticated;
revoke all on function public.crash_bet(text, numeric, numeric, text, text, integer) from public, anon, authenticated;
revoke all on function public.crash_finish(uuid, text, text, numeric, numeric) from public, anon, authenticated;
revoke all on function public.play_contract(text, uuid[], numeric[], text, numeric) from public, anon, authenticated;
grant execute on function public.fair_take(text, text, text, text) to service_role;
grant execute on function public.fair_rotate(text, text, text) to service_role;
grant execute on function public.crash_bet(text, numeric, numeric, text, text, integer) to service_role;
grant execute on function public.crash_finish(uuid, text, text, numeric, numeric) to service_role;
grant execute on function public.play_contract(text, uuid[], numeric[], text, numeric) to service_role;
notify pgrst, 'reload schema';
