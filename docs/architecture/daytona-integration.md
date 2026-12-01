# Daytona integration notes

Research snapshot: 2026-12-01. No Daytona account, API key, sandbox, or paid resource has been created.

## Verified SDK constraints

The current official TypeScript SDK 2.x documentation states:
- Install package: `@daytona/sdk@2`.
- SDK 2.x requires Node.js 22.15 or later.
- Client: `new Daytona()`, with `DAYTONA_API_KEY` / `DAYTONA_TARGET` environment variables.
- Sandbox creation is exposed by `daytona.v0.create(...)`.
- Persistent process sessions are exposed through `sandbox.process.createSession()` and `executeSessionCommand()`.
- Session and entrypoint logs can be retrieved with the process log methods.
- Sandbox resource metrics are available from `getMetricsLatest()`.
- Environment variables can be passed at sandbox creation or applied with `updateEnv()`; already-running processes do not inherit later environment changes.
- Sandbox network settings can apply block-all, CIDR allow lists, or domain allow lists.

Official references:
- https://www.daytona.io/docs/en/typescript-sdk/
- https://www.daytona.io/docs/en/typescript-sdk/process/
- https://www.daytona.io/docs/en/typescript-sdk/sandbox/

## Critical uptime detail

The default auto-stop interval is 15 minutes. A background process running inside a sandbox does not, by itself, count as activity. The documented options include setting auto-stop to zero or having an orchestrator call the sandbox activity refresh method on a schedule. The worker must continuously reconcile sandbox state and activity; merely creating a background session is not enough to promise 24/7 uptime.

Reference: https://www.daytona.io/docs/en/sandboxes/

## Integration gates before enabling execution

1. Decide and approve a spending limit with the account owner and a responsible adult.
2. Confirm the worker's Node runtime is at least 22.15 before adopting SDK 2.x.
3. Create a disposable sandbox only after explicit approval; verify the provider's account limits and billing first.
4. Implement archive validation before upload/extraction: cap compressed and expanded size, file count and path depth; reject absolute paths, traversal, symlinks and special files.
5. Configure per-sandbox CPU, RAM and disk limits, private-by-default access, and outbound network policy.
6. Use one sandbox per bot. Never run uploaded packages or entrypoints inside the dashboard or worker host.
7. Decrypt app secrets only inside the trusted worker boundary, pass them to the isolated sandbox at launch, and never log them.
8. Start a persistent process session, collect stdout/stderr, poll process state, and stop it through the provider API.
9. Only set the app state to online after the bot reports Discord Gateway READY and the worker heartbeat remains fresh.
10. Verify stop/restart, worker restart recovery, failed installs, malformed archives, and cost ceilings before any public pilot.

## Current implementation

The worker bootstrap is deliberately fail-closed. It can heartbeat as degraded but cannot claim queue jobs because there is no approved provider adapter. The provider interface refuses execution. Do not enable queue polling or set a provider as configured until all integration gates above are met.
