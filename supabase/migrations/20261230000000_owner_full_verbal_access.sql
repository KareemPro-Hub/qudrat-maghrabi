-- Grant Platform Owner (role = 'admin' and staff_subject is null and is_active = true)
-- FULL read & write permissions across BOTH Quantitative and Verbal sections
-- (courses, chapters, lessons, videos, files, quizzes, questions, enrollments,
-- notifications, student profiles, and lesson-files storage), while keeping:
--   1) Verbal teacher (staff_subject = 'verbal') strictly isolated to Verbal ONLY.
--   2) Non-owner Quantitative staff strictly isolated to Quantitative ONLY.
--   3) Students and anonymous visitors unchanged.

-- 1) Content access helper: Platform Owner is allowed on all subjects (both Quant & Verbal).
create or replace function private.subject_content_allowed(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when (select private.is_platform_owner()) then true
      when scope.subject is not null then c.subject = scope.subject
      when c.subject = 'quantitative' then true
      when c.is_published is not true then false
      when private.verbal_course_access(c.id, c.parent_course_id) then true
      when not exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
      ) then false
      when p_type = 'course' then (
        exists (
          select 1
          from public.lessons l
          where l.course_id = c.id
            and l.is_published = true
            and l.is_free_preview = true
        )
        or c.id = '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid
      )
      when p_type = 'lesson' then exists (
        select 1
        from public.lessons l
        where l.id = p_id
          and l.is_published = true
          and l.is_free_preview = true
      )
      when p_type = 'video' then exists (
        select 1
        from public.lesson_videos v
        join public.lessons l on l.id = v.lesson_id
        where v.id = p_id
          and l.is_published = true
          and l.is_free_preview = true
      )
      when p_type = 'quiz' then (
        public.quiz_is_free_lesson_homework(p_id)
        or public.quiz_is_free_verbal_section(p_id)
      )
      else false
    end
    from public.courses c
    cross join (select private.current_staff_subject() as subject) scope
    where c.id = case p_type
      when 'course' then p_id
      when 'lesson' then (select l.course_id from public.lessons l where l.id = p_id)
      when 'video' then (select l.course_id from public.lesson_videos v join public.lessons l on l.id = v.lesson_id where v.id = p_id)
      when 'quiz' then (select q.course_id from public.quizzes q where q.id = p_id)
    end
  ), false)
$$;

-- 2) Courses: Owner can insert/update/delete both Quantitative and Verbal courses
--    (while still ensuring parent_course_id stays within the same subject).
drop policy if exists subject_course_insert on public.courses;
create policy subject_course_insert on public.courses as restrictive for insert to authenticated
  with check (
    (
      (select private.is_platform_owner())
      or subject = (select private.current_staff_subject())
    )
    and (parent_course_id is null or private.course_in_subject(parent_course_id, subject))
  );

drop policy if exists subject_course_update on public.courses;
create policy subject_course_update on public.courses as restrictive for update to authenticated
  using (
    (select private.is_platform_owner())
    or subject = (select private.current_staff_subject())
  )
  with check (
    (
      (select private.is_platform_owner())
      or subject = (select private.current_staff_subject())
    )
    and (parent_course_id is null or private.course_in_subject(parent_course_id, subject))
  );

drop policy if exists subject_course_delete on public.courses;
create policy subject_course_delete on public.courses as restrictive for delete to authenticated
  using (
    (select private.is_platform_owner())
    or subject = (select private.current_staff_subject())
  );

-- 3) Enrollments: Owner can insert/update/delete enrollments across both subjects;
--    also allow Owner to call grant_verbal_access().
drop policy if exists subject_enrollments_insert on public.enrollments;
create policy subject_enrollments_insert on public.enrollments as restrictive for insert to authenticated
  with check (
    (select private.is_platform_owner())
    or ((select private.current_staff_subject()) = 'quantitative' and private.course_in_subject(course_id, 'quantitative'))
    or (student_id = (select auth.uid()) and private.course_in_subject(course_id, 'quantitative'))
  );

drop policy if exists subject_enrollments_update on public.enrollments;
create policy subject_enrollments_update on public.enrollments as restrictive for update to authenticated
  using (
    (select private.is_platform_owner())
    or private.course_in_subject(course_id, (select private.current_staff_subject()))
  )
  with check (
    (select private.is_platform_owner())
    or private.course_in_subject(course_id, (select private.current_staff_subject()))
  );

drop policy if exists subject_enrollments_delete on public.enrollments;
create policy subject_enrollments_delete on public.enrollments as restrictive for delete to authenticated
  using (
    (select private.is_platform_owner())
    or private.course_in_subject(course_id, (select private.current_staff_subject()))
  );

