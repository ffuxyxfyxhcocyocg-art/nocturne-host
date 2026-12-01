-- NOCTURNE per-bot sandbox registry (REVIEW DRAFT; NOT APPLIED)
-- Keep provider identifiers private; never expose this table through public APIs.

create table if not exists public.bot_runtime_instances (
  bot_id uuid primary key references public.bot_apps(id) on delete cascade,
  owner_id uuid not null,
  provider_sandbox_id text not null,
  runtime text not null check (runtime in ('node', 'python')),
  state text not null check (state in ('created', 'running', 'stopped', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bot_runtime_instances_owner_bot_unique unique (bot_id, owner_id)
);

create index if not exists bot_runtime_instances_owner_idx
  on public.bot_runtime_instances(owner_id);

alter table public.bot_runtime_instances enable row level security;
revoke all on public.bot_runtime_instances from anon, authenticated;
grant select, insert, update, delete on public.bot_runtime_instances to service_role;

-- The worker uses service_role only from its private server-side environment.
-- Do not add browser policies or expose provider_sandbox_id to user-facing APIs.
