-- Six-month Quantitative, Verbal ("بابا اللفظي"), and Combo web plans
-- with automated internal revenue split accounting and full backward compatibility
-- for existing mobile/legacy subscribers (monthly, quarterly, semiannual).

-- 1) Ensure the root Verbal course is titled "بابا اللفظي" and published for web checkout.
do $$
declare
  v_verbal_id uuid;
begin
  select id into v_verbal_id
  from public.courses
  where subject = 'verbal'
    and parent_course_id is null
  order by created_at asc
  limit 1;

  if v_verbal_id is null then
    insert into public.courses (title, description, subject, price, currency, is_published)
    values (
      'بابا اللفظي',
      'دورة شاملة في القسم اللفظي لاختبار القدرات تشمل التأسيس والتدريب والاختبارات.',
      'verbal',
      119,
      'SAR',
      true
    );
  else
    update public.courses
    set title = 'بابا اللفظي',
        description = coalesce(
          nullif(btrim(description), ''),
          'دورة شاملة في القسم اللفظي لاختبار القدرات تشمل التأسيس والتدريب والاختبارات.'
        ),
        price = 119,
        currency = 'SAR',
        is_published = true
    where id = v_verbal_id;
  end if;
end;
$$;

-- 2) Extend store_subscription_plans without disrupting live mobile/legacy plans.
alter table public.store_subscription_plans
  add column if not exists secondary_course_id uuid
    references public.courses(id) on delete restrict,
  add column if not exists plan_scope text not null default 'quantitative',
  add column if not exists verbal_share_bps integer not null default 0,
  add column if not exists web_active boolean not null default false;

alter table public.store_subscription_plans
  drop constraint if exists store_subscription_plans_scope_check,
  add constraint store_subscription_plans_scope_check
    check (plan_scope in ('quantitative', 'verbal', 'combo')),
  drop constraint if exists store_subscription_plans_verbal_share_bps_check,
  add constraint store_subscription_plans_verbal_share_bps_check
    check (verbal_share_bps between 0 and 10000),
  drop constraint if exists store_subscription_plans_combo_secondary_check,
  add constraint store_subscription_plans_combo_secondary_check
    check (
      (plan_scope = 'combo' and secondary_course_id is not null and secondary_course_id <> bundle_course_id)
      or (plan_scope <> 'combo' and secondary_course_id is null)
    );

create index if not exists store_subscription_plans_secondary_course_idx
  on public.store_subscription_plans(secondary_course_id)
  where secondary_course_id is not null;

-- Keep legacy/mobile plans active for existing App Store / Google Play subscribers and renewals,
-- while disabling them for new web checkout.
update public.store_subscription_plans
set plan_scope = 'quantitative',
    secondary_course_id = null,
    verbal_share_bps = 0,
    web_active = false,
    updated_at = now()
where plan_code in ('monthly', 'quarterly', 'semiannual');

-- Upsert the 3 active 6-month web offerings:
--   quant_6m  -> 119 SAR (0% verbal / 100% platform & quant)
--   verbal_6m -> 119 SAR (50% verbal / 50% platform)
--   combo_6m  -> 199 SAR (25% verbal / 75% platform & quant; activates BOTH courses)
do $$
declare
  v_quant_bundle_id uuid;
  v_verbal_course_id uuid;
