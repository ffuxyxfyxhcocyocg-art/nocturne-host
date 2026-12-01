import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cfg = await fetch("/api/config", { cache: "no-store" }).then(r => r.json());
const loginScreen = document.querySelector("#loginScreen");
const loginMessage = document.querySelector("#loginMessage");
const discordButton = document.querySelector("#discordLogin");
const overviewView = document.querySelector("#overviewView");
const routeView = document.querySelector("#routeView");
const navLinks = [...document.querySelectorAll(".nav-link")];
const crumbTitle = document.querySelector(".top-crumb b");
const sidebarBottom = document.querySelector(".sidebar-bottom");
const headerAvatar = document.querySelector(".header-right .avatar");
let supabase = null;
let session = null;

if (cfg.url && cfg.publishableKey) {
  supabase = createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
}
const say = value => { if (loginMessage) loginMessage.textContent = value; };
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.headers || {}), ...(session?.access_token ? { Authorization: "Bearer " + session.access_token } : {}), ...(options.body ? { "Content-Type": "application/json" } : {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Falha na solicitação.");
  return data;
}

const pages = {
  applications: ["Aplicações","SEUS BOTS","Cadastre e acompanhe seus projetos de bot Discord.",`<div class="route-grid"><section class="route-card"><span class="section-eyebrow">NOVO PROJETO</span><h2>Adicionar aplicação</h2><p>Cadastre um bot para organizar seu projeto e preparar a hospedagem.</p><form id="newBotForm" class="new-bot-form"><label>Nome da aplicação<input id="newBotName" maxlength="80" placeholder="Meu bot Discord" required></label><label>Runtime<select id="newBotRuntime"><option value="node">Node.js</option><option value="python">Python</option></select></label><button type="submit">＋ Criar aplicação</button></form></section><section class="route-card"><div class="route-card-head"><div><span class="section-eyebrow">WORKSPACE</span><h2>Suas aplicações</h2><p>Projetos vinculados à sua conta.</p></div><button id="refreshBots" class="small-action">Atualizar</button></div><div id="routeBotList" class="bot-list"></div></section></div>`],
  deployments: ["Implantações","PUBLICAÇÕES","Histórico de versões e publicação dos seus bots.",`<div class="route-card empty-route"><div class="route-symbol">⇧</div><h2>Implantações ainda não disponíveis</h2><p>O executor ainda não está conectado para criar builds e publicar bots. Nenhuma implantação será simulada.</p><span class="route-state pending">EXECUTOR PENDENTE</span></div>`],
  databases: ["Bancos de dados","ARMAZENAMENTO","Gerencie os bancos associados aos seus projetos.",`<div class="route-card empty-route"><div class="route-symbol">▤</div><h2>Banco central conectado</h2><p>O Supabase já guarda contas e aplicações. Bancos isolados por bot ainda não foram implementados.</p><span class="route-state ready">SUPABASE CONECTADO</span></div>`],
  domains: ["Domínios","REDE","Domínios e endereços dos seus serviços.",`<div class="route-card empty-route"><div class="route-symbol">◎</div><h2>Nenhum domínio configurado</h2><p>O gerenciamento de domínios será ativado junto com o serviço de publicação.</p><span class="route-state pending">AGUARDANDO EXECUTOR</span></div>`],
  resources: ["Recursos","MONITORAMENTO","Consumo de CPU, memória e armazenamento.",`<div class="route-grid"><section class="route-card"><h2>CPU</h2><strong class="resource-placeholder">—</strong><p>Sem métricas de processos.</p></section><section class="route-card"><h2>Memória RAM</h2><strong class="resource-placeholder">—</strong><p>Coleta de uso ainda não conectada.</p></section><section class="route-card"><h2>Armazenamento</h2><strong class="resource-placeholder">—</strong><p>Armazenamento dos arquivos ainda não configurado.</p></section></div>`],
  builds: ["Builds","COMPILAÇÃO","Acompanhe a preparação dos projetos.",`<div class="route-card empty-route"><div class="route-symbol">∿</div><h2>Builds ainda não habilitados</h2><p>Não há worker de compilação conectado.</p><span class="route-state pending">NÃO CONECTADO</span></div>`],
  snapshots: ["Snapshots","BACKUPS","Pontos de restauração das suas aplicações.",`<div class="route-card empty-route"><div class="route-symbol">◷</div><h2>Snapshots indisponíveis</h2><p>O sistema de backup dos arquivos ainda não foi implementado.</p><span class="route-state pending">EM DESENVOLVIMENTO</span></div>`],
  activity: ["Atividade","AUDITORIA","Acompanhe ações realizadas na sua conta.",`<div class="route-card empty-route"><div class="route-symbol">◴</div><h2>Histórico de atividade</h2><p>A estrutura de auditoria existe no banco. A exibição será conectada na próxima etapa.</p><span class="route-state ready">ESTRUTURA PRONTA</span></div>`],
  logs: ["Logs","DIAGNÓSTICO","Saída e erros dos seus processos.",`<div class="route-card empty-route"><div class="route-symbol">≋</div><h2>Nenhum log disponível</h2><p>Logs reais aparecerão quando o executor iniciar e monitorar os processos.</p><span class="route-state pending">AGUARDANDO EXECUTOR</span></div>`],
  storage: ["Arquivos","OBJECT STORAGE","Arquivos enviados para seus projetos.",`<div class="route-card empty-route"><div class="route-symbol">▣</div><h2>Armazenamento de arquivos</h2><p>Upload e extração segura de ZIP ainda não estão habilitados. Não envie tokens de bots nesta versão.</p><span class="route-state pending">NÃO CONECTADO</span></div>`],
  api: ["Conexões de IA","INTEGRAÇÕES","Prepare a conexão de assistentes de IA com seus bots.",`<div class="route-card empty-route"><div class="route-symbol">⌘</div><h2>Conexões de IA</h2><p>A estrutura de credenciais e auditoria existe. O servidor MCP e as permissões por bot ainda precisam ser construídos.</p><span class="route-state pending">MCP NÃO PUBLICADO</span></div>`],
  variables: ["Variáveis globais","CONFIGURAÇÃO","Variáveis de ambiente dos seus projetos.",`<div class="route-card empty-route"><div class="route-symbol">{ }</div><h2>Variáveis protegidas</h2><p>O cofre de variáveis ainda não está disponível. Não coloque tokens de bots aqui por enquanto.</p><span class="route-state pending">COFRE NÃO CONFIGURADO</span></div>`],
  settings: ["Configurações","PREFERÊNCIAS","Gerencie sua conta e preferências de acesso.",`<div class="route-card settings-card"><div><span class="section-eyebrow">CONTA DISCORD</span><h2 id="settingsIdentity">Conta conectada</h2><p>O login é feito pela autorização oficial do Discord.</p></div><button id="settingsLogout" class="danger-action">Sair da conta</button></div>`],
  docs: ["Documentação","CENTRAL DE AJUDA","Informações sobre a plataforma NOCTURNE HOST.",`<div class="route-grid"><section class="route-card"><h2>Começar</h2><p>Entre com Discord, crie uma aplicação e acompanhe seu estado no painel.</p></section><section class="route-card"><h2>Estado atual</h2><p>Painel, autenticação e banco central conectados. Executor e implantações ainda em construção.</p></section><section class="route-card"><h2>Segurança</h2><p>O executor deverá isolar cada bot e limitar CPU, memória, disco e rede.</p></section></div>`]
};

function closeDrawer(){document.body.classList.remove("drawer-open","body-lock");}
function render(route) {
  if (route === "overview") {
    overviewView.hidden = false; routeView.hidden = true; crumbTitle.textContent = "Visão geral";
  } else {
    const page = pages[route] || pages.applications;
    overviewView.hidden = true; routeView.hidden = false; crumbTitle.textContent = page[0];
    routeView.innerHTML = `<div class="route-heading"><div><div class="section-eyebrow">${page[1]}</div><h1>${page[0]}</h1><p>${page[2]}</p></div><span class="route-account">☾ NOCTURNE</span></div>${page[3]}`;
    if (route === "applications") {
      document.querySelector("#newBotForm")?.addEventListener("submit", createBot);
      document.querySelector("#refreshBots")?.addEventListener("click", loadBots);
      loadBots();
    }
    if (route === "settings") {
      const identity = session?.user?.user_metadata?.global_name || session?.user?.user_metadata?.username || session?.user?.email || "Discord conectado";
      document.querySelector("#settingsIdentity").textContent = identity;
      document.querySelector("#settingsLogout")?.addEventListener("click", signOut);
    }
  }
  navLinks.forEach(link => link.classList.toggle("active", link.getAttribute("href") === "#" + route));
  history.replaceState(null, "", "#" + route); closeDrawer();
}

async function createBot(event) {
  event.preventDefault(); const form = event.currentTarget; const button = form.querySelector("button");
  button.disabled = true;
  try {
    await api("/api/bots", { method: "POST", body: JSON.stringify({ name: document.querySelector("#newBotName").value.trim(), runtime: document.querySelector("#newBotRuntime").value }) });
    form.reset(); await loadBots();
  } catch (error) { alert(error.message); } finally { button.disabled = false; }
}
async function loadBots() {
  try {
    const { bots = [] } = await api("/api/bots");
    const total = document.querySelector("#applicationCount");
    const totalLabel = document.querySelector("#applicationSummary");
    const online = document.querySelector("#onlineCount");
    const onlineLabel = document.querySelector("#onlineSummary");
    const emptyState = document.querySelector("#overviewEmpty");
    const runningCount = bots.filter(bot => bot.status === "running").length;
    if (total) total.textContent = String(bots.length);
    if (totalLabel) totalLabel.textContent = bots.length === 1 ? "1 aplicação cadastrada" : bots.length + " aplicações cadastradas";
    if (online) online.textContent = String(runningCount);
    if (onlineLabel) onlineLabel.textContent = runningCount === 1 ? "1 instância em execução" : runningCount + " instâncias em execução";
    if (emptyState) emptyState.hidden = bots.length > 0;
    for (const target of [document.querySelector("#botList"), document.querySelector("#routeBotList")].filter(Boolean)) {
      target.innerHTML = "";
      if (!bots.length) { const p = document.createElement("p"); p.className = "muted-empty"; p.textContent = "Nenhuma aplicação cadastrada ainda."; target.append(p); }
      for (const bot of bots) {
        const item = document.createElement("div"); item.className = "bot-item";
        const info = document.createElement("div"), name = document.createElement("b"), meta = document.createElement("small"), status = document.createElement("span");
        name.textContent = bot.name; meta.textContent = (bot.runtime || "node") + " · " + (bot.status || "stopped");
        status.className = "route-state pending"; status.textContent = bot.status === "running" ? "ONLINE" : "PARADO";
        info.append(name, meta); item.append(info, status); target.append(item);
      }
    }
  } catch (error) { const target = document.querySelector("#routeBotList") || document.querySelector("#botList"); if (target) target.textContent = error.message; }
}
async function refreshHealth() {
  try {
    const data = await fetch("/api/health", { cache: "no-store" }).then(r => r.json());
    const a = document.querySelector("#apiStatus"), b = document.querySelector("#databaseStatus"), e = document.querySelector("#engineStatus");
    if (a) a.textContent = data.ok ? "Online" : "Indisponível";
    if (b) b.textContent = data.database === "configured" ? "Conectado" : "Não configurado";
    if (e) e.textContent = data.executor === "ready" ? "Online" : "Não conectado";
  } catch {}
}
function showApp(user) {
  loginScreen.hidden = true; document.querySelector("#sidebar").hidden = false; document.querySelector("#mainContent").hidden = false;
  const display = user?.user_metadata?.global_name || user?.user_metadata?.username || "Discord";
  if (headerAvatar) headerAvatar.textContent = display.slice(0, 1).toUpperCase();
  const bold = sidebarBottom?.querySelector("b"), small = sidebarBottom?.querySelector("small");
  if (bold) bold.textContent = display; if (small) small.textContent = "Conta Discord conectada";
  refreshHealth(); loadBots(); render(location.hash.slice(1) || "overview");
}
async function signOut() {
  await supabase.auth.signOut(); session = null;
  document.querySelector("#sidebar").hidden = true; document.querySelector("#mainContent").hidden = true;
  loginScreen.hidden = false; say("Você saiu da sua conta.");
}

document.querySelector("#openMenu")?.addEventListener("click", () => document.body.classList.add("drawer-open","body-lock"));
document.querySelector("#closeMenu")?.addEventListener("click", closeDrawer);
document.querySelector("#scrim")?.addEventListener("click", closeDrawer);
navLinks.forEach(link => link.addEventListener("click", event => { event.preventDefault(); render(link.getAttribute("href").slice(1)); }));
document.querySelector("#addBtn")?.addEventListener("click", () => render("applications"));
document.querySelector("#menuSearch")?.addEventListener("input", event => {
  const query = event.target.value.toLocaleLowerCase("pt-BR");
  navLinks.forEach(link => link.style.display = link.textContent.toLocaleLowerCase("pt-BR").includes(query) ? "flex" : "none");
});
discordButton?.addEventListener("click", async () => {
  if (!supabase) { say("Supabase não está configurado no servidor."); return; }
  discordButton.disabled = true; discordButton.textContent = "Conectando ao Discord…"; say("");
  const { error } = await supabase.auth.signInWithOAuth({ provider: "discord", options: { redirectTo: location.origin, scopes: "identify email" } });
  if (error) {
    say(error.message.includes("provider is not enabled") ? "Ative Discord em Supabase → Authentication → Providers → Discord." : error.message);
    discordButton.disabled = false; discordButton.innerHTML = "<span>◉</span> Continuar com Discord";
  }
});

if (!supabase) say("Configuração do Supabase ausente. Verifique as variáveis do Railway.");
else {
  const { data: { session: current } } = await supabase.auth.getSession();
  if (current) { session = current; showApp(current.user); }
  supabase.auth.onAuthStateChange((_event, next) => {
    session = next;
    if (next) showApp(next.user);
    else { loginScreen.hidden = false; document.querySelector("#sidebar").hidden = true; document.querySelector("#mainContent").hidden = true; }
  });
}
