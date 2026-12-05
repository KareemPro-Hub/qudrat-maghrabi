-- The playback API checks a student's entitlement as service_role.
-- Resolve the staff-only helper only for callers that need the subject boundary.
create or replace function public.has_active_course_access(p_student_id uuid, p_course_id uuid)
returns boolean
language plpgsql
stable
set search_path = ''
as $function$
begin
  if p_student_id is null or p_course_id is null then
    return false;
  end if;

  if auth.role() is distinct from 'service_role' then
    if p_student_id is distinct from auth.uid()
      and coalesce(public.auth_role(), '') not in ('admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager') then
      return false;
    end if;

    if not private.subject_content_allowed('course', p_course_id) then
      return false;
    end if;
  end if;

  return exists (
    select 1
    from public.courses c
    where c.id = p_course_id
      and c.is_published
      and (c.subject = 'quantitative' or exists (
        select 1 from public.profiles p
        where p.id = p_student_id and p.role = 'student' and p.is_active
      ))
      and (
        (
          c.subject = 'quantitative' and c.price = 0
          and c.id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e'
          and not exists (select 1 from public.courses child where child.parent_course_id = c.id)
        )
        or exists (
          select 1 from public.enrollments e
          where e.student_id = p_student_id
            and e.payment_status = 'paid'
            and (e.expires_at is null or e.expires_at > now())
            and e.course_id in (c.id, c.parent_course_id)
        )
      )
  );
end
$function$;
