-- Student Points, Top-5 Weekly Leaderboard & "نجم القدرات" Rewards
-- Server-side, idempotent, tamper-proof points ledger with automatic triggers and backfill.

begin;

-- 1) Points ledger table (append-only via SECURITY DEFINER triggers/RPCs)
create table if not exists public.student_point_events (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'lesson_completed',
      'quiz_completed',
      'quiz_high_score',
      'simulation_completed',
      'simulation_high_score',
      'mistake_corrected',
      'exam_plan_day',
      'streak_7',
      'streak_30'
    )
  ),
  source_key text not null,
  points integer not null check (points > 0 and points <= 500),
  label_ar text not null,
  created_at timestamptz not null default now(),
  unique (student_id, source_key)
);

create index if not exists student_point_events_student_created_idx
  on public.student_point_events (student_id, created_at desc);

create index if not exists student_point_events_created_idx
  on public.student_point_events (created_at desc);

alter table public.student_point_events enable row level security;
revoke all on public.student_point_events from public, anon, authenticated;
grant select on public.student_point_events to authenticated;

drop policy if exists student_point_events_select on public.student_point_events;
create policy student_point_events_select
  on public.student_point_events
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_platform_owner())
  );

-- 2) Claimed rewards ledger ("نجم القدرات" 30-day free subscription extension)
create table if not exists public.student_point_rewards (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  reward_type text not null check (reward_type in ('star_30d_extension')),
  points_at_claim integer not null check (points_at_claim >= 3000),
  extended_days integer not null default 30,
  extended_until timestamptz,
  created_at timestamptz not null default now(),
  unique (student_id, reward_type)
);

alter table public.student_point_rewards enable row level security;
revoke all on public.student_point_rewards from public, anon, authenticated;
grant select on public.student_point_rewards to authenticated;

drop policy if exists student_point_rewards_select on public.student_point_rewards;
create policy student_point_rewards_select
  on public.student_point_rewards
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_platform_owner())
  );

-- 3) Private helper functions
create or replace function private.points_saudi_week_start(p_now timestamptz default now())
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  with riyadh as (
    select (p_now at time zone 'Asia/Riyadh') as ts
  )
  select (
    date_trunc('day', r.ts)
    - make_interval(days => ((extract(dow from r.ts)::int + 1) % 7))
  ) at time zone 'Asia/Riyadh'
  from riyadh r;
$$;

create or replace function private.points_level_info(p_points integer)
returns table (
  level_key text,
  level_label text,
  next_level_label text,
  next_level_points integer,
  progress_percent integer
)
language sql
immutable
set search_path = ''
as $$
  select
    case
      when coalesce(p_points, 0) >= 3000 then 'star'
      when coalesce(p_points, 0) >= 1500 then 'champion'
      when coalesce(p_points, 0) >= 600 then 'achiever'
      when coalesce(p_points, 0) >= 200 then 'diligent'
      else 'beginner'
    end,
    case
      when coalesce(p_points, 0) >= 3000 then 'نجم القدرات'
      when coalesce(p_points, 0) >= 1500 then 'بطل القدرات'
      when coalesce(p_points, 0) >= 600 then 'متفوّق'
      when coalesce(p_points, 0) >= 200 then 'مجتهد'
      else 'مبتدئ واعد'
    end,
    case
      when coalesce(p_points, 0) >= 3000 then null
      when coalesce(p_points, 0) >= 1500 then 'نجم القدرات'
      when coalesce(p_points, 0) >= 600 then 'بطل القدرات'
      when coalesce(p_points, 0) >= 200 then 'متفوّق'
      else 'مجتهد'
    end,
    case
      when coalesce(p_points, 0) >= 3000 then 3000
      when coalesce(p_points, 0) >= 1500 then 3000
      when coalesce(p_points, 0) >= 600 then 1500
      when coalesce(p_points, 0) >= 200 then 600
      else 200
    end,
    case
      when coalesce(p_points, 0) >= 3000 then 100
      when coalesce(p_points, 0) >= 1500 then least(100, greatest(0, round(((p_points - 1500)::numeric / 1500.0) * 100)::int))
      when coalesce(p_points, 0) >= 600 then least(100, greatest(0, round(((p_points - 600)::numeric / 900.0) * 100)::int))
      when coalesce(p_points, 0) >= 200 then least(100, greatest(0, round(((p_points - 200)::numeric / 400.0) * 100)::int))
      else least(100, greatest(0, round((greatest(0, coalesce(p_points, 0))::numeric / 200.0) * 100)::int))
    end;
