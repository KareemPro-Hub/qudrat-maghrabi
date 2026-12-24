-- Link all 9 approved split video parts for Quant Foundation Chapter 2 (الباب الثاني - الهندسة: lessons 1-3)
-- Keeps original lessons.video_id intact as safe fallback; inserts ordered parts into public.lesson_videos.
BEGIN;

DELETE FROM public.lesson_videos
WHERE lesson_id IN ('fb0f0e8e-16e6-4e47-8a40-3a6cce3ddb01'::uuid, 'd9b4fdab-5af0-4d0e-bc26-b2bd6ef098b7'::uuid, 'e3438190-dd5d-4ba5-9628-d0f1d08292cc'::uuid);

INSERT INTO public.lesson_videos (lesson_id, title, video_id, order_index, duration_minutes)
VALUES
  ('fb0f0e8e-16e6-4e47-8a40-3a6cce3ddb01'::uuid, 'معلومات عن الزوايا 01', '65d494f5-5c00-4df1-b398-97fa7ca369c5', 1, 15),
  ('fb0f0e8e-16e6-4e47-8a40-3a6cce3ddb01'::uuid, 'معلومات عن الزوايا 02', 'e8b266f2-1fc2-416b-b11b-b64d1266255b', 2, 18),
  ('fb0f0e8e-16e6-4e47-8a40-3a6cce3ddb01'::uuid, 'معلومات عن الزوايا 03', 'e3f434fc-85bd-4e14-a058-5ef80f4ff67d', 3, 15),
  ('d9b4fdab-5af0-4d0e-bc26-b2bd6ef098b7'::uuid, 'نظرية فيثاغورس 01', '17511728-f24f-4fe0-8e06-15a42265ccbb', 1, 15),
  ('d9b4fdab-5af0-4d0e-bc26-b2bd6ef098b7'::uuid, 'نظرية فيثاغورس 02', '3fc129db-b884-4d68-8029-4423be8949df', 2, 17),
  ('d9b4fdab-5af0-4d0e-bc26-b2bd6ef098b7'::uuid, 'نظرية فيثاغورس 03', '509e089e-1cb4-4ace-add8-ebb30763e4c9', 3, 16),
  ('e3438190-dd5d-4ba5-9628-d0f1d08292cc'::uuid, 'مساحة المثلث والمستطيل والمربع 01', '3a619cfd-6baa-4390-8861-e82ec2e15d13', 1, 14),
  ('e3438190-dd5d-4ba5-9628-d0f1d08292cc'::uuid, 'مساحة المثلث والمستطيل والمربع 02', '402e63bc-1746-4b20-9914-c2a5bce2fc1d', 2, 14),
  ('e3438190-dd5d-4ba5-9628-d0f1d08292cc'::uuid, 'مساحة المثلث والمستطيل والمربع 03', '662ae274-f02a-48d7-bedc-9298d814fe1f', 3, 17);

COMMIT;
