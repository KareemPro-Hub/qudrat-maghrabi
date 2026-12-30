-- Keep existing questions, attempts, answers, and pass thresholds. The old
-- untitled copy was verified against all ten images and keys of the powers quiz.
set local lock_timeout = '4s';

alter table public.quizzes add column if not exists archived_at timestamptz;
create policy quizzes_exclude_archived on public.quizzes
  as restrictive for select to anon, authenticated using (archived_at is null);

do $archive$
declare
  original public.quizzes%rowtype;
  duplicate public.quizzes%rowtype;
begin
  select q.* into strict duplicate from public.quizzes q
  join public.lessons l on l.id = q.lesson_id
  where q.title = 'ضرب وقسمة الجذور' and l.title = q.title
    and (q.created_at at time zone 'UTC')::date = date '2026-09-07'
    and coalesce(q.description,'') = '' and q.is_published;
  select q.* into strict original from public.quizzes q
  where q.title = 'ضرب وقسمة الأسس' and q.course_id = duplicate.course_id
    and (q.created_at at time zone 'UTC')::date = date '2026-09-11'
    and q.lesson_id is not null and q.is_published;

  if (select count(*) from public.quiz_questions where quiz_id=original.id) <> 10
    or (select count(*) from public.quiz_questions where quiz_id=duplicate.id) <> 10
    or (select count(distinct x.order_index) from public.quiz_questions x
        join public.quiz_questions y using (order_index)
        where x.quiz_id=duplicate.id and y.quiz_id=original.id
          and x.correct_answer=y.correct_answer and x.marks=y.marks) <> 10
  then raise exception 'Powers quiz changed. Check content first.'; end if;

  update public.quizzes set archived_at=now(), lesson_id=original.lesson_id,
    title='ضرب وقسمة الأسس (سجل المحاولات السابقة)'
  where id=duplicate.id;
end;
$archive$;

-- Authoring continues to use the original rows. All student paths use the
-- same filter, including both sampling stages and the scoring denominator.
create view private.ready_quiz_questions with (security_invoker=true) as
select qq.* from public.quiz_questions qq
where not (
  coalesce(btrim(qq.question_image_url),'') = ''
  and coalesce(btrim(qq.question_link_url),'') = ''
  and coalesce(btrim(qq.question_text),'') like 'السؤال %'
  and coalesce(btrim(qq.option_a),'')='أ' and coalesce(btrim(qq.option_b),'')='ب'
  and coalesce(btrim(qq.option_c),'')='ج' and coalesce(btrim(qq.option_d),'')='د'
);
revoke all on private.ready_quiz_questions from public, anon, authenticated;

-- Only the published, standalone quantitative golden sections. Never rewrite
-- past results, which have their own saved totals.
do $totals$
declare held int; affected int;
begin
  select count(*),count(distinct q.id) into held,affected
  from public.quiz_questions x join public.quizzes q on q.id=x.quiz_id
  join public.courses c on c.id=q.course_id
  where c.subject='quantitative' and c.title='الأقسام الذهبية'
    and q.lesson_id is null and q.is_published
    and not exists(select 1 from private.ready_quiz_questions y where y.id=x.id);
  if held<>18 or affected<>11 or
    (select count(*) from public.quiz_questions)-(select count(*) from private.ready_quiz_questions)<>held
  then raise exception 'Unexpected missing-image set. Recheck before publishing.'; end if;
  if exists (
    select 1 from public.quiz_results qr join public.quiz_questions x on x.quiz_id=qr.quiz_id
    where not exists(select 1 from private.ready_quiz_questions y where y.id=x.id)
  ) then raise exception 'Review attempts for affected sections first.'; end if;

  update public.quizzes q set total_marks=stats.points
  from (select qq.quiz_id,sum(coalesce(qq.marks,1))::integer as points
        from private.ready_quiz_questions qq group by qq.quiz_id) stats, public.courses c
  where stats.quiz_id=q.id and c.id=q.course_id and c.subject='quantitative'
    and c.title='الأقسام الذهبية' and q.lesson_id is null and q.is_published
    and stats.points >= q.pass_marks and q.total_marks is distinct from stats.points;
end;
$totals$;

-- When the teacher supplies missing images, keep totals in sync immediately.
create function private.sync_section_image_total() returns trigger
language plpgsql security definer set search_path='' as $sync$
begin
  update public.quizzes q set total_marks=stats.points
  from public.courses c, (select sum(coalesce(a.marks,1))::integer points
    from private.ready_quiz_questions a where a.quiz_id=new.quiz_id) stats
  where q.id=new.quiz_id and q.course_id=c.id and c.title='الأقسام الذهبية'
    and c.subject='quantitative' and q.lesson_id is null
    and stats.points >= q.pass_marks and q.total_marks is distinct from stats.points;
  return new;
end;
$sync$;
revoke all on function private.sync_section_image_total() from public, anon, authenticated;
create trigger sync_section_image_total after update of question_image_url,question_link_url
on public.quiz_questions for each row when (
 old.question_image_url is distinct from new.question_image_url or
 old.question_link_url is distinct from new.question_link_url)
