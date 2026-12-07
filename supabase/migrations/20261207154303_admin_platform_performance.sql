create function public.admin_platform_performance(p_days integer)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Riyadh')::date;
  first_day date;
  since_at timestamptz;
  until_at timestamptz;
  report jsonb;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
      and p.is_active and p.staff_subject is null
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
  registrations as (
    select (p.created_at at time zone 'Asia/Riyadh')::date as day, count(*) as total
    from public.profiles p
    where p.role = 'student' and p.created_at >= since_at and p.created_at < until_at
    group by 1
  ),
  attempts as (
    select r.student_id, r.passed, r.taken_at, q.course_id
    from public.quiz_results r
    join public.quizzes q on q.id = r.quiz_id
    where r.taken_at >= since_at and r.taken_at < until_at
  ),
  quiz_days as (
    select (taken_at at time zone 'Asia/Riyadh')::date as day, count(*) as total
    from attempts group by 1
  ),
  watches as (
    select p.student_id, l.course_id
    from public.lesson_progress p
    join public.lessons l on l.id = p.lesson_id
    where p.last_watched_at >= since_at and p.last_watched_at < until_at
      and (p.watch_percentage > 0 or p.last_position_seconds > 0 or p.completed)
  ),
  payments as (
    select p.paid_at, p.amount_minor, upper(p.currency) as currency
    from public.payment_attempts p
    where p.provider = 'paymob' and p.status = 'paid' and p.amount_minor > 0
      and p.paid_at >= since_at and p.paid_at < until_at
  ),
  payment_days as (
    select (paid_at at time zone 'Asia/Riyadh')::date as day, count(*) as total
    from payments group by 1
  ),
  money as (
    select currency, sum(amount_minor) as amount_minor, count(*) as total
    from payments group by currency
  ),
  active_subscriptions as (
    select e.student_id from public.enrollments e
    where e.payment_status = 'paid' and (e.expires_at is null or e.expires_at > now())
  ),
  watched_courses as (
    select course_id, count(distinct student_id) as students from watches group by course_id
  ),
  attempted_courses as (
    select course_id, count(*) as total, count(*) filter (where passed) as passed
    from attempts group by course_id
  ),
  course_totals as (
    select c.id, c.title, c.subject, coalesce(w.students, 0) as viewers,
      coalesce(a.total, 0) as attempts, coalesce(a.passed, 0) as passed
    from public.courses c
    left join watched_courses w on w.course_id = c.id
    left join attempted_courses a on a.course_id = c.id
    where w.course_id is not null or a.course_id is not null
  )
  select jsonb_build_object(
    'period', jsonb_build_object('start', first_day, 'end', today),
    'registrations', (select coalesce(sum(total), 0) from registrations),
    'viewers', (select count(distinct student_id) from watches),
    'attempts', (select count(*) from attempts),
    'activeSubscribers', (select count(distinct student_id) from active_subscriptions),
    'confirmedPayments', (select count(*) from payments),
    'money', (select coalesce(jsonb_agg(to_jsonb(m) order by m.currency), '[]'::jsonb) from money m),
    'courses', (select coalesce(jsonb_agg(to_jsonb(c) order by c.viewers desc, c.attempts desc, c.title), '[]'::jsonb) from course_totals c),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'date', d.day, 'registrations', coalesce(r.total, 0),
        'attempts', coalesce(q.total, 0), 'payments', coalesce(p.total, 0)
      ) order by d.day)
      from (select first_day + i as day from generate_series(0, p_days - 1) as series(i)) d
      left join registrations r on r.day = d.day
      left join quiz_days q on q.day = d.day
      left join payment_days p on p.day = d.day
    )
  ) into report;
  return report;
end;
$$;

revoke execute on function public.admin_platform_performance(integer) from public, anon;
grant execute on function public.admin_platform_performance(integer) to authenticated;
