-- ===== Bans: by Telegram ID, username, IP address or device =====
create table if not exists public.bans (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('user', 'username', 'ip', 'device')),
  value text not null check (length(value) between 1 and 64),
  reason text,
  created_by text,
  created_at timestamptz not null default now(),
  unique (kind, value)
);
alter table public.bans enable row level security;
revoke all on table public.bans from anon, authenticated;
grant select, insert, update, delete on table public.bans to service_role;
notify pgrst, 'reload schema';
