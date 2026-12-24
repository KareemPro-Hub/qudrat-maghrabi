-- Link full-section explanation videos + all 11 per-question explanation videos for Golden Sections 30, 31, 32
BEGIN;

-- القسم الثلاثون (30)
UPDATE public.quizzes SET section_video_id = 'bdbeb971-ae5b-4b89-8e45-97bcfd3d02f5' WHERE id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid;
UPDATE public.quiz_questions SET explanation_video_id = '19cc9e30-ee14-4f69-9c5e-ca6e7a34aafb' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 0;
UPDATE public.quiz_questions SET explanation_video_id = 'dd749eec-e8ee-4730-b4d9-80fd4220d1ba' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 1;
UPDATE public.quiz_questions SET explanation_video_id = '5140801c-f8f9-4ef3-8d7a-f8b019da442e' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 2;
UPDATE public.quiz_questions SET explanation_video_id = '64cf590f-590d-48aa-9659-7c4a3385b4f4' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 3;
UPDATE public.quiz_questions SET explanation_video_id = '88db5bf7-25e6-4a21-ada2-c36aab486844' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 4;
UPDATE public.quiz_questions SET explanation_video_id = '144ac5ac-8c0c-4aac-9987-23bdb19e7b58' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 5;
UPDATE public.quiz_questions SET explanation_video_id = '5c6eedda-05d0-4618-9be5-4795e92a1f39' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 6;
UPDATE public.quiz_questions SET explanation_video_id = '31853518-34bd-4019-9a6c-26fa0da51936' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 7;
UPDATE public.quiz_questions SET explanation_video_id = 'f148b2cf-e3a8-4bb4-894d-1be70ca81cea' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 8;
UPDATE public.quiz_questions SET explanation_video_id = 'ca473d67-1ade-46eb-918f-69655daf5c4e' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 9;
UPDATE public.quiz_questions SET explanation_video_id = 'f5ba1572-cdac-4f01-973a-4b6e2b00967c' WHERE quiz_id = '88a56f26-56a4-42a3-bce3-b012fda97510'::uuid AND order_index = 10;

-- القسم الحادي والثلاثون (31)
UPDATE public.quizzes SET section_video_id = '80eba39c-0755-44ad-8d25-f72cc1836644' WHERE id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid;
UPDATE public.quiz_questions SET explanation_video_id = '1d7ecdc2-6ca8-4c3a-9982-4fc894c7ce7a' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 0;
UPDATE public.quiz_questions SET explanation_video_id = '302c8725-d7ed-4d56-94da-7460b32e0415' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 1;
UPDATE public.quiz_questions SET explanation_video_id = '7f89fd11-5bda-4c79-b6f7-3371328ff6bf' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 2;
UPDATE public.quiz_questions SET explanation_video_id = '3ac9cc52-7d4e-4974-bfb5-03aeaa78a120' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 3;
UPDATE public.quiz_questions SET explanation_video_id = 'b000556b-cfd9-40d3-b636-d25f7683595b' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 4;
UPDATE public.quiz_questions SET explanation_video_id = 'ba61110b-bcda-4f35-99bb-e42af44bed83' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 5;
UPDATE public.quiz_questions SET explanation_video_id = '9b450983-6419-4e21-a77f-b2cc97b763fe' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 6;
UPDATE public.quiz_questions SET explanation_video_id = 'b6ef4fc3-146a-48d2-bbca-8ee8ef070d76' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 7;
UPDATE public.quiz_questions SET explanation_video_id = 'ddbfa1be-7d4f-4510-a2af-592b45d8a644' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 8;
UPDATE public.quiz_questions SET explanation_video_id = '883b42e5-b76b-45e0-b38a-56871a7c5036' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 9;
UPDATE public.quiz_questions SET explanation_video_id = '5565dac9-8500-44cd-94fc-1a910ea4ca34' WHERE quiz_id = '6f76d5a1-58cf-43b3-af77-3e6c9a249c99'::uuid AND order_index = 10;

-- القسم الثاني والثلاثون (32)
UPDATE public.quizzes SET section_video_id = '883bb28e-d92c-4094-9f14-468d962f7ce7' WHERE id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid;
UPDATE public.quiz_questions SET explanation_video_id = 'c62950fd-8836-4d82-ba01-1e34587bdba9' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 0;
UPDATE public.quiz_questions SET explanation_video_id = '208e8421-877a-49dc-a004-a294295d9002' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 1;
UPDATE public.quiz_questions SET explanation_video_id = 'eca80522-6a50-4798-b63e-4246013fea0c' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 2;
UPDATE public.quiz_questions SET explanation_video_id = '9c081ee1-d356-4c81-9ccf-ca9ccc61c0e7' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 3;
UPDATE public.quiz_questions SET explanation_video_id = '93cbec1d-0dcc-43d4-ac28-b993aa96e926' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 4;
UPDATE public.quiz_questions SET explanation_video_id = '0cfa1faa-b302-4b20-897e-f8d67b1e7abf' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 5;
UPDATE public.quiz_questions SET explanation_video_id = '98a8c8b7-35c5-4fc8-af45-72be762df86e' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 6;
UPDATE public.quiz_questions SET explanation_video_id = '6af5626b-2248-467c-b2e7-49f171181a76' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 7;
UPDATE public.quiz_questions SET explanation_video_id = 'd71433e7-b4d7-4075-9bc7-7e077020dac5' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 8;
UPDATE public.quiz_questions SET explanation_video_id = '6dc4f034-6ba0-48c8-92e9-f10fb1898966' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 9;
UPDATE public.quiz_questions SET explanation_video_id = '4003b9d1-8ed8-4c68-8d59-b1e140865dd6' WHERE quiz_id = '72d7d066-6871-4c40-ab01-f345ad1e8d74'::uuid AND order_index = 10;

COMMIT;