begin
  select p.bundle_course_id into v_quant_bundle_id
  from public.store_subscription_plans p
  where p.plan_code = 'semiannual'
  limit 1;

  if v_quant_bundle_id is null then
    select c.id into v_quant_bundle_id
    from public.courses c
    where c.subject = 'quantitative'
      and c.parent_course_id is null
    order by c.created_at asc
    limit 1;
  end if;

  select c.id into v_verbal_course_id
  from public.courses c
  where c.subject = 'verbal'
    and c.parent_course_id is null
  order by c.created_at asc
  limit 1;

  if v_quant_bundle_id is null or v_verbal_course_id is null then
    raise exception 'Required quantitative bundle or verbal course was not found';
  end if;

  insert into public.store_subscription_plans (
    product_id, plan_code, name_ar, duration_months,
    bundle_course_id, secondary_course_id, plan_scope,
    verbal_share_bps, web_price_minor, web_currency,
    is_active, web_active
  )
  values
    (
      'com.qudratmaghrabi.web.quant_6m',
      'quant_6m',
      'كورس الكمي فقط',
      6,
      v_quant_bundle_id,
      null,
      'quantitative',
      0,
      11900,
      'SAR',
      true,
      true
    ),
    (
      'com.qudratmaghrabi.web.verbal_6m',
      'verbal_6m',
      'بابا اللفظي',
      6,
      v_verbal_course_id,
      null,
      'verbal',
      5000,
      11900,
      'SAR',
      true,
      true
    ),
    (
      'com.qudratmaghrabi.web.combo_6m',
      'combo_6m',
      'باكدج الكمي واللفظي',
      6,
      v_quant_bundle_id,
      v_verbal_course_id,
      'combo',
      2500,
      19900,
      'SAR',
      true,
      true
    )
  on conflict (product_id) do update
  set plan_code = excluded.plan_code,
      name_ar = excluded.name_ar,
      duration_months = excluded.duration_months,
      bundle_course_id = excluded.bundle_course_id,
      secondary_course_id = excluded.secondary_course_id,
      plan_scope = excluded.plan_scope,
      verbal_share_bps = excluded.verbal_share_bps,
      web_price_minor = excluded.web_price_minor,
      web_currency = excluded.web_currency,
      is_active = true,
      web_active = true,
      updated_at = now();
end;
$$;

-- 3) Immutable accounting ledger for automated Quantitative vs Verbal revenue splits.
create table if not exists public.payment_revenue_splits (
  attempt_id uuid primary key references public.payment_attempts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  plan_code text not null,
  plan_scope text not null check (plan_scope in ('quantitative', 'verbal', 'combo')),
  gross_display_minor bigint not null check (gross_display_minor >= 0),
  display_currency text not null check (display_currency ~ '^[A-Z]{3}$'),
  verbal_share_bps integer not null check (verbal_share_bps between 0 and 10000),
  verbal_share_minor bigint not null check (verbal_share_minor >= 0),
  platform_share_minor bigint not null check (platform_share_minor >= 0),
  processing_amount_minor bigint not null check (processing_amount_minor >= 0),
  processing_currency text not null check (processing_currency ~ '^[A-Z]{3}$'),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint payment_revenue_splits_sum_check
    check (verbal_share_minor + platform_share_minor = gross_display_minor)
);

create index if not exists payment_revenue_splits_scope_paid_idx
  on public.payment_revenue_splits(plan_scope, paid_at desc);

alter table public.payment_revenue_splits enable row level security;
revoke all on public.payment_revenue_splits from public, anon, authenticated;
grant select on public.payment_revenue_splits to authenticated;
grant select, insert, update, delete on public.payment_revenue_splits to service_role;

drop policy if exists staff_read_payment_revenue_splits on public.payment_revenue_splits;
create policy staff_read_payment_revenue_splits
  on public.payment_revenue_splits
  for select
  to authenticated
  using (
    case (select private.current_staff_subject())
      when 'quantitative' then exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.is_active
          and p.role in ('admin', 'teacher', 'student_manager')
      )
      when 'verbal' then plan_scope in ('verbal', 'combo')
      else false
    end
  );

-- 4) Allow visitors and students to see published "بابا اللفظي" catalog card, public stats,
--    and active web plans while keeping all paid verbal lessons/videos/quizzes strictly locked
--    and keeping staff isolation intact.
drop policy if exists subject_courses_read on public.courses;
create policy subject_courses_read on public.courses as restrictive for select to anon, authenticated
  using (
    case
      when (select private.current_staff_subject()) is not null then subject = (select private.current_staff_subject())
      when subject = 'quantitative' then true
      else is_published
    end
  );

drop policy if exists subject_store_plans on public.store_subscription_plans;
create policy subject_store_plans on public.store_subscription_plans as restrictive for select to anon, authenticated
  using (
    case
      when (select private.current_staff_subject()) is null then is_active = true
      else private.course_in_subject(bundle_course_id, (select private.current_staff_subject()))
        or (
          secondary_course_id is not null
          and private.course_in_subject(secondary_course_id, (select private.current_staff_subject()))
        )
    end
  );

drop policy if exists subject_scope on public.course_public_stats;
create policy subject_scope on public.course_public_stats as restrictive for all to anon, authenticated
  using (
    case
      when (select private.current_staff_subject()) is not null
        then private.course_in_subject(course_id, (select private.current_staff_subject()))
      else exists (
        select 1 from public.courses c
        where c.id = course_public_stats.course_id
          and c.is_published = true
      )
    end
  )
  with check (private.subject_content_allowed('course', course_id));

