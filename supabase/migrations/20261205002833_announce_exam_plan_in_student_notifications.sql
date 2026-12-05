alter table public.notifications
  add column feature_key text check (feature_key is null or feature_key = 'exam_plan_ready');

create unique index notifications_feature_once
  on public.notifications(user_id, feature_key)
  where feature_key is not null;

create function private.protect_notification_feature()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' and new.feature_key is not null then
      raise exception 'Reserved notification key' using errcode = '42501';
    elsif tg_op = 'UPDATE' and new.feature_key is distinct from old.feature_key then
      raise exception 'Reserved notification key' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

revoke all on function private.protect_notification_feature() from public, anon, authenticated;
create trigger protect_notification_feature before insert or update of feature_key on public.notifications
  for each row execute function private.protect_notification_feature();

create function private.exam_plan_eligible_enrollment(p_course_id uuid)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.courses c
    where c.subject = 'quantitative' and c.is_published
      and c.id in ('40176e62-f9e8-4a85-82ce-5cfb8e65c15c', '6aab68b7-eab2-401f-b98e-8f7e9689835e')
      and (c.id = p_course_id or c.parent_course_id = p_course_id)
  )
$$;
revoke all on function private.exam_plan_eligible_enrollment(uuid) from public, anon, authenticated;

create function private.announce_exam_plan(p_student_id uuid)
returns void language sql set search_path = ''
as $$
  insert into public.notifications (user_id, title, body, type, subject, feature_key)
  select p.id, 'خطة اختبارك جاهزة',
    'حدّد موعد اختبارك، ونرتّب لك الدروس ونماذج الأسئلة يومًا بيوم.',
    'info', 'quantitative', 'exam_plan_ready'
  from public.profiles p
  where p.id = p_student_id and p.role = 'student' and p.is_active
  on conflict (user_id, feature_key) where feature_key is not null do nothing;
$$;
revoke all on function private.announce_exam_plan(uuid) from public, anon, authenticated;

create function private.announce_exam_plan_on_enrollment()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.payment_status = 'paid' and (new.expires_at is null or new.expires_at > now())
    and private.exam_plan_eligible_enrollment(new.course_id) then
    perform private.announce_exam_plan(new.student_id);
  end if;
  return new;
end
$$;

revoke all on function private.announce_exam_plan_on_enrollment() from public, anon, authenticated;
create trigger announce_exam_plan_on_enrollment
  after insert or update of student_id, course_id, payment_status, expires_at on public.enrollments
  for each row execute function private.announce_exam_plan_on_enrollment();

select private.announce_exam_plan(eligible.student_id)
from (
  select distinct e.student_id
  from public.enrollments e
  where e.payment_status = 'paid' and (e.expires_at is null or e.expires_at > now())
    and private.exam_plan_eligible_enrollment(e.course_id)
) eligible;
