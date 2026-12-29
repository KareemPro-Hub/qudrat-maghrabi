-- Clean stale quiz_manager role from auth.users.raw_app_meta_data and restore clean display name
-- for permanent full-access student QA account alimaghrabi8@gmail.com.
BEGIN;

UPDATE auth.users
SET raw_app_meta_data = (COALESCE(raw_app_meta_data, '{}'::jsonb) - 'role'),
    updated_at = now()
WHERE id = '9c5d2b62-bf5c-4836-9c4a-044e81c80f1c'::uuid
  AND lower(email) = 'alimaghrabi8@gmail.com';

UPDATE public.profiles
SET full_name = 'علي مغربي',
    role = 'student',
    is_active = true,
    active_portal = 'student',
    staff_subject = null
WHERE id = '9c5d2b62-bf5c-4836-9c4a-044e81c80f1c'::uuid
  AND lower(email) = 'alimaghrabi8@gmail.com';

COMMIT;
