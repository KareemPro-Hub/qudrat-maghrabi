-- Automated Student Recovery Reminders ("استكمال الرحلة والتذكير باستكمال الدفع")
-- Covers two journeys:
--   1. abandoned_checkout: student visited /checkout or started Paymob payment and left without subscribing (after 1 hour)
--   2. signup_no_purchase: newly registered student has not subscribed after 24 hours
-- Dispatches via Email (Resend) + Mobile Push (APNs/FCM) + In-App Notification,
-- strictly only for activity after feature launch (zero historical spam) and auto-cancelled on subscription.

begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Helper: checks whether a student already holds active access for the reminder's target plan/course.
create or replace function private.has_recovery_target_access(
  p_student_id uuid,
  p_plan_code text,
  p_course_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when lower(coalesce(p_plan_code, '')) in ('combo_6m', 'combo_semiannual') then
      public.has_active_course_access(p_student_id, '2f752859-5987-40f8-8e1d-6ae6763dae7c'::uuid)
      and public.has_active_course_access(p_student_id, '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid)
    when p_course_id is not null then
      public.has_active_course_access(p_student_id, p_course_id)
    else
      exists (
        select 1 from public.enrollments e
        where e.student_id = p_student_id
          and e.payment_status = 'paid'
          and (e.expires_at is null or e.expires_at > now())
      )
  end;
$function$;

revoke all on function private.has_recovery_target_access(uuid, text, uuid) from public, anon, authenticated;
grant execute on function private.has_recovery_target_access(uuid, text, uuid) to service_role;

-- 1) Lightweight tracker for logged-in student visits to /checkout (even before clicking Paymob).
create table if not exists private.student_checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  plan_code text,
  plan_name text,
  price_sar numeric(10,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table private.student_checkout_sessions enable row level security;
revoke all on private.student_checkout_sessions from public, anon, authenticated;
grant select, insert, update, delete on private.student_checkout_sessions to service_role;

create index if not exists student_checkout_sessions_student_idx
  on private.student_checkout_sessions(student_id, updated_at desc);

-- RPC called silently from Checkout.tsx when a logged-in student loads a checkout plan/course.
create or replace function public.record_checkout_visit(
  p_plan_code text default null,
  p_course_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_plan_code text := nullif(lower(btrim(coalesce(p_plan_code, ''))), '');
  v_course_id uuid := p_course_id;
  v_plan_name text;
  v_price_sar numeric(10,2);
  v_existing_id uuid;
begin
  if v_uid is null then
    return;
  end if;

  -- Only track active student accounts.
  if not exists (
    select 1 from public.profiles p
    where p.id = v_uid and p.role = 'student' and coalesce(p.is_active, true)
  ) then
    return;
  end if;

  if v_plan_code is not null then
    select ssp.bundle_course_id, ssp.name_ar, round((ssp.web_price_minor::numeric / 100.0), 2)
    into v_course_id, v_plan_name, v_price_sar
    from public.store_subscription_plans ssp
    where lower(ssp.plan_code) = v_plan_code
    order by ssp.created_at desc
    limit 1;
  end if;

  if v_course_id is null and p_course_id is not null then
    v_course_id := p_course_id;
  end if;

  if v_plan_name is null and v_course_id is not null then
    select c.title, c.price
    into v_plan_name, v_price_sar
    from public.courses c
    where c.id = v_course_id;
  end if;

  -- Already has active access to this plan/course -> no need to track abandonment.
  if (v_course_id is not null or v_plan_code is not null)
     and private.has_recovery_target_access(v_uid, v_plan_code, v_course_id) then
    return;
  end if;

  -- Deduplicate repeated refreshes within the same 2-hour checkout session.
  select s.id into v_existing_id
  from private.student_checkout_sessions s
  where s.student_id = v_uid
    and s.created_at >= now() - interval '2 hours'
  order by s.created_at desc
  limit 1;

  if v_existing_id is not null then
    update private.student_checkout_sessions
    set course_id = coalesce(v_course_id, course_id),
        plan_code = coalesce(v_plan_code, plan_code),
        plan_name = coalesce(v_plan_name, plan_name),
        price_sar = coalesce(v_price_sar, price_sar),
        updated_at = now()
    where id = v_existing_id;
  else
    insert into private.student_checkout_sessions(student_id, course_id, plan_code, plan_name, price_sar)
    values (v_uid, v_course_id, v_plan_code, v_plan_name, v_price_sar);
  end if;
exception when others then
  -- Never block or interfere with checkout UX.
  null;
end;
$function$;

revoke all on function public.record_checkout_visit(text, uuid) from public, anon, authenticated;
grant execute on function public.record_checkout_visit(text, uuid) to authenticated;

-- 2) Feature configuration singleton holding launch cutoff so historical accounts are never spammed.
create table if not exists private.student_recovery_config (
  id integer primary key check (id = 1),
  enabled boolean not null default true,
  launched_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table private.student_recovery_config enable row level security;
revoke all on private.student_recovery_config from public, anon, authenticated;
grant select, insert, update on private.student_recovery_config to service_role;

insert into private.student_recovery_config(id, enabled, launched_at)
values (1, true, now())
on conflict (id) do nothing;

-- 3) Outbox table for student recovery reminders (mirrors owner_payment_email_outbox security pattern).
create table if not exists public.student_recovery_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  dispatch_token uuid not null default gen_random_uuid(),
  reminder_kind text not null check (reminder_kind in ('abandoned_checkout', 'signup_no_purchase')),
  student_id uuid not null references public.profiles(id) on delete cascade,
  student_name text not null default '',
  student_email text not null default '',
  course_id uuid references public.courses(id) on delete set null,
  plan_code text,
  plan_name text not null default '',
  price_sar numeric(10,2),
  subject text not null default 'quantitative' check (subject in ('quantitative', 'verbal')),
  resume_url text not null default 'https://www.qudratmaghrabi.com/#qm-prices',
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'cancelled', 'failed')),
  attempts integer not null default 0,
  first_attempt_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_dispatched_at timestamptz,
  email_sent boolean not null default false,
  provider_email_id text,
  push_sent_count integer not null default 0,
  in_app_sent boolean not null default false,
  sent_at timestamptz,
  last_error text,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.student_recovery_outbox enable row level security;
