-- Open 3 free comprehensive Verbal sections (models 1..3) matching the 3 free
-- Quantitative Golden Sections (total 6 free sections: 3 Quant + 3 Verbal),
-- expose is_free flags in public course outline, and expose Verbal comprehensive catalog.

begin;

-- 1) Free Verbal sections (first 3 comprehensive models in بابا اللفظي), mirroring quiz_is_free_golden_section.
create or replace function public.quiz_is_free_verbal_section(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_quiz_id in (
      '8b291ceb-5079-4e48-86ed-81a2a6ad8351'::uuid, -- الاختبارات الشاملة - النموذج 1
      '441992bd-c6cb-4c63-9af1-4cd5bf87d609'::uuid, -- الاختبارات الشاملة - النموذج 2
      '49860b9b-c456-438e-9313-98788fc95cc3'::uuid  -- الاختبارات الشاملة - النموذج 3
    )
    and (
      (select auth.role()) = 'service_role'
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
      )
    )
    then exists (
      select 1
      from public.quizzes q
      join public.courses c on c.id = q.course_id
      where q.id = p_quiz_id
        and q.course_id = '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid
        and q.lesson_id is null
        and q.is_published = true
        and c.is_published = true
    )
    else false
  end;
$$;

revoke all on function public.quiz_is_free_verbal_section(uuid) from public, anon, authenticated;
grant execute on function public.quiz_is_free_verbal_section(uuid) to authenticated, service_role;

-- 2) Allow non-subscribed active students to see the 3 free Verbal sections via subject scope & quizzes_select.
create or replace function private.subject_content_allowed(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when scope.subject is not null then c.subject = scope.subject
      when c.subject = 'quantitative' then true
      when c.is_published is not true then false
      when private.verbal_course_access(c.id, c.parent_course_id) then true
      when not exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
      ) then false
      when p_type = 'course' then (
        exists (
          select 1
          from public.lessons l
          where l.course_id = c.id
            and l.is_published = true
            and l.is_free_preview = true
        )
        or c.id = '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid
      )
      when p_type = 'lesson' then exists (
        select 1
        from public.lessons l
        where l.id = p_id
          and l.is_published = true
          and l.is_free_preview = true
      )
      when p_type = 'video' then exists (
        select 1
        from public.lesson_videos v
        join public.lessons l on l.id = v.lesson_id
        where v.id = p_id
          and l.is_published = true
          and l.is_free_preview = true
      )
      when p_type = 'quiz' then (
        public.quiz_is_free_lesson_homework(p_id)
        or public.quiz_is_free_verbal_section(p_id)
      )
      else false
    end
    from public.courses c
    cross join (select private.current_staff_subject() as subject) scope
    where c.id = case p_type
      when 'course' then p_id
      when 'lesson' then (select l.course_id from public.lessons l where l.id = p_id)
      when 'video' then (select l.course_id from public.lesson_videos v join public.lessons l on l.id = v.lesson_id where v.id = p_id)
      when 'quiz' then (select q.course_id from public.quizzes q where q.id = p_id)
    end
  ), false)
$$;

drop policy if exists quizzes_read_free_verbal on public.quizzes;
create policy quizzes_read_free_verbal on public.quizzes
  for select to authenticated
  using (
    is_published = true
    and course_id = '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid
    and public.quiz_is_free_verbal_section(id)
  );

