-- Basketball Manager: store purchases (superstar signing, transfer money, wage money). Paste into Supabase > SQL Editor and run once
-- (after payments.sql). Only the Stripe webhook (Edge Function bm-stripe-webhook, service role) creates rows. A player can read
-- their own orders and set claimed_at once the game has delivered the item; nothing else can be changed.
create table if not exists public.store_orders (
  id          text primary key,                         -- Stripe Checkout session id
  user_id     uuid not null references auth.users(id) on delete cascade,
  sku         text not null,                            -- star, tr2, tr5, tr10, wg5, wg10, wg25, wg50
  pid         integer,                                  -- the chosen player (superstar signing)
  slot        text,                                     -- the career the purchase was made in
  amount      integer,
  currency    text,
  paid_at     timestamptz not null default now(),
  claimed_at  timestamptz
);
create index if not exists store_orders_open on public.store_orders (user_id) where claimed_at is null;
alter table public.store_orders enable row level security;
drop policy if exists "store_orders: read own" on public.store_orders;
create policy "store_orders: read own" on public.store_orders for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "store_orders: claim own" on public.store_orders;
create policy "store_orders: claim own" on public.store_orders for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select on public.store_orders to authenticated;
grant update (claimed_at) on public.store_orders to authenticated;
grant select, insert, update, delete on public.store_orders to service_role;
