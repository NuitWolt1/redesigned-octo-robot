-- Marketplace payout split: seller receives 95%; manager receives 5%.
-- Admin-listed gifts (seller_id IS NULL) credit the manager with 100% sale proceeds + 5% fee.
insert into public.app_settings (key, value)
values ('manager_telegram_id', '951457448')
on conflict (key) do nothing;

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
