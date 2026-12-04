alter table public.courses
  add column subject text not null default 'quantitative'
    check (subject in ('quantitative', 'verbal'));
alter table public.profiles
  add column staff_subject text check (staff_subject is null or (role = 'teacher' and staff_subject = 'verbal'));
alter table public.notifications
  add column subject text not null default 'quantitative'
    check (subject in ('quantitative', 'verbal'));
create index courses_subject_idx on public.courses(subject);

create function private.current_staff_subject()
returns text language sql stable security definer set search_path = ''
as $$
  select case when not coalesce(p.is_active, true) then 'blocked'
    else coalesce(p.staff_subject, 'quantitative') end
  from public.profiles p
  where p.id = (select auth.uid())
    and p.role in ('admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager')
$$;

create function private.student_has_subject(p_student uuid, p_subject text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments e join public.courses c on c.id = e.course_id
    where e.student_id = p_student and c.subject = p_subject
  )
$$;

create function private.staff_can_see_profile(p_id uuid, p_role text, p_subject text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case (select private.current_staff_subject())
    when 'verbal' then case when p_role = 'student'
      then private.student_has_subject(p_id, 'verbal') else p_subject = 'verbal' end
    when 'quantitative' then case when p_role = 'student'
      then private.student_has_subject(p_id, 'quantitative') or not private.student_has_subject(p_id, 'verbal')
      else coalesce(p_subject, 'quantitative') = 'quantitative' end
    else false
  end
$$;

create function private.verbal_course_access(p_course uuid, p_parent uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments e
    join public.profiles p on p.id = e.student_id
    where e.student_id = (select auth.uid()) and p.role = 'student' and p.is_active
      and e.payment_status = 'paid' and (e.expires_at is null or e.expires_at > now())
      and e.course_id in (p_course, p_parent)
  )
$$;

create function private.course_in_subject(p_course uuid, p_subject text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.courses c where c.id = p_course and c.subject = p_subject)
$$;

create function private.subject_content_allowed(p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case when scope.subject is not null then c.subject = scope.subject
      when c.subject = 'quantitative' then true
      else c.is_published and private.verbal_course_access(c.id, c.parent_course_id)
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

revoke all on function private.current_staff_subject(), private.student_has_subject(uuid,text),
  private.staff_can_see_profile(uuid,text,text), private.verbal_course_access(uuid,uuid),
  private.course_in_subject(uuid,text), private.subject_content_allowed(text,uuid) from public;
grant execute on function private.current_staff_subject(), private.verbal_course_access(uuid,uuid),
  private.subject_content_allowed(text,uuid) to anon, authenticated;
grant execute on function private.staff_can_see_profile(uuid,text,text),
  private.course_in_subject(uuid,text) to authenticated;

create policy subject_courses_read on public.courses as restrictive for select to anon, authenticated
  using (
    case when (select private.current_staff_subject()) is not null then subject = (select private.current_staff_subject())
      when subject = 'quantitative' then true
      else is_published and private.verbal_course_access(id, parent_course_id)
    end
  );
create policy subject_course_insert on public.courses as restrictive for insert to authenticated
  with check (
    subject = (select private.current_staff_subject())
    and (parent_course_id is null or private.course_in_subject(parent_course_id, subject))
  );
create policy subject_course_update on public.courses as restrictive for update to authenticated
  using (subject = (select private.current_staff_subject()))
  with check (
    subject = (select private.current_staff_subject())
    and (parent_course_id is null or private.course_in_subject(parent_course_id, subject))
  );
create policy subject_course_delete on public.courses as restrictive for delete to authenticated
  using (subject = (select private.current_staff_subject()));

do $$
declare
  item record;
begin
  for item in select * from (values
    ('chapters', 'course', 'course_id'),
    ('course_completions', 'course', 'course_id'),
    ('course_public_stats', 'course', 'course_id'),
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
    execute format(
      'create policy subject_scope on public.%I as restrictive for all to anon, authenticated using (private.subject_content_allowed(%L, %I)) with check (private.subject_content_allowed(%L, %I))',
      item.table_name, item.resource, item.resource_id, item.resource, item.resource_id
    );
  end loop;
end
$$;

-- Cross-course references could otherwise reveal or associate another subject's content.
create policy subject_lesson_chapter on public.lessons as restrictive for all to authenticated using (true)
  with check (chapter_id is null or exists (
    select 1 from public.chapters c where c.id = lessons.chapter_id and c.course_id = lessons.course_id
  ));
create policy subject_quiz_lesson on public.quizzes as restrictive for all to authenticated using (true)
  with check (lesson_id is null or exists (
    select 1 from public.lessons l where l.id = quizzes.lesson_id and l.course_id = quizzes.course_id
  ));

create policy subject_profiles_read on public.profiles as restrictive for select to authenticated
  using (id = (select auth.uid()) or private.staff_can_see_profile(id, role, staff_subject));
create policy subject_profiles_update on public.profiles as restrictive for update to authenticated
  using (
    id = (select auth.uid()) or (role = 'student' and (select private.current_staff_subject()) = 'quantitative'
      and not private.student_has_subject(id, 'verbal'))
  )
  with check (
    id = (select auth.uid()) or (role = 'student' and (select private.current_staff_subject()) = 'quantitative'
      and not private.student_has_subject(id, 'verbal'))
  );
revoke update(staff_subject) on public.profiles from public, anon, authenticated;

-- A shared student identity cannot be disabled by one subject's teacher.
create or replace function private.guard_profile_activation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and new.is_active is distinct from old.is_active then
    if old.role <> 'student' or old.id = (select auth.uid())
      or (select private.current_staff_subject()) is distinct from 'quantitative'
      or private.student_has_subject(old.id, 'verbal')
      or not exists (
        select 1 from public.profiles actor where actor.id = (select auth.uid())
          and actor.is_active and actor.role in ('admin', 'teacher', 'student_manager')
      ) then
      raise exception using errcode = '42501', message = 'Only authorized staff can change this student account status';
    end if;
  end if;
  return new;
end
$$;
grant execute on function private.student_has_subject(uuid,text) to authenticated;

create policy subject_enrollments_read on public.enrollments as restrictive for select to authenticated
  using (student_id = (select auth.uid()) or private.course_in_subject(course_id, (select private.current_staff_subject())));
create policy subject_enrollments_insert on public.enrollments as restrictive for insert to authenticated
  with check (
    ((select private.current_staff_subject()) = 'quantitative' and private.course_in_subject(course_id, 'quantitative'))
    or (student_id = (select auth.uid()) and private.course_in_subject(course_id, 'quantitative'))
  );
create policy subject_enrollments_update on public.enrollments as restrictive for update to authenticated
  using (private.course_in_subject(course_id, (select private.current_staff_subject())))
  with check (private.course_in_subject(course_id, (select private.current_staff_subject())));
create policy subject_enrollments_delete on public.enrollments as restrictive for delete to authenticated
  using (private.course_in_subject(course_id, (select private.current_staff_subject())));

create policy subject_payment_attempts on public.payment_attempts as restrictive for select to authenticated
  using (student_id = (select auth.uid()) or private.course_in_subject(course_id, (select private.current_staff_subject())));
create policy subject_store_subscriptions on public.store_subscriptions as restrictive for select to authenticated
  using (student_id = (select auth.uid()) or exists (
    select 1 from public.store_subscription_plans p
    where p.product_id = store_subscriptions.product_id
      and private.course_in_subject(p.bundle_course_id, (select private.current_staff_subject()))
  ));
create policy subject_store_plans on public.store_subscription_plans as restrictive for select to anon, authenticated
  using (private.subject_content_allowed('course', bundle_course_id));
create policy subject_discount_codes on public.discount_codes as restrictive for all to authenticated
  using (
    (select private.current_staff_subject()) = 'quantitative'
    and (target_course_id is null or private.course_in_subject(target_course_id, 'quantitative'))
  )
  with check (
    (select private.current_staff_subject()) = 'quantitative'
    and (target_course_id is null or private.course_in_subject(target_course_id, 'quantitative'))
  );

create policy subject_golden_registrations on public.golden_live_registrations as restrictive for all to authenticated
  using (coalesce((select private.current_staff_subject()), 'quantitative') = 'quantitative')
  with check (coalesce((select private.current_staff_subject()), 'quantitative') = 'quantitative');
create policy subject_golden_sessions on public.golden_live_sessions as restrictive for all to authenticated
  using (coalesce((select private.current_staff_subject()), 'quantitative') = 'quantitative')
  with check (coalesce((select private.current_staff_subject()), 'quantitative') = 'quantitative');

create policy subject_notifications on public.notifications as restrictive for all to authenticated
  using (
    user_id = (select auth.uid())
    or (subject = (select private.current_staff_subject()) and exists (
      select 1 from public.profiles p where p.id = notifications.user_id
    ))
  )
  with check (
    user_id = (select auth.uid())
    or (subject = (select private.current_staff_subject()) and exists (
      select 1 from public.profiles p where p.id = notifications.user_id
    ))
  );

create policy subject_lesson_storage on storage.objects as restrictive for all to anon, authenticated
  using (
    bucket_id <> 'lesson-files' or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l where l.id::text = (storage.foldername(objects.name))[1]
    )
  )
  with check (
    bucket_id <> 'lesson-files' or (select private.current_staff_subject()) is null
    or exists (
      select 1 from public.lessons l where l.id::text = (storage.foldername(objects.name))[1]
    )
  );

-- Keep the existing locked outline for quantitative marketing and previews.
create or replace view public.lesson_public_outline with (security_invoker=false) as
select l.id, l.course_id, l.chapter_id, l.chapter, l.title, l.order_index,
  l.duration_minutes, l.thumbnail_url, l.is_free_preview
from public.lessons l
join public.courses c on c.id = l.course_id
where coalesce(l.is_published, true) and c.is_published
  and private.subject_content_allowed('course', c.id);

create or replace function public.get_course_stats()
returns table(course_id uuid, lessons_count bigint, enrolled_count bigint)
language sql stable security definer set search_path = ''
as $$
  select c.id,
    (select count(*) from public.lessons l where l.course_id = c.id),
    (select count(*) from public.enrollments e where e.course_id = c.id and e.payment_status = 'paid')
  from public.courses c
  where c.is_published and private.subject_content_allowed('course', c.id)
$$;

-- The global Auth account belongs to both subjects when the student has both.
-- Only the associated quantitative staff can manage a quantitative-only account.
create function public.can_manage_global_student(p_actor uuid, p_student uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = p_actor
      and p.is_active and p.staff_subject is null and p.role in ('admin', 'student_manager')
  ) and not exists (
    select 1 from public.enrollments e join public.courses c on c.id = e.course_id
    where e.student_id = p_student and c.subject = 'verbal'
  )
$$;
revoke all on function public.can_manage_global_student(uuid,uuid) from public, anon, authenticated;
grant execute on function public.can_manage_global_student(uuid,uuid) to service_role;

insert into public.courses (title, description, subject, price, currency, is_published)
values ('دورة اللفظي', '', 'verbal', 0, 'SAR', false);

CREATE OR REPLACE FUNCTION public.has_active_course_access(p_student_id uuid, p_course_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    case
      when p_student_id is null or p_course_id is null then false
      when not (
        p_student_id = auth.uid()
        or auth.role() = 'service_role'
        or coalesce(public.auth_role(), '') = any (
          array['admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager']
        )
      ) then false
      else exists (
        select 1
        from public.courses c
        where c.id = p_course_id
          and (auth.role() = 'service_role' or private.subject_content_allowed('course', c.id))
          and (c.subject = 'quantitative' or exists (
            select 1 from public.profiles p where p.id = p_student_id and p.role = 'student' and p.is_active
          ))
          and c.is_published = true
          and (
            (
              c.subject = 'quantitative' and c.price = 0
              and c.id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e'
              and not exists (
                select 1
                from public.courses child
                where child.parent_course_id = c.id
              )
            )
            or exists (
              select 1
              from public.enrollments e
              where e.student_id = p_student_id
                and e.payment_status = 'paid'
                and (e.expires_at is null or e.expires_at > now())
                and (
                  e.course_id = c.id
                  or e.course_id = c.parent_course_id
                )
            )
          )
      )
    end,
    false
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_quiz_questions_for_student(p_quiz_id uuid)
 RETURNS TABLE(id uuid, quiz_id uuid, question_text text, option_a text, option_b text, option_c text, option_d text, marks integer, order_index integer, question_image_url text, question_link_url text, question_link_text text, explanation_video_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not private.subject_content_allowed('quiz', p_quiz_id) then
    raise exception 'quiz is not available for this account' using errcode = '42501';
  end if;

  if not (
    exists (
      select 1
      from public.quizzes q
      join public.courses c on c.id = q.course_id
      where q.id = p_quiz_id
        and q.is_published = true
        and c.is_published = true
        and (
          public.has_active_course_access(auth.uid(), q.course_id)
          or public.quiz_is_free_golden_section(q.id)
          or (q.course_id <> '6aab68b7-eab2-401f-b98e-8f7e9689835e' and public.quiz_is_free_lesson_homework(q.id))
        )
    )
  ) and coalesce(public.auth_role(), '') not in ('admin', 'teacher', 'quiz_manager') then
    raise exception 'quiz is not available for this account' using errcode = '42501';
  end if;

  return query
  select
    qq.id,
    qq.quiz_id,
    qq.question_text,
    qq.option_a,
    qq.option_b,
    qq.option_c,
    qq.option_d,
    coalesce(qq.marks, 1),
    coalesce(qq.order_index, 0),
    qq.question_image_url,
    qq.question_link_url,
    qq.question_link_text,
    qq.explanation_video_id
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id
  order by qq.order_index, qq.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.quiz_is_free_lesson_homework(p_quiz_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.quizzes q
    join public.lessons l
      on l.id = q.lesson_id
     and l.course_id = q.course_id
    join public.courses c on c.id = q.course_id
    where q.id = p_quiz_id
      and c.subject = 'quantitative'
      and q.is_published = true
      and l.is_published = true
      and l.is_free_preview = true
      and c.is_published = true
  );
$function$;

CREATE OR REPLACE FUNCTION public.notify_enrollment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  should_notify boolean := false;
begin
  if tg_op = 'INSERT' then
    should_notify := true;
  elsif tg_op = 'UPDATE' then
    should_notify := old.payment_status is distinct from 'paid';
  end if;

  if new.payment_status = 'paid' and should_notify then
    insert into public.notifications (user_id, title, body, type, subject)
    values (
      new.student_id,
      'تم تفعيل اشتراكك بنجاح ! 🎉',
      'يمكنك الآن الوصول إلى المحتوى المتاح ضمن باقتك والبدء في التعلّم.',
      'enrollment', (select subject from public.courses where id = new.course_id)
    );
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_lesson_completed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_course_id uuid;
  v_course_title text;
  v_total int;
  v_done int;
  v_inserted uuid;
begin
  if new.completed is not true then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.completed is true then
    return new;
  end if;

  begin
    select l.course_id into v_course_id from public.lessons l where l.id = new.lesson_id;
    if v_course_id is null then
      return new;
    end if;

    insert into public.notifications (user_id, title, body, type, subject)
    values (
      new.student_id,
      'قربت 🎓',
      'لم يتبقَّ الكثير. تخيّل شعورك يوم النتيجة.',
      'success', (select subject from public.courses where id = v_course_id)
    );

    select count(*) into v_total
    from public.lessons l
    where l.course_id = v_course_id and coalesce(l.is_published, true);

    select count(*) into v_done
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id
    where l.course_id = v_course_id
      and coalesce(l.is_published, true)
      and lp.student_id = new.student_id
      and lp.completed is true;

    if v_total > 0 and v_done >= v_total then
      insert into public.course_completions (student_id, course_id)
      values (new.student_id, v_course_id)
      on conflict (student_id, course_id) do nothing
      returning id into v_inserted;

      if v_inserted is not null then
        select c.title into v_course_title from public.courses c where c.id = v_course_id;

        insert into public.notifications (user_id, title, body, type, subject)
        values (
          new.student_id,
          'أنهيت الكورس 🎓',
          'أنهيت «' || coalesce(v_course_title, 'الكورس') || '» كاملًا. ما تعلمته صار مهارة — ثبّتها بالمراجعة.',
          'success', (select subject from public.courses where id = v_course_id)
        );
      end if;
    end if;
  exception when others then
    return new;
  end;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_students_of_new_content()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_parent_id uuid;
  v_course_title text;
  v_title text;
  v_body text;
begin
  -- ما ننبّهش إلا لما المحتوى يبقى منشورًا فعلًا، ومرة واحدة عند أول نشر
  if new.is_published is not true then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.is_published is true then
    return new;
  end if;

  select c.parent_course_id, c.title
    into v_parent_id, v_course_title
  from public.courses c
  where c.id = new.course_id;

  if tg_table_name = 'lessons' then
    v_title := 'درس جديد متاح';
    v_body := 'أُضيف درس «' || new.title || '»'
              || coalesce(' في ' || v_course_title, '') || '. ابدأ الآن.';
  else
    v_title := 'اختبار جديد متاح';
    v_body := 'أُضيف اختبار «' || new.title || '»'
              || coalesce(' في ' || v_course_title, '') || '. جاهز تجرّبه ؟';
  end if;

  -- الاشتراك ممكن يكون على الكورس نفسه أو على الباقة الأب اللي تحتها المحتوى
  insert into public.notifications (user_id, title, body, type, subject)
  select distinct e.student_id, v_title, v_body, 'info', (select subject from public.courses where id = new.course_id)
  from public.enrollments e
  join public.profiles p on p.id = e.student_id and p.role = 'student'
  where e.course_id in (new.course_id, v_parent_id)
    and e.payment_status = 'paid'
    and (e.expires_at is null or e.expires_at > now());

  return new;
exception when others then
  -- الإشعار مايعطّلش إنشاء المحتوى أبدًا
  return new;
end;
$function$;

create function private.grant_verbal_access(p_student_email text, p_course uuid, p_expires_at timestamptz)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  target_student uuid;
begin
  if (select private.current_staff_subject()) is distinct from 'verbal' then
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

create function public.grant_verbal_access(p_student_email text, p_course uuid, p_expires_at timestamptz default null)
returns void language sql set search_path = ''
as $$
  select private.grant_verbal_access(p_student_email, p_course, p_expires_at);
$$;
revoke all on function private.grant_verbal_access(text,uuid,timestamptz), public.grant_verbal_access(text,uuid,timestamptz)
  from public, anon;
grant execute on function private.grant_verbal_access(text,uuid,timestamptz), public.grant_verbal_access(text,uuid,timestamptz)
  to authenticated;

CREATE OR REPLACE FUNCTION public.redeem_discount_code(p_code text, p_course_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_code public.discount_codes%rowtype; v_uid uuid := auth.uid(); v_user_email text; v_enrollment_id uuid;
begin
  if v_uid is null then return jsonb_build_object('success', false, 'message', 'يجب تسجيل الدخول أولًا'); end if;
  if coalesce(public.auth_role(), '') <> 'student' or not exists (
    select 1 from public.courses where id = p_course_id and subject = 'quantitative' and is_published
  ) then return jsonb_build_object('success', false, 'message', 'الكورس غير متاح'); end if;
  select lower(trim(u.email)) into v_user_email from auth.users u where u.id = v_uid;
  if v_user_email is null then return jsonb_build_object('success', false, 'message', 'تعذر التحقق من البريد الإلكتروني للحساب'); end if;
  select * into v_code from public.discount_codes where upper(code) = upper(trim(p_code)) for update;
  if not found then return jsonb_build_object('success', false, 'message', 'كود الخصم غير صحيح'); end if;
  if not v_code.is_active then return jsonb_build_object('success', false, 'message', 'كود الخصم غير مفعّل حاليًا'); end if;
  if v_code.applies_to <> 'course' or v_code.target_course_id <> p_course_id then return jsonb_build_object('success', false, 'message', 'هذا الكود مخصص لكورس آخر'); end if;
  if nullif(trim(v_code.allowed_email), '') is not null and lower(trim(v_code.allowed_email)) <> v_user_email then return jsonb_build_object('success', false, 'message', 'هذا الكود مخصص لحساب آخر'); end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then return jsonb_build_object('success', false, 'message', 'انتهت صلاحية هذا الكود'); end if;
  if v_code.max_uses is not null and (v_code.used_count + (select count(*) from private.discount_code_reservations r where r.discount_code_id = v_code.id and r.status = 'pending' and r.expires_at >= now())) >= v_code.max_uses then return jsonb_build_object('success', false, 'message', 'تم استخدام هذا الكود بالحد الأقصى المسموح'); end if;
  if not exists (select 1 from public.courses where id = p_course_id and is_published = true) then return jsonb_build_object('success', false, 'message', 'الكورس غير موجود'); end if;
  if v_code.discount_percent < 100 then return jsonb_build_object('success', true, 'redeemed', false, 'discount_percent', v_code.discount_percent); end if;
  select id into v_enrollment_id from public.enrollments where student_id = v_uid and course_id = p_course_id;
  if v_enrollment_id is null then
    insert into public.enrollments (student_id, course_id, payment_status, amount_paid, payment_method, discount_code_id) values (v_uid, p_course_id, 'paid', 0, 'discount_code', v_code.id) returning id into v_enrollment_id;
  else
    update public.enrollments set payment_status = 'paid', amount_paid = 0, payment_method = 'discount_code', discount_code_id = v_code.id, enrolled_at = now(), expires_at = null where id = v_enrollment_id;
  end if;
  update public.discount_codes set used_count = used_count + 1 where id = v_code.id;
  return jsonb_build_object('success', true, 'redeemed', true, 'discount_percent', 100, 'enrollment_id', v_enrollment_id);
end;
$function$;
