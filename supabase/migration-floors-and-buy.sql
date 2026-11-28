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
declare t public.market_gifts; v_serial text; bought public.user_gifts;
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

  if t.seller_id is not null then
    insert into public.user_stats (telegram_id) values (t.seller_id) on conflict (telegram_id) do nothing;
    update public.user_stats set balance = balance + t.price_rub, updated_at = now() where telegram_id = t.seller_id;
    insert into public.user_history (telegram_id, kind, op_type, title, link, amount)
    values (t.seller_id, 'operation', 'profit', t.collection || ' #' || t.gift_number, t.source, t.price_rub);
    delete from public.user_gifts where serial = v_serial and telegram_id = t.seller_id;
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
