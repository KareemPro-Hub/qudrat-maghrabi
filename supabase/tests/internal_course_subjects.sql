begin;
do $test$
declare
  quant_course constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e001';
  verbal_course constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e002';
  quant_lesson constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e003';
  verbal_lesson constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e004';
  quant_quiz constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e005';
  verbal_quiz constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e006';
  quant_teacher constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e007';
  verbal_teacher constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e008';
  quant_student constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e009';
  verbal_student constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e010';
  dual_student constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e011';
  expired_student constant uuid := 'e23fa010-a671-4a11-8838-4b530cf8e012';
begin
  insert into auth.users (id, email, raw_user_meta_data)
    select fixture.id, fixture.email,
      jsonb_build_object('phone', '+12025550100', 'qudrat_provisioned_role', 'verbal_teacher')
    from (values (quant_teacher, 'subject-quant-teacher@example.invalid'),
                 (verbal_teacher, 'subject-verbal-teacher@example.invalid'),
                 (quant_student, 'subject-quant-student@example.invalid'),
                 (verbal_student, 'subject-verbal-student@example.invalid'),
                 (dual_student, 'subject-dual-student@example.invalid'),
                 (expired_student, 'subject-expired-student@example.invalid')) fixture(id, email);
  update public.profiles set role = 'admin' where id = quant_teacher;
  update auth.users set raw_app_meta_data = '{"qudrat_provisioned_role":"verbal_teacher"}'::jsonb
    where id = verbal_teacher;
  if not exists (select 1 from public.profiles where id = verbal_teacher and role = 'teacher' and staff_subject = 'verbal')
    or not exists (select 1 from public.profiles where id = quant_student and role = 'student' and staff_subject is null) then
    raise exception 'staff provisioning trusted the wrong source of role metadata';
  end if;

  insert into public.courses (id, title, subject, price, is_published)
    values (quant_course, 'Internal subject test Q', 'quantitative', 25, true),
           (verbal_course, 'Internal subject test V', 'verbal', 0, true);
  insert into public.lessons (id, course_id, title, video_id, is_free_preview, is_published, order_index)
    values (quant_lesson, quant_course, 'Q', 'quant-direct-fixture', true, true, 1),
           (verbal_lesson, verbal_course, 'V', 'verbal-direct-fixture', true, true, 1);
  insert into public.lesson_videos (lesson_id, title, video_id, order_index)
    values (quant_lesson, 'Q part', 'quant-part-fixture', 1);
  insert into public.quizzes (id, course_id, lesson_id, title, is_published)
    values (quant_quiz, quant_course, quant_lesson, 'Q quiz', true),
           (verbal_quiz, verbal_course, verbal_lesson, 'V quiz', true);
  insert into public.quiz_questions (quiz_id, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation_video_id)
    values (quant_quiz, 'Q question', 'a', 'b', 'c', 'd', 'a', 'quant-explanation-fixture'),
           (verbal_quiz, 'V question', 'a', 'b', 'c', 'd', 'a', 'verbal-explanation-fixture');
  insert into public.enrollments (student_id, course_id, payment_status, expires_at)
    values (quant_student, quant_course, 'paid', now() + interval '1 day'),
           (dual_student, quant_course, 'paid', now() + interval '1 day'),
           (dual_student, verbal_course, 'paid', now() + interval '1 day'),
           (expired_student, verbal_course, 'paid', now() - interval '1 day');

  set local role service_role;
  perform set_config('request.jwt.claim.role', 'service_role', true);
  if not public.has_active_course_access(quant_student, quant_course)
    or not public.has_active_course_access(dual_student, verbal_course)
    or public.has_active_course_access(expired_student, verbal_course)
    or public.has_active_course_access(quant_student, verbal_course) then
    raise exception 'video backend returned the wrong course entitlement';
  end if;
  if public.get_video_playback_access(verbal_student, quant_course, 'quant-direct-fixture') <> 'allowed'
    or public.get_video_playback_access(verbal_student, quant_course, 'quant-part-fixture') <> 'allowed'
    or public.get_video_playback_access(verbal_student, quant_course, 'quant-explanation-fixture') <> 'allowed'
    or public.get_video_playback_access(dual_student, verbal_course, 'verbal-direct-fixture') <> 'allowed'
    or public.get_video_playback_access(expired_student, verbal_course, 'verbal-explanation-fixture') <> 'enrollment_required'
    or public.get_video_playback_access(quant_student, verbal_course, 'verbal-direct-fixture') <> 'enrollment_required'
    or public.get_video_playback_access(dual_student, quant_course, 'verbal-direct-fixture') <> 'unavailable'
    or public.get_video_playback_access(quant_teacher, quant_course, 'quant-direct-fixture') <> 'student_required' then
    raise exception 'playback did not preserve ownership, entitlement or free preview checks';
  end if;

  set local role anon;
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  if not exists (select 1 from public.courses where id = quant_course)
    or exists (select 1 from public.courses where id = verbal_course)
    or exists (select 1 from public.lesson_public_outline where id = verbal_lesson)
    or has_function_privilege('anon', 'public.get_course_stats()', 'execute') then
    raise exception 'guest subject access is wrong';
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if has_function_privilege('authenticated', 'public.get_video_playback_access(uuid,uuid,text)', 'execute') then
    raise exception 'browser users can call the internal playback check';
  end if;
  perform set_config('request.jwt.claim.sub', quant_teacher::text, true);
  if not exists (select 1 from public.courses where id = quant_course)
    or exists (select 1 from public.courses where id = verbal_course)
    or exists (select 1 from public.lessons where id = verbal_lesson)
    or exists (select 1 from public.quiz_questions where quiz_id = verbal_quiz)
    or exists (select 1 from public.enrollments where course_id = verbal_course)
    or exists (select 1 from public.profiles where id = verbal_teacher)
    or exists (select 1 from public.notifications where subject = 'verbal') then
    raise exception 'quantitative dashboard has incorrect data';
  end if;
  begin
    perform public.get_quiz_questions_for_student(verbal_quiz);
    raise exception 'quantitative staff could load a verbal quiz via RPC';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.grant_verbal_access('subject-verbal-student@example.invalid', verbal_course);
    raise exception 'quantitative staff could assign verbal access';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', verbal_teacher::text, true);
  if (select count(*) from public.courses where id = verbal_course) <> 1
    or exists (select 1 from public.courses where id = quant_course)
    or exists (select 1 from public.quiz_questions where quiz_id = quant_quiz)
    or exists (select 1 from public.profiles where id in (quant_teacher, quant_student))
    or exists (select 1 from public.enrollments where course_id = quant_course)
    or exists (select 1 from public.notifications where subject = 'quantitative') then
    raise exception 'verbal dashboard has incorrect data';
  end if;
  if (select count(*) from public.quiz_questions where quiz_id = verbal_quiz) <> 1 then
    raise exception 'verbal teacher cannot manage verbal questions';
  end if;
  update public.lessons set title = 'unauthorized' where id = quant_lesson;
  if found then raise exception 'verbal teacher modified a quantitative lesson'; end if;
  perform public.grant_verbal_access('subject-verbal-student@example.invalid', verbal_course);
  if not exists (select 1 from public.enrollments where student_id = verbal_student and course_id = verbal_course and payment_status = 'paid')
    or not exists (select 1 from public.profiles where id = verbal_student) then
    raise exception 'internal verbal enrollment failed';
  end if;

  perform set_config('request.jwt.claim.sub', quant_student::text, true);
  if public.has_active_course_access(quant_student, verbal_course)
    or exists (select 1 from public.lessons where id = verbal_lesson)
    or exists (select 1 from public.quizzes where id = verbal_quiz) then
    raise exception 'quantitative student received verbal content';
  end if;
  begin
    insert into public.enrollments (student_id, course_id, payment_status) values (quant_student, verbal_course, 'paid');
    raise exception 'student granted their own verbal access';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', verbal_student::text, true);
  if not public.has_active_course_access(verbal_student, verbal_course)
    or public.has_active_course_access(verbal_student, quant_course)
    or (select count(*) from public.get_quiz_questions_for_student(verbal_quiz)) <> 1 then
    raise exception 'verbal-only student access is wrong';
  end if;

  perform set_config('request.jwt.claim.sub', dual_student::text, true);
  if not public.has_active_course_access(dual_student, quant_course)
    or not public.has_active_course_access(dual_student, verbal_course) then
    raise exception 'dual enrollment did not allow both subjects';
  end if;

  perform set_config('request.jwt.claim.sub', expired_student::text, true);
  if public.has_active_course_access(expired_student, verbal_course)
    or exists (select 1 from public.courses where id = verbal_course) then
    raise exception 'expired verbal access survived';
  end if;
  reset role;
end;
$test$;
rollback;
select 'Subject isolation and enrollment checks passed' as result;
