alter policy golden_live_registration_read_own on public.golden_live_registrations
  using (
    student_id = (select auth.uid())
    or (select exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active
    ))
  );

create function public.get_golden_live_registration_page(p_search text default '', p_offset integer default 0)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  search_term text := left(btrim(coalesce(p_search, '')), 120);
  normalized_term text;
  phone_term text;
  result jsonb;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active
  ) then
    raise exception using errcode = '42501', message = 'Only active administrators can view registrations';
  end if;

  normalized_term := translate(search_term, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  if normalized_term ~ '^[+0-9() .-]+$' then
    phone_term := nullif(regexp_replace(normalized_term, '[^0-9]', '', 'g'), '');
    if phone_term ~ '^05[0-9]{8}$' then phone_term := right(phone_term, 9); end if;
  end if;

  with matches as (
    select r.student_id, r.registered_at, p.full_name, p.phone
    from public.golden_live_registrations r
    join public.profiles p on p.id = r.student_id
    where search_term = ''
      or strpos(lower(coalesce(p.full_name, '')), lower(search_term)) > 0
      or (phone_term is not null and strpos(
        regexp_replace(translate(coalesce(p.phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g'),
        phone_term
      ) > 0)
  ),
  page as (
    select * from matches order by registered_at desc, student_id desc
    limit 25 offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from public.golden_live_registrations),
    'matched', (select count(*) from matches),
    'rows', coalesce(
      (select jsonb_agg(to_jsonb(page) order by page.registered_at desc, page.student_id desc) from page),
      '[]'::jsonb
    )
  ) into result;
  return result;
end
$$;

revoke all on function public.get_golden_live_registration_page(text, integer) from public, anon, authenticated;
grant execute on function public.get_golden_live_registration_page(text, integer) to authenticated;
