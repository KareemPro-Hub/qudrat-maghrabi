-- Push notification device tokens for iOS (APNs) and Android (FCM).
create table if not exists public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  token text not null check (length(trim(token)) between 20 and 512),
  app_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, token)
);

create index if not exists idx_device_push_tokens_user_id
  on public.device_push_tokens (user_id);

alter table public.device_push_tokens enable row level security;

drop policy if exists "Users read own push tokens" on public.device_push_tokens;
create policy "Users read own push tokens"
  on public.device_push_tokens
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users delete own push tokens" on public.device_push_tokens;
create policy "Users delete own push tokens"
  on public.device_push_tokens
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- Upsert device token and cleanly transfer ownership if another student signs in
-- on the same physical device.
create or replace function public.register_my_push_token(
  p_platform text,
  p_token text,
  p_app_version text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_platform text := lower(trim(coalesce(p_platform, '')));
  v_token text := trim(coalesce(p_token, ''));
  v_version text := nullif(trim(coalesce(p_app_version, '')), '');
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if v_platform not in ('ios', 'android') then
    raise exception 'Invalid push platform';
  end if;
  if length(v_token) < 20 or length(v_token) > 512 then
    raise exception 'Invalid push token';
  end if;

  insert into public.device_push_tokens (user_id, platform, token, app_version, updated_at)
  values (v_uid, v_platform, v_token, v_version, now())
  on conflict (platform, token) do update
  set user_id = excluded.user_id,
      app_version = coalesce(excluded.app_version, public.device_push_tokens.app_version),
      updated_at = now();
end;
$$;

create or replace function public.unregister_my_push_token(
  p_platform text,
  p_token text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_platform text := lower(trim(coalesce(p_platform, '')));
  v_token text := trim(coalesce(p_token, ''));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if v_platform not in ('ios', 'android') or length(v_token) < 20 then
    return;
  end if;

  delete from public.device_push_tokens
  where user_id = v_uid
    and platform = v_platform
    and token = v_token;
end;
$$;

revoke all on function public.register_my_push_token(text, text, text) from public, anon;
grant execute on function public.register_my_push_token(text, text, text) to authenticated;

revoke all on function public.unregister_my_push_token(text, text) from public, anon;
grant execute on function public.unregister_my_push_token(text, text) to authenticated;
