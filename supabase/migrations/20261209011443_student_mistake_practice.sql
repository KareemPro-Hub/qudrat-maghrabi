create table private.student_mistake_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  question_ids uuid[] not null check (cardinality(question_ids) > 0),
  created_at timestamptz not null default clock_timestamp(),
  submitted_at timestamptz,
  score integer,
  review jsonb,
  check ((submitted_at is null and score is null and review is null)
    or (submitted_at is not null and score between 0 and cardinality(question_ids)
      and jsonb_typeof(review) = 'array'))
);

alter table private.student_mistake_attempts enable row level security;
revoke all on private.student_mistake_attempts from public, anon, authenticated;
create index student_mistake_attempts_by_student
  on private.student_mistake_attempts (student_id, created_at desc);

create function private.mistake_student()
returns uuid language plpgsql stable set search_path = '' as $$
declare
  student uuid := auth.uid();
begin
  if student is null or not exists (
    select 1 from public.profiles p where p.id = student and p.role = 'student' and p.is_active
  ) then
    raise exception 'Active student required' using errcode = '42501';
  end if;
  return student;
end;
$$;

create function private.mistake_quiz_allowed(student uuid, quiz uuid, course uuid)
returns boolean language sql stable set search_path = '' as $$
  select private.subject_content_allowed('quiz', quiz)
    and (public.has_active_course_access(student, course)
      or public.quiz_is_free_golden_section(quiz)
      or (course <> '6aab68b7-eab2-401f-b98e-8f7e9689835e'::uuid and public.quiz_is_free_lesson_homework(quiz)))
$$;

-- The newest answered event determines the status. An older wrong answer keeps
-- the question in the bank, even after a later correct answer moves it to review.
create function private.student_mistake_status(student uuid)
returns table(question_id uuid, corrected boolean)
language sql stable set search_path = '' as $$
  with events as (
    select qq.id as question_id, qr.taken_at as answered_at, qr.id as attempt_id,
      (qr.answers ->> qq.id::text) = qq.correct_answer as correct
    from public.quiz_results qr
    join public.quiz_questions qq on qq.quiz_id = qr.quiz_id
    where qr.student_id = student and qr.answers ->> qq.id::text in ('a','b','c','d')
    union all
    select (q ->> 'id')::uuid, a.submitted_at, a.id, (q ->> 'correct')::boolean
    from private.student_mistake_attempts a
    cross join lateral jsonb_array_elements(a.review) q
    where a.student_id = student and a.submitted_at is not null
  ), ranked as (
    select events.*, bool_or(not correct) over (partition by events.question_id) as was_wrong,
      row_number() over (partition by events.question_id order by answered_at desc nulls last, attempt_id desc) as seq
    from events
  )
  select ranked.question_id, correct from ranked where seq = 1 and was_wrong
$$;

create function private.mistake_question_payload(question public.quiz_questions, course uuid)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', question.id, 'course_id', course, 'text', question.question_text,
    'image', question.question_image_url, 'link', question.question_link_url,
    'link_text', question.question_link_text,
    'options', jsonb_build_object('a',question.option_a,'b',question.option_b,'c',question.option_c,'d',question.option_d))
$$;

create function public.get_student_mistakes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  student uuid := private.mistake_student();
  items jsonb;
begin
  with eligible_quizzes as materialized (
    select distinct q.id, q.title, c.id as course_id, c.title as course_title, c.subject
    from public.quiz_results qr
    join public.quizzes q on q.id = qr.quiz_id and q.is_published
    join public.courses c on c.id = q.course_id and c.is_published
    where qr.student_id = student and c.subject in ('quantitative','verbal')
      and private.mistake_quiz_allowed(student,q.id,c.id)
  )
  select coalesce(jsonb_agg(
      private.mistake_question_payload(qq, e.course_id) ||
      jsonb_build_object('quiz_title',e.title,'course_title',e.course_title,'subject',e.subject,'corrected',s.corrected)
      order by e.course_title,e.title,qq.order_index,qq.id), '[]'::jsonb)
  into items
  from private.student_mistake_status(student) s
  join public.quiz_questions qq on qq.id = s.question_id
  join eligible_quizzes e on e.id = qq.quiz_id;
  return items;
end;
$$;

