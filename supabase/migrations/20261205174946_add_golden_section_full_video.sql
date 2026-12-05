begin;

alter table public.quizzes add column section_video_id text;
alter table public.quizzes add constraint quizzes_golden_section_video_check check (
  section_video_id is null or (
    course_id is not distinct from '6aab68b7-eab2-401f-b98e-8f7e9689835e'::uuid
    and lesson_id is null
    and section_video_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  )
);
create unique index quizzes_golden_section_video_unique on public.quizzes(section_video_id)
  where section_video_id is not null;

-- Keep the existing catalog fields so released clients can keep using it.
drop function public.get_golden_section_catalog();
create function public.get_golden_section_catalog()
returns table(id uuid, title text, is_free boolean, can_access boolean, section_video_id text)
language sql stable security definer set search_path = ''
as $$
  with viewer as (
    select p.id, public.has_active_course_access(p.id, '6aab68b7-eab2-401f-b98e-8f7e9689835e') as subscribed
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
  )
  select q.id, q.title, access.is_free, (viewer.subscribed or access.is_free),
    case when viewer.subscribed or access.is_free then q.section_video_id end
  from viewer cross join public.quizzes q
  join public.courses c on c.id = q.course_id
  cross join lateral (select public.quiz_is_free_golden_section(q.id) as is_free) access
  where q.course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e' and q.lesson_id is null and q.is_published and c.is_published
  order by q.created_at, q.id;
$$;
revoke all on function public.get_golden_section_catalog() from public, anon, authenticated;
grant execute on function public.get_golden_section_catalog() to authenticated;

create or replace function public.get_video_playback_access(p_student_id uuid, p_course_id uuid, p_video_id text)
returns text
language plpgsql
stable
set search_path = ''
as $function$
declare
  course_subject text;
  matching_videos bigint;
  free_preview boolean;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_student_id and p.role = 'student' and coalesce(p.is_active, true)
  ) then
    return 'student_required';
  end if;

  select c.subject into course_subject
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
      else l.is_free_preview and l.is_published
      end
    ), false)
    into matching_videos, free_preview
    from public.quiz_questions question
    join public.quizzes q on q.id = question.quiz_id
    left join public.lessons l on l.id = q.lesson_id and l.course_id = q.course_id
    where q.course_id = p_course_id and question.explanation_video_id = p_video_id;
  end if;

  if matching_videos = 0 and p_course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e' then
    select count(*), coalesce(bool_or(public.quiz_is_free_golden_section(q.id)), false)
    into matching_videos, free_preview
    from public.quizzes q
    where q.course_id = p_course_id and q.lesson_id is null and q.is_published
      and q.section_video_id = p_video_id;
  end if;

  if matching_videos = 0 then return 'unavailable'; end if;
  if (course_subject = 'quantitative' and free_preview)
    or public.has_active_course_access(p_student_id, p_course_id) then
    return 'allowed';
  end if;
  return 'enrollment_required';
end;
$function$;

commit;
