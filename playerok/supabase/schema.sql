-- Playerok shared marketplace storage.
-- Run the whole script in Supabase Dashboard -> SQL Editor -> New query.

create table if not exists public.market_gifts (
  id text primary key,
  collection text not null,
  gift_number integer not null check (gift_number > 0),
  model text not null,
  model_rarity text not null default '—',
  backdrop text not null,
  backdrop_rarity text not null default '—',
  symbol text not null,
  symbol_rarity text not null default '—',
  image text not null,
  source text not null,
  serial text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id text primary key,
  username text not null check (char_length(username) between 1 and 40),
  rating smallint not null check (rating between 1 and 5),
  review_text text not null check (char_length(review_text) between 1 and 900),
  created_at timestamptz not null default now()
);

create index if not exists market_gifts_created_at_idx on public.market_gifts (created_at desc);
create index if not exists market_gifts_collection_idx on public.market_gifts (collection);
create index if not exists reviews_created_at_idx on public.reviews (created_at desc);

-- Browser roles receive no direct access. Only the Vercel backend uses the secret key.
alter table public.market_gifts enable row level security;
alter table public.reviews enable row level security;
revoke all on table public.market_gifts from anon, authenticated;
revoke all on table public.reviews from anon, authenticated;
grant select, insert, update, delete on table public.market_gifts to service_role;
grant select, insert, update, delete on table public.reviews to service_role;

-- Starter catalogue items (inserted only if their IDs are not already present).
insert into public.market_gifts
  (id, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source, serial)
values
  ('cookie-heart-3865', 'Cookie Heart', 3865, 'Toasted', '1%', 'Aquamarine', '2%', 'Red Deer', '0.2%', 'https://nft.fragment.com/gift/cookieheart-3865.webp', 'https://t.me/nft/CookieHeart-3865', 'CookieHeart-3865'),
  ('jelly-bunny-12779', 'Jelly Bunny', 12779, 'Spring Day', '0.4%', 'Electric Purple', '0.83%', 'Spider Web', '0.55%', 'https://nft.fragment.com/gift/jellybunny-12779.webp', 'https://t.me/nft/JellyBunny-12779', 'JellyBunny-12779'),
  ('durovs-cap-1361', 'Durov''s Cap', 1361, 'Macintosh', '2.43%', 'Azure Blue', '1.95%', 'Cocktail', '0.99%', 'https://nft.fragment.com/gift/durovscap-1361.webp', 'https://t.me/nft/DurovsCap-1361', 'DurovsCap-1361'),
  ('jelly-bunny-5286', 'Jelly Bunny', 5286, 'Firefruit', '0.51%', 'Lemongrass', '1.84%', 'Rocket', '0.48%', 'https://nft.fragment.com/gift/jellybunny-5286.webp', 'https://t.me/nft/JellyBunny-5286', 'JellyBunny-5286'),
  ('plushpepe-96', 'Plush Pepe', 96, 'Princess', '2.1%', 'Grape', '2.05%', 'Toilet', '0.5%', 'https://nft.fragment.com/gift/plushpepe-96.webp', 'https://t.me/nft/PlushPepe-96', 'PlushPepe-96')
on conflict (id) do nothing;

notify pgrst, 'reload schema';

-- Balance / spent / purchases per Telegram user (default 0, changed only by admins via /api/stats).
create table if not exists public.user_stats (
  telegram_id text primary key check (telegram_id ~ '^[0-9]{1,15}$'),
  balance numeric(14,2) not null default 0 check (balance >= 0),
  spent numeric(14,2) not null default 0 check (spent >= 0),
  purchases integer not null default 0 check (purchases >= 0),
  updated_at timestamptz not null default now()
);
alter table public.user_stats enable row level security;
revoke all on table public.user_stats from anon, authenticated;
grant select, insert, update, delete on table public.user_stats to service_role;
notify pgrst, 'reload schema';

-- Gift price in rubles (NULL = not for sale / "Unavailable").
alter table public.market_gifts add column if not exists price_rub numeric(12,2) check (price_rub is null or price_rub >= 0);
notify pgrst, 'reload schema';

-- Devices seen per Telegram user (new-device logs are sent to admins by /api/device).
create table if not exists public.user_devices (
  id bigint generated always as identity primary key,
  telegram_id text not null check (telegram_id ~ '^[0-9]{1,15}$'),
  device_id text not null check (device_id ~ '^[a-zA-Z0-9_-]{8,64}$'),
  info jsonb not null default '{}'::jsonb,
  first_seen timestamptz not null default now(),
  unique (telegram_id, device_id)
);
alter table public.user_devices enable row level security;
revoke all on table public.user_devices from anon, authenticated;
grant select, insert, update, delete on table public.user_devices to service_role;