revoke all on public.student_recovery_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.student_recovery_outbox to service_role;

create index if not exists student_recovery_outbox_due_idx
  on public.student_recovery_outbox(next_attempt_at)
  where status in ('pending', 'processing');

create index if not exists student_recovery_outbox_student_idx
  on public.student_recovery_outbox(student_id, reminder_kind, created_at desc);

-- 4) Atomic claim / fail helpers callable only by service_role.
create or replace function public.claim_student_recovery_reminder(p_id uuid, p_token uuid)
returns setof public.student_recovery_outbox
language sql
security invoker
set search_path = ''
as $function$
  update public.student_recovery_outbox
  set status = 'processing',
      attempts = attempts + 1,
      first_attempt_at = coalesce(first_attempt_at, now()),
      locked_until = now() + interval '2 minutes'
  where id = p_id
    and dispatch_token = p_token
    and attempts < 5
    and (first_attempt_at is null or first_attempt_at > now() - interval '23 hours')
    and (
      (status = 'pending' and next_attempt_at <= now())
      or (status = 'processing' and locked_until < now())
    )
  returning *;
$function$;

revoke all on function public.claim_student_recovery_reminder(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_student_recovery_reminder(uuid, uuid) to service_role;

create or replace function public.fail_student_recovery_reminder(p_id uuid, p_reason text)
returns void
language sql
security invoker
set search_path = ''
as $function$
  update public.student_recovery_outbox
  set status = case when attempts >= 5 or first_attempt_at <= now() - interval '23 hours' then 'failed' else 'pending' end,
      next_attempt_at = now() + make_interval(secs => least(3600, 120 * power(2, greatest(0, attempts - 1)))::integer),
      locked_until = null,
      last_error = left(coalesce(p_reason, 'UNKNOWN'), 160)
  where id = p_id
    and status = 'processing';
$function$;

revoke all on function public.fail_student_recovery_reminder(uuid, text) from public, anon, authenticated;
grant execute on function public.fail_student_recovery_reminder(uuid, text) to service_role;

-- Live pre-send check callable only by service_role so subscribed students are never messaged.
create or replace function public.check_student_recovery_already_subscribed(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select case
      when o.is_test then false
      when o.reminder_kind = 'abandoned_checkout' then
        private.has_recovery_target_access(o.student_id, o.plan_code, o.course_id)
      else exists (
        select 1 from public.enrollments e
        where e.student_id = o.student_id
          and e.payment_status = 'paid'
          and (e.expires_at is null or e.expires_at > now())
      )
    end
    from public.student_recovery_outbox o
    where o.id = p_id
  ), false);
$function$;

revoke all on function public.check_student_recovery_already_subscribed(uuid) from public, anon, authenticated;
grant execute on function public.check_student_recovery_already_subscribed(uuid) to service_role;

-- 5) Enqueue eligible reminders (abandoned_checkout after 1h + signup_no_purchase after 24h).
create or replace function private.enqueue_student_recovery_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cfg record;
  v_inserted integer := 0;
  v_count integer := 0;
