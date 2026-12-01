# NOCTURNE HOST

Painel de controle web para uma plataforma de hospedagem de bots Discord em desenvolvimento.

## Estado verificado
- Painel web e API: implementados.
- Autenticação e cadastro/gerenciamento de aplicações: implementados.
- Upload de ZIP: armazenado em bucket privado; o conteúdo **ainda não é executado**.
- Variáveis de ambiente: criptografadas no banco; ainda não são injetadas em processos.
- Fila start/stop/restart com trava única no banco para impedir comandos pendentes duplicados por bot, e consulta de histórico: implementadas.
- Bootstrap do worker: criado em `worker/`; envia heartbeat e fica em `degraded` sem provedor.
- Executor isolado: **não implementado/conectado**.
- Logs de processos reais, status online confirmado e métricas reais de CPU/RAM: pendentes.

## Desenvolvimento
Node.js 20 ou superior:
```bash
npm install
npm run dev
```
Acesse http://localhost:3000.

## Segurança antes de hospedar bots de terceiros
Não execute ZIPs enviados por usuários dentro do processo web. O executor precisa isolar cada bot em sandbox/contêiner separado, com usuário sem privilégios, limites rígidos de CPU/RAM/disco/processos, rede controlada, timeout, validação contra ZIP Slip, autenticação multiusuário e armazenamento criptografado dos tokens. Não publique execução de código de terceiros até esses controles serem implementados e testados.

## Railway
O painel web e o executor são serviços diferentes. O deploy do painel não significa que bots estejam rodando. Configure segredos apenas nas variáveis do Railway; nunca faça commit de tokens ou chaves.

## Runtime queue milestone (2026-12-01)
The control plane now has owner-scoped start/stop/restart requests and log retrieval.
The database queue uses row locking with `SKIP LOCKED` so multiple worker instances
cannot claim the same request. Worker-only RPC functions are executable only by
the Supabase `service_role`; browser roles cannot claim jobs or update worker
heartbeats.

### Worker contract
- Poll `nocturne_claim_runtime_job(worker_id)` using a server-side service-role credential.
- Send periodic `nocturne_heartbeat_worker(worker_id, status, capabilities)` calls.
- Transition claimed jobs to running with `nocturne_start_runtime_job(job_id, worker_id)`.
- Append bounded logs with `nocturne_append_runtime_log(job_id, worker_id, level, message)`.
- Finish claimed/running jobs with `nocturne_finish_runtime_job(job_id, worker_id, success, error_message)`.
- Do not mark a bot online merely because a job was queued or claimed.
- Do not execute user ZIPs in the web service or in a shared worker process.
- Production execution requires a separate sandbox per bot, with strict CPU,
  memory, disk, PID, network, timeout, and secret-isolation controls.

**Current state:** the queue and worker lease/heartbeat primitives are present;
the sandbox executor is not deployed. Start/stop requests are queued, not run.

### Database migration
The runtime control-plane schema is tracked in `supabase/migrations/20261201000000_runtime_control_plane.sql` for reproducible setup. The existing `testing` Supabase project was provisioned manually before this migration was committed; reconcile migration history before applying it to that already-provisioned database.

### Worker bootstrap
- Start locally with `npm run worker` after setting server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
- The current adapter is intentionally unconfigured: it reports a degraded heartbeat and does not claim jobs.
- This is not a bot executor. Do not add direct user-code execution to the worker; integrate a separately isolated sandbox provider first.

Daytona SDK research and integration gates are documented in `docs/architecture/daytona-integration.md`. SDK 2.x requires Node.js 22.15+, so it is not yet added as a dependency while the project runtime remains Node.js 20+.

## Integração MCP (Model Context Protocol)

Foi adicionado um serviço MCP separado em `mcp/server.js`, usando Streamable HTTP e o SDK oficial. Inicie com `npm run mcp` em um serviço separado e configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e, se necessário, `MCP_PORT`.

Ferramentas: listar bots, consultar estado de runtime, enfileirar start/stop/restart e atualizar nome/runtime. O MCP usa o access token Supabase do próprio usuário e mantém as consultas sob RLS; não usa service-role key. Consulte `docs/integrations/mcp.md` antes de configurar um cliente.

**Não está implantado nem conectado a clientes ainda.** O cliente precisa suportar Streamable HTTP e cabeçalho Authorization. Ainda falta um fluxo OAuth/token de integração próprio. Comandos de runtime continuam apenas na fila; não há executor isolado nem garantia 24/7.