-- Purchase history and operation history shown in the profile (managed by admins).
create table if not exists public.user_history (
  id uuid primary key default gen_random_uuid(),
  telegram_id text not null check (telegram_id ~ '^[0-9]{1,15}$'),
  kind text not null check (kind in ('purchase', 'operation')),
  op_type text check (op_type in ('topup', 'admin_topup', 'profit')),
  title text not null,
  link text,
  amount numeric(14,2) not null check (amount > 0),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists user_history_user_idx on public.user_history (telegram_id, created_at desc);
alter table public.user_history enable row level security;
revoke all on table public.user_history from anon, authenticated;
grant select, insert, update, delete on table public.user_history to service_role;
notify pgrst, 'reload schema';

-- Last known manager username (auto-updated by /api/manager).
create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
revoke all on table public.app_settings from anon, authenticated;
grant select, insert, update, delete on table public.app_settings to service_role;
insert into public.app_settings (key, value) values ('manager_telegram_id', '951457448') on conflict (key) do nothing;
notify pgrst, 'reload schema';

-- "My gifts": gifts credited to a user after they send them to the manager; the owner can list them for sale.
alter table public.market_gifts add column if not exists seller_id text;
create table if not exists public.user_gifts (
  id uuid primary key default gen_random_uuid(),
  telegram_id text not null check (telegram_id ~ '^[0-9]{1,15}$'),
  serial text not null unique,
  collection text not null,
  gift_number integer not null,
  model text not null, model_rarity text not null default '—',
  backdrop text not null, backdrop_rarity text not null default '—',
  symbol text not null, symbol_rarity text not null default '—',
  image text not null,
  source text not null,
  price_rub numeric(12,2) check (price_rub is null or price_rub > 0),
  created_at timestamptz not null default now()
);
create index if not exists user_gifts_user_idx on public.user_gifts (telegram_id, created_at desc);
alter table public.user_gifts enable row level security;
revoke all on table public.user_gifts from anon, authenticated;
grant select, insert, update, delete on table public.user_gifts to service_role;
notify pgrst, 'reload schema';

-- Profile shared by the bot and the mini app: preferred currency and payout details.
create table if not exists public.user_profile (
  telegram_id text primary key check (telegram_id ~ '^[0-9]{1,15}$'),
  currency text not null default 'RUB' check (currency in ('RUB', 'USD', 'GRAM')),
  rub_type text check (rub_type in ('card', 'phone')),
  rub_card text,
  rub_phone text,
  rub_bank text,
  ton_wallet text,
  updated_at timestamptz not null default now()
);
alter table public.user_profile enable row level security;
revoke all on table public.user_profile from anon, authenticated;
grant select, insert, update, delete on table public.user_profile to service_role;
notify pgrst, 'reload schema';

-- ===== Withdrawals with frozen funds =====
alter table public.user_stats add column if not exists frozen numeric(14,2) not null default 0 check (frozen >= 0);
alter table public.user_profile add column if not exists rub_card_bank text;
alter table public.user_profile add column if not exists language text check (language in ('RU', 'EN', 'ZH', 'AR'));

create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  telegram_id text not null check (telegram_id ~ '^[0-9]{1,15}$'),
  method text not null check (method in ('card', 'sbp', 'ton')),
  currency text not null check (currency in ('RUB', 'GRAM', 'USDT')),
  amount numeric(18,6) not null check (amount > 0),
  amount_rub numeric(14,2) not null check (amount_rub > 0),
  details text not null,
  bank text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists withdrawals_user_idx on public.withdrawals (telegram_id, created_at desc);
create index if not exists withdrawals_pending_idx on public.withdrawals (status, created_at);
alter table public.withdrawals enable row level security;
revoke all on table public.withdrawals from anon, authenticated;
grant select, insert, update, delete on table public.withdrawals to service_role;

-- Atomically moves money from balance to frozen and records the request.
create or replace function public.create_withdrawal(
  p_telegram_id text, p_method text, p_currency text, p_amount numeric, p_amount_rub numeric, p_details text, p_bank text
) returns public.withdrawals language plpgsql as $$
declare w public.withdrawals;
begin
  update public.user_stats
     set balance = balance - p_amount_rub, frozen = frozen + p_amount_rub, updated_at = now()
   where telegram_id = p_telegram_id and balance >= p_amount_rub;
  if not found then raise exception 'insufficient_funds'; end if;
  insert into public.withdrawals (telegram_id, method, currency, amount, amount_rub, details, bank)
  values (p_telegram_id, p_method, p_currency, p_amount, p_amount_rub, p_details, p_bank)
  returning * into w;
  return w;
end $$;

-- paid: frozen money is gone; rejected: frozen money returns to balance.
create or replace function public.resolve_withdrawal(p_id uuid, p_status text)
returns public.withdrawals language plpgsql as $$
declare w public.withdrawals;
begin
  select * into w from public.withdrawals where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if w.status <> 'pending' then raise exception 'already_resolved'; end if;
  if p_status = 'paid' then
    update public.user_stats set frozen = greatest(frozen - w.amount_rub, 0), updated_at = now() where telegram_id = w.telegram_id;
  elsif p_status = 'rejected' then
    update public.user_stats set frozen = greatest(frozen - w.amount_rub, 0), balance = balance + w.amount_rub, updated_at = now() where telegram_id = w.telegram_id;
  else raise exception 'bad_status'; end if;
  update public.withdrawals set status = p_status, resolved_at = now() where id = p_id returning * into w;
  return w;
end $$;
revoke all on function public.create_withdrawal(text, text, text, numeric, numeric, text, text) from public, anon, authenticated;
revoke all on function public.resolve_withdrawal(uuid, text) from public, anon, authenticated;
grant execute on function public.create_withdrawal(text, text, text, numeric, numeric, text, text) to service_role;
grant execute on function public.resolve_withdrawal(uuid, text) to service_role;
notify pgrst, 'reload schema';

-- ===== Upgrade game: stake your gift, win a pricier one from the market =====
create table if not exists public.upgrade_games (
  id uuid primary key default gen_random_uuid(),
  telegram_id text not null check (telegram_id ~ '^[0-9]{1,15}$'),
  stake_serial text not null,
  stake_collection text not null,
  stake_value numeric(14,2) not null,
  target_serial text not null,
  target_collection text not null,
  target_price numeric(14,2) not null,
  chance numeric(7,4) not null,
  roll numeric(9,6) not null,
  win boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists upgrade_games_user_idx on public.upgrade_games (telegram_id, created_at desc);
alter table public.upgrade_games enable row level security;
revoke all on table public.upgrade_games from anon, authenticated;
grant select, insert, update, delete on table public.upgrade_games to service_role;

-- One transaction: locks both gifts, re-checks floor and price, moves the stake to the market and, on a win, gives the target to the player.
create or replace function public.play_upgrade(
  p_telegram_id text, p_gift_id uuid, p_target_id text, p_value numeric, p_target_price numeric, p_chance numeric, p_roll numeric, p_win boolean
) returns public.upgrade_games language plpgsql as $$
declare g public.user_gifts; t public.market_gifts; floor_price numeric; game public.upgrade_games; house_id text;
begin
  select * into g from public.user_gifts where id = p_gift_id and telegram_id = p_telegram_id for update;
  if not found then raise exception 'gift_not_found'; end if;
  if g.price_rub is not null then raise exception 'gift_listed'; end if;
  select * into t from public.market_gifts where id = p_target_id and seller_id is null and price_rub is not null for update;
  if not found then raise exception 'target_not_found'; end if;
  select min(price_rub) into floor_price from public.market_gifts where lower(collection) = lower(g.collection) and price_rub is not null;
  if floor_price is null then raise exception 'no_floor'; end if;
  if abs(floor_price - p_value) > 0.01 or abs(t.price_rub - p_target_price) > 0.01 then raise exception 'price_changed'; end if;

  insert into public.upgrade_games (telegram_id, stake_serial, stake_collection, stake_value, target_serial, target_collection, target_price, chance, roll, win)
  values (p_telegram_id, g.serial, g.collection, p_value, coalesce(nullif(t.serial, ''), t.id), t.collection, p_target_price, p_chance, p_roll, p_win)
  returning * into game;

  delete from public.user_gifts where id = g.id;
  house_id := regexp_replace(lower(g.serial), '[^a-z0-9_-]', '', 'g');
  insert into public.market_gifts (id, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source, serial, price_rub, seller_id)
  values (house_id, g.collection, g.gift_number, g.model, g.model_rarity, g.backdrop, g.backdrop_rarity, g.symbol, g.symbol_rarity, g.image, g.source, g.serial, p_value, null)
  on conflict (id) do update set price_rub = excluded.price_rub, seller_id = null;

  if p_win then
    delete from public.market_gifts where id = t.id;
    insert into public.user_gifts (telegram_id, serial, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source)
    values (p_telegram_id, coalesce(nullif(t.serial, ''), t.id), t.collection, t.gift_number, t.model, t.model_rarity, t.backdrop, t.backdrop_rarity, t.symbol, t.symbol_rarity, t.image, t.source);
  end if;
  return game;
end $$;
revoke all on function public.play_upgrade(text, uuid, text, numeric, numeric, numeric, numeric, boolean) from public, anon, authenticated;
grant execute on function public.play_upgrade(text, uuid, text, numeric, numeric, numeric, numeric, boolean) to service_role;
notify pgrst, 'reload schema';

create table if not exists public.collection_floors (
  collection_key text primary key,
  collection text not null,
  floor_gram numeric(18,6) check (floor_gram is null or floor_gram > 0),
  floor_rub numeric(14,2) not null check (floor_rub > 0),
  source text not null default 'getgems' check (source in ('getgems', 'market')),
  updated_at timestamptz not null default now()
);
alter table public.collection_floors enable row level security;
revoke all on table public.collection_floors from anon, authenticated;
grant select, insert, update, delete on table public.collection_floors to service_role;

create or replace function public.play_upgrade(
  p_telegram_id text, p_gift_id uuid, p_target_id text, p_value numeric, p_target_price numeric, p_chance numeric, p_roll numeric, p_win boolean
) returns public.upgrade_games language plpgsql as $$
declare g public.user_gifts; t public.market_gifts; floor_price numeric; game public.upgrade_games; house_id text;
begin
  select * into g from public.user_gifts where id = p_gift_id and telegram_id = p_telegram_id for update;
  if not found then raise exception 'gift_not_found'; end if;
  if g.price_rub is not null then raise exception 'gift_listed'; end if;
  select * into t from public.market_gifts where id = p_target_id and seller_id is null and price_rub is not null for update;
  if not found then raise exception 'target_not_found'; end if;
  select floor_rub into floor_price from public.collection_floors where collection_key = lower(g.collection);
  if floor_price is null then raise exception 'no_floor'; end if;
  if abs(floor_price - p_value) > 0.01 or abs(t.price_rub - p_target_price) > 0.01 then raise exception 'price_changed'; end if;

  insert into public.upgrade_games (telegram_id, stake_serial, stake_collection, stake_value, target_serial, target_collection, target_price, chance, roll, win)
  values (p_telegram_id, g.serial, g.collection, p_value, coalesce(nullif(t.serial, ''), t.id), t.collection, p_target_price, p_chance, p_roll, p_win)
  returning * into game;

  delete from public.user_gifts where id = g.id;
  house_id := regexp_replace(lower(g.serial), '[^a-z0-9_-]', '', 'g');
  insert into public.market_gifts (id, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source, serial, price_rub, seller_id)
  values (house_id, g.collection, g.gift_number, g.model, g.model_rarity, g.backdrop, g.backdrop_rarity, g.symbol, g.symbol_rarity, g.image, g.source, g.serial, p_value, null)
  on conflict (id) do update set price_rub = excluded.price_rub, seller_id = null;

  if p_win then
    delete from public.market_gifts where id = t.id;
    insert into public.user_gifts (telegram_id, serial, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source)
    values (p_telegram_id, coalesce(nullif(t.serial, ''), t.id), t.collection, t.gift_number, t.model, t.model_rarity, t.backdrop, t.backdrop_rarity, t.symbol, t.symbol_rarity, t.image, t.source);
  end if;
  return game;
end $$;
revoke all on function public.play_upgrade(text, uuid, text, numeric, numeric, numeric, numeric, boolean) from public, anon, authenticated;
grant execute on function public.play_upgrade(text, uuid, text, numeric, numeric, numeric, numeric, boolean) to service_role;

create or replace function public.buy_market_gift(p_telegram_id text, p_gift_id text, p_price numeric)
returns public.user_gifts language plpgsql as $$
declare
  t public.market_gifts;
  v_serial text;
  bought public.user_gifts;
  manager_id text;
  seller_net numeric(14,2);
  manager_fee numeric(14,2);
begin
  select * into t from public.market_gifts where id = p_gift_id for update;
  if not found or t.price_rub is null then raise exception 'gift_unavailable'; end if;
  if t.seller_id is not null and t.seller_id = p_telegram_id then raise exception 'own_gift'; end if;
  if abs(t.price_rub - p_price) > 0.01 then raise exception 'price_changed'; end if;
  v_serial := coalesce(nullif(t.serial, ''), t.id);
  if exists (select 1 from public.user_gifts where serial = v_serial and telegram_id is distinct from t.seller_id) then raise exception 'gift_unavailable'; end if;

  insert into public.user_stats (telegram_id) values (p_telegram_id) on conflict (telegram_id) do nothing;
  update public.user_stats
     set balance = balance - t.price_rub, spent = spent + t.price_rub, purchases = purchases + 1, updated_at = now()
   where telegram_id = p_telegram_id and balance >= t.price_rub;
  if not found then raise exception 'insufficient_funds'; end if;

  manager_id := coalesce((select value from public.app_settings where key = 'manager_telegram_id'), '951457448');
  manager_fee := round(t.price_rub * 0.05, 2);

  if t.seller_id is not null then
    seller_net := t.price_rub - manager_fee;
    insert into public.user_stats (telegram_id) values (t.seller_id) on conflict (telegram_id) do nothing;
    update public.user_stats set balance = balance + seller_net, updated_at = now() where telegram_id = t.seller_id;
    insert into public.user_history (telegram_id, kind, op_type, title, link, amount, note)
    values (t.seller_id, 'operation', 'profit', t.collection || ' #' || t.gift_number,
            t.source, seller_net, 'Продажа за ' || t.price_rub || ' ₽; комиссия 5%: ' || manager_fee || ' ₽');
    if manager_fee > 0 then
      insert into public.user_stats (telegram_id) values (manager_id) on conflict (telegram_id) do nothing;
      update public.user_stats set balance = balance + manager_fee, updated_at = now() where telegram_id = manager_id;
      insert into public.user_history (telegram_id, kind, op_type, title, amount, note)
      values (manager_id, 'operation', 'profit', 'Комиссия 5% с продажи ' || t.collection || ' #' || t.gift_number, manager_fee, 'Комиссия маркетплейса');
    end if;
    delete from public.user_gifts where serial = v_serial and telegram_id = t.seller_id;
  else
    -- Admin-owned listing: the manager receives the full sale amount plus the 5% marketplace fee.
    insert into public.user_stats (telegram_id) values (manager_id) on conflict (telegram_id) do nothing;
    update public.user_stats set balance = balance + t.price_rub + manager_fee, updated_at = now() where telegram_id = manager_id;
    insert into public.user_history (telegram_id, kind, op_type, title, amount, note)
    values (manager_id, 'operation', 'profit', 'Продажа админского NFT ' || t.collection || ' #' || t.gift_number,
            t.price_rub, 'Выручка от продажи');
    if manager_fee > 0 then
      insert into public.user_history (telegram_id, kind, op_type, title, amount, note)
      values (manager_id, 'operation', 'profit', 'Комиссия 5% с продажи ' || t.collection || ' #' || t.gift_number,
              manager_fee, 'Комиссия маркетплейса');
    end if;
  end if;

  delete from public.market_gifts where id = t.id;
  insert into public.user_gifts (telegram_id, serial, collection, gift_number, model, model_rarity, backdrop, backdrop_rarity, symbol, symbol_rarity, image, source)
  values (p_telegram_id, v_serial, t.collection, t.gift_number, t.model, t.model_rarity, t.backdrop, t.backdrop_rarity, t.symbol, t.symbol_rarity, t.image, t.source)
  returning * into bought;

  insert into public.user_history (telegram_id, kind, title, link, amount)
  values (p_telegram_id, 'purchase', t.collection || ' #' || t.gift_number, t.source, t.price_rub);
  return bought;
end $$;
revoke all on function public.buy_market_gift(text, text, numeric) from public, anon, authenticated;
grant execute on function public.buy_market_gift(text, text, numeric) to service_role;
notify pgrst, 'reload schema';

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

-- ===== Bans: by Telegram ID, username, IP address or device =====
create table if not exists public.bans (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('user', 'username', 'ip', 'device')),
  value text not null check (length(value) between 1 and 64),
  reason text,
  created_by text,
  created_at timestamptz not null default now(),
  unique (kind, value)
);
alter table public.bans enable row level security;
revoke all on table public.bans from anon, authenticated;
grant select, insert, update, delete on table public.bans to service_role;
notify pgrst, 'reload schema';
