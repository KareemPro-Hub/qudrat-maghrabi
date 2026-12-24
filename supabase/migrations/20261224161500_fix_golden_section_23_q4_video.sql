-- Fix Golden Section 23 Question #4 (order_index = 3) duplicate explanation_video_id -> point to 04.mp4 in Bunny
BEGIN;

UPDATE public.quiz_questions
SET explanation_video_id = '023556a1-727e-4444-8684-04a87273a7c0'
WHERE quiz_id = '7428bb8b-2d1f-4e5b-9bb5-141efd0ce2f8'::uuid
  AND order_index = 3
  AND explanation_video_id = '0473f730-506f-4e95-8571-62c4ce80378a';

COMMIT;
