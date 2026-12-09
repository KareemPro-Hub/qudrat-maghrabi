-- Safe read-only RPC returning ONLY the total count of active registered students
-- on the platform (no PII exposed) for public display on /courses cards.

create or replace function public.get_public_registered_students_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.profiles
  where role = 'student'
    and coalesce(is_active, true) = true;
$$;

revoke all on function public.get_public_registered_students_count() from public;
grant execute on function public.get_public_registered_students_count() to anon, authenticated;