$$;

create or replace function private.mask_student_display_name(p_full_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_parts text[];
begin
  v_parts := regexp_split_to_array(trim(coalesce(p_full_name, '')), '\s+');
  if v_parts is null or cardinality(v_parts) = 0 or coalesce(v_parts[1], '') = '' then
    return 'طالب مجتهد';
  end if;
  if cardinality(v_parts) >= 2 and length(v_parts[2]) > 0 then
    return v_parts[1] || ' ' || left(v_parts[2], 1) || '.';
  end if;
  return v_parts[1];
end;
$$;

create or replace function private.student_current_streak_days(p_student_id uuid)
returns integer
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Riyadh')::date;
  v_expected date;
  v_day date;
  v_streak integer := 0;
begin
  for v_day in
    select distinct (e.created_at at time zone 'Asia/Riyadh')::date as d
    from public.student_point_events e
    where e.student_id = p_student_id
      and e.event_type not in ('streak_7', 'streak_30')
    order by d desc
  loop
    if v_streak = 0 then
      if v_day = v_today or v_day = (v_today - 1) then
        v_streak := 1;
        v_expected := v_day - 1;
      else
        exit;
      end if;
    else
      if v_day = v_expected then
        v_streak := v_streak + 1;
        v_expected := v_expected - 1;
      else
        exit;
      end if;
    end if;
  end loop;

  return v_streak;
end;
$$;

create or replace function private.award_student_points(
  p_student_id uuid,
  p_event_type text,
  p_source_key text,
  p_points integer,
  p_label_ar text,
  p_created_at timestamptz default now(),
  p_check_streak boolean default true
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_inserted uuid;
  v_streak integer;
  v_today date;
begin
  if p_student_id is null or p_points is null or p_points <= 0 then
    return false;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_student_id and p.role = 'student'
  ) then
    return false;
  end if;

  insert into public.student_point_events (
    student_id, event_type, source_key, points, label_ar, created_at
  )
  values (
    p_student_id,
    p_event_type,
    p_source_key,
    p_points,
    p_label_ar,
    coalesce(p_created_at, now())
  )
  on conflict (student_id, source_key) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return false;
  end if;

  if p_check_streak and p_event_type not in ('streak_7', 'streak_30') then
    v_streak := private.student_current_streak_days(p_student_id);
    v_today := (now() at time zone 'Asia/Riyadh')::date;

    if v_streak >= 7 and not exists (
      select 1 from public.student_point_events e
      where e.student_id = p_student_id
        and e.event_type = 'streak_7'
        and e.created_at >= now() - interval '6 days'
    ) then
      insert into public.student_point_events (
        student_id, event_type, source_key, points, label_ar, created_at
      )
      values (
        p_student_id,
        'streak_7',
        'streak_7:' || to_char(v_today, 'IYYY-IW'),
        25,
        'سلسلة التزام 7 أيام متتالية',
        now()
      )
      on conflict (student_id, source_key) do nothing;
    end if;

    if v_streak >= 30 and not exists (
      select 1 from public.student_point_events e
      where e.student_id = p_student_id
        and e.event_type = 'streak_30'
        and e.created_at >= now() - interval '29 days'
    ) then
      insert into public.student_point_events (
        student_id, event_type, source_key, points, label_ar, created_at
      )
      values (
        p_student_id,
        'streak_30',
        'streak_30:' || to_char(v_today, 'YYYY-MM'),
        100,
        'سلسلة التزام 30 يوم متتالية',
        now()
      )
      on conflict (student_id, source_key) do nothing;
    end if;
  end if;

  return true;
end;
$$;

-- 4) Automatic triggers
create or replace function private.trg_fn_points_lesson_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  if coalesce(new.completed, false) = true
     and (tg_op = 'INSERT' or coalesce(old.completed, false) = false) then
    select l.title into v_title from public.lessons l where l.id = new.lesson_id;
    perform private.award_student_points(
      new.student_id,
      'lesson_completed',
      'lesson:' || new.lesson_id::text,
      10,
      'إكمال درس: ' || coalesce(nullif(trim(v_title), ''), 'درس'),
      coalesce(new.last_watched_at, now()),
      true
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_points_lesson_progress on public.lesson_progress;
create trigger trg_points_lesson_progress
  after insert or update on public.lesson_progress
  for each row execute function private.trg_fn_points_lesson_progress();

create or replace function private.trg_fn_points_quiz_results()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_total numeric;
begin
  select q.title into v_title from public.quizzes q where q.id = new.quiz_id;

  perform private.award_student_points(
    new.student_id,
    'quiz_completed',
    'quiz:' || new.quiz_id::text,
    20,
    'إكمال اختبار: ' || coalesce(nullif(trim(v_title), ''), 'اختبار'),
    coalesce(new.taken_at, now()),
    true
  );

  v_total := coalesce(new.total_marks, 0)::numeric;
  if v_total > 0 and (coalesce(new.score, 0)::numeric / v_total) >= 0.90 then
    perform private.award_student_points(
      new.student_id,
      'quiz_high_score',
      'quiz_90:' || new.quiz_id::text,
      15,
      'تفوّق +90% في: ' || coalesce(nullif(trim(v_title), ''), 'اختبار'),
      coalesce(new.taken_at, now()),
      true
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_points_quiz_results on public.quiz_results;
create trigger trg_points_quiz_results
  after insert on public.quiz_results
  for each row execute function private.trg_fn_points_quiz_results();

create or replace function private.trg_fn_points_golden_simulation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_score integer;
begin
  if new.finished_at is not null
     and (tg_op = 'INSERT' or old.finished_at is null) then
    select
      count(*)::int,
      count(*) filter (where (new.answers ->> (q ->> 'id')) = (q ->> 'answer'))::int
    into v_total, v_score
    from jsonb_array_elements(new.questions) q;

    perform private.award_student_points(
      new.student_id,
      'simulation_completed',
      'sim:' || new.id::text,
      30,
      'إكمال تحدّي محاكاة الاختبار',
      new.finished_at,
      true
    );

    if v_total > 0 and (v_score::numeric / v_total::numeric) >= 0.90 then
      perform private.award_student_points(
        new.student_id,
        'simulation_high_score',
        'sim_90:' || new.id::text,
        20,
        'تفوّق +90% في تحدّي المحاكاة',
        new.finished_at,
        true
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_points_golden_simulation on private.golden_simulation_attempts;
create trigger trg_points_golden_simulation
  after insert or update on private.golden_simulation_attempts
  for each row execute function private.trg_fn_points_golden_simulation();

create or replace function private.trg_fn_points_mistake_practice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_qid text;
begin
  if new.submitted_at is not null
     and new.review is not null
     and jsonb_typeof(new.review) = 'array'
     and (tg_op = 'INSERT' or old.submitted_at is null) then
    for v_item in select value from jsonb_array_elements(new.review)
    loop
      if coalesce((v_item ->> 'correct')::boolean, false) = true then
        v_qid := nullif(trim(coalesce(v_item ->> 'id', '')), '');
        if v_qid is not null then
          perform private.award_student_points(
            new.student_id,
            'mistake_corrected',
            'mistake:' || v_qid,
            5,
            'تصحيح سؤال من قسم أخطائي',
            new.submitted_at,
            true
          );
        end if;
      end if;
    end loop;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_points_mistake_practice on private.student_mistake_attempts;
create trigger trg_points_mistake_practice
  after insert or update on private.student_mistake_attempts
  for each row execute function private.trg_fn_points_mistake_practice();

-- 5) Public RPCs for Student Platform & Flutter App
create or replace function public.get_student_points_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_student uuid := auth.uid();
  v_student_name text;
  v_week_start timestamptz := private.points_saudi_week_start(now());
  v_total_points integer := 0;
  v_weekly_points integer := 0;
  v_streak_days integer := 0;
  v_level record;
  v_reward record;
  v_star_achieved_at timestamptz;
  v_top5 jsonb := '[]'::jsonb;
  v_my_rank integer := null;
  v_fifth_weekly integer := 0;
  v_points_to_top5 integer := 0;
  v_recent jsonb := '[]'::jsonb;
begin
  if v_student is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.full_name into v_student_name
  from public.profiles p
  where p.id = v_student and p.role = 'student' and coalesce(p.is_active, true);

  if not found then
    raise exception 'Active student required' using errcode = '42501';
  end if;

  select
    coalesce(sum(e.points), 0)::int,
    coalesce(sum(e.points) filter (where e.created_at >= v_week_start), 0)::int
  into v_total_points, v_weekly_points
  from public.student_point_events e
  where e.student_id = v_student;

  v_streak_days := private.student_current_streak_days(v_student);

  select * into v_level from private.points_level_info(v_total_points);

  select r.created_at, r.extended_until
  into v_reward
  from public.student_point_rewards r
  where r.student_id = v_student
    and r.reward_type = 'star_30d_extension'
  limit 1;

  if v_total_points >= 3000 then
    with running as (
      select
        e.created_at,
        sum(e.points) over (order by e.created_at asc, e.id asc) as cumulative
      from public.student_point_events e
      where e.student_id = v_student
    )
    select r.created_at into v_star_achieved_at
    from running r
    where r.cumulative >= 3000
    order by r.created_at asc
    limit 1;
  end if;

  with student_scores as (
    select
      e.student_id,
      p.full_name,
      coalesce(sum(e.points), 0)::int as total_pts,
      coalesce(sum(e.points) filter (where e.created_at >= v_week_start), 0)::int as week_pts,
      max(e.created_at) as last_event_at
    from public.student_point_events e
    join public.profiles p
      on p.id = e.student_id
     and p.role = 'student'
     and coalesce(p.is_active, true)
    group by e.student_id, p.full_name
    having coalesce(sum(e.points), 0) > 0
  ),
  ranked as (
    select
      s.*,
      row_number() over (
        order by s.week_pts desc, s.total_pts desc, s.last_event_at asc, s.student_id asc
      )::int as rnk
    from student_scores s
  )
  select
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'rank', r.rnk,
            'display_name', private.mask_student_display_name(r.full_name),
            'weekly_points', r.week_pts,
            'total_points', r.total_pts,
            'level_label', (select l.level_label from private.points_level_info(r.total_pts) l),
            'is_star', (r.total_pts >= 3000),
            'is_me', (r.student_id = v_student)
          )
          order by r.rnk asc
        )
        from ranked r
        where r.rnk <= 5
      ),
      '[]'::jsonb
    ),
    (select r.rnk from ranked r where r.student_id = v_student),
    coalesce((select r.week_pts from ranked r where r.rnk = 5), 0)
  into v_top5, v_my_rank, v_fifth_weekly;

  if v_my_rank is null or v_my_rank > 5 then
    v_points_to_top5 := greatest(1, v_fifth_weekly - v_weekly_points + 1);
  else
    v_points_to_top5 := 0;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'event_type', t.event_type,
        'points', t.points,
        'label_ar', t.label_ar,
        'created_at', t.created_at
      )
      order by t.created_at desc
    ),
    '[]'::jsonb
  )
  into v_recent
  from (
    select e.id, e.event_type, e.points, e.label_ar, e.created_at
    from public.student_point_events e
    where e.student_id = v_student
    order by e.created_at desc, e.id desc
    limit 15
  ) t;

  return jsonb_build_object(
    'student_name', coalesce(nullif(trim(v_student_name), ''), 'طالب قدرات المغربي'),
    'total_points', v_total_points,
    'weekly_points', v_weekly_points,
    'level_key', v_level.level_key,
    'level_label', v_level.level_label,
    'next_level_label', v_level.next_level_label,
    'next_level_points', v_level.next_level_points,
    'progress_percent', v_level.progress_percent,
    'streak_days', v_streak_days,
    'star_threshold', 3000,
    'is_star', (v_total_points >= 3000),
    'star_achieved_at', v_star_achieved_at,
    'star_reward_claimed', (v_reward.created_at is not null),
    'star_reward_claimed_at', v_reward.created_at,
    'star_reward_extended_until', v_reward.extended_until,
    'my_weekly_rank', v_my_rank,
    'points_to_top5', v_points_to_top5,
    'leaderboard_top5', v_top5,
    'recent_events', v_recent
  );
