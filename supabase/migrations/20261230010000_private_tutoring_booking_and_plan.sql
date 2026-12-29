-- Private 1-on-1 Foundation Tutoring Course («كورس التأسيس الفردي الخاص مع المعلم»):
-- - 2500 SAR plan unlocked after booking the free trial session
-- - Dedicated platform schedule: Sunday through Wednesday, 7:00 PM - 8:00 PM Saudi time (Asia/Riyadh)
-- - Atomic single-slot exclusivity (booked slot shows as booked for other students, zero PII leaked)
-- - Strictly 1 free trial booking per student
-- - Auto-activation of private tutoring enrollment upon paid Paymob checkout (2500 SAR)
-- - Owner-only admin management RPCs (bookings, Zoom link, completion/cancellation, paid enrollments)

-- 1) Add 2500 SAR Private Tutoring web plan to store_subscription_plans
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
) values (
  'com.alimaghrabi.qudrat.private.tutoring',
  'private_tutoring',
  'كورس التأسيس الفردي الخاص مع المعلم',
  6,
  '2f752859-5987-40f8-8e1d-6ae6763dae7c',
  null,
  'quantitative',
  0,
  true,
  true,
  250000,
  'SAR'
)
on conflict (product_id) do update
set plan_code = excluded.plan_code,
    name_ar = excluded.name_ar,
    duration_months = excluded.duration_months,
    bundle_course_id = excluded.bundle_course_id,
    secondary_course_id = excluded.secondary_course_id,
    plan_scope = excluded.plan_scope,
    verbal_share_bps = excluded.verbal_share_bps,
    is_active = excluded.is_active,
    web_active = excluded.web_active,
    web_price_minor = excluded.web_price_minor,
    web_currency = excluded.web_currency,
    updated_at = now();

-- 2) Table: private_tutoring_bookings (free first trial session schedule: Sun-Wed 7:00-8:00 PM Saudi)
create table if not exists public.private_tutoring_bookings (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  slot_date date not null,
  slot_start_time time not null default time '19:00:00',
  slot_end_time time not null default time '20:00:00',
  status text not null default 'booked',
  zoom_url text not null default '',
  teacher_notes text not null default '',
  student_name text not null default '',
  student_email text not null default '',
  student_phone text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint private_tutoring_bookings_dow_check check (extract(dow from slot_date) in (0, 1, 2, 3)),
  constraint private_tutoring_bookings_time_check check (slot_start_time = time '19:00:00' and slot_end_time = time '20:00:00'),
  constraint private_tutoring_bookings_status_check check (status in ('booked', 'completed', 'cancelled'))
);

-- Only one active/completed booking per date (prevents double booking under concurrency)
create unique index if not exists private_tutoring_bookings_slot_unique_idx
  on public.private_tutoring_bookings(slot_date)
  where status in ('booked', 'completed');

-- Only one active/completed free trial per student
create unique index if not exists private_tutoring_bookings_student_unique_idx
  on public.private_tutoring_bookings(student_id)
  where status in ('booked', 'completed');

create index if not exists private_tutoring_bookings_date_idx
  on public.private_tutoring_bookings(slot_date desc);

alter table public.private_tutoring_bookings enable row level security;

drop policy if exists private_tutoring_bookings_select_own_or_owner on public.private_tutoring_bookings;
create policy private_tutoring_bookings_select_own_or_owner
  on public.private_tutoring_bookings
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_platform_owner())
  );

drop policy if exists private_tutoring_bookings_owner_manage on public.private_tutoring_bookings;
create policy private_tutoring_bookings_owner_manage
  on public.private_tutoring_bookings
  for all
  to authenticated
  using ((select private.is_platform_owner()))
  with check ((select private.is_platform_owner()));

grant select on public.private_tutoring_bookings to authenticated;

-- 3) Table: private_tutoring_enrollments (tracks students who paid the 2500 SAR private course)
create table if not exists public.private_tutoring_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references public.profiles(id) on delete cascade,
  booking_id uuid references public.private_tutoring_bookings(id) on delete set null,
  payment_attempt_id uuid references public.payment_attempts(id) on delete set null,
  amount_sar numeric(10, 2) not null default 2500.00,
  status text not null default 'active',
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint private_tutoring_enrollments_status_check check (status in ('active', 'completed', 'refunded'))
);

alter table public.private_tutoring_enrollments enable row level security;

