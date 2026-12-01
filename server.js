import express from "express";
import helmet from "helmet";
import path from "node:path";
import { createCipheriv, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
const ENV_ENCRYPTION_KEY = process.env.NOCTURNE_ENV_ENCRYPTION_KEY || "";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(root, "public")));

function configured(res) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    res.status(503).json({ error: "Supabase ainda não foi configurado no servidor." });
    return false;
  }
  return true;
}

async function supabase(pathname, { method = "GET", token, body, prefer } = {}) {
  const headers = {
    apikey: SUPABASE_KEY,
    "Content-Type": "application/json"
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${SUPABASE_URL}${pathname}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: "Resposta inválida do Supabase." }; }
  return { ok: response.ok, status: response.status, data };
}

function bearer(req) {
  const value = req.get("authorization") || "";
  return value.match(/^Bearer\s+(.+)$/i)?.[1] || "";
}

async function currentUser(req, res) {
  const token = bearer(req);
  if (!token) {
    res.status(401).json({ error: "Entre na sua conta para continuar." });
    return null;
  }
  const result = await supabase("/auth/v1/user", { token });
  if (!result.ok || !result.data?.id) {
    res.status(401).json({ error: "Sessão inválida ou expirada. Entre novamente." });
    return null;
  }
  return { user: result.data, token };
}

app.get("/api/config", (_req, res) => res.json({ url: SUPABASE_URL, publishableKey: SUPABASE_KEY }));

app.get("/api/health", (_req, res) => res.json({
  ok: true,
  app: "NOCTURNE HOST",
  service: "dashboard-api",
  database: SUPABASE_URL && SUPABASE_KEY ? "configured" : "not-configured",
  executor: "not-configured"
}));

app.post("/api/auth/signup", async (req, res) => {
  if (!configured(res)) return;
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Informe um e-mail válido e uma senha com pelo menos 8 caracteres." });
  }
  try {
    const result = await supabase("/auth/v1/signup", { method: "POST", body: { email: email.trim(), password } });
    return res.status(result.status).json(result.data || {});
  } catch {
    return res.status(502).json({ error: "Não foi possível conectar ao serviço de autenticação." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  if (!configured(res)) return;
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Informe e-mail e senha." });
  }
  try {
    const result = await supabase("/auth/v1/token?grant_type=password", {
      method: "POST", body: { email: email.trim(), password }
    });
    return res.status(result.status).json(result.data || {});
  } catch {
    return res.status(502).json({ error: "Não foi possível conectar ao serviço de autenticação." });
  }
});

app.get("/api/me", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res);
    if (session) res.json({ user: { id: session.user.id, email: session.user.email } });
  } catch {
    res.status(502).json({ error: "Falha ao verificar a sessão." });
  }
});

app.get("/api/bots", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res);
    if (!session) return;
    const result = await supabase("/rest/v1/bot_apps?select=id,name,runtime,status,created_at&order=created_at.desc", { token: session.token });
    return res.status(result.status).json(result.ok ? { bots: result.data || [] } : { error: "Não foi possível carregar suas aplicações." });
  } catch {
    return res.status(502).json({ error: "Falha ao consultar suas aplicações." });
  }
});

app.post("/api/bots", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res);
    if (!session) return;
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : "";
    const runtime = ["node", "python"].includes(req.body?.runtime) ? req.body.runtime : "node";
    if (!name) return res.status(400).json({ error: "Dê um nome para a aplicação." });
    const result = await supabase("/rest/v1/bot_apps", {
      method: "POST", token: session.token,
      body: { owner_id: session.user.id, name, runtime, status: "stopped" },
      prefer: "return=representation"
    });
    return res.status(result.status).json(result.ok ? { bot: result.data?.[0] } : { error: "Não foi possível salvar a aplicação." });
  } catch {
    return res.status(502).json({ error: "Falha ao salvar a aplicação." });
  }
});


