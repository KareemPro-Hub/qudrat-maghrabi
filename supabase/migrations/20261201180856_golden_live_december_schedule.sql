begin;

-- Keep the URL a string for existing app releases. An empty value indicates
-- that a published date is available while the instructor prepares the link.
alter table public.golden_live_sessions
  alter column ends_at drop not null,
  alter column zoom_url set default '',
  drop constraint golden_live_sessions_zoom_url_check;

alter table public.golden_live_sessions
  add constraint golden_live_sessions_zoom_url_check check (
    zoom_url = '' or (
      length(zoom_url) <= 2048
      and zoom_url ~ '^https://([a-zA-Z0-9-]+[.])*zoom[.]us/(j|w|my|meeting/register|webinar/register)/[^[:space:]]+$'
    )
  );

-- Dates without an end time stay visible through their Saudi calendar day.
alter policy golden_live_sessions_read_registered on public.golden_live_sessions
  using (
    is_published
    and coalesce(
      ends_at,
      (date_trunc('day', starts_at at time zone 'Asia/Riyadh') + interval '1 day') at time zone 'Asia/Riyadh'
    ) > now()
    and exists (
      select 1 from public.golden_live_registrations r
      join public.profiles p on p.id = r.student_id
      where r.student_id = (select auth.uid()) and p.role = 'student' and p.is_active
    )
  );

with course_dates as (
  select
    row_number() over (order by day_offset) as session_number,
    ((date '2026-12-06' + day_offset + time '19:00') at time zone 'Asia/Riyadh') as starts_at
  from generate_series(0, date '2026-12-24' - date '2026-12-06') as days(day_offset)
  where extract(isodow from date '2026-12-06' + day_offset) in (7, 1, 2, 3)
)
insert into public.golden_live_sessions(title, starts_at, is_published)
select 'الحصة ' || session_number, dates.starts_at, true
from course_dates dates
where not exists (
  select 1 from public.golden_live_sessions existing where existing.starts_at = dates.starts_at
);

commit;
