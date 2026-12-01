create table public.student_exam_plans (
  student_id uuid primary key references public.profiles (id) on delete cascade,
  starts_on date not null,
  exam_date date not null check (exam_date > starts_on and exam_date <= date '9999-12-31'),
  track text not null check (track in ('combined', 'foundation', 'golden')),
  task_ids text[] not null check (cardinality(task_ids) <= 3000)
);

alter table public.student_exam_plans enable row level security;
revoke all on public.student_exam_plans from public, anon, authenticated;
grant select, insert, update on public.student_exam_plans to authenticated;

create policy student_exam_plans_own on public.student_exam_plans
  for all to authenticated
  using (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
    )
  )
  with check (
    student_id = (select auth.uid())
    and starts_on = (now() at time zone 'Asia/Riyadh')::date
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
    )
    and not exists (
      select 1
      from (values
        ('foundation', '40176e62-f9e8-4a85-82ce-5cfb8e65c15c'::uuid),
        ('golden', '6aab68b7-eab2-401f-b98e-8f7e9689835e'::uuid)
      ) as required(track_name, course_id)
      where (track = 'combined' or track = required.track_name)
        and not exists (
          select 1 from public.courses c
          join public.enrollments e on e.course_id in (c.id, c.parent_course_id)
          where c.id = required.course_id and c.is_published
            and e.student_id = (select auth.uid()) and e.payment_status = 'paid'
            and (e.expires_at is null or e.expires_at > now())
        )
    )
  );