create function public.start_mistake_practice(p_question_ids uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  student uuid := private.mistake_student();
  attempt_id uuid;
  allowed_count int;
begin
  if coalesce(cardinality(p_question_ids),0) = 0 then
    raise exception 'Select at least one mistake' using errcode = '22023';
  end if;
  select count(*) into allowed_count
  from private.student_mistake_status(student) s
  join public.quiz_questions qq on qq.id = s.question_id
  join public.quizzes q on q.id = qq.quiz_id and q.is_published
  join public.courses c on c.id = q.course_id and c.is_published
  where qq.id = any(p_question_ids) and not s.corrected and c.subject in ('quantitative','verbal')
    and private.mistake_quiz_allowed(student,q.id,c.id);
  if allowed_count <> cardinality(p_question_ids) then
    raise exception 'Selection no longer available' using errcode = '22023';
  end if;
  insert into private.student_mistake_attempts (student_id,question_ids)
    values (student,p_question_ids) returning id into attempt_id;
  return attempt_id;
end;
$$;

create function public.get_mistake_practice(p_attempt_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  student uuid := private.mistake_student();
  attempt private.student_mistake_attempts%rowtype;
  items jsonb;
begin
  if p_attempt_id is null then
    select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'created_at',a.created_at,
      'submitted_at',a.submitted_at,'score',a.score,'total',cardinality(a.question_ids))
      order by a.created_at desc, a.id desc), '[]'::jsonb) into items
    from private.student_mistake_attempts a where a.student_id = student;
    return items;
  end if;

  select a.* into attempt from private.student_mistake_attempts a
    where a.id = p_attempt_id and a.student_id = student;
  if not found then raise exception 'Practice unavailable' using errcode = '42501'; end if;

  if attempt.submitted_at is null then
    select coalesce(jsonb_agg(private.mistake_question_payload(qq,c.id) order by selected.position), '[]'::jsonb)
    into items
    from unnest(attempt.question_ids) with ordinality selected(id,position)
    join public.quiz_questions qq on qq.id = selected.id
    join public.quizzes q on q.id = qq.quiz_id and q.is_published
    join public.courses c on c.id = q.course_id and c.is_published
    where private.mistake_quiz_allowed(student,q.id,c.id);
  else
    select coalesce(jsonb_agg(r.item order by r.position), '[]'::jsonb)
    into items
    from jsonb_array_elements(attempt.review) with ordinality r(item,position)
    join public.quizzes q on q.id = (r.item ->> 'quiz_id')::uuid and q.is_published
    join public.courses c on c.id = q.course_id and c.is_published
    where private.mistake_quiz_allowed(student,q.id,c.id);
  end if;

  return jsonb_build_object('id',attempt.id,'submitted_at',attempt.submitted_at,
    'score',attempt.score,'total',cardinality(attempt.question_ids),'items',items);
end;
$$;

create function public.submit_mistake_practice(p_attempt_id uuid,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  student uuid := private.mistake_student();
  attempt private.student_mistake_attempts%rowtype;
  items jsonb;
  grade int;
begin
  select a.* into attempt from private.student_mistake_attempts a
    where a.id = p_attempt_id and a.student_id = student for update;
  if not found then raise exception 'Practice unavailable' using errcode = '42501'; end if;
  if attempt.submitted_at is not null then
    return public.get_mistake_practice(p_attempt_id);
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Invalid answers' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_each_text(p_answers)) <> cardinality(attempt.question_ids) or exists (
    select 1 from unnest(attempt.question_ids) selected(id)
    where coalesce(p_answers ->> selected.id::text,'') not in ('a','b','c','d')
  ) then
    raise exception 'Answer all questions' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(private.mistake_question_payload(qq,c.id) ||
     jsonb_build_object('quiz_id',q.id,'selected',p_answers ->> qq.id::text,
       'answer',qq.correct_answer,'correct', (p_answers ->> qq.id::text) = qq.correct_answer,
       'explanation',qq.explanation,'video_id',qq.explanation_video_id)
     order by selected.position), '[]'::jsonb),
     count(*) filter (where (p_answers ->> qq.id::text) = qq.correct_answer)
  into items, grade
  from unnest(attempt.question_ids) with ordinality selected(id,position)
  join public.quiz_questions qq on qq.id = selected.id
  join public.quizzes q on q.id = qq.quiz_id and q.is_published
  join public.courses c on c.id = q.course_id and c.is_published
  where private.mistake_quiz_allowed(student,q.id,c.id);
  if jsonb_array_length(items) <> cardinality(attempt.question_ids) then
    raise exception 'Questions no longer available' using errcode = '42501';
  end if;

  update private.student_mistake_attempts set submitted_at = clock_timestamp(),score = grade,review = items
    where id = attempt.id;
  return public.get_mistake_practice(p_attempt_id);
end;
$$;

revoke all on function private.mistake_student(), private.mistake_quiz_allowed(uuid,uuid,uuid),
  private.student_mistake_status(uuid), private.mistake_question_payload(public.quiz_questions,uuid)
  from public, anon, authenticated;
revoke all on function public.get_student_mistakes(), public.start_mistake_practice(uuid[]),
  public.get_mistake_practice(uuid), public.submit_mistake_practice(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.get_student_mistakes(), public.start_mistake_practice(uuid[]),
  public.get_mistake_practice(uuid), public.submit_mistake_practice(uuid,jsonb) to authenticated;
