import express from "express";
import helmet from "helmet";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
const PORT = Number(process.env.MCP_PORT || 8090);
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "256kb" }));

function getBearer(req) {
  const value = req.get("authorization") || "";
  return value.match(/^Bearer\s+(.+)$/i)?.[1] || "";
}
async function supabase(path, token, method = "GET", body, prefer) {
  const headers = { apikey: SUPABASE_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" };
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(SUPABASE_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  return { ok: response.ok, status: response.status, data };
}
function result(value) { return { content: [{ type: "text", text: JSON.stringify(value) }] }; }

async function createMcpServer(token) {
  const mcp = new McpServer({ name: "nocturne-host", version: "0.1.0" });
  const auth = await supabase("/auth/v1/user", token);
  const ownerId = auth.ok ? auth.data?.id : null;
  if (!ownerId) throw new Error("Sessão Supabase inválida ou expirada.");

  mcp.tool("nocturne_list_bots", "Lista apenas os bots pertencentes à conta autenticada.", {}, async () => {
    const r = await supabase("/rest/v1/bot_apps?select=id,name,runtime,status,created_at&order=created_at.desc", token);
    return result(r.ok ? { bots: r.data || [] } : { error: "Não foi possível listar os bots.", status: r.status });
  });

  mcp.tool("nocturne_get_runtime", "Consulta o estado reportado do runtime de um bot. Não inicia nem executa código.", {
    bot_id: z.string().uuid()
  }, async ({ bot_id }) => {
    const r = await supabase("/rest/v1/bot_runtime_instances?select=provider,status,desired_state,gateway_ready_at,last_heartbeat_at,started_at,stopped_at,error_message&bot_id=eq." + encodeURIComponent(bot_id) + "&owner_id=eq." + encodeURIComponent(ownerId) + "&limit=1", token);
    if (!r.ok) return result({ error: "Falha ao consultar runtime.", status: r.status });
    const instance = r.data?.[0] || null;
    const age = instance?.last_heartbeat_at ? Date.now() - Date.parse(instance.last_heartbeat_at) : Infinity;
    const onlineVerified = Boolean(instance?.status === "online" && instance.gateway_ready_at && age >= 0 && age <= 90000);
    return result({ instance, onlineVerified, note: "Online exige READY do Discord e heartbeat recente." });
  });

  mcp.tool("nocturne_request_bot_action", "Registra start, stop ou restart na fila. Isso não significa que o bot foi executado.", {
    bot_id: z.string().uuid(), action: z.enum(["start", "stop", "restart"])
  }, async ({ bot_id, action }) => {
    const owned = await supabase("/rest/v1/bot_apps?select=id&id=eq." + encodeURIComponent(bot_id) + "&owner_id=eq." + encodeURIComponent(ownerId), token);
    if (!owned.ok || !owned.data?.length) return result({ error: "Bot não encontrado nesta conta." });
    const r = await supabase("/rest/v1/bot_runtime_jobs?select=id,action,status,requested_at", token, "POST",
      { bot_id, owner_id: ownerId, action, status: "queued" }, "return=representation");
    if (!r.ok) return result({ error: r.status === 409 ? "Já existe comando pendente." : "Não foi possível registrar o comando.", status: r.status });
    return result({ accepted: true, job: r.data?.[0] || null, note: "Comando enfileirado; executor isolado ainda não conectado." });
  });

  mcp.tool("nocturne_update_bot_settings", "Altera nome e/ou runtime de um bot da conta autenticada.", {
    bot_id: z.string().uuid(), name: z.string().trim().min(1).max(80).optional(), runtime: z.enum(["node", "python"]).optional()
  }, async ({ bot_id, name, runtime }) => {
    const patch = {};
    if (name !== undefined) patch.name = name;
    if (runtime !== undefined) patch.runtime = runtime;
    if (!Object.keys(patch).length) return result({ error: "Informe name ou runtime." });
    const r = await supabase("/rest/v1/bot_apps?id=eq." + encodeURIComponent(bot_id) + "&owner_id=eq." + encodeURIComponent(ownerId) + "&select=id,name,runtime,status", token, "PATCH", patch, "return=representation");
    if (!r.ok) return result({ error: "Não foi possível atualizar o bot.", status: r.status });
    if (!r.data?.length) return result({ error: "Bot não encontrado nesta conta." });
    return result({ bot: r.data[0] });
  });
  return mcp;
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "nocturne-mcp", configured: Boolean(SUPABASE_URL && SUPABASE_KEY), transport: "streamable-http" }));
app.post("/mcp", async (req, res) => {
  if (!SUPABASE_URL || !SUPABASE_KEY) return res.status(503).json({ error: "Supabase não configurado." });
  const token = getBearer(req);
  if (!token) return res.status(401).json({ error: "Envie o token de sessão Supabase no cabeçalho Authorization." });
  try {
    const mcp = await createMcpServer(token);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => { void transport.close(); void mcp.close(); });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    if (!res.headersSent) res.status(401).json({ error: error?.message || "Falha ao iniciar sessão MCP." });
  }
});
app.all("/mcp", (_req, res) => res.status(405).json({ error: "Use POST para esta conexão MCP stateless." }));
app.listen(PORT, "0.0.0.0", () => console.log("NOCTURNE MCP listening on " + PORT));
