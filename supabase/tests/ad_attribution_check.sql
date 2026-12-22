-- Production-safe verification suite for 20261222_ad_attribution_and_campaign_report.sql.
-- Runs inside a single transaction and ends with ROLLBACK so zero test data persists.

begin;

do $$
declare
  v_owner_id uuid;
  v_course_id uuid;
  v_student_a uuid := gen_random_uuid();
  v_student_b uuid := gen_random_uuid();
  v_student_old uuid := gen_random_uuid();
  v_student_survey uuid := gen_random_uuid();
  v_student_review uuid := gen_random_uuid();
  v_enroll_a uuid := gen_random_uuid();
  v_enroll_b uuid := gen_random_uuid();
  v_enroll_review uuid := gen_random_uuid();
  v_plan_product_id text;
  v_saved boolean;
  v_report jsonb;
  v_row_mistakes jsonb;
  v_row_sim jsonb;
  v_row_survey jsonb;
  v_baseline_mistakes_reg bigint := 0;
  v_baseline_mistakes_sub bigint := 0;
  v_baseline_mistakes_rev bigint := 0;
  v_baseline_sim_reg bigint := 0;
  v_baseline_sim_sub bigint := 0;
  v_baseline_sim_apple bigint := 0;
  v_baseline_sim_nonsar bigint := 0;
  v_baseline_survey_reg bigint := 0;
  v_count integer;
  v_err text;