begin
  select enabled, launched_at into v_cfg
  from private.student_recovery_config
  where id = 1;

  if not found or not v_cfg.enabled then
    return 0;
  end if;

  -- Cancel any still-pending reminders for students who have since subscribed.
  update public.student_recovery_outbox o
  set status = 'cancelled', locked_until = null
  where o.status = 'pending'
    and o.is_test = false
    and (
      (o.reminder_kind = 'abandoned_checkout' and private.has_recovery_target_access(o.student_id, o.plan_code, o.course_id))
      or (o.reminder_kind = 'signup_no_purchase' and exists (
        select 1 from public.enrollments e
        where e.student_id = o.student_id
          and e.payment_status = 'paid'
          and (e.expires_at is null or e.expires_at > now())
      ))
    );

  -- A) Abandoned Checkout: payment_attempts (pending/failed) OR checkout page visits >= 1h old and <= 48h old.
  with raw_abandoned as (
    select
      pa.student_id,
      pa.course_id,
      ssp.plan_code,
      coalesce(nullif(btrim(ssp.name_ar), ''), nullif(btrim(c.title), ''), 'اشتراك قدرات المغربي') as plan_name,
      coalesce(
        case when ssp.web_price_minor is not null and ssp.web_price_minor > 0 then round((ssp.web_price_minor::numeric / 100.0), 2) end,
        c.price
      ) as price_sar,
      case when lower(coalesce(ssp.plan_code, '')) like '%verbal%' or c.subject = 'verbal' then 'verbal' else 'quantitative' end as subject,
      pa.created_at as activity_at
    from public.payment_attempts pa
    left join public.store_subscription_plans ssp on ssp.product_id = pa.subscription_product_id
    left join public.courses c on c.id = pa.course_id
    where pa.status in ('pending', 'failed')
      and pa.created_at >= v_cfg.launched_at
      and pa.created_at <= now() - interval '1 hour'
      and pa.created_at >= now() - interval '48 hours'

    union all

    select
      cs.student_id,
      cs.course_id,
      cs.plan_code,
      coalesce(nullif(btrim(cs.plan_name), ''), nullif(btrim(c.title), ''), 'اشتراك قدرات المغربي') as plan_name,
      coalesce(cs.price_sar, c.price) as price_sar,
      case when lower(coalesce(cs.plan_code, '')) like '%verbal%' or c.subject = 'verbal' then 'verbal' else 'quantitative' end as subject,
      cs.updated_at as activity_at
    from private.student_checkout_sessions cs
    left join public.courses c on c.id = cs.course_id
    where cs.updated_at >= v_cfg.launched_at
      and cs.updated_at <= now() - interval '1 hour'
      and cs.updated_at >= now() - interval '48 hours'
  ),
  latest_per_student as (
    select distinct on (ra.student_id)
      ra.*
    from raw_abandoned ra
    order by ra.student_id, ra.activity_at desc
  ),
  eligible_abandoned as (
    select
      l.*,
      p.full_name,
      p.email,
      case
        when l.plan_code in ('quant_6m', 'verbal_6m', 'combo_6m') then 'https://www.qudratmaghrabi.com/checkout?plan=' || l.plan_code
        when l.course_id is not null then 'https://www.qudratmaghrabi.com/checkout/' || l.course_id::text
        else 'https://www.qudratmaghrabi.com/#qm-prices'
      end as resume_url
    from latest_per_student l
    join public.profiles p on p.id = l.student_id
    where p.role = 'student'
      and coalesce(p.is_active, true)
      -- Must not already have active access to that course/plan.
      and not private.has_recovery_target_access(l.student_id, l.plan_code, l.course_id)
      -- Must not have completed a newer paid attempt for the same course.
      and not exists (
        select 1 from public.payment_attempts paid_pa
        where paid_pa.student_id = l.student_id
          and paid_pa.status = 'paid'
          and paid_pa.created_at >= l.activity_at
      )
      -- Cooldown: max 1 abandoned checkout reminder per student per 72 hours.
      and not exists (
        select 1 from public.student_recovery_outbox existing
        where existing.student_id = l.student_id
          and existing.reminder_kind = 'abandoned_checkout'
          and existing.is_test = false
          and existing.status in ('pending', 'processing', 'sent')
          and existing.created_at >= now() - interval '72 hours'
      )
  )
  insert into public.student_recovery_outbox(
    event_key, reminder_kind, student_id, student_name, student_email,
    course_id, plan_code, plan_name, price_sar, subject, resume_url
  )
  select
    'abandoned_checkout:' || ea.student_id::text || ':' || to_char(ea.activity_at at time zone 'UTC', 'YYYYMMDDHH24'),
    'abandoned_checkout',
    ea.student_id,
    coalesce(ea.full_name, ''),
    coalesce(ea.email, ''),
    ea.course_id,
    ea.plan_code,
    ea.plan_name,
    ea.price_sar,
    ea.subject,
    ea.resume_url
  from eligible_abandoned ea
  on conflict (event_key) do nothing;

  get diagnostics v_count = row_count;
  v_inserted := v_inserted + v_count;

  -- B) Registered Student Without Subscription: created >= 24h ago and <= 7d ago, after feature launch.
  with eligible_signups as (
    select
      p.id as student_id,
      coalesce(p.full_name, '') as full_name,
      coalesce(p.email, '') as email,
      case when p.active_portal = 'verbal' then 'verbal' else 'quantitative' end as subject
    from public.profiles p
    where p.role = 'student'
      and coalesce(p.is_active, true)
      and p.created_at >= v_cfg.launched_at
      and p.created_at <= now() - interval '24 hours'
      and p.created_at >= now() - interval '7 days'
      -- Must have NO active paid enrollment at all.
      and not exists (
        select 1 from public.enrollments e
        where e.student_id = p.id
          and e.payment_status = 'paid'
          and (e.expires_at is null or e.expires_at > now())
      )
      -- Must not already have a signup reminder or a recent abandoned checkout reminder.
      and not exists (
        select 1 from public.student_recovery_outbox existing
        where existing.student_id = p.id
          and existing.is_test = false
          and existing.status in ('pending', 'processing', 'sent')
          and (
            existing.reminder_kind = 'signup_no_purchase'
            or (existing.reminder_kind = 'abandoned_checkout' and existing.created_at >= now() - interval '72 hours')
          )
      )
  )
  insert into public.student_recovery_outbox(
    event_key, reminder_kind, student_id, student_name, student_email,
    plan_name, subject, resume_url
  )
  select
    'signup_no_purchase:' || es.student_id::text,
    'signup_no_purchase',
    es.student_id,
    es.full_name,
    es.email,
    'قدرات المغربي',
    es.subject,
    'https://www.qudratmaghrabi.com/#qm-prices'
  from eligible_signups es
  on conflict (event_key) do nothing;

  get diagnostics v_count = row_count;
  v_inserted := v_inserted + v_count;

  return v_inserted;
