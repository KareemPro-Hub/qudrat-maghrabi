-- 1) Activate first 3 lessons of "بابا اللفظي" as free previews (matching pricing cards).
update public.lessons
set is_free_preview = true
where id in (
  'ca6b8648-9073-432c-a3c7-be3b28f11130',
  '15c4dcd8-045a-4614-a96e-efdbc47a392d',
  'bcaa2ebe-39cc-4b1e-9060-9180eda0068a'
);

-- 2) Update platform description to cover both Quantitative and Verbal.
update public.platform_settings
set site_description = 'منصة تعليمية متخصصة في إعداد طلاب الثانوية لاختبار القدرات الكمي واللفظي.',
    updated_at = now()
where id = true;

-- 3) Add mobile In-App Purchase plans for Verbal ("بابا اللفظي") and Combo ("الباكدج الشامل").
insert into public.store_subscription_plans (
  product_id,
  plan_code,
  name_ar,
  duration_months,
  bundle_course_id,
  secondary_course_id,
  plan_scope,
  verbal_share_bps,
  is_active,
  web_active,
  web_price_minor,
  web_currency
) values
(
  'com.qudratmaghrabi.app.subscription.verbal.semiannual',
  'verbal_semiannual',
  'بابا اللفظي',
  6,
  '3b39c93d-6bef-47ab-b388-f12fc758f418',
  null,
  'verbal',
  5000,
  true,
  false,
  11900,
  'SAR'
),
(
  'com.qudratmaghrabi.app.subscription.combo.semiannual',
  'combo_semiannual',
  'الباكدج الشامل',
  6,
  '2f752859-5987-40f8-8e1d-6ae6763dae7c',
  '3b39c93d-6bef-47ab-b388-f12fc758f418',
  'combo',
  2500,
  true,
  false,
  19900,
  'SAR'
)
on conflict (product_id) do update
set name_ar = excluded.name_ar,
    duration_months = excluded.duration_months,
    bundle_course_id = excluded.bundle_course_id,
    secondary_course_id = excluded.secondary_course_id,
    plan_scope = excluded.plan_scope,
    verbal_share_bps = excluded.verbal_share_bps,
    is_active = excluded.is_active,
    web_price_minor = excluded.web_price_minor,
    web_currency = excluded.web_currency,
    updated_at = now();

