-- Link full-section explanation videos from Bunny Stream library 706043
-- for Golden Sections 5 through 26 (22 sections total; 1..4 already linked).

begin;

do $$
declare
  v_collisions int;
  v_updated int;
begin
  with incoming(quiz_id, expected_title, video_id) as (
    values
      ('3ade76ad-df74-48dd-aad8-4b448492484f'::uuid, 'القسم الخامس',          'e5b702cb-2c46-44f6-9f0c-06bd924370ac'),
      ('da73b6b4-068e-436f-a695-20e55df3b656'::uuid, 'القسم السادس',          'c94f2e27-5271-4a90-a6d0-4d8851ed9213'),
      ('bf440267-6a78-4ee0-ac1a-d9162888726a'::uuid, 'القسم السابع',          '610360c2-5390-46e1-8406-e166662ee9a6'),
      ('cdc4070a-0ef5-47d8-8d26-2c4c8e930dea'::uuid, 'القسم الثامن',          '0991da27-ae89-42ed-ae49-9aefb6722920'),
      ('b700023d-3741-4d9e-9591-fd5c6c8dae93'::uuid, 'القسم التاسع',          '1ea5a984-3df8-42d9-bb11-874d5ed48611'),
      ('24285cb0-defc-4277-a087-2e1afa29191e'::uuid, 'القسم العاشر',          '51f58c7b-6028-4261-a9cf-9e447fca7f74'),
      ('356ebf59-e2a4-4318-bea2-bc4736692556'::uuid, 'القسم الحادي عشر',      '1b9f4603-4c09-4194-82bc-a24e2c6cbb14'),
      ('71663329-4fab-4183-94d9-48df41b964ea'::uuid, 'القسم الثاني عشر',      'd81ab230-f421-4cba-81f4-d04bf7055ab6'),
      ('4346edd7-01c9-43b9-95dc-fd87ce549816'::uuid, 'القسم الثالث عشر',      '68733087-40db-4340-ab76-f85cdf7e02d0'),
      ('88640bb8-89ca-4b25-ab17-bf632df59972'::uuid, 'القسم الرابع عشر',      '9844d77c-bf46-4d05-a222-849067c8a06d'),
      ('d54d6b17-952c-4e01-9d83-d5fb774a8877'::uuid, 'القسم الخامس عشر',      'c2774689-dc48-4b8e-a5f4-fe7d6420bcc3'),
      ('28295308-b10c-45db-a7e9-7bdf5ce71188'::uuid, 'القسم السادس عشر',      'd7601d39-a374-426b-8dbf-e07d0d24aa3d'),
      ('8374c9ed-e1ce-42ff-b9d9-ac30ed31ba42'::uuid, 'القسم السابع عشر',      '4b2c98da-7372-4892-b05d-40e20dcd3ef4'),
      ('6e7b274d-cd9a-4c58-b39c-2cab0861328f'::uuid, 'القسم الثامن عشر',      '1d4755a8-47eb-45d7-af32-bf698b48c9c1'),
      ('9df96b17-e621-4720-b7ca-3ca27a98247c'::uuid, 'القسم التاسع عشر',      'dded4fda-826d-4f6f-b71a-d43da6cee88c'),
      ('c5bcbf7d-2a33-46b2-a3b1-b6859192c875'::uuid, 'القسم العشرون',         'edced2d8-4782-4bd1-8e01-d4d8fff003dc'),
      ('812a0956-cbac-42ae-8976-7dac578d0018'::uuid, 'القسم الحادي والعشرون', 'e8d69c29-e483-4efc-be29-fcb51bd24ddf'),
      ('ac5083e5-770f-453c-b642-9080c4ff06ce'::uuid, 'القسم الثاني والعشرون', '7c4cfd23-8556-4182-89cc-4652cb2d06b3'),
      ('7428bb8b-2d1f-4e5b-9bb5-141efd0ce2f8'::uuid, 'القسم الثالث والعشرون', 'b24bf960-62fb-4815-b23c-dadd8dbc07b5'),
      ('07b0e86e-7a78-42b7-9a8a-d49ef2e82526'::uuid, 'القسم الرابع والعشرون', 'ff814be4-7f87-4f49-86b5-801a56c298da'),
      ('392a7ef9-6581-4867-a848-c94b2b9277c5'::uuid, 'القسم الخامس والعشرون', '728aba63-25dd-4cd5-9368-055186c7935d'),
      ('98868467-b1ff-42fc-bd6a-be2f4c650915'::uuid, 'القسم السادس والعشرون', '98aa31ab-a19f-40e2-9137-05f0dfd0631e')
  )
  select count(*) into v_collisions
  from incoming i
  where exists (
    select 1 from public.quiz_questions qq where qq.explanation_video_id = i.video_id
  ) or exists (
    select 1 from public.quizzes q where q.section_video_id = i.video_id and q.id <> i.quiz_id
  );

  if v_collisions > 0 then
    raise exception 'Collision detected with existing videos: %', v_collisions;
  end if;

  with incoming(quiz_id, expected_title, video_id) as (
    values
      ('3ade76ad-df74-48dd-aad8-4b448492484f'::uuid, 'القسم الخامس',          'e5b702cb-2c46-44f6-9f0c-06bd924370ac'),
      ('da73b6b4-068e-436f-a695-20e55df3b656'::uuid, 'القسم السادس',          'c94f2e27-5271-4a90-a6d0-4d8851ed9213'),
      ('bf440267-6a78-4ee0-ac1a-d9162888726a'::uuid, 'القسم السابع',          '610360c2-5390-46e1-8406-e166662ee9a6'),
      ('cdc4070a-0ef5-47d8-8d26-2c4c8e930dea'::uuid, 'القسم الثامن',          '0991da27-ae89-42ed-ae49-9aefb6722920'),
      ('b700023d-3741-4d9e-9591-fd5c6c8dae93'::uuid, 'القسم التاسع',          '1ea5a984-3df8-42d9-bb11-874d5ed48611'),
      ('24285cb0-defc-4277-a087-2e1afa29191e'::uuid, 'القسم العاشر',          '51f58c7b-6028-4261-a9cf-9e447fca7f74'),
      ('356ebf59-e2a4-4318-bea2-bc4736692556'::uuid, 'القسم الحادي عشر',      '1b9f4603-4c09-4194-82bc-a24e2c6cbb14'),
      ('71663329-4fab-4183-94d9-48df41b964ea'::uuid, 'القسم الثاني عشر',      'd81ab230-f421-4cba-81f4-d04bf7055ab6'),
      ('4346edd7-01c9-43b9-95dc-fd87ce549816'::uuid, 'القسم الثالث عشر',      '68733087-40db-4340-ab76-f85cdf7e02d0'),
      ('88640bb8-89ca-4b25-ab17-bf632df59972'::uuid, 'القسم الرابع عشر',      '9844d77c-bf46-4d05-a222-849067c8a06d'),
      ('d54d6b17-952c-4e01-9d83-d5fb774a8877'::uuid, 'القسم الخامس عشر',      'c2774689-dc48-4b8e-a5f4-fe7d6420bcc3'),
      ('28295308-b10c-45db-a7e9-7bdf5ce71188'::uuid, 'القسم السادس عشر',      'd7601d39-a374-426b-8dbf-e07d0d24aa3d'),
      ('8374c9ed-e1ce-42ff-b9d9-ac30ed31ba42'::uuid, 'القسم السابع عشر',      '4b2c98da-7372-4892-b05d-40e20dcd3ef4'),
      ('6e7b274d-cd9a-4c58-b39c-2cab0861328f'::uuid, 'القسم الثامن عشر',      '1d4755a8-47eb-45d7-af32-bf698b48c9c1'),
      ('9df96b17-e621-4720-b7ca-3ca27a98247c'::uuid, 'القسم التاسع عشر',      'dded4fda-826d-4f6f-b71a-d43da6cee88c'),
      ('c5bcbf7d-2a33-46b2-a3b1-b6859192c875'::uuid, 'القسم العشرون',         'edced2d8-4782-4bd1-8e01-d4d8fff003dc'),
      ('812a0956-cbac-42ae-8976-7dac578d0018'::uuid, 'القسم الحادي والعشرون', 'e8d69c29-e483-4efc-be29-fcb51bd24ddf'),
      ('ac5083e5-770f-453c-b642-9080c4ff06ce'::uuid, 'القسم الثاني والعشرون', '7c4cfd23-8556-4182-89cc-4652cb2d06b3'),
      ('7428bb8b-2d1f-4e5b-9bb5-141efd0ce2f8'::uuid, 'القسم الثالث والعشرون', 'b24bf960-62fb-4815-b23c-dadd8dbc07b5'),
      ('07b0e86e-7a78-42b7-9a8a-d49ef2e82526'::uuid, 'القسم الرابع والعشرون', 'ff814be4-7f87-4f49-86b5-801a56c298da'),
      ('392a7ef9-6581-4867-a848-c94b2b9277c5'::uuid, 'القسم الخامس والعشرون', '728aba63-25dd-4cd5-9368-055186c7935d'),
      ('98868467-b1ff-42fc-bd6a-be2f4c650915'::uuid, 'القسم السادس والعشرون', '98aa31ab-a19f-40e2-9137-05f0dfd0631e')
  )
  update public.quizzes q
  set section_video_id = i.video_id
  from incoming i
  where q.id = i.quiz_id
    and q.course_id = '6aab68b7-eab2-401f-b98e-8f7e9689835e'::uuid
    and q.lesson_id is null
    and q.title = i.expected_title
    and q.section_video_id is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 22 then
    raise exception 'Expected 22 rows updated, got %', v_updated;
  end if;
end $$;

commit;
