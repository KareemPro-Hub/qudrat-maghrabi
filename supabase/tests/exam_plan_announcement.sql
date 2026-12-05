begin;
do $test$
declare
  learner constant uuid := '0de11205-8926-4b28-b847-a0bdb1623101';
  other_learner constant uuid := '0de11205-8926-4b28-b847-a0bdb1623102';
  foundation constant uuid := '40176e62-f9e8-4a85-82ce-5cfb8e65c15c';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (learner, 'exam-plan-notice-test@example.invalid', '{"phone":"+12025550100"}'),
    (other_learner, 'exam-plan-notice-other@example.invalid', '{"phone":"+12025550101"}');

  insert into public.enrollments (student_id, course_id, payment_status)
    values (learner, foundation, 'pending');
  if exists (select 1 from public.notifications where user_id = learner and feature_key = 'exam_plan_ready') then
    raise exception 'pending enrollment received an announcement';
  end if;

  update public.enrollments set payment_status = 'paid', expires_at = now() + interval '1 day'
    where student_id = learner and course_id = foundation;
  update public.enrollments set expires_at = now() + interval '7 days'
    where student_id = learner and course_id = foundation;
  if (select count(*) from public.notifications where user_id = learner and feature_key = 'exam_plan_ready') <> 1 then
    raise exception 'paid enrollment or renewal did not produce exactly one announcement';
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', learner::text, true);
  update public.notifications set is_read = true where user_id = learner and feature_key = 'exam_plan_ready';
  if not found then raise exception 'student could not mark own announcement read'; end if;

  perform set_config('request.jwt.claim.sub', other_learner::text, true);
  if exists (select 1 from public.notifications where user_id = learner and feature_key = 'exam_plan_ready') then
    raise exception 'another student could read the announcement';
  end if;
  begin
    insert into public.notifications (user_id, title, body, feature_key)
      values (other_learner, 'spoof', 'spoof', 'exam_plan_ready');
    raise exception 'student could forge an announcement';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$test$;
rollback;
select 'Exam plan announcement checks passed' as result;
