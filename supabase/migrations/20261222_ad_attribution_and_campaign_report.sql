-- Additive-only migration: Campaign Attribution, Optional Referral Survey,
-- Ad Campaign Spend tracking, and Owner-only Ads Attribution Report.
-- Preserves all existing tables, data, pricing, and payment logic untouched.

create table if not exists public.student_attribution (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  first_utm_source text,
  first_utm_medium text,
  first_utm_campaign text,
  first_utm_content text,
  first_seen_at timestamptz,
  last_utm_source text,
  last_utm_medium text,
  last_utm_campaign text,
  last_utm_content text,
  last_seen_at timestamptz,
  self_reported_source text
    constraint student_attribution_self_reported_check check (
      self_reported_source is null
      or self_reported_source in ('snapchat', 'tiktok', 'instagram', 'youtube', 'google', 'friend', 'other')
    ),
  self_reported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_attribution_utm_format_check check (
    (first_utm_source is null or first_utm_source ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    and (first_utm_medium is null or first_utm_medium ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    and (first_utm_campaign is null or first_utm_campaign ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    and (first_utm_content is null or first_utm_content ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    and (last_utm_source is null or last_utm_source ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    and (last_utm_medium is null or last_utm_medium ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    and (last_utm_campaign is null or last_utm_campaign ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    and (last_utm_content is null or last_utm_content ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
  )
);

create index if not exists student_attribution_last_utm_idx
  on public.student_attribution (last_utm_source, last_utm_campaign, last_utm_content);

create index if not exists student_attribution_self_reported_idx
  on public.student_attribution (self_reported_source)
  where self_reported_source is not null;

alter table public.student_attribution enable row level security;
revoke all on public.student_attribution from public, anon, authenticated;
grant select on public.student_attribution to authenticated;
grant select, insert, update, delete on public.student_attribution to service_role;

drop policy if exists student_attribution_select_own_or_owner on public.student_attribution;
create policy student_attribution_select_own_or_owner
  on public.student_attribution
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    or exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'admin'
        and p.is_active
        and p.staff_subject is null
    )
  );

comment on table public.student_attribution is
  'Immutable per-student first/last UTM campaign attribution and optional self-reported discovery source. Writes go exclusively through SECURITY DEFINER RPCs.';

create table if not exists public.ad_campaign_spend (
  campaign_key text primary key
    constraint ad_campaign_spend_key_check check (length(btrim(campaign_key)) between 1 and 200),
  spend_sar numeric(12, 2) not null
    constraint ad_campaign_spend_sar_check check (spend_sar >= 0 and spend_sar <= 100000000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.ad_campaign_spend enable row level security;
revoke all on public.ad_campaign_spend from public, anon, authenticated;
grant select on public.ad_campaign_spend to authenticated;
grant select, insert, update, delete on public.ad_campaign_spend to service_role;

drop policy if exists ad_campaign_spend_owner_select on public.ad_campaign_spend;
create policy ad_campaign_spend_owner_select
  on public.ad_campaign_spend
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'admin'
        and p.is_active
        and p.staff_subject is null
    )
  );

comment on table public.ad_campaign_spend is
  'Owner-managed ad spend in SAR per normalized campaign key for /admin/performance reporting.';

create or replace function private.sanitize_utm_value(p_value text)
returns text
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v text;
  v_digits text;
  v_compact text;
begin
  if p_value is null then
    return null;
  end if;

  v := lower(btrim(translate(p_value, '٠١٢٣٤٥٦٧٨٩', '0123456789')));
  if v = '' or length(v) > 64 then
    return null;
  end if;

  -- Reject values resembling email addresses
  if position('@' in v) > 0
     or position('%40' in v) > 0
     or position('mailto:' in v) > 0 then
    return null;
  end if;

  -- Reject values resembling phone numbers (7+ consecutive digits or predominantly digits)
  if v ~ '[0-9]{7,}' then
    return null;
  end if;

  v_digits := regexp_replace(v, '[^0-9]', '', 'g');
  if length(v_digits) >= 7 then
    if v_digits ~ '^(9665|05|5)[0-9]{7,}$' then
      return null;
    end if;
    v_compact := regexp_replace(v, '[\s\-_().+]', '', 'g');
    if length(v_compact) > 0 and (length(v_digits)::numeric / length(v_compact)::numeric) >= 0.6 then
      return null;
    end if;
  end if;

  if v !~ '^[a-z0-9][a-z0-9_-]{0,63}$' then
    return null;
  end if;

  return v;
end;
$function$;

revoke all on function private.sanitize_utm_value(text) from public, anon, authenticated;

create or replace function public.record_student_attribution(
  p_first_source text default null,
  p_first_medium text default null,
  p_first_campaign text default null,
  p_first_content text default null,
  p_first_seen_at timestamptz default null,
  p_last_source text default null,
  p_last_medium text default null,
  p_last_campaign text default null,
  p_last_content text default null,
  p_last_seen_at timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_profile_created_at timestamptz;
  v_now timestamptz := now();
  v_first_source text := private.sanitize_utm_value(p_first_source);
  v_first_medium text := private.sanitize_utm_value(p_first_medium);
  v_first_campaign text := private.sanitize_utm_value(p_first_campaign);
  v_first_content text := private.sanitize_utm_value(p_first_content);
  v_last_source text := private.sanitize_utm_value(p_last_source);
  v_last_medium text := private.sanitize_utm_value(p_last_medium);
  v_last_campaign text := private.sanitize_utm_value(p_last_campaign);
  v_last_content text := private.sanitize_utm_value(p_last_content);
  v_has_first boolean;
  v_has_last boolean;
  v_first_seen timestamptz;
  v_last_seen timestamptz;
  v_min_seen timestamptz;
  v_max_seen timestamptz := v_now + interval '5 minutes';
  v_saved boolean := false;
begin
  if v_uid is null then
    return false;
  end if;

  select p.created_at into v_profile_created_at
  from public.profiles p
  where p.id = v_uid
    and p.role = 'student'
    and p.is_active = true;

  if not found then
    return false;
  end if;

  -- Strictly restrict attribution capture to newly registered accounts (within 24 hours).
  if v_profile_created_at < v_now - interval '24 hours' then
    return false;
  end if;

  v_has_first := (v_first_source is not null or v_first_medium is not null or v_first_campaign is not null or v_first_content is not null);
  v_has_last := (v_last_source is not null or v_last_medium is not null or v_last_campaign is not null or v_last_content is not null);

  if not v_has_first and not v_has_last then
    return false;
  end if;

  if not v_has_first then
    v_first_source := v_last_source;
    v_first_medium := v_last_medium;
    v_first_campaign := v_last_campaign;
    v_first_content := v_last_content;
  end if;

  if not v_has_last then
    v_last_source := v_first_source;
    v_last_medium := v_first_medium;
    v_last_campaign := v_first_campaign;
    v_last_content := v_first_content;
  end if;

  v_min_seen := v_profile_created_at - interval '31 days';
  v_first_seen := coalesce(p_first_seen_at, v_now);
  if v_first_seen < v_min_seen or v_first_seen > v_max_seen then
    v_first_seen := v_now;
  end if;

  v_last_seen := coalesce(p_last_seen_at, v_now);
  if v_last_seen < v_min_seen or v_last_seen > v_max_seen then
    v_last_seen := v_now;
  end if;

  insert into public.student_attribution (
    student_id,
    first_utm_source, first_utm_medium, first_utm_campaign, first_utm_content, first_seen_at,
    last_utm_source, last_utm_medium, last_utm_campaign, last_utm_content, last_seen_at,
    created_at, updated_at
  ) values (
    v_uid,
    v_first_source, v_first_medium, v_first_campaign, v_first_content, v_first_seen,
    v_last_source, v_last_medium, v_last_campaign, v_last_content, v_last_seen,
    v_now, v_now
  )
  on conflict (student_id) do update
  set first_utm_source = excluded.first_utm_source,
      first_utm_medium = excluded.first_utm_medium,
      first_utm_campaign = excluded.first_utm_campaign,
      first_utm_content = excluded.first_utm_content,
      first_seen_at = excluded.first_seen_at,
      last_utm_source = excluded.last_utm_source,
      last_utm_medium = excluded.last_utm_medium,
      last_utm_campaign = excluded.last_utm_campaign,
      last_utm_content = excluded.last_utm_content,
      last_seen_at = excluded.last_seen_at,
      updated_at = v_now
  where public.student_attribution.first_utm_source is null
    and public.student_attribution.first_utm_medium is null
    and public.student_attribution.first_utm_campaign is null
    and public.student_attribution.first_utm_content is null
    and public.student_attribution.last_utm_source is null
    and public.student_attribution.last_utm_medium is null
    and public.student_attribution.last_utm_campaign is null
    and public.student_attribution.last_utm_content is null;

  v_saved := found;
  return v_saved;
end;
$function$;

revoke all on function public.record_student_attribution(
  text, text, text, text, timestamptz, text, text, text, text, timestamptz
) from public, anon;
grant execute on function public.record_student_attribution(
  text, text, text, text, timestamptz, text, text, text, text, timestamptz
) to authenticated;

create or replace function public.record_student_self_reported_source(p_source text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_profile_created_at timestamptz;
  v_source text := lower(btrim(coalesce(p_source, '')));
  v_now timestamptz := now();
begin
  if v_uid is null then
    return false;
  end if;

  if v_source not in ('snapchat', 'tiktok', 'instagram', 'youtube', 'google', 'friend', 'other') then
    return false;
  end if;

  select p.created_at into v_profile_created_at
  from public.profiles p
  where p.id = v_uid
    and p.role = 'student'
    and p.is_active = true;

  if not found then
    return false;
  end if;

  if v_profile_created_at < v_now - interval '24 hours' then
    return false;
  end if;

  insert into public.student_attribution (
    student_id,
    self_reported_source,
    self_reported_at,
    created_at,
    updated_at
  ) values (
    v_uid,
    v_source,
    v_now,
    v_now,
    v_now
  )
  on conflict (student_id) do update
  set self_reported_source = excluded.self_reported_source,
      self_reported_at = excluded.self_reported_at,
      updated_at = v_now
  where public.student_attribution.self_reported_source is null;

  return found;
end;
$function$;

revoke all on function public.record_student_self_reported_source(text) from public, anon;
grant execute on function public.record_student_self_reported_source(text) to authenticated;

create or replace function public.admin_upsert_ad_campaign_spend(
  p_campaign_key text,
  p_spend_sar numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_key text := btrim(coalesce(p_campaign_key, ''));
  v_amount numeric(12, 2);
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = v_uid
      and p.role = 'admin'
      and p.is_active
      and p.staff_subject is null
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if v_key = '' or length(v_key) > 200 then
    raise exception 'Invalid campaign key' using errcode = '22023';
  end if;

  if p_spend_sar is null then
    delete from public.ad_campaign_spend where campaign_key = v_key;
    return jsonb_build_object('campaignKey', v_key, 'spendSar', null);
  end if;

  if p_spend_sar < 0 or p_spend_sar > 100000000 then
    raise exception 'Invalid spend amount' using errcode = '22023';
  end if;

  v_amount := round(p_spend_sar, 2);

  insert into public.ad_campaign_spend (campaign_key, spend_sar, updated_at, updated_by)
  values (v_key, v_amount, now(), v_uid)
  on conflict (campaign_key) do update
  set spend_sar = excluded.spend_sar,
      updated_at = now(),
      updated_by = v_uid;

  return jsonb_build_object('campaignKey', v_key, 'spendSar', v_amount);
end;
$function$;

revoke all on function public.admin_upsert_ad_campaign_spend(text, numeric) from public, anon;
grant execute on function public.admin_upsert_ad_campaign_spend(text, numeric) to authenticated;

create or replace function public.admin_ad_attribution_report(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Riyadh')::date;
  first_day date;
  since_at timestamptz;
  until_at timestamptz;
  v_rows jsonb;
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = v_uid
      and p.role = 'admin'
      and p.is_active
      and p.staff_subject is null
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if p_days is null or p_days not in (7, 30, 90) then
    raise exception 'Invalid reporting period' using errcode = '22023';
  end if;

  first_day := today - (p_days - 1);
  since_at := first_day::timestamp at time zone 'Asia/Riyadh';
  until_at := (today + 1)::timestamp at time zone 'Asia/Riyadh';

  with
  excluded_students as (
    select p.id
    from public.profiles p
    where lower(coalesce(p.email, '')) in (
        'egy.kareem1@gmail.com',
        'qudrat.maghrabi.pro+appreview@gmail.com'
      )
      or lower(coalesce(p.email, '')) like '%+appreview@%'
      or lower(coalesce(p.email, '')) like '%+test%@%'
      or lower(coalesce(p.email, '')) like '%@example.com'
      or lower(coalesce(p.email, '')) like '%@test.local'
    union
    select e.student_id
    from public.enrollments e
    where e.payment_reference = 'APPLE_REVIEW_DEMO_2026'
  ),
  eligible_students as (
    select
      p.id as student_id,
      p.created_at,
      case
        when sa.last_utm_source is not null or sa.last_utm_medium is not null
          or sa.last_utm_campaign is not null or sa.last_utm_content is not null
          then 'utm:' || coalesce(sa.last_utm_source, '') || '|' || coalesce(sa.last_utm_medium, '')
            || '|' || coalesce(sa.last_utm_campaign, '') || '|' || coalesce(sa.last_utm_content, '')
        when sa.first_utm_source is not null or sa.first_utm_medium is not null
          or sa.first_utm_campaign is not null or sa.first_utm_content is not null
          then 'utm:' || coalesce(sa.first_utm_source, '') || '|' || coalesce(sa.first_utm_medium, '')
            || '|' || coalesce(sa.first_utm_campaign, '') || '|' || coalesce(sa.first_utm_content, '')
        when sa.self_reported_source is not null
          then 'survey:' || sa.self_reported_source
        else 'unknown'
      end as campaign_key,
      case
        when sa.last_utm_source is not null or sa.last_utm_medium is not null
          or sa.last_utm_campaign is not null or sa.last_utm_content is not null
          then 'utm'
        when sa.first_utm_source is not null or sa.first_utm_medium is not null
          or sa.first_utm_campaign is not null or sa.first_utm_content is not null
          then 'utm'
        when sa.self_reported_source is not null
          then 'survey'
        else 'unknown'
      end as attribution_kind,
      case
        when sa.last_utm_source is not null or sa.last_utm_medium is not null
          or sa.last_utm_campaign is not null or sa.last_utm_content is not null
          then sa.last_utm_source
        when sa.first_utm_source is not null or sa.first_utm_medium is not null
          or sa.first_utm_campaign is not null or sa.first_utm_content is not null
          then sa.first_utm_source
        else null
      end as utm_source,
      case
        when sa.last_utm_source is not null or sa.last_utm_medium is not null
          or sa.last_utm_campaign is not null or sa.last_utm_content is not null
          then sa.last_utm_medium
        when sa.first_utm_source is not null or sa.first_utm_medium is not null
          or sa.first_utm_campaign is not null or sa.first_utm_content is not null
          then sa.first_utm_medium
        else null
      end as utm_medium,
      case
        when sa.last_utm_source is not null or sa.last_utm_medium is not null
          or sa.last_utm_campaign is not null or sa.last_utm_content is not null
          then sa.last_utm_campaign
        when sa.first_utm_source is not null or sa.first_utm_medium is not null
          or sa.first_utm_campaign is not null or sa.first_utm_content is not null
          then sa.first_utm_campaign
        else null
      end as utm_campaign,
      case
        when sa.last_utm_source is not null or sa.last_utm_medium is not null
          or sa.last_utm_campaign is not null or sa.last_utm_content is not null
          then sa.last_utm_content
        when sa.first_utm_source is not null or sa.first_utm_medium is not null
          or sa.first_utm_campaign is not null or sa.first_utm_content is not null
          then sa.first_utm_content
        else null
      end as utm_content,
      case
        when sa.last_utm_source is null and sa.last_utm_medium is null
          and sa.last_utm_campaign is null and sa.last_utm_content is null
          and sa.first_utm_source is null and sa.first_utm_medium is null
          and sa.first_utm_campaign is null and sa.first_utm_content is null
          then sa.self_reported_source
        else null
      end as self_reported_source
    from public.profiles p
    left join public.student_attribution sa on sa.student_id = p.id
    where p.role = 'student'
      and not exists (select 1 from excluded_students ex where ex.id = p.id)
  ),
  predefined_campaigns as (
    select * from (
      values
        ('utm:snapchat|paid|launch_2026_12|mistakes_plan', 'utm', 'snapchat', 'paid', 'launch_2026_12', 'mistakes_plan', null::text),
        ('utm:snapchat|paid|launch_2026_12|exam_simulation', 'utm', 'snapchat', 'paid', 'launch_2026_12', 'exam_simulation', null::text),
        ('utm:tiktok|organic|launch_2026_12|bio', 'utm', 'tiktok', 'organic', 'launch_2026_12', 'bio', null::text)
    ) as t(campaign_key, attribution_kind, utm_source, utm_medium, utm_campaign, utm_content, self_reported_source)
  ),
  period_registrations as (
    select
      es.campaign_key,
      es.attribution_kind,
      es.utm_source,
      es.utm_medium,
      es.utm_campaign,
      es.utm_content,
      es.self_reported_source,
      count(*)::bigint as registrations
    from eligible_students es
    where es.created_at >= since_at and es.created_at < until_at
    group by 1, 2, 3, 4, 5, 6, 7
  ),
  dedup_web_payments as (
    select distinct on (pa.provider, pa.provider_transaction_id)
      pa.id,
      pa.student_id,
      es.campaign_key,
      es.attribution_kind,
      es.utm_source,
      es.utm_medium,
      es.utm_campaign,
      es.utm_content,
      es.self_reported_source,
      case
        when prs.attempt_id is not null and upper(prs.display_currency) = 'SAR'
          then prs.gross_display_minor
        when upper(coalesce(pa.metadata->>'display_currency', '')) = 'SAR'
          and coalesce(pa.metadata->>'display_amount_minor', '') ~ '^[0-9]+$'
          then (pa.metadata->>'display_amount_minor')::bigint
        when upper(pa.currency) = 'SAR'
          then pa.amount_minor
        else null
      end as sar_minor
    from public.payment_attempts pa
    join eligible_students es on es.student_id = pa.student_id
    left join public.payment_revenue_splits prs on prs.attempt_id = pa.id
    where pa.provider = 'paymob'
      and pa.status = 'paid'
      and pa.amount_minor > 0
      and nullif(btrim(pa.provider_transaction_id), '') is not null
      and pa.paid_at >= since_at and pa.paid_at < until_at
      and nullif(lower(coalesce(pa.metadata->>'refund_type', '')), '') is null
      and (
        pa.metadata->'paymob_reversals' is null
        or jsonb_typeof(pa.metadata->'paymob_reversals') <> 'object'
        or pa.metadata->'paymob_reversals' = '{}'::jsonb
      )
    order by pa.provider, pa.provider_transaction_id, pa.paid_at asc, pa.id asc
  ),
  valid_store_subs as (
    select distinct on (ss.platform, ss.original_transaction_id)
      ss.id,
      ss.student_id,
      ss.platform,
      es.campaign_key,
      es.attribution_kind,
      es.utm_source,
      es.utm_medium,
      es.utm_campaign,
      es.utm_content,
      es.self_reported_source
    from public.store_subscriptions ss
    join eligible_students es on es.student_id = ss.student_id
    where ss.status not in ('revoked', 'pending')
      and ss.purchased_at >= since_at and ss.purchased_at < until_at
    order by ss.platform, ss.original_transaction_id, ss.purchased_at asc, ss.id asc
  ),
  paying_students as (
    select campaign_key, student_id from dedup_web_payments
    union
    select campaign_key, student_id from valid_store_subs
  ),
  subscribers_by_campaign as (
    select campaign_key, count(distinct student_id)::bigint as subscribers
    from paying_students
    group by campaign_key
  ),
  web_revenue_by_campaign as (
    select
      campaign_key,
      coalesce(sum(sar_minor), 0)::bigint as web_revenue_sar_minor,
      count(*) filter (where sar_minor is null)::bigint as non_sar_payments
    from dedup_web_payments
    group by campaign_key
  ),
  store_by_campaign as (
    select
      campaign_key,
      count(*) filter (where platform = 'apple')::bigint as apple_subscriptions,
      count(*) filter (where platform = 'google')::bigint as google_subscriptions
    from valid_store_subs
    group by campaign_key
  ),
  all_keys as (
    select campaign_key, attribution_kind, utm_source, utm_medium, utm_campaign, utm_content, self_reported_source
    from predefined_campaigns
    union
    select campaign_key, attribution_kind, utm_source, utm_medium, utm_campaign, utm_content, self_reported_source
    from period_registrations
    union
    select campaign_key, attribution_kind, utm_source, utm_medium, utm_campaign, utm_content, self_reported_source
    from dedup_web_payments
    union
    select campaign_key, attribution_kind, utm_source, utm_medium, utm_campaign, utm_content, self_reported_source
    from valid_store_subs
  ),
  dedup_keys as (
    select distinct on (campaign_key)
      campaign_key, attribution_kind, utm_source, utm_medium, utm_campaign, utm_content, self_reported_source
    from all_keys
    order by campaign_key
  ),
  assembled as (
    select
      k.campaign_key as "campaignKey",
      k.attribution_kind as "attributionKind",
      k.utm_source as "utmSource",
      k.utm_medium as "utmMedium",
      k.utm_campaign as "utmCampaign",
      k.utm_content as "utmContent",
      k.self_reported_source as "selfReportedSource",
      coalesce(r.registrations, 0)::bigint as registrations,
      coalesce(sub.subscribers, 0)::bigint as subscribers,
      coalesce(wr.web_revenue_sar_minor, 0)::bigint as "webRevenueSarMinor",
      coalesce(wr.non_sar_payments, 0)::bigint as "nonSarPayments",
      coalesce(st.apple_subscriptions, 0)::bigint as "appleSubscriptions",
      coalesce(st.google_subscriptions, 0)::bigint as "googleSubscriptions",
      sp.spend_sar as "spendSar",
      case
        when k.campaign_key in (
          'utm:snapchat|paid|launch_2026_12|mistakes_plan',
          'utm:snapchat|paid|launch_2026_12|exam_simulation',
          'utm:tiktok|organic|launch_2026_12|bio'
        ) then 0
        when k.attribution_kind = 'utm' then 1
        when k.attribution_kind = 'survey' then 2
        else 3
      end as sort_bucket
    from dedup_keys k
    left join period_registrations r on r.campaign_key = k.campaign_key
    left join subscribers_by_campaign sub on sub.campaign_key = k.campaign_key
    left join web_revenue_by_campaign wr on wr.campaign_key = k.campaign_key
    left join store_by_campaign st on st.campaign_key = k.campaign_key
    left join public.ad_campaign_spend sp on sp.campaign_key = k.campaign_key
  )
  select coalesce(
    jsonb_agg(
      to_jsonb(a) - 'sort_bucket'
      order by a.sort_bucket asc, a.subscribers desc, a.registrations desc, a."campaignKey" asc
    ),
    '[]'::jsonb
  )
  into v_rows
  from assembled a;

  return jsonb_build_object(
    'period', jsonb_build_object('start', first_day, 'end', today, 'days', p_days),
    'rows', v_rows
  );
end;
$function$;

revoke all on function public.admin_ad_attribution_report(integer) from public, anon;
grant execute on function public.admin_ad_attribution_report(integer) to authenticated;