create or replace function private.grant_verbal_access(p_student_email text, p_course uuid, p_expires_at timestamptz)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  target_student uuid;
begin
  if not (select private.is_platform_owner())
    and (select private.current_staff_subject()) is distinct from 'verbal' then
    raise exception 'subject_forbidden' using errcode = '42501';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'invalid_expiry' using errcode = '22023';
  end if;
  if not exists (select 1 from public.courses c where c.id = p_course and c.subject = 'verbal') then
    raise exception 'subject_forbidden' using errcode = '42501';
  end if;
  select p.id into strict target_student from public.profiles p
    where p.role = 'student' and p.is_active and lower(p.email) = lower(trim(p_student_email));

  insert into public.enrollments as e (student_id, course_id, payment_status, payment_method, expires_at)
  values (target_student, p_course, 'paid', 'manual', p_expires_at)
  on conflict (student_id, course_id) do update
    set payment_status = 'paid', payment_method = 'manual', expires_at = excluded.expires_at
    where e.payment_status <> 'paid' or (e.expires_at is not null and e.expires_at <= now());
exception
  when no_data_found or too_many_rows then
    raise exception 'student_not_found' using errcode = '22023';
end
$$;

-- 4) Notifications: Owner can insert/update/delete notifications for both subjects.
drop policy if exists subject_notifications_insert on public.notifications;
create policy subject_notifications_insert on public.notifications as restrictive for insert to authenticated
  with check (
    user_id = (select auth.uid())
    or (select private.is_platform_owner())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  );

drop policy if exists subject_notifications_update on public.notifications;
create policy subject_notifications_update on public.notifications as restrictive for update to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_platform_owner())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  )
  with check (
    user_id = (select auth.uid())
    or (select private.is_platform_owner())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  );

drop policy if exists subject_notifications_delete on public.notifications;
create policy subject_notifications_delete on public.notifications as restrictive for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_platform_owner())
    or (
      subject = (select private.current_staff_subject())
      and exists (select 1 from public.profiles p where p.id = notifications.user_id)
    )
  );

-- 5) Lesson files storage: Owner can upload/update/delete lesson files across both subjects.
drop policy if exists subject_lesson_storage_insert on storage.objects;
create policy subject_lesson_storage_insert on storage.objects as restrictive for insert to authenticated
  with check (
    bucket_id <> 'lesson-files'
    or (select private.is_platform_owner())
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  );

drop policy if exists subject_lesson_storage_update on storage.objects;
create policy subject_lesson_storage_update on storage.objects as restrictive for update to authenticated
  using (
    bucket_id <> 'lesson-files'
    or (select private.is_platform_owner())
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  )
  with check (
    bucket_id <> 'lesson-files'
    or (select private.is_platform_owner())
    or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l
      where l.id::text = (storage.foldername(objects.name))[1]
        and private.course_in_subject(l.course_id, (select private.current_staff_subject()))
    )
  );

drop policy if exists subject_lesson_storage_delete on storage.objects;
create policy subject_lesson_storage_delete on storage.objects as restrictive for delete to authenticated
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

-- 6) Student account management: Platform Owner can manage/ban/activate/reset-password/delete any student,
--    while non-owner staff keep existing subject isolation.
drop policy if exists subject_profiles_update on public.profiles;
create policy subject_profiles_update on public.profiles as restrictive for update to authenticated
  using (
    id = (select auth.uid())
    or (role = 'student' and (select private.is_platform_owner()))
    or (
      role = 'student'
      and (select private.current_staff_subject()) = 'quantitative'
      and not private.student_has_subject(id, 'verbal')
    )
  )
  with check (
    id = (select auth.uid())
    or (role = 'student' and (select private.is_platform_owner()))
    or (
      role = 'student'
      and (select private.current_staff_subject()) = 'quantitative'
      and not private.student_has_subject(id, 'verbal')
    )
  );

create or replace function private.guard_profile_activation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and new.is_active is distinct from old.is_active then
    if old.role <> 'student' or old.id = (select auth.uid()) then
      raise exception using errcode = '42501', message = 'Only authorized staff can change this student account status';
    end if;
    if not (select private.is_platform_owner()) then
      if (select private.current_staff_subject()) is distinct from 'quantitative'
        or private.student_has_subject(old.id, 'verbal')
        or not exists (
          select 1 from public.profiles actor where actor.id = (select auth.uid())
            and actor.is_active and actor.role in ('admin', 'teacher', 'student_manager')
        ) then
        raise exception using errcode = '42501', message = 'Only authorized staff can change this student account status';
      end if;
    end if;
  end if;
  return new;
end
$$;

create or replace function public.can_manage_global_student(p_actor uuid, p_student uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = p_actor
      and p.is_active and p.staff_subject is null and p.role = 'admin'
  ) or (
    exists (
      select 1 from public.profiles p where p.id = p_actor
        and p.is_active and p.staff_subject is null and p.role = 'student_manager'
    ) and not exists (
      select 1 from public.enrollments e join public.courses c on c.id = e.course_id
      where e.student_id = p_student and c.subject = 'verbal'
    )
  )
$$;
