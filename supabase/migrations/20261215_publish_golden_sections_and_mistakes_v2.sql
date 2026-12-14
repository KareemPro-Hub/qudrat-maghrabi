-- 1) Publish all remaining Golden Sections (11..50) that have questions.
update public.quizzes
set is_published = true
where course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e'
  and lesson_id is null
  and is_published = false
  and exists (
    select 1 from public.quiz_questions qq where qq.quiz_id = quizzes.id
  );

-- 2) Student-controlled deletion of succeeded (corrected) mistakes.
--    If a student later answers the same question wrong again (latest_wrong_at > dismissed_at),
--    it automatically reappears in their mistakes bank.
create table if not exists private.student_dismissed_mistakes (
  student_id uuid not null references public.profiles(id) on delete cascade,
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  dismissed_at timestamptz not null default clock_timestamp(),
  primary key (student_id, question_id)
);

alter table private.student_dismissed_mistakes enable row level security;
revoke all on private.student_dismissed_mistakes from public, anon, authenticated;

-- 3) Include wrong + unanswered questions from regular quizzes AND finished Golden Simulations,
--    plus mistake practice retries, while respecting student-initiated deletions of corrected questions.
create or replace function private.student_mistake_status(student uuid)
returns table(question_id uuid, corrected boolean)
language sql stable set search_path = '' as $$
  with events as (
    -- Regular quizzes (both wrong choices and unanswered/blank questions count as wrong)
    select
      qq.id as question_id,
      qr.taken_at as answered_at,
      qr.id as attempt_id,
      coalesce(qr.answers ->> qq.id::text, '') = qq.correct_answer as correct
    from public.quiz_results qr
    join public.quiz_questions qq on qq.quiz_id = qr.quiz_id
    where qr.student_id = student

    union all

    -- Finished Golden Simulation attempts (wrong + unanswered questions)
    select
      (q ->> 'id')::uuid as question_id,
      gs.finished_at as answered_at,
      gs.id as attempt_id,
      coalesce(gs.answers ->> (q ->> 'id'), '') = (q ->> 'answer') as correct
    from private.golden_simulation_attempts gs
    cross join lateral jsonb_array_elements(gs.questions) q
    where gs.student_id = student
      and gs.finished_at is not null
      and (q ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'

    union all

    -- Submitted mistake practice attempts
    select
      (q ->> 'id')::uuid as question_id,
      a.submitted_at as answered_at,
      a.id as attempt_id,
      (q ->> 'correct')::boolean as correct
    from private.student_mistake_attempts a
    cross join lateral jsonb_array_elements(a.review) q
    where a.student_id = student
      and a.submitted_at is not null
  ),
  ranked as (
    select
      events.*,
      bool_or(not events.correct) over (partition by events.question_id) as was_wrong,
      max(events.answered_at) filter (where not events.correct) over (partition by events.question_id) as latest_wrong_at,
      row_number() over (partition by events.question_id order by events.answered_at desc nulls last, events.attempt_id desc) as seq
    from events
  )
  select ranked.question_id, ranked.correct
  from ranked
  left join private.student_dismissed_mistakes d
    on d.student_id = student
   and d.question_id = ranked.question_id
  where ranked.seq = 1
    and ranked.was_wrong
    and (
      d.dismissed_at is null
      or (ranked.latest_wrong_at is not null and ranked.latest_wrong_at > d.dismissed_at)
    );
$$;

-- 4) Return all eligible mistakes (including those from Golden Simulations),
--    with quiz_id included for exact per-section grouping and natural section order.
create or replace function public.get_student_mistakes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  student uuid := private.mistake_student();
  items jsonb;
begin
  select coalesce(
    jsonb_agg(
      private.mistake_question_payload(qq, c.id) ||
      jsonb_build_object(
        'quiz_id', q.id,
        'quiz_title', q.title,
        'course_title', c.title,
        'subject', c.subject,
        'corrected', s.corrected
      )
      order by c.subject, c.created_at, q.created_at, q.id, qq.order_index, qq.id
    ),
    '[]'::jsonb
  )
  into items
  from private.student_mistake_status(student) s
  join public.quiz_questions qq on qq.id = s.question_id
  join public.quizzes q on q.id = qq.quiz_id and q.is_published
  join public.courses c on c.id = q.course_id and c.is_published
  where c.subject in ('quantitative', 'verbal')
    and private.mistake_quiz_allowed(student, q.id, c.id);

  return items;
end;
$$;

-- 5) Allow starting mistake practice on any active mistake in the student's bank
--    (including succeeded questions the student chose to keep for re-practice),
--    deduplicating IDs safely while preserving order.
create or replace function public.start_mistake_practice(p_question_ids uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  student uuid := private.mistake_student();
  deduped_ids uuid[];
  attempt_id uuid;
  allowed_count int;
begin
  select array_agg(id order by first_pos)
  into deduped_ids
  from (
    select u.id, min(u.pos) as first_pos
    from unnest(coalesce(p_question_ids, array[]::uuid[])) with ordinality as u(id, pos)
    where u.id is not null
    group by u.id
  ) t;

  if coalesce(cardinality(deduped_ids), 0) = 0 then
    raise exception 'Select at least one mistake' using errcode = '22023';
  end if;

  select count(*) into allowed_count
  from private.student_mistake_status(student) s
  join public.quiz_questions qq on qq.id = s.question_id
  join public.quizzes q on q.id = qq.quiz_id and q.is_published
  join public.courses c on c.id = q.course_id and c.is_published
  where qq.id = any(deduped_ids)
    and c.subject in ('quantitative', 'verbal')
    and private.mistake_quiz_allowed(student, q.id, c.id);

  if allowed_count <> cardinality(deduped_ids) then
    raise exception 'Selection no longer available' using errcode = '22023';
  end if;

  insert into private.student_mistake_attempts (student_id, question_ids)
  values (student, deduped_ids)
  returning id into attempt_id;

  return attempt_id;
end;
$$;

-- 6) Optional student deletion of succeeded (corrected = true) questions.
create or replace function public.delete_corrected_mistakes(p_question_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  student uuid := private.mistake_student();
  deleted_count integer := 0;
begin
  if coalesce(cardinality(p_question_ids), 0) = 0 then
    return 0;
  end if;

  with eligible as (
    select s.question_id
    from private.student_mistake_status(student) s
    where s.question_id = any(p_question_ids)
      and s.corrected = true
  ),
  upserted as (
    insert into private.student_dismissed_mistakes (student_id, question_id, dismissed_at)
    select student, e.question_id, clock_timestamp()
    from eligible e
    on conflict (student_id, question_id) do update
    set dismissed_at = excluded.dismissed_at
    returning question_id
  )
  select count(*)::integer into deleted_count from upserted;

  return deleted_count;
end;
$$;

revoke all on function public.delete_corrected_mistakes(uuid[]) from public, anon, authenticated;
grant execute on function public.delete_corrected_mistakes(uuid[]) to authenticated;
