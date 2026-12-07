-- Grant Platform Owner (role = 'admin' and staff_subject is null)
-- full READ-ONLY oversight across both Quantitative and Verbal sections
-- (courses, chapters, lessons, videos, files, progress, quizzes, questions,
-- results, students, enrollments, payment attempts, store subscriptions,
-- notifications, and lesson-file storage) while keeping ALL Verbal writes
-- strictly restricted to the Verbal teacher and keeping the Verbal teacher
-- strictly isolated from Quantitative data.

create or replace function private.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active
      and p.role = 'admin'
      and p.staff_subject is null
  )
$$;

revoke all on function private.is_platform_owner() from public;
grant execute on function private.is_platform_owner() to anon, authenticated;

-- 1) Courses: Owner can read both published and draft courses across both subjects;
--    insert/update/delete remain restricted to current_staff_subject() ('quantitative' for owner).
drop policy if exists subject_courses_read on public.courses;
create policy subject_courses_read on public.courses as restrictive for select to anon, authenticated
  using (
    case
      when (select private.is_platform_owner()) then true
      when (select private.current_staff_subject()) is not null then subject = (select private.current_staff_subject())
      when subject = 'quantitative' then true
      else is_published
    end
  );

-- 2) Content & learning tables: split subject_scope into SELECT (owner reads both)
--    vs INSERT/UPDATE/DELETE (strictly scoped to own subject, read-only on Verbal for owner).
do $$
declare
  item record;
begin
  for item in select * from (values
    ('chapters', 'course', 'course_id'),
    ('course_completions', 'course', 'course_id'),
    ('lessons', 'course', 'course_id'),
    ('lesson_files', 'lesson', 'lesson_id'),
    ('lesson_progress', 'lesson', 'lesson_id'),
    ('lesson_videos', 'lesson', 'lesson_id'),
    ('lesson_video_progress', 'video', 'lesson_video_id'),
    ('quizzes', 'course', 'course_id'),
    ('quiz_questions', 'quiz', 'quiz_id'),
    ('quiz_results', 'quiz', 'quiz_id'),
    ('screenshot_events', 'lesson', 'lesson_id')
  ) protected(table_name, resource, resource_id)
  loop
    execute format('drop policy if exists subject_scope on public.%I', item.table_name);
    execute format('drop policy if exists subject_scope_select on public.%I', item.table_name);
    execute format('drop policy if exists subject_scope_insert on public.%I', item.table_name);
    execute format('drop policy if exists subject_scope_update on public.%I', item.table_name);
    execute format('drop policy if exists subject_scope_delete on public.%I', item.table_name);

    execute format(
      'create policy subject_scope_select on public.%I as restrictive for select to anon, authenticated using ((select private.is_platform_owner()) or private.subject_content_allowed(%L, %I))',
      item.table_name, item.resource, item.resource_id
    );
    execute format(
      'create policy subject_scope_insert on public.%I as restrictive for insert to authenticated with check (private.subject_content_allowed(%L, %I))',
      item.table_name, item.resource, item.resource_id
    );
    execute format(
      'create policy subject_scope_update on public.%I as restrictive for update to authenticated using (private.subject_content_allowed(%L, %I)) with check (private.subject_content_allowed(%L, %I))',
      item.table_name, item.resource, item.resource_id, item.resource, item.resource_id
    );
    execute format(
      'create policy subject_scope_delete on public.%I as restrictive for delete to authenticated using (private.subject_content_allowed(%L, %I))',
      item.table_name, item.resource, item.resource_id
    );
  end loop;
end
$$;

drop policy if exists subject_scope on public.course_public_stats;
drop policy if exists subject_scope_select on public.course_public_stats;
create policy subject_scope_select on public.course_public_stats as restrictive for select to anon, authenticated
  using (
    case
      when (select private.is_platform_owner()) then true
      when (select private.current_staff_subject()) is not null
        then private.course_in_subject(course_id, (select private.current_staff_subject()))
      else exists (
        select 1 from public.courses c
        where c.id = course_public_stats.course_id
          and c.is_published = true
      )
    end
  );

