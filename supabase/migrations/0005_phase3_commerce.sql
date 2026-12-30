-- ============================================================================
-- Christian Society Hub — Migration 0005: Phase 3 Bookstore Orders,
-- Idempotent Fulfillment & Entitlement Revocation (FR-LIB-03, 05, OD-03)
-- ============================================================================

-- 1. Idempotent order creation (authenticated user creates pending order only)
create or replace function public.create_paid_order(
  p_book_id         uuid,
  p_idempotency_key text
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_existing public.orders;
  v_book     public.books;
  v_order    public.orders;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if char_length(trim(coalesce(p_idempotency_key, ''))) < 8 then
    raise exception 'A valid idempotency key is required';
  end if;

  select * into v_existing
  from public.orders
  where idempotency_key = trim(p_idempotency_key)
    and user_id = v_uid;

  if v_existing.id is not null then
    return v_existing;
  end if;

  select * into v_book
  from public.books
  where id = p_book_id and is_published and not is_free;

  if v_book.id is null then
    raise exception 'Paid book not found or not available for purchase';
  end if;

  if exists (
    select 1 from public.entitlements
    where user_id = v_uid and book_id = p_book_id and status = 'active'
  ) then
    raise exception 'You already own this book';
  end if;

  insert into public.orders (user_id, total_cents, currency, status, idempotency_key)
  values (v_uid, v_book.price_cents, v_book.currency, 'pending', trim(p_idempotency_key))
  returning * into v_order;

  -- Record pending entitlement tie so webhooks know which book to unlock
  insert into public.entitlements (user_id, book_id, order_id, status, granted_at)
  values (v_uid, v_book.id, v_order.id, 'revoked', now())
  on conflict (user_id, book_id)
  do update set order_id = excluded.order_id
  where public.entitlements.status <> 'active';

  return v_order;
end;
$$;

-- 2. Webhook-only fulfillment (strictly service_role — never callable by clients!)
create or replace function public.fulfill_paid_order(
  p_order_id       uuid,
  p_provider       text,
  p_provider_tx_id text,
  p_webhook_hash   text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_ent   public.entitlements;
begin
  -- Guard: reject if invoked outside service_role
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'fulfill_paid_order is restricted to verified backend webhooks';
  end if;

  -- Idempotency check on provider_tx_id
  if exists (select 1 from public.payments where provider_tx_id = p_provider_tx_id) then
    return false;
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found: %', p_order_id;
  end if;

  insert into public.payments (order_id, provider, provider_tx_id, status, raw_webhook_hash)
  values (v_order.id, p_provider, p_provider_tx_id, 'succeeded', p_webhook_hash);

  update public.orders
  set status = 'paid'
  where id = v_order.id;

  select * into v_ent from public.entitlements where order_id = v_order.id limit 1;
  if v_ent.id is not null then
    update public.entitlements
    set status = 'active', granted_at = now(), revoked_at = null
    where id = v_ent.id;

    insert into public.user_library (user_id, book_id, source)
    values (v_order.user_id, v_ent.book_id, 'purchase')
    on conflict (user_id, book_id) do update set source = 'purchase';
  end if;

  return true;
end;
$$;

-- 3. Refund / chargeback entitlement revocation (service_role or admin)
create or replace function public.revoke_paid_order(
  p_order_id uuid,
  p_reason   text default 'refund'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'Only administrators or verified webhooks may revoke orders';
  end if;

  update public.orders
  set status = 'refunded'
  where id = p_order_id;

  update public.entitlements
  set status = 'refunded', revoked_at = now()
  where order_id = p_order_id;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    auth.uid(),
    'order.refund_revoked',
    'order',
    p_order_id::text,
    jsonb_build_object('reason', trim(coalesce(p_reason, 'refund')))
  );
end;
$$;

revoke all on function public.create_paid_order(uuid, text) from anon;
grant execute on function public.create_paid_order(uuid, text) to authenticated;

revoke all on function public.fulfill_paid_order(uuid, text, text, text) from anon, authenticated;
grant execute on function public.fulfill_paid_order(uuid, text, text, text) to service_role;

revoke all on function public.revoke_paid_order(uuid, text) from anon;
grant execute on function public.revoke_paid_order(uuid, text) to authenticated, service_role;
