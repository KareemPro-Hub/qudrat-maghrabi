create index if not exists idx_course_completions_course_id on public.course_completions (course_id);
create index if not exists idx_lesson_video_progress_lesson_video_id on public.lesson_video_progress (lesson_video_id);

alter policy "Users read own push tokens" on public.device_push_tokens
  using ((select auth.uid()) = user_id);
alter policy "Users delete own push tokens" on public.device_push_tokens
  using ((select auth.uid()) = user_id);
