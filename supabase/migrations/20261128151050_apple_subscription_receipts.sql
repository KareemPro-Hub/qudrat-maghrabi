alter table public.owner_payment_email_outbox
  add column audience text not null default 'owner' check (audience in ('owner', 'student')),
  add column apple_price_milliunits bigint,
  add constraint apple_email_price_valid check (
    apple_price_milliunits is null or (
      source = 'apple' and apple_price_milliunits > 0
      and currency is not null and currency ~ '^[A-Z]{3}$'
    )
  ),
  add constraint apple_student_email_requires_price check (
    audience = 'owner' or (apple_price_milliunits is not null and not is_test and student_email <> '')
  );

create function public.record_priced_apple_subscription(
  p_student_id uuid,
  p_product_id text,
  p_original_transaction_id text,
  p_latest_transaction_id text,
  p_status text,
  p_purchased_at timestamptz,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_auto_renew boolean,
  p_price_milliunits bigint,
  p_currency text
)
-- Service-only, so the verified Auth address can be read without widening
-- access to auth.users or trusting the editable student profile.
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  subscription_id uuid;
  payment_key text;
  owner_email public.owner_payment_email_outbox%rowtype;
  recipient text;
begin
  subscription_id := public.record_verified_store_subscription(
    p_student_id, 'apple', p_product_id, p_original_transaction_id,
    p_latest_transaction_id, p_status, p_purchased_at, p_period_start,
    p_period_end, p_auto_renew
  );
  begin
    if p_price_milliunits > 0 and p_currency ~ '^[A-Z]{3}$' and exists (
      select 1 from public.store_subscriptions
      where id = subscription_id and student_id = p_student_id
        and latest_transaction_id = p_latest_transaction_id
    ) then
      payment_key := 'apple:' || encode(sha256(convert_to(p_latest_transaction_id, 'UTF8')), 'hex');
      -- The existing trigger queues the owner email in this transaction. Supply
      -- the price before pg_net can send it, without touching historical emails.
      update public.owner_payment_email_outbox
      set apple_price_milliunits = p_price_milliunits, currency = p_currency
      where event_key = payment_key and audience = 'owner'
        and created_at = now() and attempts = 0 and not is_test
      returning * into owner_email;

      if owner_email.id is not null and p_period_start >= timestamptz '2026-11-28 15:10:50+00' then
        select email into recipient from auth.users
        where id = p_student_id and email_confirmed_at is not null;

        if nullif(trim(recipient), '') is not null then
          -- The existing dispatch job picks up this separate, deduplicated delivery.
          insert into public.owner_payment_email_outbox (
            event_key, source, audience, student_name, student_email,
            course_name, apple_price_milliunits, currency, paid_at
          ) values (
            payment_key || ':student', 'apple', 'student', owner_email.student_name,
            recipient, owner_email.course_name, p_price_milliunits, p_currency, owner_email.paid_at
          )
          on conflict (event_key) do nothing;
        end if;
      end if;
    end if;
  exception when others then
    -- A receipt must never roll back an activated subscription.
    raise warning 'Apple purchase email enqueue failed [%]', SQLSTATE;
  end;
  return subscription_id;
end;
$$;

revoke all on function public.record_priced_apple_subscription(
  uuid, text, text, text, text, timestamptz, timestamptz, timestamptz, boolean, bigint, text
) from public, anon, authenticated;
grant execute on function public.record_priced_apple_subscription(
  uuid, text, text, text, text, timestamptz, timestamptz, timestamptz, boolean, bigint, text
) to service_role;