end;
$$;

create or replace function public.record_exam_plan_day_points(p_day_date date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_student uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Riyadh')::date;
  v_target date := coalesce(p_day_date, v_today);
  v_awarded boolean := false;
begin
  if v_student is null or not exists (
    select 1 from public.profiles p
    where p.id = v_student and p.role = 'student' and coalesce(p.is_active, true)
  ) then
    raise exception 'Active student required' using errcode = '42501';
  end if;

  if v_target > v_today or v_target < (v_today - 1) then
    return jsonb_build_object('awarded', false, 'points', 0);
  end if;

  if not exists (
    select 1 from public.student_exam_plans sp where sp.student_id = v_student
  ) then
    return jsonb_build_object('awarded', false, 'points', 0);
  end if;

  v_awarded := private.award_student_points(
    v_student,
    'exam_plan_day',
    'plan_day:' || v_target::text,
    15,
    'إنجاز مهام اليوم في خطة اختبارك',
    now(),
    true
  );

  return jsonb_build_object(
    'awarded', v_awarded,
    'points', case when v_awarded then 15 else 0 end
  );
end;
$$;

create or replace function public.claim_star_points_reward()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_student uuid := auth.uid();
  v_total_points integer := 0;
  v_extended_count integer := 0;
  v_new_expiry timestamptz;
  v_has_lifetime boolean := false;
begin
  if v_student is null or not exists (
    select 1 from public.profiles p
    where p.id = v_student and p.role = 'student' and coalesce(p.is_active, true)
  ) then
    raise exception 'Active student required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('star-reward:' || v_student::text, 0));

  if exists (
    select 1 from public.student_point_rewards r
    where r.student_id = v_student and r.reward_type = 'star_30d_extension'
  ) then
    return jsonb_build_object(
      'success', false,
      'code', 'already_claimed',
      'message', 'لقد حصلت على مكافأة التمديد المجاني 30 يوم من قبل.'
    );
  end if;

  select coalesce(sum(e.points), 0)::int
  into v_total_points
  from public.student_point_events e
  where e.student_id = v_student;

  if v_total_points < 3000 then
    return jsonb_build_object(
      'success', false,
      'code', 'insufficient_points',
      'message', 'تحتاج إلى 3000 نقطة للوصول إلى مستوى نجم القدرات وتفعيل المكافأة.'
    );
  end if;

  with updated as (
    update public.enrollments en
    set expires_at = en.expires_at + interval '30 days'
    where en.student_id = v_student
      and en.payment_status = 'paid'
      and en.expires_at is not null
      and en.expires_at > now()
    returning en.expires_at
  )
  select count(*)::int, max(u.expires_at)
  into v_extended_count, v_new_expiry
  from updated u;

  if v_extended_count = 0 then
    select exists (
      select 1 from public.enrollments en
      where en.student_id = v_student
        and en.payment_status = 'paid'
        and en.expires_at is null
    ) into v_has_lifetime;

    if v_has_lifetime then
      return jsonb_build_object(
        'success', false,
        'code', 'lifetime_access',
        'message', 'اشتراكك الحالي مستمر بدون تاريخ انتهاء، وشهادة نجم القدرات جاهزة لك!'
      );
    end if;

    return jsonb_build_object(
      'success', false,
      'code', 'no_active_subscription',
      'message', 'اشترك أولًا لتفعيل مكافأة التمديد المجاني 30 يوم، وشهادتك متاحة الآن!'
    );
  end if;

  insert into public.student_point_rewards (
    student_id, reward_type, points_at_claim, extended_days, extended_until
  )
  values (
    v_student, 'star_30d_extension', v_total_points, 30, v_new_expiry
  );

  return jsonb_build_object(
    'success', true,
    'code', 'claimed',
    'extended_count', v_extended_count,
    'new_expires_at', v_new_expiry,
    'message', 'مبروك! تم تمديد اشتراكك 30 يوم مجانًا كمكافأة نجم القدرات.'
  );
end;
$$;

create or replace function public.get_admin_points_leaderboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_week_start timestamptz := private.points_saudi_week_start(now());
  v_top5_weekly jsonb := '[]'::jsonb;
  v_top5_overall jsonb := '[]'::jsonb;
  v_stars_count integer := 0;
begin
  if not private.is_platform_owner() then
    raise exception 'Platform owner required' using errcode = '42501';
  end if;

  with scores as (
    select
      e.student_id,
      p.full_name,
      p.email,
      coalesce(sum(e.points), 0)::int as total_pts,
      coalesce(sum(e.points) filter (where e.created_at >= v_week_start), 0)::int as week_pts,
      max(e.created_at) as last_event_at,
      exists (
        select 1 from public.student_point_rewards r
        where r.student_id = e.student_id and r.reward_type = 'star_30d_extension'
      ) as reward_claimed
    from public.student_point_events e
    join public.profiles p on p.id = e.student_id and p.role = 'student'
    group by e.student_id, p.full_name, p.email
    having coalesce(sum(e.points), 0) > 0
  )
  select
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'student_id', s.student_id,
            'full_name', s.full_name,
            'email', s.email,
            'weekly_points', s.week_pts,
            'total_points', s.total_pts,
            'level_label', (select l.level_label from private.points_level_info(s.total_pts) l),
            'is_star', (s.total_pts >= 3000),
            'reward_claimed', s.reward_claimed
          )
          order by s.week_pts desc, s.total_pts desc, s.last_event_at asc
        )
        from (
          select * from scores
          order by week_pts desc, total_pts desc, last_event_at asc
          limit 5
        ) s
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'student_id', s.student_id,
            'full_name', s.full_name,
            'email', s.email,
            'weekly_points', s.week_pts,
            'total_points', s.total_pts,
            'level_label', (select l.level_label from private.points_level_info(s.total_pts) l),
            'is_star', (s.total_pts >= 3000),
            'reward_claimed', s.reward_claimed
          )
          order by s.total_pts desc, s.week_pts desc, s.last_event_at asc
        )
        from (
          select * from scores
          order by total_pts desc, week_pts desc, last_event_at asc
          limit 5
        ) s
      ),
      '[]'::jsonb
    ),
    (select count(*)::int from scores where total_pts >= 3000)
  into v_top5_weekly, v_top5_overall, v_stars_count;

  return jsonb_build_object(
    'top5_weekly', v_top5_weekly,
    'top5_overall', v_top5_overall,
    'stars_count', v_stars_count
  );
