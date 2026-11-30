begin;

-- The free places belong to the three existing sections, not to whatever is
-- left after a section is unpublished or removed.
create function public.quiz_is_free_golden_section(p_quiz_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_quiz_id in ('f3479d87-c9b8-43e7-ba99-3964cd2d745c', '65af662c-0e04-4234-aab9-796b165bfabd', '3da9f1d8-cfce-496e-be0e-8a9f5a0f0b44')
      and (
        (select auth.role()) = 'service_role'
        or exists (select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.role = 'student' and p.is_active)
      )
    then exists (
      select 1 from public.quizzes q join public.courses c on c.id = q.course_id
      where q.id = p_quiz_id and q.course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e'
        and q.lesson_id is null and q.is_published and c.is_published
    )
    else false
  end;
$$;
revoke all on function public.quiz_is_free_golden_section(uuid) from public, anon, authenticated;
grant execute on function public.quiz_is_free_golden_section(uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_active_course_access(p_student_id uuid, p_course_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    case
      when p_student_id is null or p_course_id is null then false
      when not (
        p_student_id = auth.uid()
        or auth.role() = 'service_role'
        or coalesce(public.auth_role(), '') = any (
          array['admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager']
        )
      ) then false
      else exists (
        select 1
        from public.courses c
        where c.id = p_course_id
          and c.is_published = true
          and (
            (
              c.price = 0
              and c.id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e'
              and not exists (
                select 1
                from public.courses child
                where child.parent_course_id = c.id
              )
            )
            or exists (
              select 1
              from public.enrollments e
              where e.student_id = p_student_id
                and e.payment_status = 'paid'
                and (e.expires_at is null or e.expires_at > now())
                and (
                  e.course_id = c.id
                  or e.course_id = c.parent_course_id
                )
            )
          )
      )
    end,
    false
  );
$function$;

create policy quizzes_hide_golden_from_guests on public.quizzes as restrictive
  for select to anon using (course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e');

create policy quizzes_require_golden_access on public.quizzes as restrictive
  for select to authenticated
  using (
    course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e'
    or public.auth_role() in ('admin', 'teacher', 'quiz_manager')
    or (is_published and (
      public.has_active_course_access((select auth.uid()), course_id)
      or (
        public.quiz_is_free_golden_section(id)
      )
    ))
  );

create policy quizzes_read_free_golden on public.quizzes
  for select to authenticated
  using (is_published and course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e'
    and public.quiz_is_free_golden_section(id));

create function public.get_golden_section_catalog()
returns table(id uuid, title text, is_free boolean, can_access boolean)
language sql stable security definer set search_path = ''
as $$
  with viewer as (
    select p.id, public.has_active_course_access(p.id, '6aab68b7-eab2-401f-b98e-8f7e9689835e') as subscribed
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
  )
  select q.id, q.title, public.quiz_is_free_golden_section(q.id),
    (viewer.subscribed or public.quiz_is_free_golden_section(q.id))
  from viewer cross join public.quizzes q
  join public.courses c on c.id = q.course_id
  where q.course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e' and q.lesson_id is null and q.is_published and c.is_published
  order by q.created_at, q.id;
$$;
revoke all on function public.get_golden_section_catalog() from public, anon, authenticated;
grant execute on function public.get_golden_section_catalog() to authenticated;

CREATE OR REPLACE FUNCTION public.get_available_quizzes_for_student()
 RETURNS TABLE(id uuid, title text, description text, course_id uuid, course_title text, lesson_id uuid, lesson_title text, time_limit_minutes integer, total_marks integer, pass_marks integer, question_count bigint, attempt_count bigint, best_percentage integer, last_result_id uuid, last_score integer, last_total_marks integer, last_passed boolean, last_taken_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if coalesce(public.auth_role(), '') <> 'student' then
    raise exception 'student account required' using errcode = '42501';
  end if;

  return query
  select
    q.id,
    q.title,
    coalesce(q.description, ''),
    q.course_id,
    c.title,
    q.lesson_id,
    l.title,
    q.time_limit_minutes,
    coalesce(q.total_marks, 0),
    coalesce(q.pass_marks, 0),
    coalesce(question_stats.question_count, 0),
    coalesce(result_stats.attempt_count, 0),
    result_stats.best_percentage,
    latest_result.id,
    latest_result.score,
    latest_result.total_marks,
    latest_result.passed,
    latest_result.taken_at
  from public.quizzes q
  join public.courses c on c.id = q.course_id
  left join public.lessons l on l.id = q.lesson_id
  left join lateral (
    select count(*)::bigint as question_count
    from public.quiz_questions qq
    where qq.quiz_id = q.id
  ) question_stats on true
  left join lateral (
    select
      count(*)::bigint as attempt_count,
      max(
        case
          when qr.total_marks > 0
            then round((qr.score::numeric / qr.total_marks::numeric) * 100)::integer
          else 0
        end
      )::integer as best_percentage
    from public.quiz_results qr
    where qr.quiz_id = q.id
      and qr.student_id = v_user_id
  ) result_stats on true
  left join lateral (
    select qr.id, qr.score, qr.total_marks, qr.passed, qr.taken_at
    from public.quiz_results qr
    where qr.quiz_id = q.id
      and qr.student_id = v_user_id
    order by qr.taken_at desc, qr.id desc
    limit 1
  ) latest_result on true
  where q.is_published = true
    and c.is_published = true
    and (
      public.has_active_course_access(v_user_id, q.course_id)
      or (q.course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e' and public.quiz_is_free_lesson_homework(q.id))
      or public.quiz_is_free_golden_section(q.id)
    )
  order by c.created_at, q.created_at, q.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_quiz_questions_for_student(p_quiz_id uuid)
 RETURNS TABLE(id uuid, quiz_id uuid, question_text text, option_a text, option_b text, option_c text, option_d text, marks integer, order_index integer, question_image_url text, question_link_url text, question_link_text text, explanation_video_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not (
    exists (
      select 1
      from public.quizzes q
      join public.courses c on c.id = q.course_id
      where q.id = p_quiz_id
        and q.is_published = true
        and c.is_published = true
        and (
          public.has_active_course_access(auth.uid(), q.course_id)
          or public.quiz_is_free_golden_section(q.id)
          or (q.course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e' and public.quiz_is_free_lesson_homework(q.id))
        )
    )
  ) and coalesce(public.auth_role(), '') not in ('admin', 'teacher', 'quiz_manager') then
    raise exception 'quiz is not available for this account' using errcode = '42501';
  end if;

  return query
  select
    qq.id,
    qq.quiz_id,
    qq.question_text,
    qq.option_a,
    qq.option_b,
    qq.option_c,
    qq.option_d,
    coalesce(qq.marks, 1),
    coalesce(qq.order_index, 0),
    qq.question_image_url,
    qq.question_link_url,
    qq.question_link_text,
    qq.explanation_video_id
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id
  order by qq.order_index, qq.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_quiz_attempt(p_quiz_id uuid, p_answers jsonb)
 RETURNS SETOF quiz_results
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_pass_marks integer;
  v_total_marks integer;
  v_score integer;
  v_result_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if coalesce(public.auth_role(), '') <> 'student' then
    raise exception 'student account required' using errcode = '42501';
  end if;

  select
    coalesce(q.pass_marks, 0),
    coalesce(
      (
        select sum(coalesce(qq.marks, 1))::integer
        from public.quiz_questions qq
        where qq.quiz_id = q.id
      ),
      0
    )
  into v_pass_marks, v_total_marks
  from public.quizzes q
  join public.courses c on c.id = q.course_id
  where q.id = p_quiz_id
    and q.is_published = true
    and c.is_published = true
    and (
      public.has_active_course_access(v_user_id, q.course_id)
      or (q.course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e' and public.quiz_is_free_lesson_homework(q.id))
      or public.quiz_is_free_golden_section(q.id)
    );

  if not found then
    raise exception 'quiz is not available for this account' using errcode = '42501';
  end if;

  if v_total_marks <= 0 then
    raise exception 'quiz has no questions' using errcode = '22023';
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'answers must be a JSON object' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_each_text(p_answers) answer
    where answer.value not in ('a', 'b', 'c', 'd')
  ) then
    raise exception 'invalid answer value' using errcode = '22023';
  end if;

  select coalesce(sum(coalesce(qq.marks, 1)), 0)::integer
  into v_score
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id
    and p_answers ->> qq.id::text = qq.correct_answer;

  insert into public.quiz_results (
    student_id,
    quiz_id,
    score,
    total_marks,
    passed,
    answers
  )
  values (
    v_user_id,
    p_quiz_id,
    v_score,
    v_total_marks,
    v_score >= v_pass_marks,
    p_answers
  )
  returning id into v_result_id;

  return query
  select qr.*
  from public.quiz_results qr
  where qr.id = v_result_id;
end;
$function$;

-- Independent from paid course enrolments, so joining the Zoom course
-- cannot grant access to paid Golden Sections.
create table public.golden_live_registrations (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  registered_at timestamptz not null default now()
);
alter table public.golden_live_registrations enable row level security;
revoke all on public.golden_live_registrations from public, anon, authenticated;
grant select, insert (student_id) on public.golden_live_registrations to authenticated;
create policy golden_live_registration_read_own on public.golden_live_registrations
  for select to authenticated using (student_id = (select auth.uid()));
create policy golden_live_registration_insert_own on public.golden_live_registrations
  for insert to authenticated with check (
    student_id = (select auth.uid()) and exists (
      select 1 from public.profiles p
      where p.id = student_id and p.role = 'student' and p.is_active
    )
  );

create table public.golden_live_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 160),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  zoom_url text not null check (
    length(zoom_url) <= 2048
    and zoom_url ~ '^https://([a-zA-Z0-9-]+[.])*zoom[.]us/(j|w|my|meeting/register|webinar/register)/[^[:space:]]+$'
  ),
  is_published boolean not null default false
);
alter table public.golden_live_sessions enable row level security;
revoke all on public.golden_live_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.golden_live_sessions to authenticated;
create policy golden_live_sessions_manage on public.golden_live_sessions
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active));
create policy golden_live_sessions_read_registered on public.golden_live_sessions
  for select to authenticated using (
    is_published and ends_at > now()
    and exists (
      select 1 from public.golden_live_registrations r
      join public.profiles p on p.id = r.student_id
      where r.student_id = (select auth.uid()) and p.role = 'student' and p.is_active
    )
  );

commit;