drop policy if exists private_tutoring_enrollments_select_own_or_owner on public.private_tutoring_enrollments;
create policy private_tutoring_enrollments_select_own_or_owner
  on public.private_tutoring_enrollments
  for select
  to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_platform_owner())
  );

drop policy if exists private_tutoring_enrollments_owner_manage on public.private_tutoring_enrollments;
create policy private_tutoring_enrollments_owner_manage
  on public.private_tutoring_enrollments
  for all
  to authenticated
  using ((select private.is_platform_owner()))
  with check ((select private.is_platform_owner()));

grant select on public.private_tutoring_enrollments to authenticated;

-- 4) Trigger: auto-activate/refund private_tutoring_enrollments when payment_attempts changes
create or replace function private.sync_private_tutoring_enrollment_from_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_private_plan boolean;
  v_booking_id uuid;
  v_display_minor bigint;
  v_amount_sar numeric(10, 2);
  v_student_name text;
  v_owner record;
begin
  v_is_private_plan :=
    new.subscription_product_id = 'com.alimaghrabi.qudrat.private.tutoring'
    or lower(coalesce(new.metadata->>'plan_code', '')) = 'private_tutoring';

  if not v_is_private_plan then
    return new;
  end if;

  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    select b.id into v_booking_id
    from public.private_tutoring_bookings b
    where b.student_id = new.student_id
      and b.status in ('booked', 'completed')
    order by b.created_at desc
    limit 1;

    v_display_minor := nullif(new.metadata->>'display_amount_minor', '')::bigint;
    v_amount_sar := case
      when v_display_minor is not null and v_display_minor >= 0 then round((v_display_minor::numeric / 100.0), 2)
      else 2500.00
    end;

    insert into public.private_tutoring_enrollments (
      student_id,
      booking_id,
      payment_attempt_id,
      amount_sar,
      status,
      enrolled_at,
      updated_at
    ) values (
      new.student_id,
      v_booking_id,
      new.id,
      v_amount_sar,
      'active',
      now(),
      now()
    )
    on conflict (student_id) do update
    set booking_id = coalesce(excluded.booking_id, public.private_tutoring_enrollments.booking_id),
        payment_attempt_id = excluded.payment_attempt_id,
        amount_sar = excluded.amount_sar,
        status = 'active',
        updated_at = now();

    select p.full_name into v_student_name
    from public.profiles p
    where p.id = new.student_id;

    insert into public.notifications (user_id, title, body, type, subject)
    values (
      new.student_id,
      'تم تفعيل اشتراكك في الكورس الفردي الخاص',
      'مرحبًا بك في كورس التأسيس الفردي الخاص مع أ. علي مغربي. تم تأكيد اشتراكك بنجاح وسيتم التواصل معك ومتابعة جدول حصصك عبر بريدك الإلكتروني.',
      'success',
      'quantitative'
    );

    for v_owner in
      select p.id
      from public.profiles p
      where p.role = 'admin'
        and p.staff_subject is null
        and p.is_active = true
    loop
      insert into public.notifications (user_id, title, body, type, subject)
      values (
        v_owner.id,
        'اشتراك جديد في الكورس الفردي الخاص (2500 ريال)',
        'اشترك الطالب ' || coalesce(nullif(trim(v_student_name), ''), 'طالب') || ' في كورس التأسيس الفردي الخاص بمبلغ ' || v_amount_sar::text || ' ريال.',
        'success',
        'quantitative'
      );
    end loop;
  elsif new.status in ('refunded', 'voided') and old.status is distinct from new.status then
    update public.private_tutoring_enrollments
    set status = 'refunded',
        updated_at = now()
    where payment_attempt_id = new.id
      and status = 'active';
  end if;

  return new;
exception when others then
  -- Never block payment finalization on auxiliary notification errors
  return new;
end;
$$;

drop trigger if exists trg_sync_private_tutoring_enrollment on public.payment_attempts;
create trigger trg_sync_private_tutoring_enrollment
  after insert or update of status on public.payment_attempts
  for each row
  execute function private.sync_private_tutoring_enrollment_from_payment();

