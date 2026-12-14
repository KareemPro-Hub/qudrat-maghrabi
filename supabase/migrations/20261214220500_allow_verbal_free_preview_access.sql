-- Allow non-subscribed students to access and play published free-preview lessons
-- (and their video parts, files, and attached homework quizzes) in "بابا اللفظي"
-- while keeping all paid Verbal content and staff subject isolation strictly locked.

create or replace function public.quiz_is_free_lesson_homework(p_quiz_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.quizzes q
    join public.lessons l
      on l.id = q.lesson_id
     and l.course_id = q.course_id
    join public.courses c on c.id = q.course_id
    where q.id = p_quiz_id
      and q.is_published = true
      and l.is_published = true
      and l.is_free_preview = true
      and c.is_published = true
  );
$function$;

create or replace function private.subject_content_allowed(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
      when scope.subject is not null then c.subject = scope.subject
      when c.subject = 'quantitative' then true
      when c.is_published is not true then false
      when private.verbal_course_access(c.id, c.parent_course_id) then true
      when not exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'student' and p.is_active
      ) then false
      when p_type = 'course' then exists (
        select 1
        from public.lessons l
        where l.course_id = c.id
          and l.is_published = true
          and l.is_free_preview = true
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
      when p_type = 'quiz' then public.quiz_is_free_lesson_homework(p_id)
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

alter policy subject_scope_select on public.lessons
  using ((select private.is_platform_owner()) or private.subject_content_allowed('lesson', id));

alter policy subject_scope_select on public.quizzes
  using ((select private.is_platform_owner()) or private.subject_content_allowed('quiz', id));

create or replace function public.get_video_playback_access(p_student_id uuid, p_course_id uuid, p_video_id text)
returns text
language plpgsql
stable
set search_path = ''
as $function$
declare
  matching_videos bigint;
  free_preview boolean;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_student_id and p.role = 'student' and coalesce(p.is_active, true)
  ) then
    return 'student_required';
  end if;

  perform 1
  from public.courses c where c.id = p_course_id and c.is_published;
  if not found then
    return 'unavailable';
  end if;

  select count(*), coalesce(bool_or(l.is_free_preview), false)
  into matching_videos, free_preview
  from public.lessons l
  where l.course_id = p_course_id and l.is_published and l.video_id = p_video_id;

  if matching_videos = 0 then
    select count(*), coalesce(bool_or(l.is_free_preview), false)
    into matching_videos, free_preview
    from public.lesson_videos v
    join public.lessons l on l.id = v.lesson_id
    where l.course_id = p_course_id and l.is_published and v.video_id = p_video_id;
  end if;

  if matching_videos = 0 then
    select count(*), coalesce(bool_or(
      case when p_course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e' then
        public.quiz_is_free_golden_section(q.id)
      else public.quiz_is_free_lesson_homework(q.id)
      end
    ), false)
    into matching_videos, free_preview
    from public.quiz_questions question
    join public.quizzes q on q.id = question.quiz_id
    where q.course_id = p_course_id and q.is_published
      and question.explanation_video_id = p_video_id;
  end if;

  if matching_videos = 0 and p_course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e' then
    select count(*), coalesce(bool_or(public.quiz_is_free_golden_section(q.id)), false)
    into matching_videos, free_preview
    from public.quizzes q
    where q.course_id = p_course_id and q.lesson_id is null and q.is_published
      and q.section_video_id = p_video_id;
  end if;

  if matching_videos = 0 then return 'unavailable'; end if;
  if free_preview
    or public.has_active_course_access(p_student_id, p_course_id) then
    return 'allowed';
  end if;
  return 'enrollment_required';
end;
$function$;

-- Record each signed reversal and its in-app alerts in one transaction.
create or replace function public.record_paymob_reversal(
  p_attempt_id uuid, p_transaction_id text, p_order_id text, p_kind text, p_amount_minor bigint
)
returns boolean
language plpgsql
set search_path = ''
as $function$
declare
  v_course_id uuid;
  v_event_key text := p_kind || ':' || p_transaction_id;
  v_now timestamptz := now();
begin
  if p_kind is null or p_kind not in ('refunded', 'voided')
    or nullif(trim(p_transaction_id), '') is null
    or nullif(trim(p_order_id), '') is null
    or p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'invalid Paymob reversal';
  end if;

  update public.payment_attempts a
  set metadata = a.metadata || jsonb_build_object(
    'refund_type', p_kind,
    'refund_transaction_id', p_transaction_id,
    'refund_recorded_at', v_now,
    'refund_amount_minor', p_amount_minor,
    'paymob_reversals', coalesce(a.metadata->'paymob_reversals', '{}'::jsonb)
      || jsonb_build_object(v_event_key, jsonb_build_object('amount_minor', p_amount_minor, 'recorded_at', v_now))
  )
  where a.id = p_attempt_id and a.provider = 'paymob' and a.status = 'paid'
    and a.provider_order_id = p_order_id and p_amount_minor <= a.amount_minor
    and not (coalesce(a.metadata->'paymob_reversals', '{}'::jsonb) ? v_event_key)
  returning a.course_id into v_course_id;

  if not found then return false; end if;

  insert into public.notifications (user_id, title, body, type, subject)
  select p.id,
    case p_kind when 'refunded' then 'استرداد دفعة عبر Paymob' else 'إلغاء دفعة عبر Paymob' end,
    'جرى تحديث الدفعة ' || p_attempt_id::text || ' في ' || c.title || '.',
    'warning',
    c.subject
  from public.courses c cross join public.profiles p
  where c.id = v_course_id and p.role = 'admin' and p.is_active and p.staff_subject is null;

  return true;
end;
$function$;

revoke all on function public.record_paymob_reversal(uuid, text, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.record_paymob_reversal(uuid, text, text, text, bigint)
  to service_role;