end;
$$;

-- 6) Lock down private helpers and grant public RPCs cleanly
revoke all on function
  private.points_saudi_week_start(timestamptz),
  private.points_level_info(integer),
  private.mask_student_display_name(text),
  private.student_current_streak_days(uuid),
  private.award_student_points(uuid, text, text, integer, text, timestamptz, boolean),
  private.trg_fn_points_lesson_progress(),
  private.trg_fn_points_quiz_results(),
  private.trg_fn_points_golden_simulation(),
  private.trg_fn_points_mistake_practice()
from public, anon, authenticated;

revoke all on function
  public.get_student_points_summary(),
  public.record_exam_plan_day_points(date),
  public.claim_star_points_reward(),
  public.get_admin_points_leaderboard()
from public, anon, authenticated;

grant execute on function
  public.get_student_points_summary(),
  public.record_exam_plan_day_points(date),
  public.claim_star_points_reward(),
  public.get_admin_points_leaderboard()
to authenticated;

-- 7) Idempotent backfill from existing student activity so every student immediately starts with earned points
insert into public.student_point_events (student_id, event_type, source_key, points, label_ar, created_at)
select
  lp.student_id,
  'lesson_completed',
  'lesson:' || lp.lesson_id::text,
  10,
  'إكمال درس: ' || coalesce(nullif(trim(l.title), ''), 'درس'),
  coalesce(lp.last_watched_at, now())
