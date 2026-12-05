-- Auth can populate app metadata in a second write during admin creation.
create function private.apply_verbal_teacher_role_from_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.profiles
  set role = 'teacher', staff_subject = 'verbal'
  where id = new.id and role = 'student' and staff_subject is null;
  return new;
end;
$function$;

revoke all on function private.apply_verbal_teacher_role_from_auth() from public, anon, authenticated;

create trigger on_auth_verbal_teacher_metadata_ready
after update of raw_app_meta_data on auth.users
for each row
when (
  (new.raw_app_meta_data ->> 'qudrat_provisioned_role') = 'verbal_teacher'
  and (old.raw_app_meta_data ->> 'qudrat_provisioned_role') is distinct from 'verbal_teacher'
)
execute function private.apply_verbal_teacher_role_from_auth();

update public.profiles p
set role = 'teacher', staff_subject = 'verbal'
from auth.users a
where p.id = a.id
  and p.role = 'student' and p.staff_subject is null
  and a.raw_app_meta_data ->> 'qudrat_provisioned_role' = 'verbal_teacher';
