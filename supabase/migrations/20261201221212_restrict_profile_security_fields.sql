revoke insert, update, delete on table public.profiles from public, anon, authenticated;
revoke update (id, email, role, is_active, created_at, updated_at, active_portal)
  on public.profiles from public, anon, authenticated;
grant update (full_name, phone, avatar_url, is_active) on public.profiles to authenticated;

drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_delete on public.profiles;
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (
    id = (select auth.uid())
    or (role = 'student' and public.auth_role() in ('admin', 'teacher', 'student_manager'))
  )
  with check (
    id = (select auth.uid())
    or (role = 'student' and public.auth_role() in ('admin', 'teacher', 'student_manager'))
  );

create function private.guard_profile_activation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and new.is_active is distinct from old.is_active then
    if old.role <> 'student' or old.id = (select auth.uid()) or not exists (
      select 1 from public.profiles actor
      where actor.id = (select auth.uid())
        and actor.is_active
        and actor.role in ('admin', 'teacher', 'student_manager')
    ) then
      raise exception using errcode = '42501', message = 'Only active staff can change a student account status';
    end if;
  end if;
  return new;
end
$$;

revoke all on function private.guard_profile_activation() from public, anon, authenticated;
create trigger guard_profile_activation before update of is_active on public.profiles
  for each row execute function private.guard_profile_activation();