from public.lesson_progress lp
join public.profiles p on p.id = lp.student_id and p.role = 'student'
left join public.lessons l on l.id = lp.lesson_id
where coalesce(lp.completed, false) = true
on conflict (student_id, source_key) do nothing;

insert into public.student_point_events (student_id, event_type, source_key, points, label_ar, created_at)
select distinct on (qr.student_id, qr.quiz_id)
  qr.student_id,
  'quiz_completed',
  'quiz:' || qr.quiz_id::text,
  20,
  'إكمال اختبار: ' || coalesce(nullif(trim(q.title), ''), 'اختبار'),
  coalesce(qr.taken_at, now())
from public.quiz_results qr
join public.profiles p on p.id = qr.student_id and p.role = 'student'
left join public.quizzes q on q.id = qr.quiz_id
order by qr.student_id, qr.quiz_id, qr.taken_at asc nulls last
on conflict (student_id, source_key) do nothing;

insert into public.student_point_events (student_id, event_type, source_key, points, label_ar, created_at)
select distinct on (qr.student_id, qr.quiz_id)
  qr.student_id,
  'quiz_high_score',
  'quiz_90:' || qr.quiz_id::text,
  15,
  'تفوّق +90% في: ' || coalesce(nullif(trim(q.title), ''), 'اختبار'),
  coalesce(qr.taken_at, now())
