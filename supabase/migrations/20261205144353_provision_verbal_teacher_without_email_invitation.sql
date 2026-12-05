-- Only server-provisioned Auth metadata may assign the verbal staff role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  normalized_phone text := nullif(btrim(new.raw_user_meta_data ->> 'phone'), '');
  verbal_teacher boolean := coalesce(new.raw_app_meta_data ->> 'qudrat_provisioned_role' = 'verbal_teacher', false);
begin
  if normalized_phone is null or normalized_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'valid_phone_required';
  end if;

  insert into public.profiles (id, full_name, email, phone, role, staff_subject)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    normalized_phone,
    case when verbal_teacher then 'teacher' else 'student' end,
    case when verbal_teacher then 'verbal' end
  );
  return new;
end;
$function$;
