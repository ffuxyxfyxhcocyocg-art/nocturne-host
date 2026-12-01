# NOCTURNE worker

This is a fail-closed worker bootstrap, not yet a bot executor.

## Required environment

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never expose in browser code or commit it.
- Optional `NOCTURNE_WORKER_ID`

The worker sends a heartbeat every 30 seconds. Without a sandbox provider it reports `degraded` and deliberately does not claim queue jobs.

## Current limitation

`worker/provider.js` is an explicit refusing adapter. It does not execute uploaded ZIPs and must not be replaced with direct `child_process` execution in this worker.

A real provider adapter must create a separate sandbox per bot, validate archives safely, enforce CPU/RAM/disk/PID/network limits, inject decrypted environment variables only at launch, stream process logs, and verify Discord Gateway READY before setting a bot online.

Do not set the provider as configured until those controls have been implemented and tested.
