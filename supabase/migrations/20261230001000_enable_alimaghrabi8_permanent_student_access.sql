-- Convert alimaghrabi8@gmail.com (9c5d2b62-bf5c-4836-9c4a-044e81c80f1c) into a permanent
-- full-access student QA account covering both Quantitative (بابا الكمي + التأسيس + الأقسام الذهبية)
-- and Verbal (بابا اللفظي) with no expiration and zero added revenue.

BEGIN;

-- 1) Ensure profile is an active student account (required for /dashboard, app, and video playback).
UPDATE public.profiles
SET role = 'student',
    is_active = true,
    staff_subject = null
WHERE id = '9c5d2b62-bf5c-4836-9c4a-044e81c80f1c'::uuid
  AND lower(email) = 'alimaghrabi8@gmail.com';

-- 2) Permanent lifetime access to Quantitative bundle (بابا الكمي -> unlocks التأسيس + الأقسام الذهبية + المحاكاة).
INSERT INTO public.enrollments (student_id, course_id, payment_status, payment_method, amount_paid, payment_reference, expires_at)
VALUES (
  '9c5d2b62-bf5c-4836-9c4a-044e81c80f1c'::uuid,
  '2f752859-5987-40f8-8e1d-6ae6763dae7c'::uuid,
  'paid',
  'manual',
  0,
  'PERMANENT_QA_ACCESS_QUANT',
  null
)
ON CONFLICT (student_id, course_id) DO UPDATE
SET payment_status = 'paid',
    expires_at = null;

-- 3) Permanent lifetime access to Verbal track (بابا اللفظي -> unlocks all Verbal lessons, files, and tests).
INSERT INTO public.enrollments (student_id, course_id, payment_status, payment_method, amount_paid, payment_reference, expires_at)
VALUES (
  '9c5d2b62-bf5c-4836-9c4a-044e81c80f1c'::uuid,
  '3b39c93d-6bef-47ab-b388-f12fc758f418'::uuid,
  'paid',
  'manual',
  0,
  'PERMANENT_QA_ACCESS_VERBAL',
  null
)
ON CONFLICT (student_id, course_id) DO UPDATE
SET payment_status = 'paid',
    payment_method = 'manual',
    amount_paid = 0,
    payment_reference = 'PERMANENT_QA_ACCESS_VERBAL',
    expires_at = null;

COMMIT;