-- 5) Public/Authenticated RPC: list upcoming Sun-Wed 7:00-8:00 PM Saudi slots (zero other-student PII)
create or replace function public.get_private_tutoring_schedule(p_weeks integer default 4)
returns table (
  slot_date date,
  day_of_week integer,
  start_time_label text,
  end_time_label text,
  is_booked boolean,
  is_mine boolean,
  my_booking_id uuid,
  my_status text,
  my_zoom_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  with riyadh_now as (
    select timezone('Asia/Riyadh', now()) as ts
  ),
  bounds as (
    select
      (ts::date + case when ts::time >= time '18:30:00' then 1 else 0 end) as start_day,
      (ts::date + greatest(1, least(coalesce(p_weeks, 4), 6)) * 7) as end_day
    from riyadh_now
  ),
  dates as (
    select gs::date as d
    from bounds b,
         generate_series(b.start_day, b.end_day, interval '1 day') as gs
    where extract(dow from gs::date) in (0, 1, 2, 3)
  ),
  active_bookings as (
    select b.id, b.student_id, b.slot_date, b.status, b.zoom_url
    from public.private_tutoring_bookings b
    where b.status in ('booked', 'completed')
  )
  select
    d.d as slot_date,
    extract(dow from d.d)::integer as day_of_week,
    '7:00 م'::text as start_time_label,
    '8:00 م'::text as end_time_label,
    (ab.id is not null) as is_booked,
    (ab.student_id is not null and ab.student_id = (select auth.uid())) as is_mine,
    case when ab.student_id = (select auth.uid()) then ab.id else null end as my_booking_id,
    case when ab.student_id = (select auth.uid()) then ab.status else null end as my_status,
    case when ab.student_id = (select auth.uid()) then ab.zoom_url else null end as my_zoom_url
  from dates d
  left join active_bookings ab on ab.slot_date = d.d
  order by d.d asc;
$$;

revoke all on function public.get_private_tutoring_schedule(integer) from public;
grant execute on function public.get_private_tutoring_schedule(integer) to anon, authenticated;

-- 6) Authenticated RPC: get current student's private tutoring booking & enrollment status
create or replace function public.get_my_private_tutoring_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.private_tutoring_bookings%rowtype;
  v_enrollment public.private_tutoring_enrollments%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object(
      'authenticated', false,
      'has_booked', false,
      'can_enroll', false,
      'is_enrolled', false,
      'booking', null,
      'enrollment', null
    );
  end if;

  select * into v_booking
  from public.private_tutoring_bookings b
  where b.student_id = v_uid
    and b.status in ('booked', 'completed')
  order by b.created_at desc
  limit 1;

  select * into v_enrollment
  from public.private_tutoring_enrollments e
  where e.student_id = v_uid
    and e.status in ('active', 'completed')
  limit 1;

  return jsonb_build_object(
    'authenticated', true,
    'has_booked', v_booking.id is not null,
    'can_enroll', v_booking.id is not null,
    'is_enrolled', v_enrollment.id is not null,
    'booking', case when v_booking.id is null then null else jsonb_build_object(
      'id', v_booking.id,
      'slot_date', v_booking.slot_date,
      'day_of_week', extract(dow from v_booking.slot_date)::integer,
      'start_time_label', '7:00 م',
      'end_time_label', '8:00 م',
      'status', v_booking.status,
      'zoom_url', v_booking.zoom_url,
      'teacher_notes', v_booking.teacher_notes,
      'student_name', v_booking.student_name,
      'student_email', v_booking.student_email,
      'student_phone', v_booking.student_phone,
      'created_at', v_booking.created_at
    ) end,
    'enrollment', case when v_enrollment.id is null then null else jsonb_build_object(
      'id', v_enrollment.id,
      'amount_sar', v_enrollment.amount_sar,
      'status', v_enrollment.status,
      'enrolled_at', v_enrollment.enrolled_at
    ) end
  );
end;
$$;

revoke all on function public.get_my_private_tutoring_status() from public;
grant execute on function public.get_my_private_tutoring_status() to authenticated;

