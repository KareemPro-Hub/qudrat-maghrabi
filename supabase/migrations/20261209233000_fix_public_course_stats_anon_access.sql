-- Fix anonymous read access to public.course_public_stats and resync live counts.
-- Previously, subject_scope_select on public.course_public_stats referenced
-- private.course_in_subject(uuid, text), which was only granted to authenticated,
-- causing anon reads of course_public_stats to fail with 42501 and show 0 counts
-- on /courses.

grant execute on function private.course_in_subject(uuid, text) to anon, authenticated;

create or replace function public.refresh_course_public_stats(p_course_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.course_public_stats (course_id, lessons_count, enrolled_count, updated_at)
  select c.id,
         (select count(*)::integer from public.lessons l where l.course_id = c.id and coalesce(l.is_published, true) = true),
         (select count(distinct e.student_id)::integer from public.enrollments e where e.course_id = c.id and e.payment_status = 'paid'),
         now()
  from public.courses c
  where c.id = p_course_id
  on conflict (course_id) do update
  set lessons_count = excluded.lessons_count,
      enrolled_count = excluded.enrolled_count,
      updated_at = excluded.updated_at;
$$;

revoke all on function public.refresh_course_public_stats(uuid) from public, anon, authenticated;
grant execute on function public.refresh_course_public_stats(uuid) to service_role;

insert into public.course_public_stats (course_id, lessons_count, enrolled_count, updated_at)
select c.id,
       (select count(*)::integer from public.lessons l where l.course_id = c.id and coalesce(l.is_published, true) = true),
       (select count(distinct e.student_id)::integer from public.enrollments e where e.course_id = c.id and e.payment_status = 'paid'),
       now()
from public.courses c
on conflict (course_id) do update
set lessons_count = excluded.lessons_count,
    enrolled_count = excluded.enrolled_count,
    updated_at = excluded.updated_at;