app.patch("/api/bots/:id", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res);
    if (!session) return;
    const id = String(req.params.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "ID de aplicação inválido." });
    const body = {};
    if (typeof req.body?.name === "string") {
      const name = req.body.name.trim().slice(0, 80);
      if (!name) return res.status(400).json({ error: "O nome não pode ficar vazio." });
      body.name = name;
    }
    if (req.body?.runtime !== undefined) {
      if (!["node", "python"].includes(req.body.runtime)) return res.status(400).json({ error: "Runtime inválido." });
      body.runtime = req.body.runtime;
    }
    if (!Object.keys(body).length) return res.status(400).json({ error: "Nenhuma alteração informada." });
    const result = await supabase("/rest/v1/bot_apps?id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&select=id,name,runtime,status,created_at", {
      method: "PATCH", token: session.token, body, prefer: "return=representation"
    });
    if (!result.ok) return res.status(result.status).json({ error: "Não foi possível atualizar a aplicação." });
    if (!result.data?.length) return res.status(404).json({ error: "Aplicação não encontrada na sua conta." });
    return res.json({ bot: result.data[0] });
  } catch {
    return res.status(502).json({ error: "Falha ao atualizar a aplicação." });
  }
});


function encryptEnvValue(value) {
  if (!/^[a-f0-9]{64}$/i.test(ENV_ENCRYPTION_KEY)) throw new Error("Cofre de variáveis não configurado.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(ENV_ENCRYPTION_KEY, "hex"), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), auth_tag: cipher.getAuthTag().toString("base64") };
}
async function ownedBot(req, res, session) {
  const id = String(req.params.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) { res.status(400).json({ error: "ID de aplicação inválido." }); return null; }
  const result = await supabase("/rest/v1/bot_apps?select=id&id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id), { token: session.token });
  if (!result.ok || !result.data?.length) { res.status(404).json({ error: "Aplicação não encontrada na sua conta." }); return null; }
  return id;
}
app.get("/api/bots/:id/env", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res); if (!session) return;
    const id = await ownedBot(req, res, session); if (!id) return;
    const result = await supabase("/rest/v1/bot_environment_variables?select=id,name,created_at&bot_id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&order=name.asc", { token: session.token });
    return res.status(result.status).json(result.ok ? { variables: result.data || [] } : { error: "Não foi possível carregar as variáveis." });
  } catch { return res.status(502).json({ error: "Falha ao carregar as variáveis." }); }
});
app.post("/api/bots/:id/env", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res); if (!session) return;
    const id = await ownedBot(req, res, session); if (!id) return;
    const name = typeof req.body?.name === "string" ? req.body.name.trim().toUpperCase() : "";
    const value = typeof req.body?.value === "string" ? req.body.value : "";
    if (!/^[A-Z_][A-Z0-9_]{0,63}$/.test(name)) return res.status(400).json({ error: "Nome inválido. Use letras, números e _; comece com letra ou _." });
    if (!value || value.length > 16384) return res.status(400).json({ error: "Informe um valor de até 16 KB." });
    let encrypted; try { encrypted = encryptEnvValue(value); } catch { return res.status(503).json({ error: "Cofre indisponível: chave de criptografia ausente ou inválida." }); }
    const result = await supabase("/rest/v1/bot_environment_variables?on_conflict=bot_id,name", {
      method: "POST", token: session.token,
      body: { owner_id: session.user.id, bot_id: id, name, ...encrypted, updated_at: new Date().toISOString() },
      prefer: "resolution=merge-duplicates,return=minimal"
    });
    if (!result.ok) return res.status(result.status).json({ error: "Não foi possível salvar a variável." });
    return res.status(201).json({ saved: true, name, note: "Valor criptografado. O worker ainda não está conectado para injetá-lo no processo." });
  } catch { return res.status(502).json({ error: "Falha ao salvar a variável." }); }
});
app.delete("/api/bots/:id/env/:name", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res); if (!session) return;
    const id = await ownedBot(req, res, session); if (!id) return;
    const name = String(req.params.name || "").toUpperCase();
    if (!/^[A-Z_][A-Z0-9_]{0,63}$/.test(name)) return res.status(400).json({ error: "Nome de variável inválido." });
    const result = await supabase("/rest/v1/bot_environment_variables?bot_id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&name=eq." + encodeURIComponent(name), { method: "DELETE", token: session.token, prefer: "return=minimal" });
    if (!result.ok) return res.status(result.status).json({ error: "Não foi possível excluir a variável." });
    return res.json({ deleted: true });
  } catch { return res.status(502).json({ error: "Falha ao excluir a variável." }); }
});


