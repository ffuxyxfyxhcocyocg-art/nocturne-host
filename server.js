import express from "express";
import helmet from "helmet";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.ADMIN_API_KEY;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(root, "public")));

function auth(req, res, next) {
  const token = req.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!API_KEY || !token) return res.status(401).json({ error: "API key ausente ou não configurada." });
  const a = Buffer.from(token), b = Buffer.from(API_KEY);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(403).json({ error: "Acesso negado." });
  next();
}

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "NOCTURNE HOST", service: "dashboard-api", executor: "not-configured" }));
app.get("/api/bots", auth, (_req, res) => res.json({ bots: [], notice: "Executor isolado ainda não conectado." }));
app.post("/api/bots/:id/:action", auth, (req, res) => {
  if (!["start", "stop", "restart"].includes(req.params.action)) return res.status(400).json({ error: "Ação inválida." });
  return res.status(503).json({ error: "Executor não conectado. Nenhum processo foi iniciado." });
});
app.get("*", (_req, res) => res.sendFile(path.join(root, "public", "index.html")));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: "Erro interno." }); });
app.listen(PORT, "0.0.0.0", () => console.log("NOCTURNE HOST listening on " + PORT));
