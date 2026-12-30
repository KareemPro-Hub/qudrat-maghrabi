-- Short verbal sections can supply two questions. Draw the third from a longer section.
create or replace function private.start_golden_simulation(p_subject text)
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
    select q.id, q.title, random() as sample, count(*) as available
    from public.quizzes q
    join public.quiz_questions qq on qq.quiz_id = q.id and qq.correct_answer in ('a','b','c','d')
    where q.course_id = course and q.lesson_id is null and q.is_published
      and (p_subject = 'quantitative' or q.title ~ '^القسم الذهبي [0-9]{3} - ')
    group by q.id
    having count(*) >= case when p_subject = 'verbal' then 2 else 3 end
    order by sample limit 5
  ), section_order as (
    select c.*, row_number() over (order by (c.available >= 3) desc, c.sample) as n from candidates c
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
