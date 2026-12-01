alter table public.platform_settings
  add column site_name text not null default 'قدرات المغربي' check (char_length(btrim(site_name)) between 1 and 80),
  add column site_description text not null default 'منصة تعليمية متخصصة في إعداد طلاب الثانوية لاختبار القدرات الكمي.' check (char_length(btrim(site_description)) between 1 and 300),
  add column support_email text not null default 'qudrat.maghrabi.pro@gmail.com' check (char_length(support_email) <= 254 and support_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  add column support_whatsapp text not null default '966548066321' check (support_whatsapp ~ '^[1-9][0-9]{7,14}$');

drop policy platform_settings_admin_update on public.platform_settings;
create policy platform_settings_admin_update on public.platform_settings for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active));