create or replace function public.get_course_stats()
returns table(course_id uuid, lessons_count bigint, enrolled_count bigint)
language sql stable security definer set search_path = ''
as $$
  select c.id,
    (select count(*) from public.lessons l where l.course_id = c.id),
    (select count(*) from public.enrollments e where e.course_id = c.id and e.payment_status = 'paid')
  from public.courses c
  where c.is_published
    and (
      (select private.current_staff_subject()) is null
      or c.subject = (select private.current_staff_subject())
    )
$$;

-- 5) Update coupon validation & free grant RPCs to require web_active = true
--    and activate BOTH courses atomically for combo_6m.
create or replace function public.validate_web_subscription_coupon(
  p_code text,
  p_plan_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_user_email text;
  v_profile public.profiles%rowtype;
  v_plan public.store_subscription_plans%rowtype;
  v_code public.discount_codes%rowtype;
  v_reserved_count integer;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'message', 'يجب تسجيل الدخول أولًا');
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.role <> 'student' or not v_profile.is_active then
    return jsonb_build_object('success', false, 'message', 'الكود متاح لحساب الطالب النشط فقط');
  end if;
  select lower(trim(u.email)) into v_user_email from auth.users u where u.id = v_uid;
  select * into v_plan
  from public.store_subscription_plans
  where plan_code = lower(trim(p_plan_code))
    and is_active = true
    and web_active = true
    and web_price_minor is not null
    and web_currency is not null;
  if not found then
    return jsonb_build_object('success', false, 'message', 'الباقة غير متاحة حاليًا');
  end if;
  select * into v_code from public.discount_codes where upper(code) = upper(trim(p_code));
  if not found then
    return jsonb_build_object('success', false, 'message', 'كود الخصم غير صحيح');
  end if;
  update private.discount_code_reservations
  set status = 'released', updated_at = now()
  where discount_code_id = v_code.id
    and status = 'pending'
    and expires_at < now();
  select count(*) into v_reserved_count
  from private.discount_code_reservations r
  where r.discount_code_id = v_code.id
    and r.status = 'pending'
    and r.expires_at >= now();
  if not v_code.is_active then
    return jsonb_build_object('success', false, 'message', 'كود الخصم غير مفعّل حاليًا');
  end if;
  if v_code.applies_to <> 'platform' then
    return jsonb_build_object('success', false, 'message', 'هذا الكود مخصص لكورس محدد');
  end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then
    return jsonb_build_object('success', false, 'message', 'انتهت صلاحية هذا الكود');
  end if;
  if nullif(trim(v_code.allowed_email), '') is not null
     and lower(trim(v_code.allowed_email)) <> v_user_email then
    return jsonb_build_object('success', false, 'message', 'هذا الكود مخصص لحساب آخر');
  end if;
  if v_code.max_uses is not null
     and v_code.used_count + v_reserved_count >= v_code.max_uses then
    return jsonb_build_object('success', false, 'message', 'تم استخدام هذا الكود بالحد الأقصى المسموح');
  end if;
  return jsonb_build_object(
    'success', true,
    'discount_percent', v_code.discount_percent,
    'plan_code', v_plan.plan_code
  );
end;
$function$;

