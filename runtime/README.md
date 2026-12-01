# NOCTURNE Runtime Engine

This branch is reserved for the isolated bot runtime. It is intentionally not connected to the live Railway service.

## Current state

No runtime worker or sandbox provider is deployed. The changes in this branch are development-only; the lease SQL is a review draft and has not been applied to Supabase. The web panel and Supabase API can register bot metadata and enqueue start/stop/restart jobs. They do not execute bot code. The existing worker heartbeat was stale and has been marked offline.

## Non-negotiable isolation boundary

Never execute uploaded Node.js or Python projects inside the web panel, the API function, or a shared queue-worker process. Bot code is untrusted input.

A production runtime must provision a separate, disposable sandbox per bot (or per tenant with an equivalent strong isolation boundary) through a supported sandbox/container provider. The control plane must not expose a shell or Docker socket to users.

Required sandbox properties:

- non-root execution, no privileged mode, no host filesystem mounts;
- CPU, memory, process-count, disk, and execution-time limits;
- network egress policy and protection against access to metadata/private control-plane addresses;
- per-bot filesystem and secret isolation;
- immutable base images for Node.js and Python;
- stop/restart and cleanup operations controlled only by the trusted control plane;
- bounded, redacted logs and health checks.

## Queue protocol required before execution

The current claim RPC is not sufficient for production: it does not provide a lease/expiry protocol or recover abandoned claims. Do not connect a production executor to it until a reviewed migration adds atomic leases, expiry/requeue behavior, retry limits, and owner/bot consistency checks.

The worker must authenticate using a dedicated secret stored only in its server-side environment. Never put a Supabase service-role/secret key in the browser, bot environment, repository, or logs.

## Release gates

1. Select a provider with a genuinely free tier; do not enable billing, trials that auto-convert, or paid resources.
2. Add lease-based queue migrations and tests.
3. Implement provider adapter and worker heartbeat.
4. Test start, logs, stop, restart, crash recovery, resource limits, and cross-tenant isolation using harmless demo bots.
5. Only then enable public bot uploads or advertise 24/7 hosting.

## Deployment

Do not deploy this branch to the live panel. Do not create or enable billable runtime resources. Free-tier limits may prevent continuous 24/7 uptime; never advertise 24/7 until measured end-to-end tests prove it.
