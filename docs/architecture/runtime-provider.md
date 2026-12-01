# Runtime sandbox provider decision

Status: **evaluation only — no provider connected and no resources provisioned**.

## Requirements

A production executor must give each uploaded bot its own isolated sandbox. It must support:
- Long-running Node.js and Python processes with outbound WebSocket access for the Discord Gateway.
- Start, stop, restart, process exit status, and stdout/stderr streaming.
- CPU, memory, disk, and process limits per bot.
- Environment injection at launch without returning secrets to the dashboard.
- A stable sandbox identifier so a worker can reconcile provider state after restarts.
- A way to disable idle auto-stop for a bot that is expected to stay online.

Never execute uploaded ZIPs inside the dashboard web process or a shared, unisolated worker.

## Candidate: Daytona

Daytona documents persistent sandboxes and long-running background processes. Container sandboxes preserve their filesystem across stop/start, but running processes only remain alive while the sandbox is running. Its default container auto-stop is 15 minutes; the provider documents setting the interval to `0` to disable it. The worker would need to monitor each active sandbox and reconcile its state.

Published pricing currently lists:
- CPU: US$0.0504 per vCPU-hour.
- RAM: US$0.0162 per GiB-hour.
- Storage: US$0.000108 per GiB-hour after the first 5 GiB.

A continuously reserved sandbox with 1 vCPU and 1 GiB RAM would be roughly US$48.62 per 730-hour month before other charges, taxes, or usage outside those resources. A trial credit is not a permanent free hosting plan.

References:
- https://www.daytona.io/docs/en/process-execution/
- https://www.daytona.io/docs/en/persistence/
- https://www.daytona.io/docs/en/linux-sandboxes/
- https://www.daytona.io/pricing/

## Decision

Daytona is a technically plausible candidate for a controlled pilot, not an approved production dependency. Do not create an account, provision sandboxes, enable billing, or add provider credentials without explicit approval from the account owner and a responsible adult.

Before integration, validate outbound Discord Gateway connectivity, sandbox isolation, network policy, resource ceilings, process/log APIs, and actual cost with a disposable test bot. The application should keep a provider interface so another backend can be substituted without changing the dashboard or queue schema.

## Next implementation boundary

The queue worker may orchestrate jobs only after a sandbox provider is configured. If no provider is configured, it must not claim jobs and must not report bots as online. The only valid online signal is a verified process plus the bot's Discord Gateway ready event, with a current worker heartbeat.