create or replace function public.grant_web_subscription_coupon(
  p_student_id uuid,
  p_plan_code text,
  p_code text
)
returns table (attempt_id uuid, course_id uuid, enrollment_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan public.store_subscription_plans%rowtype;
  v_code public.discount_codes%rowtype;
  v_email text;
  v_reserved_count integer;
  v_existing_expiry timestamptz;
  v_secondary_enrollment_id uuid;
  v_secondary_existing_expiry timestamptz;
  v_secondary_expires_at timestamptz;
  v_attempt_id uuid := gen_random_uuid();
  v_enrollment_id uuid;
  v_expires_at timestamptz;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_student_id and role = 'student' and is_active = true
  ) then
    raise exception 'A valid student account is required';
  end if;
  select lower(trim(u.email)) into v_email from auth.users u where u.id = p_student_id;

  select * into v_plan
  from public.store_subscription_plans
  where plan_code = lower(trim(p_plan_code))
    and is_active = true
    and web_active = true
    and web_price_minor is not null
    and web_currency is not null;
  if not found then
    raise exception 'Unknown or inactive web subscription plan';
  end if;

  select * into v_code
  from public.discount_codes
  where upper(code) = upper(trim(p_code))
  for update;
  if not found
     or not v_code.is_active
     or v_code.discount_percent <> 100
     or v_code.applies_to <> 'platform'
     or (nullif(trim(v_code.allowed_email), '') is not null and lower(trim(v_code.allowed_email)) <> v_email)
     or (v_code.expires_at is not null and v_code.expires_at < now()) then
    raise exception 'Discount code is not valid for this subscription';
  end if;

  update private.discount_code_reservations
  set status = 'released', updated_at = now()
  where discount_code_id = v_code.id and status = 'pending' and expires_at < now();

  select count(*) into v_reserved_count
  from private.discount_code_reservations r
  where r.discount_code_id = v_code.id and r.status = 'pending' and r.expires_at >= now();

  if v_code.max_uses is not null and v_code.used_count + v_reserved_count >= v_code.max_uses then
    raise exception 'Discount code usage limit reached';
  end if;

  -- Primary course enrollment
  select e.id, e.expires_at into v_enrollment_id, v_existing_expiry
  from public.enrollments e
  where e.student_id = p_student_id and e.course_id = v_plan.bundle_course_id
  for update;

  v_expires_at := greatest(coalesce(v_existing_expiry, now()), now())
    + make_interval(months => v_plan.duration_months);

  if v_enrollment_id is null then
    insert into public.enrollments (
      student_id, course_id, payment_status, amount_paid, payment_method,
      payment_reference, discount_code_id, enrolled_at, expires_at
    ) values (
      p_student_id, v_plan.bundle_course_id, 'paid', 0, 'discount_code',
      'coupon:' || v_attempt_id::text, v_code.id, now(), v_expires_at
    ) returning id into v_enrollment_id;
  else
    update public.enrollments
    set payment_status = 'paid',
        amount_paid = 0,
        payment_method = 'discount_code',
        payment_reference = 'coupon:' || v_attempt_id::text,
        discount_code_id = v_code.id,
        enrolled_at = now(),
        expires_at = v_expires_at
    where id = v_enrollment_id;
  end if;

  -- Secondary course enrollment for combo plans (activates Verbal "بابا اللفظي" automatically)
  if v_plan.secondary_course_id is not null then
    select e.id, e.expires_at into v_secondary_enrollment_id, v_secondary_existing_expiry
    from public.enrollments e
    where e.student_id = p_student_id and e.course_id = v_plan.secondary_course_id
    for update;

    v_secondary_expires_at := greatest(coalesce(v_secondary_existing_expiry, now()), now())
      + make_interval(months => v_plan.duration_months);

    if v_secondary_enrollment_id is null then
      insert into public.enrollments (
        student_id, course_id, payment_status, amount_paid, payment_method,
        payment_reference, discount_code_id, enrolled_at, expires_at
      ) values (
        p_student_id, v_plan.secondary_course_id, 'paid', 0, 'discount_code',
        'coupon:' || v_attempt_id::text, v_code.id, now(), v_secondary_expires_at
      );
    else
      update public.enrollments
      set payment_status = 'paid',
          amount_paid = 0,
          payment_method = 'discount_code',
          payment_reference = 'coupon:' || v_attempt_id::text,
          discount_code_id = v_code.id,
          enrolled_at = now(),
          expires_at = v_secondary_expires_at
      where id = v_secondary_enrollment_id;
    end if;
  end if;

  insert into public.payment_attempts (
    id, student_id, course_id, enrollment_id, provider, status,
    amount_minor, original_amount_minor, discount_code_id, discount_percent,
    currency, provider_transaction_id, payment_method,
    subscription_product_id, subscription_duration_months, metadata, paid_at
  ) values (
    v_attempt_id, p_student_id, v_plan.bundle_course_id, v_enrollment_id,
    'coupon', 'paid', 0, v_plan.web_price_minor, v_code.id, 100,
    v_plan.web_currency, 'coupon:' || v_attempt_id::text, 'discount_code',
    v_plan.product_id, v_plan.duration_months,
    jsonb_build_object(
      'plan_code', v_plan.plan_code,
      'plan_name', v_plan.name_ar,
      'plan_scope', v_plan.plan_scope,
      'display_amount_minor', 0,
      'display_currency', v_plan.web_currency,
      'verbal_share_bps', v_plan.verbal_share_bps,
      'verbal_share_minor', 0,
      'platform_share_minor', 0,
      'source', '100_percent_coupon'
    ),
    now()
  );

  insert into public.payment_revenue_splits (
    attempt_id, student_id, plan_code, plan_scope,
    gross_display_minor, display_currency,
    verbal_share_bps, verbal_share_minor, platform_share_minor,
    processing_amount_minor, processing_currency, paid_at
  ) values (
    v_attempt_id, p_student_id, v_plan.plan_code, v_plan.plan_scope,
    0, upper(v_plan.web_currency),
    v_plan.verbal_share_bps, 0, 0,
    0, upper(v_plan.web_currency), now()
  ) on conflict (attempt_id) do nothing;

  update public.discount_codes set used_count = used_count + 1 where id = v_code.id;

  attempt_id := v_attempt_id;
  course_id := v_plan.bundle_course_id;
  enrollment_id := v_enrollment_id;
  expires_at := v_expires_at;
  return next;