begin
  -- Locate an active platform owner, published course, and active store plan.
  select id into v_owner_id
  from public.profiles
  where role = 'admin' and is_active = true and staff_subject is null
  limit 1;
  if v_owner_id is null then
    raise exception 'No active platform owner found';
  end if;

  select id into v_course_id
  from public.courses
  where is_published = true
  order by created_at asc
  limit 1;
  if v_course_id is null then
    raise exception 'No published course found';
  end if;

  select product_id into v_plan_product_id
  from public.store_subscription_plans
  where is_active = true
  limit 1;
  if v_plan_product_id is null then
    raise exception 'No active store subscription plan found';
  end if;

  -- Capture baseline owner report before inserting temporary fixture rows.
  perform set_config('request.jwt.claim.sub', v_owner_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_report := public.admin_ad_attribution_report(30);

  select coalesce((elem->>'registrations')::bigint, 0),
         coalesce((elem->>'subscribers')::bigint, 0),
         coalesce((elem->>'webRevenueSarMinor')::bigint, 0)
    into v_baseline_mistakes_reg, v_baseline_mistakes_sub, v_baseline_mistakes_rev
  from jsonb_array_elements(v_report->'rows') elem
  where elem->>'campaignKey' = 'utm:snapchat|paid|launch_2026_12|mistakes_plan';

  select coalesce((elem->>'registrations')::bigint, 0),
         coalesce((elem->>'subscribers')::bigint, 0),
         coalesce((elem->>'appleSubscriptions')::bigint, 0),
         coalesce((elem->>'nonSarPayments')::bigint, 0)
    into v_baseline_sim_reg, v_baseline_sim_sub, v_baseline_sim_apple, v_baseline_sim_nonsar
  from jsonb_array_elements(v_report->'rows') elem
  where elem->>'campaignKey' = 'utm:snapchat|paid|launch_2026_12|exam_simulation';

  select coalesce((elem->>'registrations')::bigint, 0)
    into v_baseline_survey_reg
  from jsonb_array_elements(v_report->'rows') elem
  where elem->>'campaignKey' = 'survey:snapchat';

  -- 1) Sanitizer checks (email & phone rejection)
  if private.sanitize_utm_value('SnapChat') <> 'snapchat' then
    raise exception 'Sanitizer failed lowercase check';
  end if;
  if private.sanitize_utm_value('student@gmail.com') is not null then
    raise exception 'Sanitizer failed email rejection';
  end if;
  if private.sanitize_utm_value('0501234567') is not null
     or private.sanitize_utm_value('050-123-4567') is not null then
    raise exception 'Sanitizer failed phone rejection';
  end if;

  -- Create temporary auth.users + profiles rows (rolled back at end).
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values
    (v_student_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa_attr_a_' || replace(v_student_a::text, '-', '') || '@qudrat-check.invalid', 'x', now(), '{"full_name":"QA Student A","phone":"+966500000001","role":"student"}'::jsonb, now(), now()),
    (v_student_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa_attr_b_' || replace(v_student_b::text, '-', '') || '@qudrat-check.invalid', 'x', now(), '{"full_name":"QA Student B","phone":"+966500000002","role":"student"}'::jsonb, now(), now()),
    (v_student_old, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa_attr_old_' || replace(v_student_old::text, '-', '') || '@qudrat-check.invalid', 'x', now() - interval '5 days', '{"full_name":"QA Student Old","phone":"+966500000003","role":"student"}'::jsonb, now() - interval '5 days', now() - interval '5 days'),
    (v_student_survey, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa_attr_srv_' || replace(v_student_survey::text, '-', '') || '@qudrat-check.invalid', 'x', now(), '{"full_name":"QA Student Survey","phone":"+966500000004","role":"student"}'::jsonb, now(), now()),
    (v_student_review, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa_attr_rev+appreview@qudrat-check.invalid', 'x', now(), '{"full_name":"QA Review Account","phone":"+966500000005","role":"student"}'::jsonb, now(), now());

  insert into public.profiles (id, full_name, email, role, is_active, created_at)
  values
    (v_student_a, 'QA Student A', 'qa_attr_a_' || replace(v_student_a::text, '-', '') || '@qudrat-check.invalid', 'student', true, now()),
    (v_student_b, 'QA Student B', 'qa_attr_b_' || replace(v_student_b::text, '-', '') || '@qudrat-check.invalid', 'student', true, now()),
    (v_student_old, 'QA Student Old', 'qa_attr_old_' || replace(v_student_old::text, '-', '') || '@qudrat-check.invalid', 'student', true, now() - interval '5 days'),
    (v_student_survey, 'QA Student Survey', 'qa_attr_srv_' || replace(v_student_survey::text, '-', '') || '@qudrat-check.invalid', 'student', true, now()),
    (v_student_review, 'QA Review Account', 'qa_attr_rev+appreview@qudrat-check.invalid', 'student', true, now())
  on conflict (id) do update set created_at = excluded.created_at, email = excluded.email, role = 'student', is_active = true;

  -- 2) New student A saves first + last UTM once; second attempt cannot overwrite.
  perform set_config('request.jwt.claim.sub', v_student_a::text, true);
  v_saved := public.record_student_attribution(
    'TikTok', 'organic', 'launch_2026_12', 'bio', now() - interval '1 hour',
    'SnapChat', 'paid', 'launch_2026_12', 'mistakes_plan', now() - interval '5 minutes'
  );
  if not v_saved then
    raise exception 'Expected student A attribution save to succeed';
  end if;

  v_saved := public.record_student_attribution(
    'google', 'cpc', 'hack', 'overwrite', now(),
    'google', 'cpc', 'hack', 'overwrite', now()
  );
  if v_saved then
    raise exception 'Student A should not be able to overwrite attribution';
  end if;

  -- 3) Old student (>24h) cannot be attributed.
  perform set_config('request.jwt.claim.sub', v_student_old::text, true);
  v_saved := public.record_student_attribution(
    'snapchat', 'paid', 'launch_2026_12', 'mistakes_plan', now(),
    'snapchat', 'paid', 'launch_2026_12', 'mistakes_plan', now()
  );
  if v_saved then
    raise exception 'Old student (>24h) must not be attributed';
  end if;

  -- 4) Student B saves exam_simulation UTM; student survey saves self-reported only once.
  perform set_config('request.jwt.claim.sub', v_student_b::text, true);
  v_saved := public.record_student_attribution(
    'snapchat', 'paid', 'launch_2026_12', 'exam_simulation', now(),
    'snapchat', 'paid', 'launch_2026_12', 'exam_simulation', now()
  );
  if not v_saved then
    raise exception 'Expected student B attribution save to succeed';
  end if;

  perform set_config('request.jwt.claim.sub', v_student_survey::text, true);
  if public.record_student_self_reported_source('invalid_channel') then
    raise exception 'Invalid survey value must be rejected';
  end if;
  if not public.record_student_self_reported_source('snapchat') then
    raise exception 'Valid survey value should save once';
  end if;
  if public.record_student_self_reported_source('tiktok') then
    raise exception 'Survey value must not be modifiable after first save';
  end if;

  -- Review account attribution (must still be excluded from report!)
  perform set_config('request.jwt.claim.sub', v_student_review::text, true);
  perform public.record_student_attribution(
    'snapchat', 'paid', 'launch_2026_12', 'mistakes_plan', now(),
    'snapchat', 'paid', 'launch_2026_12', 'mistakes_plan', now()
  );

  -- 5) Insert payment & subscription fixtures (all rolled back!)
  insert into public.enrollments (id, student_id, course_id, payment_status, payment_method)
  values
    (v_enroll_a, v_student_a, v_course_id, 'paid', 'paymob'),
    (v_enroll_b, v_student_b, v_course_id, 'paid', 'paymob'),
    (v_enroll_review, v_student_review, v_course_id, 'paid', 'paymob');

  -- Student A: 1 valid EGP-processed payment with SAR display=119.00, 1 refunded payment, 1 free coupon
  insert into public.payment_attempts (
    student_id, course_id, enrollment_id, provider, status, amount_minor, currency,
    provider_transaction_id, provider_order_id, paid_at, metadata
  ) values
    (
      v_student_a, v_course_id, v_enroll_a, 'paymob', 'paid', 155000, 'EGP',
      'qa_tx_valid_' || v_student_a::text, 'qa_ord_1_' || v_student_a::text, now(),
      jsonb_build_object('display_amount_minor', 11900, 'display_currency', 'SAR')
    ),
    (
      v_student_a, v_course_id, v_enroll_a, 'paymob', 'paid', 155000, 'EGP',
      'qa_tx_refund_' || v_student_a::text, 'qa_ord_2_' || v_student_a::text, now(),
      jsonb_build_object(
        'display_amount_minor', 11900,
        'display_currency', 'SAR',
        'refund_type', 'refunded',
        'paymob_reversals', jsonb_build_object('refunded:rev1', jsonb_build_object('amount_minor', 155000))
      )
    ),
    (
      v_student_a, v_course_id, v_enroll_a, 'coupon', 'paid', 0, 'SAR',
      'coupon:qa_' || v_student_a::text, null, now(),
      jsonb_build_object('source', '100_percent_coupon')
    ),
    -- Student B: 1 legacy EGP-only payment (no SAR display metadata -> must NOT mix EGP into SAR!)
    (
      v_student_b, v_course_id, v_enroll_b, 'paymob', 'paid', 95000, 'EGP',
      'qa_tx_egp_only_' || v_student_b::text, 'qa_ord_egp_' || v_student_b::text, now(),
      '{}'::jsonb
    ),
    -- Review account: valid SAR payment -> MUST be excluded!
    (
      v_student_review, v_course_id, v_enroll_review, 'paymob', 'paid', 19900, 'SAR',
      'qa_tx_review_' || v_student_review::text, 'qa_ord_rev_' || v_student_review::text, now(),
      jsonb_build_object('display_amount_minor', 19900, 'display_currency', 'SAR')
    );

  -- Store subscriptions: active Apple for Student B, revoked Apple for Survey student (excluded!)
  insert into public.store_subscriptions (
    student_id, platform, product_id, original_transaction_id, latest_transaction_id,
    status, purchased_at, current_period_start, current_period_end, auto_renew
  ) values
    (
      v_student_b, 'apple', v_plan_product_id,
      'qa_orig_b_' || v_student_b::text, 'qa_latest_b_' || v_student_b::text,
      'active', now(), now(), now() + interval '30 days', true
    ),
    (
      v_student_survey, 'apple', v_plan_product_id,
      'qa_orig_srv_' || v_student_survey::text, 'qa_latest_srv_' || v_student_survey::text,
      'revoked', now(), now(), now() + interval '30 days', false
    );

  -- 6) RLS & permission isolation checks under authenticated student B role.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_student_b::text, true);

  select count(*) into v_count
  from public.student_attribution
  where student_id = v_student_a;
  if v_count <> 0 then
    raise exception 'RLS violation: student B read student A attribution';
  end if;

  begin
    update public.student_attribution set last_utm_source = 'hacked' where student_id = v_student_b;
    raise exception 'RLS violation: student B directly updated student_attribution';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.admin_ad_attribution_report(30);
    raise exception 'AuthZ violation: student B accessed owner report';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.admin_upsert_ad_campaign_spend('utm:snapchat|paid|launch_2026_12|mistakes_plan', 999);
    raise exception 'AuthZ violation: student B modified ad spend';
  exception when insufficient_privilege then
    null;
  end;

  -- 7) Owner report & spend upsert checks under authenticated owner role.
  perform set_config('request.jwt.claim.sub', v_owner_id::text, true);
  perform public.admin_upsert_ad_campaign_spend('utm:snapchat|paid|launch_2026_12|mistakes_plan', 250.5);
  v_report := public.admin_ad_attribution_report(30);

  select elem into v_row_mistakes
  from jsonb_array_elements(v_report->'rows') elem
  where elem->>'campaignKey' = 'utm:snapchat|paid|launch_2026_12|mistakes_plan';

  select elem into v_row_sim
  from jsonb_array_elements(v_report->'rows') elem
  where elem->>'campaignKey' = 'utm:snapchat|paid|launch_2026_12|exam_simulation';

  select elem into v_row_survey
  from jsonb_array_elements(v_report->'rows') elem
  where elem->>'campaignKey' = 'survey:snapchat';

  -- Mistakes plan: +1 reg (review excluded), +1 sub (refund & coupon excluded), +11900 SAR minor, spend=250.5
  if (v_row_mistakes->>'registrations')::bigint <> v_baseline_mistakes_reg + 1 then
    raise exception 'Expected mistakes_plan reg delta +1, got % vs baseline %', v_row_mistakes->>'registrations', v_baseline_mistakes_reg;
  end if;
  if (v_row_mistakes->>'subscribers')::bigint <> v_baseline_mistakes_sub + 1 then
    raise exception 'Expected mistakes_plan sub delta +1, got % vs baseline %', v_row_mistakes->>'subscribers', v_baseline_mistakes_sub;
  end if;
  if (v_row_mistakes->>'webRevenueSarMinor')::bigint <> v_baseline_mistakes_rev + 11900 then
    raise exception 'Expected mistakes_plan SAR minor delta +11900, got % vs baseline %', v_row_mistakes->>'webRevenueSarMinor', v_baseline_mistakes_rev;
  end if;
  if (v_row_mistakes->>'spendSar')::numeric <> 250.5 then
    raise exception 'Expected spendSar 250.5, got %', v_row_mistakes->>'spendSar';
  end if;

  -- Exam simulation: +1 reg, +1 distinct sub (web + apple same student = 1 sub!), +1 apple, +1 nonSarPayments, 0 SAR mixed!
  if (v_row_sim->>'registrations')::bigint <> v_baseline_sim_reg + 1 then
    raise exception 'Expected exam_simulation reg delta +1, got %', v_row_sim->>'registrations';
  end if;
  if (v_row_sim->>'subscribers')::bigint <> v_baseline_sim_sub + 1 then
    raise exception 'Expected exam_simulation distinct sub delta +1, got %', v_row_sim->>'subscribers';
  end if;
  if (v_row_sim->>'appleSubscriptions')::bigint <> v_baseline_sim_apple + 1 then
    raise exception 'Expected exam_simulation apple delta +1, got %', v_row_sim->>'appleSubscriptions';
  end if;
  if (v_row_sim->>'nonSarPayments')::bigint <> v_baseline_sim_nonsar + 1 then
    raise exception 'Expected exam_simulation nonSarPayments delta +1, got %', v_row_sim->>'nonSarPayments';
  end if;

  -- Survey snapchat: +1 reg, 0 revoked subs
  if (v_row_survey->>'registrations')::bigint <> v_baseline_survey_reg + 1 then
    raise exception 'Expected survey:snapchat reg delta +1, got %', v_row_survey->>'registrations';
  end if;
  if (v_row_survey->>'subscribers')::bigint <> 0 then
    raise exception 'Expected revoked store subscription to be excluded from survey:snapchat subscribers, got %', v_row_survey->>'subscribers';
  end if;

  raise notice 'ALL_AD_ATTRIBUTION_DB_CHECKS_PASSED';
end;
$$;

rollback;