-- 4) Extend record_verified_store_subscription to also unlock secondary_course_id for Combo IAP plans,
--    and preserve longer active access from any other active purchase.
create or replace function public.record_verified_store_subscription(
  p_student_id uuid,
  p_platform text,
  p_product_id text,
  p_original_transaction_id text,
  p_latest_transaction_id text,
  p_status text,
  p_purchased_at timestamp with time zone,
  p_period_start timestamp with time zone,
  p_period_end timestamp with time zone,
  p_auto_renew boolean
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_plan public.store_subscription_plans%rowtype;
  v_existing_student uuid;
  v_subscription_id uuid;
  v_payment_method text;
  v_effective_expiry timestamptz;
  v_is_entitled boolean;
begin
  if p_platform not in ('apple', 'google') then
    raise exception 'Unsupported store platform';
  end if;
  if p_status not in ('active', 'grace', 'cancelled', 'expired', 'revoked', 'paused', 'pending') then
    raise exception 'Unsupported subscription status';
  end if;
  if nullif(trim(p_original_transaction_id), '') is null
     or nullif(trim(p_latest_transaction_id), '') is null then
    raise exception 'Missing store transaction identifier';
  end if;
  if p_period_end < p_period_start then
    raise exception 'Invalid subscription period';
  end if;
  if not exists (
    select 1
    from public.profiles
    where id = p_student_id and role = 'student' and is_active = true
  ) then
    raise exception 'A valid student account is required';
  end if;

  select * into v_plan
  from public.store_subscription_plans
  where product_id = p_product_id and is_active = true;
  if not found then
    raise exception 'Unknown or inactive store product';
  end if;

  select student_id into v_existing_student
  from public.store_subscriptions
  where platform = p_platform
    and original_transaction_id = p_original_transaction_id;
  if v_existing_student is not null and v_existing_student <> p_student_id then
    raise exception 'This store purchase is already linked to another account';
  end if;

  insert into public.store_subscriptions (
    student_id,
    platform,
    product_id,
    original_transaction_id,
    latest_transaction_id,
    status,
    purchased_at,
    current_period_start,
    current_period_end,
    auto_renew,
    renewal_reminder_sent_for,
    last_verified_at,
    updated_at
  ) values (
    p_student_id,
    p_platform,
    p_product_id,
    p_original_transaction_id,
    p_latest_transaction_id,
    p_status,
    p_purchased_at,
    p_period_start,
    p_period_end,
    p_auto_renew,
    null,
    now(),
    now()
  )
  on conflict (platform, original_transaction_id) do update
  set product_id = excluded.product_id,
      latest_transaction_id = excluded.latest_transaction_id,
      status = excluded.status,
      purchased_at = least(public.store_subscriptions.purchased_at, excluded.purchased_at),
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      auto_renew = excluded.auto_renew,
      renewal_reminder_sent_for = case
        when public.store_subscriptions.current_period_end is distinct from excluded.current_period_end
          then null
        else public.store_subscriptions.renewal_reminder_sent_for
      end,
      last_verified_at = now(),
      updated_at = now()
  returning id into v_subscription_id;

  v_payment_method := case when p_platform = 'apple' then 'app_store' else 'google_play' end;
  v_is_entitled := p_status in ('active', 'grace', 'cancelled');
  v_effective_expiry := case
    when v_is_entitled then p_period_end
    else least(p_period_end, now())
  end;

  insert into public.enrollments (
    student_id,
    course_id,
    payment_status,
    payment_method,
    payment_reference,
    amount_paid,
    enrolled_at,
    expires_at
  ) values (
    p_student_id,
    v_plan.bundle_course_id,
    'paid',
    v_payment_method,
    p_original_transaction_id,
    null,
    p_purchased_at,
    v_effective_expiry
  )
  on conflict (student_id, course_id) do update
  set payment_status = 'paid',
      payment_method = case
        when v_is_entitled or public.enrollments.payment_reference = excluded.payment_reference then excluded.payment_method
        else public.enrollments.payment_method
      end,
      payment_reference = case
        when v_is_entitled or public.enrollments.payment_reference = excluded.payment_reference then excluded.payment_reference
        else public.enrollments.payment_reference
      end,
      amount_paid = case
        when v_is_entitled or public.enrollments.payment_reference = excluded.payment_reference then excluded.amount_paid
        else public.enrollments.amount_paid
      end,
      enrolled_at = least(public.enrollments.enrolled_at, excluded.enrolled_at),
      expires_at = case
        when v_is_entitled then greatest(coalesce(public.enrollments.expires_at, excluded.expires_at), excluded.expires_at)
        when public.enrollments.payment_reference = excluded.payment_reference then excluded.expires_at
        else public.enrollments.expires_at
      end;

  -- Unlock secondary course ("بابا اللفظي") automatically for combo mobile subscriptions.
  if v_plan.secondary_course_id is not null then
    insert into public.enrollments (
      student_id,
      course_id,
      payment_status,
      payment_method,
      payment_reference,
      amount_paid,
      enrolled_at,
      expires_at
    ) values (
      p_student_id,
      v_plan.secondary_course_id,
      'paid',
      v_payment_method,
      p_original_transaction_id,
      null,
      p_purchased_at,
      v_effective_expiry
    )
    on conflict (student_id, course_id) do update
    set payment_status = 'paid',
        payment_method = case
          when v_is_entitled or public.enrollments.payment_reference = excluded.payment_reference then excluded.payment_method
          else public.enrollments.payment_method
        end,
        payment_reference = case
          when v_is_entitled or public.enrollments.payment_reference = excluded.payment_reference then excluded.payment_reference
          else public.enrollments.payment_reference
        end,
        amount_paid = case
          when v_is_entitled or public.enrollments.payment_reference = excluded.payment_reference then excluded.amount_paid
          else public.enrollments.amount_paid
        end,
        enrolled_at = least(public.enrollments.enrolled_at, excluded.enrolled_at),
        expires_at = case
          when v_is_entitled then greatest(coalesce(public.enrollments.expires_at, excluded.expires_at), excluded.expires_at)
          when public.enrollments.payment_reference = excluded.payment_reference then excluded.expires_at
          else public.enrollments.expires_at
        end;
  end if;

  return v_subscription_id;
end;
$function$;