-- 7) Authenticated Student RPC: book free first trial session (Sun-Wed 7:00-8:00 PM Saudi)
create or replace function public.book_private_tutoring_trial(
  p_slot_date date,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_riyadh_now timestamp := timezone('Asia/Riyadh', now());
  v_min_date date;
  v_max_date date;
  v_clean_phone text;
  v_booking public.private_tutoring_bookings%rowtype;
  v_day_name text;
  v_owner record;
begin
  if v_uid is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select p.id, p.full_name, p.email, p.phone, p.role, p.is_active
  into v_profile
  from public.profiles p
  where p.id = v_uid;

  if v_profile.id is null or v_profile.is_active is not true or v_profile.role <> 'student' then
    raise exception 'student_account_required' using errcode = '42501';
  end if;

  if p_slot_date is null or extract(dow from p_slot_date) not in (0, 1, 2, 3) then
    raise exception 'invalid_slot_day' using errcode = '22023';
  end if;

  v_min_date := v_riyadh_now::date + case when v_riyadh_now::time >= time '18:30:00' then 1 else 0 end;
  v_max_date := v_riyadh_now::date + 42;

  if p_slot_date < v_min_date or p_slot_date > v_max_date then
    raise exception 'invalid_slot_date' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.private_tutoring_bookings b
    where b.student_id = v_uid
      and b.status in ('booked', 'completed')
  ) then
    raise exception 'already_booked_trial' using errcode = '23505';
  end if;

  if exists (
    select 1
    from public.private_tutoring_bookings b
    where b.slot_date = p_slot_date
      and b.status in ('booked', 'completed')
  ) then
    raise exception 'slot_already_booked' using errcode = '23505';
  end if;

  v_clean_phone := left(regexp_replace(coalesce(nullif(trim(p_phone), ''), v_profile.phone, ''), '[^0-9+\-\s]', '', 'g'), 30);

  begin
    insert into public.private_tutoring_bookings (
      student_id,
      slot_date,
      slot_start_time,
      slot_end_time,
      status,
      student_name,
      student_email,
      student_phone
    ) values (
      v_uid,
      p_slot_date,
      time '19:00:00',
      time '20:00:00',
      'booked',
      coalesce(nullif(trim(v_profile.full_name), ''), 'طالب'),
      lower(trim(coalesce(v_profile.email, ''))),
      v_clean_phone
    )
    returning * into v_booking;
  exception
    when unique_violation then
      if exists (
        select 1
        from public.private_tutoring_bookings b
        where b.student_id = v_uid
          and b.status in ('booked', 'completed')
      ) then
        raise exception 'already_booked_trial' using errcode = '23505';
      else
        raise exception 'slot_already_booked' using errcode = '23505';
      end if;
  end;

  v_day_name := case extract(dow from p_slot_date)::integer
    when 0 then 'الأحد'
    when 1 then 'الاثنين'
    when 2 then 'الثلاثاء'
    when 3 then 'الأربعاء'
    else ''
  end;

  -- In-app notification for student
  insert into public.notifications (user_id, title, body, type, subject)
  values (
    v_uid,
    'تم تأكيد حجز الحصة المجانية مع المعلم',
    'تم حجز موعد الحصة المجانية الأولى يوم ' || v_day_name || ' ' || to_char(p_slot_date, 'YYYY-MM-DD') || ' من الساعة 7:00 إلى 8:00 مساءً بتوقيت السعودية. ستصلك تفاصيل المتابعة على بريدك الإلكتروني.',
    'success',
    'quantitative'
  );

  -- In-app notification for active platform owners
  for v_owner in
    select p.id
    from public.profiles p
    where p.role = 'admin'
      and p.staff_subject is null
      and p.is_active = true
  loop
    insert into public.notifications (user_id, title, body, type, subject)
    values (
      v_owner.id,
      'حجز جديد لحصة فردية مجانية',
      'حجز الطالب ' || v_booking.student_name || ' (' || v_booking.student_email || ') يوم ' || v_day_name || ' ' || to_char(p_slot_date, 'YYYY-MM-DD') || ' الساعة 7:00 - 8:00 مساءً بتوقيت السعودية.',
      'info',
      'quantitative'
    );
  end loop;

  return jsonb_build_object(
    'id', v_booking.id,
    'slot_date', v_booking.slot_date,
    'day_of_week', extract(dow from v_booking.slot_date)::integer,
    'start_time_label', '7:00 م',
    'end_time_label', '8:00 م',
    'status', v_booking.status,
    'zoom_url', v_booking.zoom_url,
    'teacher_notes', v_booking.teacher_notes,
    'student_name', v_booking.student_name,
    'student_email', v_booking.student_email,
    'student_phone', v_booking.student_phone,
    'created_at', v_booking.created_at
  );
end;
$$;

revoke all on function public.book_private_tutoring_trial(date, text) from public;
grant execute on function public.book_private_tutoring_trial(date, text) to authenticated;