end;
$function$;

-- 6) Update finalize_paymob_payment to atomically unlock both tracks for combo_6m
--    and persist the exact revenue split in payment_revenue_splits & enrollments.
create or replace function public.finalize_paymob_payment(
  p_attempt_id uuid,
  p_transaction_id text,
  p_order_id text default null::text,
  p_method text default null::text
)
returns table(student_id uuid, course_id uuid, enrollment_id uuid, already_paid boolean)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_attempt public.payment_attempts%rowtype;
  v_plan public.store_subscription_plans%rowtype;
  v_has_plan boolean := false;
  v_reservation_status text;
  v_existing_expiry timestamptz;
  v_new_expiry timestamptz;
  v_secondary_enrollment_id uuid;
  v_secondary_existing_expiry timestamptz;
  v_secondary_new_expiry timestamptz;
  v_gross_display_minor bigint;
  v_display_currency text;
  v_plan_code text;
  v_plan_scope text;
  v_verbal_bps integer;
  v_verbal_minor bigint;
  v_platform_minor bigint;
  v_primary_enrollment_amount numeric;
  v_paid_at timestamptz := now();
begin
  if p_transaction_id is null or btrim(p_transaction_id) = '' then
    raise exception 'A provider transaction ID is required';
  end if;

  select pa.* into v_attempt
  from public.payment_attempts pa
  where pa.id = p_attempt_id and pa.provider = 'paymob'
  for update;
  if not found then
    raise exception 'Payment attempt was not found';
  end if;

  student_id := v_attempt.student_id;
  course_id := v_attempt.course_id;
  enrollment_id := v_attempt.enrollment_id;

  if v_attempt.status = 'paid' then
    already_paid := true;
    return next;
    return;
  end if;

  if v_attempt.subscription_product_id is not null then
    if v_attempt.subscription_duration_months not in (1, 3, 6) then
      raise exception 'Invalid subscription duration snapshot';
    end if;

    select p.* into v_plan
    from public.store_subscription_plans p
    where p.product_id = v_attempt.subscription_product_id;
    v_has_plan := found;

    select e.expires_at into v_existing_expiry
    from public.enrollments e
    where e.id = v_attempt.enrollment_id
      and e.student_id = v_attempt.student_id
      and e.course_id = v_attempt.course_id
    for update;
    if not found then
      raise exception 'Enrollment linked to payment attempt was not found';
    end if;
    v_new_expiry := greatest(coalesce(v_existing_expiry, v_paid_at), v_paid_at)
      + make_interval(months => v_attempt.subscription_duration_months);
  end if;

  if v_attempt.discount_code_id is not null then
    select r.status into v_reservation_status
    from private.discount_code_reservations r
    where r.attempt_id = v_attempt.id
      and r.discount_code_id = v_attempt.discount_code_id
      and r.student_id = v_attempt.student_id
    for update;
    if not found or v_reservation_status <> 'pending' then
      raise exception 'A valid discount reservation is required';
    end if;
  end if;

  v_gross_display_minor := greatest(
    0::bigint,
    coalesce(
      nullif(v_attempt.metadata->>'display_amount_minor', '')::bigint,
      v_attempt.amount_minor
    )
  );
  v_display_currency := upper(coalesce(
    nullif(v_attempt.metadata->>'display_currency', ''),
    case when v_has_plan then v_plan.web_currency else null end,
    v_attempt.currency
  ));
  v_plan_code := coalesce(
    case when v_has_plan then v_plan.plan_code else null end,
    nullif(v_attempt.metadata->>'plan_code', ''),
    'direct_course'
  );
  v_plan_scope := coalesce(
    case when v_has_plan then v_plan.plan_scope else null end,
    'quantitative'
  );
  v_verbal_bps := coalesce(
    case when v_has_plan then v_plan.verbal_share_bps else null end,
    0
  );
  v_verbal_minor := round(v_gross_display_minor::numeric * v_verbal_bps::numeric / 10000.0)::bigint;
  v_platform_minor := v_gross_display_minor - v_verbal_minor;

  -- Keep per-subject enrollment revenue aligned with each teacher's net share (no double-counting).
  if v_plan_scope = 'combo' then
    v_primary_enrollment_amount := v_platform_minor / 100.0;
  elsif v_plan_scope = 'verbal' then
    v_primary_enrollment_amount := v_verbal_minor / 100.0;
  else
    v_primary_enrollment_amount := v_gross_display_minor / 100.0;
  end if;

  update public.payment_attempts pa
  set status = 'paid',
      provider_transaction_id = p_transaction_id,
      provider_order_id = coalesce(p_order_id, pa.provider_order_id),
      payment_method = coalesce(nullif(btrim(p_method), ''), 'paymob'),
      failure_reason = null,
      paid_at = v_paid_at,
      metadata = coalesce(pa.metadata, '{}'::jsonb) || jsonb_build_object(
        'plan_code', v_plan_code,
        'plan_scope', v_plan_scope,
        'verbal_share_bps', v_verbal_bps,
        'verbal_share_minor', v_verbal_minor,
        'platform_share_minor', v_platform_minor
      )
  where pa.id = v_attempt.id;

  update public.enrollments e
  set payment_status = 'paid',
      payment_method = 'paymob',
      payment_reference = p_transaction_id,
      amount_paid = v_primary_enrollment_amount,
      discount_code_id = v_attempt.discount_code_id,
      enrolled_at = v_paid_at,
      expires_at = case
        when v_new_expiry is not null then v_new_expiry
        when e.expires_at <= v_paid_at then null
        else e.expires_at
      end
  where e.id = v_attempt.enrollment_id
    and e.student_id = v_attempt.student_id
    and e.course_id = v_attempt.course_id;
  if not found then
    raise exception 'Enrollment linked to payment attempt was not found';
  end if;

  -- Unlock secondary Verbal course ("بابا اللفظي") automatically for combo plans.
  if v_has_plan and v_plan.secondary_course_id is not null then
    select e.id, e.expires_at into v_secondary_enrollment_id, v_secondary_existing_expiry
    from public.enrollments e
    where e.student_id = v_attempt.student_id
      and e.course_id = v_plan.secondary_course_id
    for update;

    v_secondary_new_expiry := greatest(coalesce(v_secondary_existing_expiry, v_paid_at), v_paid_at)
      + make_interval(months => v_attempt.subscription_duration_months);

    if v_secondary_enrollment_id is null then
      insert into public.enrollments (
        student_id, course_id, payment_status, amount_paid, payment_method,
        payment_reference, discount_code_id, enrolled_at, expires_at
      ) values (
        v_attempt.student_id, v_plan.secondary_course_id, 'paid',
        v_verbal_minor / 100.0, 'paymob', p_transaction_id,
        v_attempt.discount_code_id, v_paid_at, v_secondary_new_expiry
      );
    else
      update public.enrollments
      set payment_status = 'paid',
          payment_method = 'paymob',
          payment_reference = p_transaction_id,
          amount_paid = v_verbal_minor / 100.0,
          discount_code_id = v_attempt.discount_code_id,
          enrolled_at = v_paid_at,
          expires_at = v_secondary_new_expiry
      where id = v_secondary_enrollment_id;
    end if;
  end if;

  insert into public.payment_revenue_splits (
    attempt_id, student_id, plan_code, plan_scope,
    gross_display_minor, display_currency,
    verbal_share_bps, verbal_share_minor, platform_share_minor,
    processing_amount_minor, processing_currency, paid_at
  ) values (
    v_attempt.id, v_attempt.student_id, v_plan_code, v_plan_scope,
    v_gross_display_minor, v_display_currency,
    v_verbal_bps, v_verbal_minor, v_platform_minor,
    v_attempt.amount_minor, upper(v_attempt.currency), v_paid_at
  ) on conflict (attempt_id) do nothing;

  if v_attempt.discount_code_id is not null then
    update public.discount_codes dc
    set used_count = used_count + 1
    where dc.id = v_attempt.discount_code_id;
    if not found then
      raise exception 'Discount code linked to payment attempt was not found';
    end if;

    update private.discount_code_reservations
    set status = 'redeemed', updated_at = now()
    where attempt_id = v_attempt.id and status = 'pending';
    if not found then
      raise exception 'Discount reservation could not be completed';
    end if;
  end if;

  already_paid := false;
  return next;
