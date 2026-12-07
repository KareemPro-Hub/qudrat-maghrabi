-- Safe read-only public outline RPC for /courses/:id.
-- Exposes ONLY non-secret syllabus metadata (course, sub-courses, chapter titles,
-- lesson titles/durations/free-preview flag, and quiz titles) for published courses
-- across BOTH Quantitative and Verbal without exposing video_id, storage paths,
-- quiz questions, or answers.

create or replace function public.get_course_public_outline(p_course_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
        'title', q.title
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
$$;

revoke all on function public.get_course_public_outline(uuid) from public;
grant execute on function public.get_course_public_outline(uuid) to anon, authenticated;
