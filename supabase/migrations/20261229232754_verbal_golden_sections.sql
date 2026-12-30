-- Existing clients and in-progress attempts retain the quantitative track.
alter table private.golden_simulation_attempts
  add column subject text not null default 'quantitative' check (subject in ('quantitative','verbal'));
create unique index one_open_golden_simulation_per_subject
  on private.golden_simulation_attempts(student_id,subject) where finished_at is null;
drop index private.one_open_golden_simulation_per_student;

create function private.golden_simulation_access(student uuid, p_subject text)
returns boolean language sql stable set search_path = '' as $$
  select case p_subject
    when 'quantitative' then private.golden_simulation_access(student)
    when 'verbal' then public.has_active_course_access(student, '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid)
    else false end
$$;

create function private.get_golden_simulation(p_subject text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  student uuid := private.golden_simulation_student();
  attempt private.golden_simulation_attempts%rowtype;
begin
  if not private.golden_simulation_access(student,p_subject) then return jsonb_build_object('eligible',false); end if;
  select a.* into attempt from private.golden_simulation_attempts a
  where a.student_id = student and a.subject = p_subject order by a.deadline desc limit 1 for update;
  if not found then return jsonb_build_object('eligible',true,'attempt',null); end if;
  if attempt.finished_at is null and clock_timestamp() >= attempt.deadline then
    update private.golden_simulation_attempts set finished_at = attempt.deadline
      where id = attempt.id returning * into attempt;
  end if;
  return jsonb_build_object('eligible',true,'attempt',private.golden_simulation_payload(attempt));
end;
$$;

create function private.start_golden_simulation(p_subject text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  student uuid := private.golden_simulation_student();
  course constant uuid := case when p_subject = 'verbal'
    then '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid
    else '6aab68b7-eab2-401f-b98e-8f7e9689835e'::uuid end;
  attempt private.golden_simulation_attempts%rowtype;
  picked jsonb;
  sections int;
begin
  if not private.golden_simulation_access(student,p_subject) then
    raise exception 'Golden Sections access required' using errcode = '42501';
  end if;

  -- Serialize starts for the same student, including starts from multiple tabs.
  perform pg_advisory_xact_lock(hashtextextended('golden-simulation:' || student::text, 0));
  select a.* into attempt from private.golden_simulation_attempts a
    where a.student_id = student and a.subject = p_subject and a.finished_at is null for update;
  if found then
    if clock_timestamp() < attempt.deadline then return private.golden_simulation_payload(attempt); end if;
    update private.golden_simulation_attempts set finished_at = attempt.deadline where id = attempt.id;
  end if;

  with candidates as materialized (
    select q.id, q.title, random() as sample
    from public.quizzes q
    join public.quiz_questions qq on qq.quiz_id = q.id and qq.correct_answer in ('a','b','c','d')
    where q.course_id = course and q.lesson_id is null and q.is_published
      and (p_subject = 'quantitative' or q.title ~ '^القسم الذهبي [0-9]{3} - ')
    group by q.id
    having count(*) >= 3
    order by sample limit 5
  ), section_order as (
    select c.*, row_number() over (order by c.sample) as n from candidates c
  ), selected as (
    select s.id as section_id, s.title as section_title, qq.*
    from section_order s
    cross join lateral (
      select p.id,p.question_text,p.question_image_url,p.option_a,p.option_b,p.option_c,p.option_d,
        p.correct_answer,p.explanation
      from public.quiz_questions p where p.quiz_id = s.id and p.correct_answer in ('a','b','c','d')
      order by random() limit case when s.n = 1 then 3 else 2 end
    ) qq
  )
  select count(distinct section_id),jsonb_agg(jsonb_build_object(
    'id',id,'section_id',section_id,'section_title',section_title,
    'text',question_text,'image',question_image_url,
    'options',jsonb_build_object('a',option_a,'b',option_b,'c',option_c,'d',option_d),
    'answer',correct_answer,'explanation',explanation
  ) order by random()) into sections,picked from selected;
  if sections <> 5 or jsonb_array_length(picked) <> 11 then
    raise exception 'Fewer than five published sections available' using errcode = '22023';
  end if;

  insert into private.golden_simulation_attempts (student_id,subject,deadline,questions)
    values (student,p_subject,clock_timestamp()+interval '11 minutes',picked)
    returning * into attempt;
  return private.golden_simulation_payload(attempt);
end;
$$;

create or replace function public.update_golden_simulation(
  p_attempt_id uuid,p_question_id uuid default null,p_answer text default null,p_finish boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  student uuid := private.golden_simulation_student();
  attempt private.golden_simulation_attempts%rowtype;
begin
  select a.* into attempt from private.golden_simulation_attempts a
    where a.id = p_attempt_id and a.student_id = student for update;
  if not found then raise exception 'Simulation unavailable' using errcode = '42501'; end if;
  if not private.golden_simulation_access(student,attempt.subject) then
    raise exception 'Golden Sections access required' using errcode = '42501';
  end if;
  if attempt.finished_at is not null then return private.golden_simulation_payload(attempt); end if;

  if clock_timestamp() >= attempt.deadline or coalesce(p_finish,false) then
    update private.golden_simulation_attempts set finished_at = least(clock_timestamp(),attempt.deadline)
      where id = attempt.id returning * into attempt;
  else
    if p_question_id is null or p_answer is null or p_answer not in ('a','b','c','d')
      or not exists (select 1 from jsonb_array_elements(attempt.questions) q where q ->> 'id' = p_question_id::text)
    then raise exception 'Invalid simulation answer' using errcode = '22023'; end if;
    update private.golden_simulation_attempts set answers = answers || jsonb_build_object(p_question_id::text,p_answer)
      where id = attempt.id returning * into attempt;
  end if;
  return private.golden_simulation_payload(attempt);
end;
$$;

revoke all on function private.golden_simulation_access(uuid,text), private.get_golden_simulation(text),
  private.start_golden_simulation(text) from public, anon, authenticated;

create or replace function public.get_golden_simulation()
returns jsonb language sql security definer set search_path = '' as $$
  select private.get_golden_simulation('quantitative')
$$;

create or replace function public.start_golden_simulation()
returns jsonb language sql security definer set search_path = '' as $$
  select private.start_golden_simulation('quantitative')
$$;

create or replace function public.get_verbal_golden_simulation()
returns jsonb language sql security definer set search_path = '' as $$
  select private.get_golden_simulation('verbal')
$$;

create or replace function public.start_verbal_golden_simulation()
returns jsonb language sql security definer set search_path = '' as $$
  select private.start_golden_simulation('verbal')
$$;

revoke all on function public.get_verbal_golden_simulation(), public.start_verbal_golden_simulation() from public, anon;
grant execute on function public.get_verbal_golden_simulation(), public.start_verbal_golden_simulation() to authenticated;