end;
$function$;

-- 7) Update owner payment email trigger so Paymob emails show the exact plan name
--    (e.g. "باكدج الكمي واللفظي", "بابا اللفظي", "كورس الكمي فقط").
create or replace function private.enqueue_owner_payment_email()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  event_key_value text; source_value text; student_id_value uuid; course_id_value uuid;
  amount_value bigint; currency_value text; paid_at_value timestamptz; new_id uuid;
  student_name_value text; student_email_value text; course_name_value text;
begin
  if tg_table_name='payment_attempts' then
    if new.provider<>'paymob' or new.status<>'paid' or new.amount_minor<=0 or nullif(new.provider_transaction_id,'') is null then return new; end if;
    if tg_op='UPDATE' and old.status='paid' and old.provider_transaction_id is not distinct from new.provider_transaction_id then return new; end if;
    source_value:='paymob'; event_key_value:='paymob:'||new.provider_transaction_id;
    student_id_value:=new.student_id; course_id_value:=new.course_id;
    amount_value:=new.amount_minor; currency_value:=new.currency; paid_at_value:=coalesce(new.paid_at,now());
    if new.subscription_product_id is not null then
      select name_ar into course_name_value
      from public.store_subscription_plans
      where product_id = new.subscription_product_id;
    end if;
    if nullif(course_name_value,'') is null then
      course_name_value := nullif(new.metadata->>'plan_name', '');
    end if;
  else
    if new.status not in ('active','cancelled') or new.current_period_end<=now() or nullif(new.latest_transaction_id,'') is null then return new; end if;
    if new.current_period_start<TG_ARGV[0]::timestamptz then return new; end if;
    source_value:=new.platform;
    event_key_value:=new.platform||':'||encode(sha256(convert_to(new.latest_transaction_id,'UTF8')),'hex');
    student_id_value:=new.student_id; paid_at_value:=new.current_period_start;
    select bundle_course_id,name_ar into course_id_value,course_name_value
    from public.store_subscription_plans where product_id=new.product_id;
  end if;
  select full_name,email into student_name_value,student_email_value from public.profiles where id=student_id_value;
  if nullif(course_name_value,'') is null then
    select title into course_name_value from public.courses where id=course_id_value;
  end if;
  insert into public.owner_payment_email_outbox(event_key,source,student_name,student_email,course_name,amount_minor,currency,paid_at)
  values(event_key_value,source_value,coalesce(student_name_value,''),coalesce(student_email_value,''),coalesce(course_name_value,'اشتراك المنصة'),amount_value,currency_value,paid_at_value)
  on conflict(event_key) do nothing returning id into new_id;
  if new_id is not null then perform private.dispatch_owner_payment_emails(new_id); end if;
  return new;
exception when others then
  raise warning 'Owner payment email enqueue failed [%]',SQLSTATE;
  return new;
end;
$function$;

revoke all on function public.validate_web_subscription_coupon(text, text) from public, anon;
grant execute on function public.validate_web_subscription_coupon(text, text) to authenticated, service_role;
revoke all on function public.grant_web_subscription_coupon(uuid, text, text) from public, anon, authenticated;
grant execute on function public.grant_web_subscription_coupon(uuid, text, text) to service_role;
revoke all on function public.finalize_paymob_payment(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.finalize_paymob_payment(uuid, text, text, text) to service_role;
revoke all on function private.enqueue_owner_payment_email() from public, anon, authenticated;