-- 8) Owner-only Admin RPC: list all bookings & paid enrollments
create or replace function public.admin_list_private_tutoring()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'bookings', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', b.id,
          'student_id', b.student_id,
          'slot_date', b.slot_date,
          'day_of_week', extract(dow from b.slot_date)::integer,
          'status', b.status,
          'zoom_url', b.zoom_url,
          'teacher_notes', b.teacher_notes,
          'student_name', b.student_name,
          'student_email', b.student_email,
          'student_phone', b.student_phone,
          'created_at', b.created_at,
          'updated_at', b.updated_at,
          'is_enrolled', exists (
            select 1 from public.private_tutoring_enrollments e
            where e.student_id = b.student_id and e.status in ('active', 'completed')
          )
        )
        order by b.slot_date desc, b.created_at desc
      )
      from public.private_tutoring_bookings b
    ), '[]'::jsonb),
    'enrollments', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'student_id', e.student_id,
          'student_name', coalesce(p.full_name, ''),
          'student_email', coalesce(p.email, ''),
          'student_phone', coalesce(p.phone, ''),
          'amount_sar', e.amount_sar,
          'status', e.status,
          'enrolled_at', e.enrolled_at
        )
        order by e.enrolled_at desc
      )
      from public.private_tutoring_enrollments e
      left join public.profiles p on p.id = e.student_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_list_private_tutoring() from public;
grant execute on function public.admin_list_private_tutoring() to authenticated;

-- 9) Owner-only Admin RPC: update booking (status, zoom_url, teacher_notes)
create or replace function public.admin_update_private_tutoring_booking(
  p_booking_id uuid,
  p_status text default null,
  p_zoom_url text default null,
  p_teacher_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.private_tutoring_bookings%rowtype;
  v_updated public.private_tutoring_bookings%rowtype;
  v_next_status text;
  v_next_zoom text;
  v_next_notes text;
begin
  if not (select private.is_platform_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_existing
  from public.private_tutoring_bookings
  where id = p_booking_id;

  if v_existing.id is null then
    raise exception 'booking_not_found' using errcode = '22023';
  end if;

  v_next_status := coalesce(nullif(trim(p_status), ''), v_existing.status);
  if v_next_status not in ('booked', 'completed', 'cancelled') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  v_next_zoom := case when p_zoom_url is null then v_existing.zoom_url else left(trim(p_zoom_url), 2048) end;
  v_next_notes := case when p_teacher_notes is null then v_existing.teacher_notes else left(trim(p_teacher_notes), 2000) end;

  update public.private_tutoring_bookings
  set status = v_next_status,
      zoom_url = v_next_zoom,
      teacher_notes = v_next_notes,
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  -- Notify student in-app when Zoom link is added/changed or status updates
  if v_next_zoom <> '' and v_next_zoom is distinct from v_existing.zoom_url then
    insert into public.notifications (user_id, title, body, type, subject)
    values (
      v_updated.student_id,
      'تم إضافة رابط الحصة المجانية مع المعلم',
      'أضاف أ. علي مغربي رابط حضور حصتك المجانية ليوم ' || to_char(v_updated.slot_date, 'YYYY-MM-DD') || ' (7:00 - 8:00 مساءً بتوقيت السعودية). ادخل صفحة الكورس الفردي للانضمام.',
      'success',
      'quantitative'
    );
  elsif v_next_status = 'completed' and v_existing.status <> 'completed' then
    insert into public.notifications (user_id, title, body, type, subject)
    values (
      v_updated.student_id,
      'اكتملت حصتك المجانية مع المعلم',
      'سعدنا بلقائك في الحصة المجانية! يمكنك الآن إكمال اشتراكك في كورس التأسيس الفردي الخاص من صفحة الكورس الفردي.',
      'success',
      'quantitative'
    );
  elsif v_next_status = 'cancelled' and v_existing.status <> 'cancelled' then
    insert into public.notifications (user_id, title, body, type, subject)
    values (
      v_updated.student_id,
      'تحديث حول موعد الحصة المجانية',
      'تم إلغاء الموعد السابق ويمكنك حجز موعد آخر متاح من جدول الأحد إلى الأربعاء في صفحة الكورس الفردي.',
      'info',
      'quantitative'
    );
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'student_id', v_updated.student_id,
    'slot_date', v_updated.slot_date,
    'day_of_week', extract(dow from v_updated.slot_date)::integer,
    'status', v_updated.status,
    'zoom_url', v_updated.zoom_url,
    'teacher_notes', v_updated.teacher_notes,
    'student_name', v_updated.student_name,
    'student_email', v_updated.student_email,
    'student_phone', v_updated.student_phone,
    'updated_at', v_updated.updated_at
  );
end;
$$;

revoke all on function public.admin_update_private_tutoring_booking(uuid, text, text, text) from public;
grant execute on function public.admin_update_private_tutoring_booking(uuid, text, text, text) to authenticated;
