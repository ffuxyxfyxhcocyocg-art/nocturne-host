import express from "express";
import helmet from "helmet";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";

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
