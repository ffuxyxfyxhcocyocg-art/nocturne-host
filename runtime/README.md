# NOCTURNE Runtime Engine

This branch contains a worker orchestration prototype. It is intentionally not connected to the live Railway service.

## Current state

The queue worker and lifecycle orchestration are implemented in code, but no worker is deployed and no real sandbox provider is configured. The tests use a fake provider adapter; they verify orchestration logic only, not real container isolation or a live Discord bot.

The Supabase API can register bot metadata, store text files, and enqueue start/stop/restart jobs. The worker implementation can claim lease-based jobs, fetch owner-scoped bot files, ask a trusted adapter to provision/start/stop/restart a sandbox, collect bounded logs, redact secrets, and mark jobs succeeded or retry/fail them.

## Files added

- `worker.mjs`: Supabase queue poller, heartbeat, lease renewal, retry handling.
- `lifecycle.mjs`: per-bot create/start/stop/restart orchestration and log redaction.
- `lifecycle.test.mjs` and `worker.test.mjs`: fake-provider tests for upload handoff, start, logs, stop, restart, ownership checks, and queue completion.
- `Dockerfile`: non-root worker image (build context: repository root).
- `migrations/001_job_leases.sql`: lease/retry migration, applied and verified in Supabase.
- The existing `bot_runtime_instances` table is reused; its live schema was inspected and the worker maps to `provider_instance_id`, `provider`, `desired_state`, and `status`.

The latest GitHub Actions run on this branch passed all 15 runtime tests at the last verified commit. New worker hardening changes are awaiting CI. These are unit tests with a fake adapter, not end-to-end infrastructure tests.

## Required worker environment

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (preferred) or `SUPABASE_SERVICE_ROLE_KEY`
- `NOCTURNE_WORKER_ID` (unique stable ID, at least 8 characters)
- `NOCTURNE_SANDBOX_ADAPTER` (server-managed module path that exports a trusted adapter)

Never expose the Supabase secret/service-role key or sandbox-provider credentials to the browser, bot process, or repository.

## Non-negotiable isolation boundary

Never execute uploaded Node.js or Python projects inside the web panel, the API function, or the shared queue-worker process. Bot code is untrusted input.

A production adapter must provision a separate, disposable sandbox per bot (or an equivalent strong isolation boundary) and enforce isolation at the provider boundary. The control plane must not expose a shell or Docker socket to users.

Required sandbox properties:

- non-root execution, no privileged mode, no host filesystem mounts;
- CPU, memory, process-count, disk, and execution-time limits;
- network egress policy and protection against access to metadata/private control-plane addresses;
- per-bot filesystem and secret isolation;
- immutable base images for Node.js and Python;
- stop/restart and cleanup operations controlled only by the trusted control plane;
- bounded, redacted logs and health checks.

The adapter must implement `create`, `start`, `stop`, `restart`, `getLogs`, and `destroy`, and must truthfully attest to per-bot isolation and network policy. Do not set the attestation flags to true unless the provider actually enforces those properties.

## Database state

The lease/retry migration `runtime/migrations/001_job_leases.sql` has been applied. Verification confirmed the lease columns exist, both RPCs exist with `search_path=pg_catalog`, and only `service_role` can execute them. A safe renew-lease check against a nonexistent job returned `false` as expected. The existing `bot_runtime_instances` table was inspected and the worker maps to its live schema. No bot records or runtime jobs existed during the check.

## Infrastructure research

- Railway Free: $1 monthly usage credit; services can remain active while continuously communicating, but the credit and resource ceilings are too small to promise a multi-bot service.
- Render Free: free web services sleep after 15 minutes without inbound traffic; standalone background workers are not free.
- Hostless is a candidate for a small always-on control-plane worker: its published free allowance is shared across the account (0.5 vCPU, 1 GiB RAM, and 512 MiB database storage). Usage above the pool is billable; resource limits are not a guaranteed maximum invoice. Do not add a payment method or create resources without the account owner's review. It is not itself a per-bot sandbox provider. Its VM sandbox product is separately priced (smallest published VM $4.50/month), so it is not a free bot-isolation solution.
- Oracle Cloud Always Free offers VM resources but requires payment-card identity verification and can reclaim idle instances; it is not a suitable zero-payment assumption for this project.

No provider has been integrated or end-to-end tested. A free worker host does not automatically provide isolated bot sandboxes.

## Release gates

1. Choose an infrastructure option that cannot incur charges without explicit account-owner approval.
2. Select and integrate a sandbox provider with enforceable per-bot isolation and network controls.
3. Deploy the worker with server-side secrets only.
4. Test harmless demo uploads, startup, logs, stop, restart, crash recovery, resource limits, and cross-tenant isolation.
5. Only then enable public bot uploads or advertise 24/7 hosting.

Do not deploy this branch to the live panel. Do not create or enable billable runtime resources. Never advertise 24/7 until measured end-to-end tests prove it.

## Hostless worker preparation

The worker can be launched as a standalone Hostless background worker from this branch using:

- Repository: `ffuxyxfyxhcocyocg-art/nocturne-host`
- Branch: `feat/nocturne-runtime-engine`
- Working directory: `runtime`
- Runtime: Node.js 20 or newer
- Build command: `npm install --omit=dev`
- Start command: `npm start`

Required server-side environment variables are the four listed above. Do not put secrets in GitHub files, build arguments, logs, or the browser. Configure them only in the worker's private environment settings.

**Do not create or start this Hostless worker yet.** The trusted sandbox adapter is not implemented or configured, so `NOCTURNE_SANDBOX_ADAPTER` has no valid module to load and the worker will exit. Hostless is only a possible control-plane host; it does not isolate or run customer bots. The account-wide free allowance is shared across apps, workers, cron, and databases. Capacity above that allowance is billable, and the spending limit is not a guaranteed invoice cap. The account owner must review the actual plan and cost screen; do not add a payment method or enable paid capacity.

Hostless docs: [Background workers](https://docs.hostless.cloud/app/workers), [Free tier limits](https://docs.hostless.cloud/plans/free-tier).