from public.quiz_results qr
join public.profiles p on p.id = qr.student_id and p.role = 'student'
left join public.quizzes q on q.id = qr.quiz_id
where coalesce(qr.total_marks, 0) > 0
  and (coalesce(qr.score, 0)::numeric / qr.total_marks::numeric) >= 0.90
order by qr.student_id, qr.quiz_id, qr.taken_at asc nulls last
on conflict (student_id, source_key) do nothing;

insert into public.student_point_events (student_id, event_type, source_key, points, label_ar, created_at)
select
  gs.student_id,
  'simulation_completed',
  'sim:' || gs.id::text,
  30,
  'إكمال تحدّي محاكاة الاختبار',
  gs.finished_at
from private.golden_simulation_attempts gs
join public.profiles p on p.id = gs.student_id and p.role = 'student'
where gs.finished_at is not null
on conflict (student_id, source_key) do nothing;

insert into public.student_point_events (student_id, event_type, source_key, points, label_ar, created_at)
select
  gs.student_id,
  'simulation_high_score',
  'sim_90:' || gs.id::text,
  20,
  'تفوّق +90% في تحدّي المحاكاة',
  gs.finished_at
from private.golden_simulation_attempts gs
join public.profiles p on p.id = gs.student_id and p.role = 'student'
cross join lateral (
  select
    count(*)::int as total_q,
    count(*) filter (where (gs.answers ->> (q ->> 'id')) = (q ->> 'answer'))::int as correct_q
  from jsonb_array_elements(gs.questions) q
) stats
where gs.finished_at is not null
  and stats.total_q > 0
  and (stats.correct_q::numeric / stats.total_q::numeric) >= 0.90
on conflict (student_id, source_key) do nothing;

insert into public.student_point_events (student_id, event_type, source_key, points, label_ar, created_at)
select distinct on (a.student_id, (item ->> 'id'))
  a.student_id,
  'mistake_corrected',
  'mistake:' || (item ->> 'id'),
  5,
  'تصحيح سؤال من قسم أخطائي',
  a.submitted_at
from private.student_mistake_attempts a
join public.profiles p on p.id = a.student_id and p.role = 'student'
cross join lateral jsonb_array_elements(a.review) item
where a.submitted_at is not null
  and a.review is not null
  and jsonb_typeof(a.review) = 'array'
  and coalesce((item ->> 'correct')::boolean, false) = true
  and nullif(trim(coalesce(item ->> 'id', '')), '') is not null
order by a.student_id, (item ->> 'id'), a.submitted_at asc nulls last
on conflict (student_id, source_key) do nothing;

commit;
