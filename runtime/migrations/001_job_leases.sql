-- NOCTURNE runtime queue lease migration
-- Applied to Supabase project vwbmgocgvtcfqmxcdkxx on 2026-12-01.
-- This provides queue leases/retries; it does NOT execute bot code.

alter table public.bot_runtime_jobs
  add column if not exists lease_expires_at timestamptz,
  add column if not exists attempts integer not null default 0,
  add column if not exists max_attempts integer not null default 3;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'bot_runtime_jobs_attempts_nonnegative'
       and conrelid = 'public.bot_runtime_jobs'::regclass
  ) then
    alter table public.bot_runtime_jobs
      add constraint bot_runtime_jobs_attempts_nonnegative
      check (attempts >= 0 and max_attempts between 1 and 10);
  end if;
end;
$migration$;

create index if not exists bot_runtime_jobs_claim_idx
  on public.bot_runtime_jobs (status, requested_at)
  where status = 'queued';

create index if not exists bot_runtime_jobs_lease_idx
  on public.bot_runtime_jobs (lease_expires_at)
  where status = 'claimed';

-- Reclaim expired leases, then atomically claim one valid job.
-- This RPC must remain executable only by service_role.
create or replace function public.nocturne_claim_runtime_job(p_worker_id text)
returns setof public.bot_runtime_jobs
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if p_worker_id is null or length(trim(p_worker_id)) < 8 or length(p_worker_id) > 128 then
    raise exception 'invalid worker id';
  end if;

  update public.bot_runtime_jobs j
     set status = case when j.attempts >= j.max_attempts then 'failed' else 'queued' end,
         worker_id = null,
         claimed_at = null,
         lease_expires_at = null,
         finished_at = case when j.attempts >= j.max_attempts then now() else null end,
         error_message = case when j.attempts >= j.max_attempts
           then 'Worker lease expired; retry limit reached'
           else 'Worker lease expired; returned to queue' end
   where j.status = 'claimed'
     and j.lease_expires_at is not null
     and j.lease_expires_at < now();

  insert into public.bot_runtime_workers(worker_id, status, last_heartbeat_at, capabilities)
  values (p_worker_id, 'online', now(), '{"queue":"lease-v1","runtimes":["node","python"]}'::jsonb)
  on conflict (worker_id) do update
    set status = 'online', last_heartbeat_at = now(),
        capabilities = excluded.capabilities;

  return query
  with candidate as (
    select j.id
      from public.bot_runtime_jobs j
      join public.bot_apps b
        on b.id = j.bot_id and b.owner_id = j.owner_id
     where j.status = 'queued'
       and j.attempts < j.max_attempts
       and j.action in ('start', 'stop', 'restart')
     order by j.requested_at asc
     for update of j skip locked
     limit 1
  )
  update public.bot_runtime_jobs j
     set status = 'claimed',
         worker_id = p_worker_id,
         claimed_at = now(),
         lease_expires_at = now() + interval '60 seconds',
         attempts = j.attempts + 1,
         error_message = null
    from candidate c
   where j.id = c.id
  returning j.*;
end;
$$;

revoke all on function public.nocturne_claim_runtime_job(text) from public, anon, authenticated;
grant execute on function public.nocturne_claim_runtime_job(text) to service_role;

-- Workers must renew their lease while a task is running.
create or replace function public.nocturne_renew_runtime_job_lease(
  p_job_id uuid,
  p_worker_id text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  updated_count integer;
begin
  update public.bot_runtime_jobs
     set lease_expires_at = now() + interval '60 seconds'
   where id = p_job_id
     and status = 'claimed'
     and worker_id = p_worker_id
     and lease_expires_at > now();
  get diagnostics updated_count = row_count;
  return updated_count = 1;
end;
$$;

revoke all on function public.nocturne_renew_runtime_job_lease(uuid, text) from public, anon, authenticated;
grant execute on function public.nocturne_renew_runtime_job_lease(uuid, text) to service_role;
