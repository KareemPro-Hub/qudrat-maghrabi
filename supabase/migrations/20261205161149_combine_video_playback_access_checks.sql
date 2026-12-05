create function public.get_video_playback_access(p_student_id uuid, p_course_id uuid, p_video_id text)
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

  if matching_videos = 0 then return 'unavailable'; end if;
  if (course_subject = 'quantitative' and free_preview)
    or public.has_active_course_access(p_student_id, p_course_id) then
    return 'allowed';
  end if;
  return 'enrollment_required';
end;
$function$;

revoke all on function public.get_video_playback_access(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.get_video_playback_access(uuid, uuid, text) to service_role;