create or replace function public.get_course_stats()
returns table(course_id uuid, lessons_count bigint, enrolled_count bigint)
language sql stable security definer set search_path = ''
as $$
  select c.id,
    (select count(*) from public.lessons l where l.course_id = c.id),
    (select count(*) from public.enrollments e where e.course_id = c.id and e.payment_status = 'paid')
  from public.courses c
  where (c.is_published or (select private.is_platform_owner()))
    and (
      (select private.is_platform_owner())
      or (select private.current_staff_subject()) is null
      or c.subject = (select private.current_staff_subject())
    )
$$;

-- 3) Profiles: Owner can read all student & staff profiles (including verbal-only students & verbal teacher);
--    profile updates/deactivation stay strictly restricted by subject_profiles_update & guard_profile_activation().
drop policy if exists subject_profiles_read on public.profiles;
create policy subject_profiles_read on public.profiles as restrictive for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_platform_owner())
    or private.staff_can_see_profile(id, role, staff_subject)
  );

-- 4) Enrollments, payments, and subscriptions: Owner can read all across both subjects;
--    enrollment writes stay strictly scoped to quantitative for owner.
drop policy if exists subject_enrollments_read on public.enrollments;
create policy subject_enrollments_read on public.enrollments as restrictive for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_platform_owner())
    or private.course_in_subject(course_id, (select private.current_staff_subject()))
  );

drop policy if exists subject_payment_attempts on public.payment_attempts;
create policy subject_payment_attempts on public.payment_attempts as restrictive for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_platform_owner())
    or private.course_in_subject(course_id, (select private.current_staff_subject()))
  );

drop policy if exists subject_store_subscriptions on public.store_subscriptions;
create policy subject_store_subscriptions on public.store_subscriptions as restrictive for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_platform_owner())
    or exists (
      select 1 from public.store_subscription_plans p
      where p.product_id = store_subscriptions.product_id
        and private.course_in_subject(p.bundle_course_id, (select private.current_staff_subject()))
    )
  );

drop policy if exists subject_store_plans on public.store_subscription_plans;
create policy subject_store_plans on public.store_subscription_plans as restrictive for select to anon, authenticated
  using (
    case
      when (select private.is_platform_owner()) then true
      when (select private.current_staff_subject()) is null then is_active = true
      else private.course_in_subject(bundle_course_id, (select private.current_staff_subject()))
        or (
          secondary_course_id is not null
          and private.course_in_subject(secondary_course_id, (select private.current_staff_subject()))
        )
    end
  );

-- 5) Notifications: Owner can read notification logs for both subjects;
--    inserts/updates/deletes remain restricted to owner's own subject ('quantitative').
drop policy if exists subject_notifications on public.notifications;
drop policy if exists subject_notifications_select on public.notifications;
drop policy if exists subject_notifications_insert on public.notifications;
drop policy if exists subject_notifications_update on public.notifications;
drop policy if exists subject_notifications_delete on public.notifications;

create policy subject_notifications_select on public.notifications as restrictive for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_platform_owner())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  );

create policy subject_notifications_insert on public.notifications as restrictive for insert to authenticated
  with check (
    user_id = (select auth.uid())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  );

create policy subject_notifications_update on public.notifications as restrictive for update to authenticated
  using (
    user_id = (select auth.uid())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  )
  with check (
    user_id = (select auth.uid())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  );

create policy subject_notifications_delete on public.notifications as restrictive for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  );

-- 6) Lesson file storage: Owner can inspect/open verbal lesson files (SELECT),
--    while uploads/updates/deletes stay strictly scoped to own subject.
drop policy if exists subject_lesson_storage on storage.objects;
drop policy if exists subject_lesson_storage_select on storage.objects;
drop policy if exists subject_lesson_storage_insert on storage.objects;
drop policy if exists subject_lesson_storage_update on storage.objects;
drop policy if exists subject_lesson_storage_delete on storage.objects;

create policy subject_lesson_storage_select on storage.objects as restrictive for select to anon, authenticated
  using (
    bucket_id <> 'lesson-files'
    or (select private.is_platform_owner())
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  );

create policy subject_lesson_storage_insert on storage.objects as restrictive for insert to authenticated
  with check (
    bucket_id <> 'lesson-files'
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  );

create policy subject_lesson_storage_update on storage.objects as restrictive for update to authenticated
  using (
    bucket_id <> 'lesson-files'
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  )
  with check (
    bucket_id <> 'lesson-files'
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  );

create policy subject_lesson_storage_delete on storage.objects as restrictive for delete to authenticated
  using (
    bucket_id <> 'lesson-files'
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  );
