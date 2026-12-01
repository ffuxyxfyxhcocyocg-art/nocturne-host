-- NOCTURNE runtime control plane
-- Reproducible schema for fresh environments. The live testing project was
-- provisioned manually before this migration was added; do not replay it there
-- without first reconciling Supabase migration history.

create table if not exists public.bot_runtime_jobs (
  id uuid primary key default gen_random_uuid(),
  bot_id uuid not null references public.bot_apps(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('start', 'stop', 'restart')),
  status text not null default 'queued'
    check (status in ('queued', 'claimed', 'running', 'succeeded', 'failed', 'cancelled')),
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  error_message text,
  worker_id text,
  created_at timestamptz not null default now()
);

create index if not exists bot_runtime_jobs_queue_idx
  on public.bot_runtime_jobs (status, requested_at);
create unique index if not exists bot_runtime_jobs_one_pending_per_bot_idx
  on public.bot_runtime_jobs (bot_id)
  where status in ('queued', 'claimed');

create index if not exists bot_runtime_jobs_owner_idx
  on public.bot_runtime_jobs (owner_id, bot_id, requested_at desc);

create table if not exists public.bot_runtime_logs (
  id bigint generated always as identity primary key,
  bot_id uuid not null references public.bot_apps(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.bot_runtime_jobs(id) on delete set null,
  level text not null default 'info'
    check (level in ('debug', 'info', 'warn', 'error')),
  message text not null check (char_length(message) <= 4000),
  created_at timestamptz not null default now()
);

create index if not exists bot_runtime_logs_bot_time_idx
  on public.bot_runtime_logs (bot_id, created_at desc);

create table if not exists public.bot_runtime_workers (
  worker_id text primary key,
  status text not null default 'online'
    check (status in ('online', 'offline', 'degraded')),
  last_heartbeat_at timestamptz not null default now(),
  capabilities jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.bot_runtime_jobs enable row level security;
alter table public.bot_runtime_logs enable row level security;
alter table public.bot_runtime_workers enable row level security;

drop policy if exists "Owners can read their runtime jobs" on public.bot_runtime_jobs;
create policy "Owners can read their runtime jobs"
  on public.bot_runtime_jobs for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can enqueue runtime jobs" on public.bot_runtime_jobs;
create policy "Owners can enqueue runtime jobs"
  on public.bot_runtime_jobs for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and status = 'queued'
    and claimed_at is null
    and finished_at is null
    and worker_id is null
    and error_message is null
  );

drop policy if exists "Owners can read their runtime logs" on public.bot_runtime_logs;
create policy "Owners can read their runtime logs"
  on public.bot_runtime_logs for select to authenticated
  using ((select auth.uid()) = owner_id);

-- No browser-facing policies are intentionally defined for worker heartbeats.
revoke all on public.bot_runtime_workers from anon, authenticated;
grant select, insert on public.bot_runtime_jobs to authenticated;
grant select on public.bot_runtime_logs to authenticated;
grant all on public.bot_runtime_jobs, public.bot_runtime_logs, public.bot_runtime_workers to service_role;

create or replace function public.nocturne_claim_runtime_job(p_worker_id text)
returns setof public.bot_runtime_jobs
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_worker_id is null or length(p_worker_id) < 8 or length(p_worker_id) > 128 then
    raise exception 'invalid worker id';
  end if;

  insert into public.bot_runtime_workers(worker_id, status, last_heartbeat_at)
  values (p_worker_id, 'online', now())
  on conflict (worker_id) do update
    set status = 'online', last_heartbeat_at = now();

  return query
  with candidate as (
    select j.id
    from public.bot_runtime_jobs j
    where j.status = 'queued'
    order by j.requested_at asc
    for update skip locked
    limit 1
  )
  update public.bot_runtime_jobs j
    set status = 'claimed', claimed_at = now(), worker_id = p_worker_id
  from candidate c
  where j.id = c.id
  returning j.*;
end;
$function$;

create or replace function public.nocturne_heartbeat_worker(
  p_worker_id text,
  p_status text default 'online',
  p_capabilities jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_worker_id is null or length(p_worker_id) < 8 or length(p_worker_id) > 128 then
    raise exception 'invalid worker id';
  end if;
  if p_status not in ('online', 'offline', 'degraded') then
    raise exception 'invalid worker status';
  end if;

  insert into public.bot_runtime_workers(worker_id, status, last_heartbeat_at, capabilities)
  values (p_worker_id, p_status, now(), coalesce(p_capabilities, '{}'::jsonb))
  on conflict (worker_id) do update
    set status = excluded.status,
        last_heartbeat_at = now(),
        capabilities = excluded.capabilities;
end;
$function$;

revoke all on function public.nocturne_claim_runtime_job(text) from public, anon, authenticated;
revoke all on function public.nocturne_heartbeat_worker(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.nocturne_claim_runtime_job(text) to service_role;
grant execute on function public.nocturne_heartbeat_worker(text, text, jsonb) to service_role;


-- Worker-owned lifecycle transitions. A worker may only transition jobs it claimed.
create or replace function public.nocturne_start_runtime_job(
  p_job_id uuid,
  p_worker_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.bot_runtime_jobs
    set status = 'running'
  where id = p_job_id
    and worker_id = p_worker_id
    and status = 'claimed';
  return found;
end;
$function$;

create or replace function public.nocturne_finish_runtime_job(
  p_job_id uuid,
  p_worker_id text,
  p_success boolean,
  p_error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_success is null then
    raise exception 'success flag is required';
  end if;

  update public.bot_runtime_jobs
    set status = case when p_success then 'succeeded' else 'failed' end,
        finished_at = now(),
        error_message = case
          when p_success then null
          else left(coalesce(p_error_message, 'Worker reported failure'), 1000)
        end
  where id = p_job_id
    and worker_id = p_worker_id
    and status in ('claimed', 'running');
  return found;
end;
$function$;

create or replace function public.nocturne_append_runtime_log(
  p_job_id uuid,
  p_worker_id text,
  p_level text,
  p_message text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_level not in ('debug', 'info', 'warn', 'error') then
    raise exception 'invalid log level';
  end if;
  if p_message is null or char_length(p_message) > 4000 then
    raise exception 'invalid log message';
  end if;

  insert into public.bot_runtime_logs(bot_id, owner_id, job_id, level, message)
  select j.bot_id, j.owner_id, j.id, p_level, p_message
  from public.bot_runtime_jobs j
  where j.id = p_job_id
    and j.worker_id = p_worker_id
    and j.status in ('claimed', 'running');

  if not found then
    raise exception 'job is not active for this worker';
  end if;
end;
$function$;

revoke all on function public.nocturne_start_runtime_job(uuid, text) from public, anon, authenticated;
revoke all on function public.nocturne_finish_runtime_job(uuid, text, boolean, text) from public, anon, authenticated;
revoke all on function public.nocturne_append_runtime_log(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.nocturne_start_runtime_job(uuid, text) to service_role;
grant execute on function public.nocturne_finish_runtime_job(uuid, text, boolean, text) to service_role;
grant execute on function public.nocturne_append_runtime_log(uuid, text, text, text) to service_role;


-- Provider-neutral per-bot runtime state. Only the server-side worker may write it.
create table if not exists public.bot_runtime_instances (
  id uuid primary key default gen_random_uuid(),
  bot_id uuid not null unique references public.bot_apps(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (char_length(provider) between 1 and 32),
  provider_instance_id text,
  provider_process_id text,
  desired_state text not null default 'stopped'
    check (desired_state in ('running', 'stopped')),
  status text not null default 'stopped'
    check (status in ('provisioning', 'starting', 'online', 'stopping', 'stopped', 'failed', 'unknown')),
  gateway_ready_at timestamptz,
  last_heartbeat_at timestamptz,
  started_at timestamptz,
  stopped_at timestamptz,
  cpu_percent numeric(5,2) check (cpu_percent is null or cpu_percent between 0 and 100),
  memory_bytes bigint check (memory_bytes is null or memory_bytes >= 0),
  error_message text check (error_message is null or char_length(error_message) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists bot_runtime_instances_provider_id_idx
  on public.bot_runtime_instances(provider, provider_instance_id)
  where provider_instance_id is not null;
create index if not exists bot_runtime_instances_owner_idx
  on public.bot_runtime_instances(owner_id, bot_id);

alter table public.bot_runtime_instances enable row level security;
drop policy if exists "Owners can read their runtime instance" on public.bot_runtime_instances;
create policy "Owners can read their runtime instance"
  on public.bot_runtime_instances for select to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.bot_runtime_instances from anon, authenticated;
grant select on public.bot_runtime_instances to authenticated;
grant all on public.bot_runtime_instances to service_role;