app.get("/api/bots/:id/runtime/state", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res); if (!session) return;
    const id = await ownedBot(req, res, session); if (!id) return;
    const result = await supabase("/rest/v1/bot_runtime_instances?select=provider,status,desired_state,gateway_ready_at,last_heartbeat_at,started_at,stopped_at,cpu_percent,memory_bytes,error_message&bot_id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&limit=1", { token: session.token });
    if (!result.ok) return res.status(result.status).json({ error: "Não foi possível consultar o estado do executor." });
    const instance = result.data?.[0] || null;
    const heartbeatAge = instance?.last_heartbeat_at ? Date.now() - Date.parse(instance.last_heartbeat_at) : Infinity;
    const verifiedOnline = Boolean(instance && instance.status === "online" && instance.gateway_ready_at && heartbeatAge >= 0 && heartbeatAge <= 90000);
    const effectiveStatus = !instance ? "pending" : verifiedOnline ? "online" : instance.status === "online" ? "stale" : instance.status;
    return res.json({ instance, effectiveStatus, verifiedOnline });
  } catch { return res.status(502).json({ error: "Falha ao consultar o estado do executor." }); }
});

app.get("/api/bots/:id/runtime/jobs", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res); if (!session) return;
    const id = await ownedBot(req, res, session); if (!id) return;
    const result = await supabase("/rest/v1/bot_runtime_jobs?select=id,action,status,requested_at,claimed_at,finished_at,error_message&bot_id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&order=requested_at.desc&limit=20", { token: session.token });
    return res.status(result.status).json(result.ok ? { jobs: result.data || [] } : { error: "Não foi possível carregar os comandos." });
  } catch { return res.status(502).json({ error: "Falha ao consultar os comandos." }); }
});
app.get("/api/bots/:id/runtime/logs", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res); if (!session) return;
    const id = await ownedBot(req, res, session); if (!id) return;
    const result = await supabase("/rest/v1/bot_runtime_logs?select=id,job_id,level,message,created_at&bot_id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&order=created_at.desc&limit=100", { token: session.token });
    return res.status(result.status).json(result.ok ? { logs: result.data || [] } : { error: "Não foi possível carregar os logs." });
  } catch { return res.status(502).json({ error: "Falha ao consultar os logs." }); }
});
app.post("/api/bots/:id/runtime/actions", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res); if (!session) return;
    const id = await ownedBot(req, res, session); if (!id) return;
    const action = req.body?.action;
    if (!["start", "stop", "restart"].includes(action)) return res.status(400).json({ error: "Comando inválido." });
    const pending = await supabase("/rest/v1/bot_runtime_jobs?select=id&bot_id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&status=in.(queued,claimed)&limit=1", { token: session.token });
    if (!pending.ok) return res.status(pending.status).json({ error: "Não foi possível verificar a fila." });
    if (pending.data?.length) return res.status(409).json({ error: "Já existe um comando aguardando processamento para esta aplicação." });
    const result = await supabase("/rest/v1/bot_runtime_jobs?select=id,action,status,requested_at", {
      method: "POST", token: session.token,
      body: { bot_id: id, owner_id: session.user.id, action, status: "queued" },
      prefer: "return=representation"
    });
    if (!result.ok) {
      if (result.status === 409 || result.data?.code === "23505") {
        return res.status(409).json({ error: "Já existe um comando aguardando processamento para esta aplicação." });
      }
      return res.status(result.status).json({ error: "Não foi possível registrar o comando." });
    }
    return res.status(202).json({
      job: result.data?.[0] || null,
      accepted: true,
      message: "Comando registrado na fila. O bot ainda não foi iniciado: falta conectar o worker isolado."
    });
  } catch { return res.status(502).json({ error: "Falha ao registrar o comando." }); }
});

app.delete("/api/bots/:id", async (req, res) => {
  if (!configured(res)) return;
  try {
    const session = await currentUser(req, res);
    if (!session) return;
    const id = String(req.params.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "ID de aplicação inválido." });
    const result = await supabase("/rest/v1/bot_apps?id=eq." + encodeURIComponent(id) + "&owner_id=eq." + encodeURIComponent(session.user.id) + "&select=id", {
      method: "DELETE", token: session.token, prefer: "return=representation"
    });
    if (!result.ok) return res.status(result.status).json({ error: "Não foi possível excluir a aplicação." });
    if (!result.data?.length) return res.status(404).json({ error: "Aplicação não encontrada na sua conta." });
    return res.json({ deleted: true });
  } catch {
    return res.status(502).json({ error: "Falha ao excluir a aplicação." });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(root, "public", "index.html")));
app.use((err, _req, res, _next) => {
  console.error("NOCTURNE API error:", err?.message || "unknown");
  res.status(500).json({ error: "Erro interno." });
});
app.listen(PORT, "0.0.0.0", () => console.log("NOCTURNE HOST listening on " + PORT));
