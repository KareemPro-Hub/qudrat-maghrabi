-- Installed app versions still request the student portal during sign-in.
-- Returning the existing student profile keeps that request read-only.
create or replace function public.set_my_active_portal(p_portal text)
returns table(id uuid, full_name text, email text, role text, primary_role text, phone text, avatar_url text, is_active boolean, can_use_parent_portal boolean)
language plpgsql
set search_path = ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  caller_role text;
  caller_active boolean;
  caller_portal text;
begin
  if caller_id is null then
    raise exception 'authentication_required';
  end if;

  if p_portal is null or p_portal not in ('student', 'parent') then
    raise exception 'unsupported_portal';
  end if;

  select profile.role, coalesce(profile.is_active, true), profile.active_portal
    into caller_role, caller_active, caller_portal
    from public.profiles profile
    where profile.id = caller_id;

  if caller_role is null then
    raise exception 'profile_missing';
  end if;

  if not caller_active then
    raise exception 'account_disabled';
  end if;

  if p_portal = 'student' and caller_role <> 'student' then
    raise exception 'student_portal_unavailable';
  end if;

  if p_portal = 'parent' and caller_role not in ('student', 'parent') then
    raise exception 'parent_portal_unavailable';
  end if;

  if p_portal = 'student' and coalesce(caller_portal, 'student') = 'student' then
    return query select * from public.get_my_access_profile();
    return;
  end if;

  update public.profiles profile
    set active_portal = p_portal,
        updated_at = now()
    where profile.id = caller_id;

  return query select * from public.get_my_access_profile();
end;
$function$;
