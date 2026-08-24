-- Work Dashboard · Supabase 数据库脚本
-- 在 Supabase 项目后台的 SQL Editor 里粘贴执行一次即可，不用改任何内容。

create table if not exists public.dashboard_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.dashboard_state enable row level security;

create policy "用户只能读自己的数据"
  on public.dashboard_state for select
  using (auth.uid() = user_id);

create policy "用户只能新增自己的数据"
  on public.dashboard_state for insert
  with check (auth.uid() = user_id);

create policy "用户只能改自己的数据"
  on public.dashboard_state for update
  using (auth.uid() = user_id);