-- 3) Catalog RPC for Verbal comprehensive sections (mirrors get_golden_section_catalog).
create or replace function public.get_verbal_comprehensive_catalog()
returns table(id uuid, title text, is_free boolean, can_access boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with viewer as (
    select p.id, public.has_active_course_access(p.id, '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid) as subscribed
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
  )
  select
    q.id,
    q.title,
    access.is_free,
    (viewer.subscribed or access.is_free) as can_access
  from viewer
  cross join public.quizzes q
  join public.courses c on c.id = q.course_id
  cross join lateral (select public.quiz_is_free_verbal_section(q.id) as is_free) access
  where q.course_id = '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid
    and q.lesson_id is null
    and q.is_published = true
    and c.is_published = true
    and q.title like 'الاختبارات الشاملة%'
  order by q.created_at, q.id;
$$;

revoke all on function public.get_verbal_comprehensive_catalog() from public, anon, authenticated;
grant execute on function public.get_verbal_comprehensive_catalog() to authenticated;

-- 4) Update student quiz RPCs to include quiz_is_free_verbal_section(q.id).
create or replace function public.get_available_quizzes_for_student()
returns table(
  id uuid,
  title text,
  description text,
  course_id uuid,
  course_title text,
  lesson_id uuid,
  lesson_title text,
  time_limit_minutes integer,
  total_marks integer,
  pass_marks integer,
  question_count bigint,
  attempt_count bigint,
  best_percentage integer,
  last_result_id uuid,
  last_score integer,
  last_total_marks integer,
  last_passed boolean,
  last_taken_at timestamp with time zone
)
language plpgsql
security definer
set search_path = ''
as $function$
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
      or public.quiz_is_free_verbal_section(q.id)
    )
  order by c.created_at, q.created_at, q.id;
end;
$function$;

create or replace function public.get_quiz_questions_for_student(p_quiz_id uuid)
returns table(
  id uuid,
  quiz_id uuid,
  question_text text,
  option_a text,
  option_b text,
  option_c text,
  option_d text,
  marks integer,
  order_index integer,
  question_image_url text,
  question_link_url text,
  question_link_text text,
  explanation_video_id text
)
language plpgsql
security definer
set search_path = ''
as $function$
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
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id
  order by qq.order_index, qq.id;
end;
$function$;

create or replace function public.submit_quiz_attempt(p_quiz_id uuid, p_answers jsonb)
returns setof public.quiz_results
language plpgsql
security definer
set search_path = ''
as $function$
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

create or replace function public.get_video_playback_access(p_student_id uuid, p_course_id uuid, p_video_id text)
returns text
language plpgsql
stable
set search_path = ''
as $function$
declare
  matching_videos bigint;
  free_preview boolean;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_student_id and p.role = 'student' and coalesce(p.is_active, true)
  ) then
    return 'student_required';
  end if;

  perform 1
  from public.courses c where c.id = p_course_id and c.is_published;
  if not found then
    return 'unavailable';
  end if;

  select count(*), coalesce(bool_or(l.is_free_preview), false)
  into matching_videos, free_preview
  from public.lessons l
  where l.course_id = p_course_id and l.is_published and l.video_id = p_video_id;

  if matching_videos = 0 then
    select count(*), coalesce(bool_or(l.is_free_preview), false)
    into matching_videos, free_preview
    from public.lesson_videos v
    join public.lessons l on l.id = v.lesson_id
    where l.course_id = p_course_id and l.is_published and v.video_id = p_video_id;
  end if;

  if matching_videos = 0 then
    select count(*), coalesce(bool_or(
      case when p_course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e' then
        public.quiz_is_free_golden_section(q.id)
      else
        public.quiz_is_free_lesson_homework(q.id)
        or public.quiz_is_free_verbal_section(q.id)
      end
    ), false)
    into matching_videos, free_preview
    from public.quiz_questions question
    join public.quizzes q on q.id = question.quiz_id
    where q.course_id = p_course_id and q.is_published
      and question.explanation_video_id = p_video_id;
  end if;

  if matching_videos = 0 and p_course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e' then
    select count(*), coalesce(bool_or(public.quiz_is_free_golden_section(q.id)), false)
    into matching_videos, free_preview
    from public.quizzes q
    where q.course_id = p_course_id and q.lesson_id is null and q.is_published
      and q.section_video_id = p_video_id;
  end if;

  if matching_videos = 0 then return 'unavailable'; end if;
  if free_preview
    or public.has_active_course_access(p_student_id, p_course_id) then
    return 'allowed';
  end if;
  return 'enrollment_required';
end;
$function$;

-- 5) Expose is_free flag on quizzes in get_course_public_outline (for both guests and students).
create or replace function public.get_course_public_outline(p_course_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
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
  where q.course_id = any(v_course_ids)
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

commit;