execute function private.sync_section_image_total();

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
    from private.ready_quiz_questions qq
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
  where q.archived_at is null and q.is_published = true
    and c.is_published = true
    and (
      public.has_active_course_access(v_user_id, q.course_id)
      or (q.course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e' and public.quiz_is_free_lesson_homework(q.id))
      or public.quiz_is_free_golden_section(q.id)
      or public.quiz_is_free_verbal_section(q.id)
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
      where q.archived_at is null and q.id = p_quiz_id
        and q.is_published = true
        and c.is_published = true
        and (
          public.has_active_course_access(auth.uid(), q.course_id)
          or public.quiz_is_free_golden_section(q.id)
          or public.quiz_is_free_verbal_section(q.id)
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
  from private.ready_quiz_questions qq
  where qq.quiz_id = p_quiz_id
  order by qq.order_index, qq.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_quiz_review(p_quiz_id uuid, p_result_id uuid)
 RETURNS TABLE(id uuid, quiz_id uuid, question_text text, option_a text, option_b text, option_c text, option_d text, correct_answer text, marks integer, order_index integer, explanation text, explanation_video_id text, question_image_url text, question_link_url text, question_link_text text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists (
    select 1 from public.quiz_results qr
    where qr.id = p_result_id
      and qr.quiz_id = p_quiz_id
      and qr.student_id = auth.uid()
  ) then
    raise exception 'review is not available for this account' using errcode = '42501';
  end if;

  return query
  select qq.id, qq.quiz_id, qq.question_text,
         qq.option_a, qq.option_b, qq.option_c, qq.option_d,
         qq.correct_answer, coalesce(qq.marks, 1), coalesce(qq.order_index, 0),
         qq.explanation, qq.explanation_video_id,
         qq.question_image_url, qq.question_link_url, qq.question_link_text
  from private.ready_quiz_questions qq
  where qq.quiz_id = p_quiz_id
  order by qq.order_index, qq.id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.start_golden_simulation(p_subject text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  student uuid := private.golden_simulation_student();
  course constant uuid := case when p_subject = 'verbal'
    then '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid
    else '6aab68b7-eab2-401f-b98e-8f7e9689835e'::uuid end;
  attempt private.golden_simulation_attempts%rowtype;
  picked jsonb;
  sections int;
begin
  if not private.golden_simulation_access(student,p_subject) then
    raise exception 'Golden Sections access required' using errcode = '42501';
  end if;

  -- Serialize starts for the same student, including starts from multiple tabs.
  perform pg_advisory_xact_lock(hashtextextended('golden-simulation:' || student::text, 0));
  select a.* into attempt from private.golden_simulation_attempts a
    where a.student_id = student and a.subject = p_subject and a.finished_at is null for update;
  if found then
    if clock_timestamp() < attempt.deadline then return private.golden_simulation_payload(attempt); end if;
    update private.golden_simulation_attempts set finished_at = attempt.deadline where id = attempt.id;
  end if;

  with candidates as materialized (
    select q.id, q.title, random() as sample, count(*) as available
    from public.quizzes q
    join private.ready_quiz_questions qq on qq.quiz_id = q.id and qq.correct_answer in ('a','b','c','d')
    where q.archived_at is null and q.course_id = course and q.lesson_id is null and q.is_published
      and (p_subject = 'quantitative' or q.title ~ '^القسم الذهبي [0-9]{3} - ')
    group by q.id
    having count(*) >= case when p_subject = 'verbal' then 2 else 3 end
    order by sample limit 5
  ), section_order as (
    select c.*, row_number() over (order by (c.available >= 3) desc, c.sample) as n from candidates c
  ), selected as (
    select s.id as section_id, s.title as section_title, qq.*
    from section_order s
    cross join lateral (
      select p.id,p.question_text,p.question_image_url,p.option_a,p.option_b,p.option_c,p.option_d,
        p.correct_answer,p.explanation
      from private.ready_quiz_questions p where p.quiz_id = s.id and p.correct_answer in ('a','b','c','d')
      order by random() limit case when s.n = 1 then 3 else 2 end
    ) qq
  )
  select count(distinct section_id),jsonb_agg(jsonb_build_object(
    'id',id,'section_id',section_id,'section_title',section_title,
    'text',question_text,'image',question_image_url,
    'options',jsonb_build_object('a',option_a,'b',option_b,'c',option_c,'d',option_d),
    'answer',correct_answer,'explanation',explanation
  ) order by random()) into sections,picked from selected;
  if sections <> 5 or jsonb_array_length(picked) <> 11 then
    raise exception 'Fewer than five published sections available' using errcode = '22023';
  end if;

  insert into private.golden_simulation_attempts (student_id,subject,deadline,questions)
    values (student,p_subject,clock_timestamp()+interval '11 minutes',picked)
    returning * into attempt;
  return private.golden_simulation_payload(attempt);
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
        from private.ready_quiz_questions qq
        where qq.quiz_id = q.id
      ),
      0
    )
  into v_pass_marks, v_total_marks
  from public.quizzes q
  join public.courses c on c.id = q.course_id
  where q.archived_at is null and q.id = p_quiz_id
    and q.is_published = true
    and c.is_published = true
    and (
      public.has_active_course_access(v_user_id, q.course_id)
      or (q.course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e' and public.quiz_is_free_lesson_homework(q.id))
      or public.quiz_is_free_golden_section(q.id)
      or public.quiz_is_free_verbal_section(q.id)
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
  from private.ready_quiz_questions qq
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

CREATE OR REPLACE FUNCTION public.get_course_public_outline(p_course_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_course record;
  v_course_ids uuid[];
  v_children jsonb;
  v_chapters jsonb;
  v_lessons jsonb;
  v_quizzes jsonb;
begin
  select c.id, c.title, c.description, c.thumbnail_url, c.subject, c.price, c.currency, c.parent_course_id
    into v_course
  from public.courses c
  where c.id = p_course_id
    and c.is_published = true;

  if not found then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', ch.id,
        'title', ch.title,
        'description', ch.description,
        'thumbnail_url', ch.thumbnail_url,
        'subject', ch.subject,
        'order_index', ch.order_index
      ) order by ch.order_index asc, ch.created_at asc
    ),
    '[]'::jsonb
  )
  into v_children
  from public.courses ch
  where ch.parent_course_id = v_course.id
    and ch.is_published = true;

  select array_agg(id)
    into v_course_ids
  from (
    select v_course.id as id
    union
    select ch.id
    from public.courses ch
    where ch.parent_course_id = v_course.id
      and ch.is_published = true
  ) ids;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', cp.id,
        'course_id', cp.course_id,
        'title', cp.title,
        'order_index', cp.order_index
      ) order by cp.order_index asc, cp.created_at asc
    ),
    '[]'::jsonb
  )
  into v_chapters
  from public.chapters cp
  where cp.course_id = any(v_course_ids);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'course_id', l.course_id,
        'chapter_id', l.chapter_id,
        'chapter', l.chapter,
        'title', l.title,
        'order_index', l.order_index,
        'duration_minutes', l.duration_minutes,
        'thumbnail_url', l.thumbnail_url,
        'is_free_preview', coalesce(l.is_free_preview, false)
      ) order by l.order_index asc, l.created_at asc
    ),
    '[]'::jsonb
  )
  into v_lessons
  from public.lessons l
  where l.course_id = any(v_course_ids)
    and coalesce(l.is_published, true) = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'course_id', q.course_id,
        'lesson_id', q.lesson_id,
        'title', q.title,
        'is_free', (
          q.id in (
            'f3479d87-c9b8-43e7-ba99-3964cd2d745c'::uuid,
            '65af662c-0e04-4234-aab9-796b165bfabd'::uuid,
            '3da9f1d8-cfce-496e-be0e-8a9f5a0f0b44'::uuid,
            '8b291ceb-5079-4e48-86ed-81a2a6ad8351'::uuid,
            '441992bd-c6cb-4c63-9af1-4cd5bf87d609'::uuid,
            '49860b9b-c456-438e-9313-98788fc95cc3'::uuid
          )
          or public.quiz_is_free_lesson_homework(q.id)
        )
      ) order by q.created_at asc, q.id asc
    ),
    '[]'::jsonb
  )
  into v_quizzes
  from public.quizzes q
  where q.archived_at is null
    and q.course_id = any(v_course_ids)
    and q.is_published = true;

  return jsonb_build_object(
    'course', jsonb_build_object(
      'id', v_course.id,
      'title', v_course.title,
      'description', coalesce(v_course.description, ''),
      'thumbnail_url', v_course.thumbnail_url,
      'subject', v_course.subject,
      'price', v_course.price,
      'currency', coalesce(v_course.currency, 'SAR')
    ),
    'children', v_children,
    'chapters', v_chapters,
    'lessons', v_lessons,
    'quizzes', v_quizzes
  );
end;
$function$;

do $verify$
declare n int; ready int; bad int;
begin
  with counted as (
    select q.id, q.total_marks,q.pass_marks,count(qq.id) cnt,
      sum(coalesce(qq.marks,1)) as pts
    from public.quizzes q join public.courses c on q.course_id=c.id
    left join private.ready_quiz_questions qq on qq.quiz_id=q.id
    where c.subject='quantitative' and c.title='الأقسام الذهبية'
      and q.is_published and q.lesson_id is null and q.archived_at is null
    group by q.id
  )
  select count(*),sum(cnt),count(*) filter(where cnt<8 or pts<>total_marks or pass_marks<>6)
  into n,ready,bad from counted;
  if n<>50 or ready<>531 or bad<>0 then raise exception 'Section totals did not reconcile'; end if;
  if (select count(*) from public.quizzes where title='ضرب وقسمة الجذور' and archived_at is null)<>1
    or (select count(*) from public.quizzes where title='ضرب وقسمة الأسس' and archived_at is null)<>1
    or (select count(*) from public.quiz_results r join public.quizzes q on q.id=r.quiz_id where q.archived_at is not null) <> 1
  then raise exception 'Powers archive did not reconcile';end if;
end;
$verify$;