end;
$function$;

revoke all on function private.enqueue_student_recovery_reminders() from public, anon, authenticated;
grant execute on function private.enqueue_student_recovery_reminders() to service_role;

-- 6) Dispatch due reminders via pg_net -> Vercel /api/process-recovery-reminder.
create or replace function private.dispatch_student_recovery_reminders(p_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  item record;
  dispatched integer := 0;
begin
  -- First enqueue any newly eligible reminders unless targeting a single row.
  if p_id is null then
    perform private.enqueue_student_recovery_reminders();
  end if;

  -- Expire stuck retries older than 23 hours.
  update public.student_recovery_outbox
  set status = 'failed',
      last_error = 'RETRY_WINDOW_EXPIRED',
      locked_until = null
  where status in ('pending', 'processing')
    and (
      first_attempt_at <= now() - interval '23 hours'
      or (attempts >= 5 and coalesce(locked_until, now()) <= now())
    );

  for item in
    select id, dispatch_token
    from public.student_recovery_outbox
    where (p_id is null or id = p_id)
      and attempts < 5
      and (first_attempt_at is null or first_attempt_at > now() - interval '23 hours')
      and (
        (status = 'pending' and next_attempt_at <= now())
        or (status = 'processing' and locked_until < now())
      )
      and (last_dispatched_at is null or last_dispatched_at < now() - interval '2 minutes')
    order by created_at
    limit 20
    for update skip locked
  loop
    begin
      perform net.http_post(
        url := 'https://www.qudratmaghrabi.com/api/process-recovery-reminder',
        headers := jsonb_build_object('Content-Type', 'application/json'),
        body := jsonb_build_object('reminder_id', item.id, 'token', item.dispatch_token),
        timeout_milliseconds := 25000
      );
      update public.student_recovery_outbox
      set last_dispatched_at = now()
      where id = item.id;
      dispatched := dispatched + 1;
    exception when others then
      raise warning 'Student recovery reminder dispatch deferred [%]', SQLSTATE;
    end;
  end loop;

  return dispatched;
end;
$function$;

revoke all on function private.dispatch_student_recovery_reminders(uuid) from public, anon, authenticated;
grant execute on function private.dispatch_student_recovery_reminders(uuid) to service_role;

-- Schedule automatic check & dispatch every 15 minutes (idempotent reschedule if re-run).
do $cronblock$
begin
  perform cron.unschedule('student-recovery-reminders');
exception when others then
  null;
end;
$cronblock$;

select cron.schedule(
  'student-recovery-reminders',
  '*/15 * * * *',
  $cron$select private.dispatch_student_recovery_reminders();$cron$
);

commit;
