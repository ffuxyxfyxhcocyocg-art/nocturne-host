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
  storage: ["Arquivos","OBJECT STORAGE","Envie o pacote ZIP do seu bot para armazenamento privado.",`<div class="route-grid"><section class="route-card"><span class="section-eyebrow">NOVO PACOTE</span><h2>Enviar arquivo ZIP</h2><p>Selecione uma aplicação e envie seu projeto. Limite atual: 25 MB por arquivo.</p><form id="zipUploadForm" class="zip-upload-form"><label>Aplicação<select id="zipBotSelect" required><option value="">Carregando aplicações…</option></select></label><label>Arquivo do projeto<input id="zipFile" type="file" accept=".zip,application/zip,application/x-zip-compressed" required></label><button id="zipUploadButton" type="submit">↑ Enviar ZIP</button><p id="zipUploadStatus" class="upload-status" role="status">Os arquivos ficam privados e vinculados à sua conta.</p></form></section><section class="route-card"><div class="route-card-head"><div><span class="section-eyebrow">ARQUIVOS RECEBIDOS</span><h2>Pacotes enviados</h2><p>Somente arquivos da sua conta.</p></div><button id="refreshArtifacts" class="small-action" type="button">Atualizar</button></div><div id="artifactList" class="bot-list"><p class="muted-empty">Carregando arquivos…</p></div></section></div><section class="route-card executor-notice"><span class="route-state pending">EXECUTOR PENDENTE</span><h2>Execução isolada ainda não ativada</h2><p>O ZIP será armazenado, mas não será executado até existir um worker separado com limites de CPU, memória, disco e rede. Nunca executamos arquivos enviados dentro do servidor do painel.</p></section>`],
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
    if (route === "storage") {
      document.querySelector("#zipUploadForm")?.addEventListener("submit", uploadBotZip);
      document.querySelector("#refreshArtifacts")?.addEventListener("click", loadArtifacts);
      loadStoragePage();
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
    form.reset(); await loadBots(); await nocturneLoadApplications();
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
      if (!bots.length && target.id !== "botList") {
        const p = document.createElement("p"); p.className = "muted-empty"; p.textContent = "Nenhuma aplicação cadastrada ainda."; target.append(p);
      }
      for (const bot of bots) {
        const item = document.createElement("button"); item.type = "button"; item.className = "bot-item";
        const info = document.createElement("span"); info.className = "dash-bot-project";
        const name = document.createElement("b"); name.textContent = bot.name;
        const meta = document.createElement("small"); meta.textContent = "ID " + String(bot.id).slice(0, 8);
        info.append(name, meta);
        const runtime = document.createElement("span"); runtime.className = "dash-bot-runtime"; runtime.textContent = (bot.runtime || "node").toUpperCase();
        const status = document.createElement("span"); status.className = "route-state " + (bot.status === "running" ? "ready" : "pending");
        status.textContent = bot.status === "running" ? "ONLINE" : "PARADO";
        item.append(info, runtime, status);
        item.addEventListener("click", () => render("app:" + bot.id));
        target.append(item);
      }
    }
  } catch (error) {
    const target = document.querySelector("#routeBotList") || document.querySelector("#botList");
    if (target) target.textContent = error.message;
  }
}
async function loadStoragePage() {
  const select = document.querySelector("#zipBotSelect");
  if (!select) return;
  try {
    const { bots = [] } = await api("/api/bots");
    select.replaceChildren();
    if (!bots.length) {
      const option = document.createElement("option"); option.value = ""; option.textContent = "Crie uma aplicação primeiro"; select.append(option);
    } else {
      const first = document.createElement("option"); first.value = ""; first.textContent = "Selecione uma aplicação"; select.append(first);
      for (const bot of bots) {
        const option = document.createElement("option"); option.value = bot.id; option.textContent = bot.name; select.append(option);
      }
    }
    await loadArtifacts();
  } catch (error) {
    select.replaceChildren(); const option = document.createElement("option"); option.textContent = error.message; select.append(option);
  }
}
async function loadArtifacts() {
  const target = document.querySelector("#artifactList");
  if (!target || !supabase) return;
  target.replaceChildren();
  const { data, error } = await supabase.from("bot_artifacts")
    .select("id,bot_id,file_name,size_bytes,status,created_at")
    .order("created_at", { ascending: false }).limit(50);
  if (error) { const p=document.createElement("p"); p.className="muted-empty"; p.textContent="Não foi possível carregar os arquivos: "+error.message; target.append(p); return; }
  if (!data?.length) { const p=document.createElement("p"); p.className="muted-empty"; p.textContent="Nenhum ZIP enviado ainda."; target.append(p); return; }
  for (const artifact of data) {
    const item=document.createElement("div"); item.className="bot-item";
    const info=document.createElement("div"), name=document.createElement("b"), meta=document.createElement("small"), state=document.createElement("span");
    name.textContent=artifact.file_name;
    const botName=document.querySelector("#zipBotSelect option[value='"+CSS.escape(artifact.bot_id)+"']")?.textContent || "Aplicação";
    meta.textContent=botName+" · "+(Number(artifact.size_bytes)/1024/1024).toFixed(2)+" MB";
    state.className="route-state pending"; state.textContent="ARQUIVADO";
    info.append(name,meta); item.append(info,state); target.append(item);
  }
}
async function uploadBotZip(event) {
  event.preventDefault();
  const form=event.currentTarget, button=document.querySelector("#zipUploadButton");
  const status=document.querySelector("#zipUploadStatus");
  const botId=document.querySelector("#zipBotSelect")?.value;
  const file=document.querySelector("#zipFile")?.files?.[0];
  const setStatus=(message,kind="")=>{status.textContent=message;status.dataset.state=kind;};
  if (!session?.user?.id || !botId || !file) { setStatus("Selecione uma aplicação e um arquivo ZIP."); return; }
  if (!file.name.toLowerCase().endsWith(".zip")) { setStatus("Envie somente arquivos com extensão .zip."); return; }
  if (file.size < 4 || file.size > 25*1024*1024) { setStatus("O ZIP deve ter entre 4 bytes e 25 MB."); return; }
  try {
    const signature=new Uint8Array(await file.slice(0,4).arrayBuffer());
    if (!(signature[0]===0x50 && signature[1]===0x4b && [0x03,0x05,0x07].includes(signature[2]) && [0x04,0x06,0x08].includes(signature[3]))) {
      setStatus("O arquivo não parece ser um ZIP válido."); return;
    }
    button.disabled=true; setStatus("Preparando envio seguro…");
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100) || "bot.zip";
    const objectPath=session.user.id+"/"+botId+"/"+crypto.randomUUID()+".zip";
    const {data: signed,error: signError}=await supabase.storage.from("nocturne-bot-zips").createSignedUploadUrl(objectPath);
    if(signError) throw signError;
    setStatus("Enviando arquivo para o armazenamento privado…");
    const {error: uploadError}=await supabase.storage.from("nocturne-bot-zips")
      .uploadToSignedUrl(objectPath,signed.token,file,{contentType:"application/zip",upsert:false});
    if(uploadError) throw uploadError;
    const {error: recordError}=await supabase.from("bot_artifacts").insert({
      owner_id:session.user.id,bot_id:botId,bucket_id:"nocturne-bot-zips",
      object_path:objectPath,file_name:safeName,size_bytes:file.size,status:"uploaded"
    });
    if(recordError) throw recordError;
    form.reset(); setStatus("ZIP armazenado com sucesso. Ele ainda não foi executado: o worker isolado será a próxima etapa.","success");
    await loadArtifacts();
  } catch(error) {
    setStatus("Falha no envio: "+(error.message || "erro desconhecido"),"error");
  } finally { button.disabled=false; }
}
async function refreshHealth() {
  try {
    const data = await fetch("/api/health", { cache: "no-store" }).then(r => r.json());
    const a = document.querySelector("#apiStatus"), b = document.querySelector("#databaseStatus"), e = document.querySelector("#engineStatus");
    if (a) a.textContent = data.ok ? "Online" : "Indisponível";
    const dashApi = document.querySelector("#dashApiStatus");
    if (dashApi) dashApi.textContent = data.ok ? "Online" : "Indisponível";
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


// NOCTURNE HOST — navigation and application workspace refresh
const nocturneLegacyRender = render;
const nocturneRoutes = {
  databases:["Bancos de dados","DATA SERVICES","Crie e organize bancos de dados dos seus projetos.",[
    ["Banco principal","Supabase · contas e aplicações","Conectado"],
    ["Banco por aplicação","SQLite / PostgreSQL isolado","Planejado"]
  ]],
  domains:["Domínios","NETWORK","Gerencie domínios e endereços vinculados aos seus serviços.",[
    ["Domínios personalizados","Vincule um domínio próprio a um serviço.","Aguardando publicação"],
    ["Subdomínios NOCTURNE","Endereços gerenciados pela plataforma.","Aguardando motor"]
  ]],
  templates:["Templates","STARTER CATALOG","Comece projetos usando estruturas prontas.",[
    ["Discord.js","Bot Discord com Node.js","Modelo de projeto"],
    [" discord.py","Bot Discord com Python","Modelo de projeto"],
    ["API Node.js","Servidor HTTP com Node.js","Modelo de projeto"]
  ]],
  builds:["Monitor de builds","BUILD PIPELINE","Acompanhe instalação, compilação e publicação dos projetos.",[]],
  snapshots:["Snapshots","RESTORE POINTS","Pontos de restauração dos arquivos das aplicações.",[]],
  logs:["Logs","LIVE CONSOLE","Consulte as saídas e os erros dos processos.",[]],
  api:["Chaves de API","DEVELOPER ACCESS","Gerencie credenciais para integrações externas e automações.",[]],
  variables:["Variáveis globais","ENVIRONMENT","Organize configurações compartilhadas entre aplicações.",[]],
  projects:["Projetos","PROJECT WORKSPACE","Agrupe aplicações e organize ambientes de desenvolvimento.",[]],
  github:["Integração Git","SOURCE CONTROL","Conecte repositórios para preparar deploys por atualização de código.",[]],
  webhooks:["Webhooks","EVENT DELIVERY","Configure notificações para eventos da plataforma.",[]],
  team:["Equipe e permissões","ACCESS CONTROL","Gerencie colaboradores e permissões por aplicação.",[]],
  billing:["Plano e uso","SUBSCRIPTION","Consulte os limites e o consumo do seu ambiente.",[]],
  activity:["Atividade","AUDIT TRAIL","Histórico de alterações e eventos da sua conta.",[]],
  resources:["Recursos","RUNTIME METRICS","Acompanhe CPU, memória, armazenamento e rede.",[]],
  deployments:["Implantações","RELEASE HISTORY","Histórico de versões e publicação das aplicações.",[]],
  settings:["Configurações","PREFERENCES","Preferências da conta e segurança de acesso.",[]],
  docs:["Documentação","NOCTURNE GUIDE","Guias de uso, configuração e integração da plataforma.",[]]
};
function nocturneEsc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function nocturnePageShell(title,kicker,description,body){
  return '<div class="route-heading"><div><div class="section-eyebrow">'+kicker+'</div><h1>'+title+'</h1><p>'+description+'</p></div><span class="route-account">☾ NOCTURNE HOST</span></div>'+body;
}
function nocturneInfoCard(title,desc,status="EM CONFIGURAÇÃO"){
 return '<article class="nocturne-feature-card"><div class="nocturne-feature-top"><span class="nocturne-feature-mark">✦</span><span class="nocturne-state">'+status+'</span></div><h2>'+title+'</h2><p>'+desc+'</p></article>';
}
function nocturneGenericPage(route){
 const p=nocturneRoutes[route]||nocturneRoutes.docs;
 let cards=p[2].length?p[2].map(x=>nocturneInfoCard(x[0],x[1],x[2])).join(""):nocturneInfoCard("Serviço ainda não conectado","A estrutura desta área está preparada no painel. A integração com o motor e o banco será ativada antes de disponibilizar ações reais.","AGUARDANDO BACKEND");
 let extra="";
 if(route==="logs") extra='<div class="nocturne-console"><div class="console-head"><span>TERMINAL</span><span>SEM PROCESSO ATIVO</span></div><pre>NOCTURNE HOST · CONSOLE\nAguardando o worker de execução para receber logs reais.\nNenhuma saída foi simulada.</pre></div>';
 if(route==="builds") extra='<div class="nocturne-table-wrap"><table class="nocturne-table"><thead><tr><th>APLICAÇÃO</th><th>VERSÃO</th><th>STATUS</th><th>INICIADO EM</th></tr></thead><tbody><tr><td colspan="4">Nenhum build registrado. O pipeline será conectado ao executor.</td></tr></tbody></table></div>';
 if(route==="snapshots") extra='<div class="nocturne-table-wrap"><table class="nocturne-table"><thead><tr><th>NOME</th><th>APLICAÇÃO</th><th>CRIADO EM</th><th>AÇÕES</th></tr></thead><tbody><tr><td colspan="4">Nenhum snapshot disponível.</td></tr></tbody></table></div>';
 if(route==="activity") extra='<div class="nocturne-table-wrap"><table class="nocturne-table"><thead><tr><th>EVENTO</th><th>RECURSO</th><th>DATA</th><th>RESULTADO</th></tr></thead><tbody><tr><td>Login Discord</td><td>Conta</td><td>Última sessão</td><td><span class="nocturne-state">REGISTRADO</span></td></tr><tr><td colspan="4">Os demais eventos aparecerão aqui quando a auditoria estiver conectada.</td></tr></tbody></table></div>';
 if(route==="api") extra='<div class="nocturne-inline-note">Por segurança, as chaves só serão exibidas uma vez quando o serviço de credenciais estiver implementado. Não cole tokens nesta tela ainda.</div>';
 if(route==="variables") extra='<div class="nocturne-inline-note">Valores secretos serão armazenados de forma protegida. O cofre ainda não está ativo; não insira tokens de bots nesta versão.</div>';
 if(route==="billing") extra='<div class="nocturne-inline-note">Nenhum plano pago foi ativado. Os limites só serão exibidos quando forem definidos e conectados ao motor.</div>';
 return nocturnePageShell(p[0],p[1],p[2],'<div class="nocturne-feature-grid">'+cards+'</div>'+extra);
}
async function nocturneLoadApplications(){
 const target=document.querySelector("#routeBotList");
 if(!target)return;
 target.innerHTML='<p class="muted-empty">Carregando aplicações…</p>';
 try{
  const {bots=[]}=await api("/api/bots");
  target.replaceChildren();
  if(!bots.length){const p=document.createElement("p");p.className="muted-empty";p.textContent="Nenhuma aplicação cadastrada. Crie seu primeiro projeto.";target.append(p);return;}
  bots.forEach(bot=>{
   const item=document.createElement("button");item.type="button";item.className="nocturne-app-row";
   const mark=document.createElement("span");mark.className="nocturne-app-mark";mark.textContent=(bot.name||"N").slice(0,1).toUpperCase();
   const info=document.createElement("span");info.className="nocturne-app-info";
   const name=document.createElement("b");name.textContent=bot.name;
   const meta=document.createElement("small");meta.textContent=(bot.runtime||"node").toUpperCase()+" · ID "+String(bot.id).slice(0,8);
   info.append(name,meta);
   const state=document.createElement("span");state.className="nocturne-state";state.textContent=(bot.status||"stopped").toUpperCase();
   const arrow=document.createElement("span");arrow.className="nocturne-app-arrow";arrow.textContent="→";
   item.append(mark,info,state,arrow);item.addEventListener("click",()=>render("app:"+bot.id));target.append(item);
  });
 }catch(error){target.textContent="Falha ao carregar: "+error.message;}
}

async function nocturneLoadEnv(id) {
 const list=routeView.querySelector("#botEnvList"); if(!list)return;
 list.textContent="Carregando variáveis…";
 try {
  const {variables=[]}=await api("/api/bots/"+encodeURIComponent(id)+"/env");
  list.replaceChildren();
  if(!variables.length){const p=document.createElement("p");p.className="muted-empty";p.textContent="Nenhuma variável configurada.";list.append(p);return;}
  variables.forEach(item=>{
   const row=document.createElement("div");row.className="nocturne-env-row";
   const name=document.createElement("code");name.textContent=item.name;
   const masked=document.createElement("span");masked.textContent="••••••••";masked.setAttribute("aria-label","Valor protegido");
   const remove=document.createElement("button");remove.type="button";remove.className="danger-action";remove.textContent="Excluir";
   remove.addEventListener("click",async()=>{if(!confirm("Excluir a variável "+item.name+"?"))return;remove.disabled=true;try{await api("/api/bots/"+encodeURIComponent(id)+"/env/"+encodeURIComponent(item.name),{method:"DELETE"});await nocturneLoadEnv(id);}catch(error){remove.disabled=false;alert(error.message);}});
   row.append(name,masked,remove);list.append(row);
  });
 } catch(error){list.textContent="Falha ao carregar: "+error.message;}
}
async function nocturneSaveEnv(event,id) {
 event.preventDefault();
 const form=event.currentTarget, button=form.querySelector("button[type=submit]"), status=routeView.querySelector("#botEnvStatus");
 const name=routeView.querySelector("#botEnvName").value.trim().toUpperCase();
 const value=routeView.querySelector("#botEnvValue").value;
 button.disabled=true;
 try {
  await api("/api/bots/"+encodeURIComponent(id)+"/env",{method:"POST",body:JSON.stringify({name,value})});
  form.reset();status.textContent="Variável criptografada e salva. O worker ainda não injeta o valor no bot.";status.dataset.state="success";
  await nocturneLoadEnv(id);
 } catch(error){status.textContent="Erro: "+error.message;status.dataset.state="error";}
 finally{button.disabled=false;}
}

async function nocturneAppDetail(id,tab="overview"){
 let bots=[];try{({bots=[]}=await api("/api/bots"));}catch{}
 const bot=bots.find(x=>String(x.id)===String(id));
 if(!bot){render("applications");return;}
 const tabs=[["overview","Visão geral"],["logs","Logs"],["commit","Commit"],["metrics","Métricas"],["backups","Backups"],["activity","Atividade"],["variables","Variáveis"],["files","Arquivos"],["settings","Configurações"]];
 const tabLinks=tabs.map(([key,label])=>'<button class="nocturne-tab '+(tab===key?"active":"")+'" data-app-tab="'+key+'">'+label+'</button>').join("");
 let content="";
 if(tab==="overview") content='<div class="nocturne-feature-grid">'+nocturneInfoCard("Status do executor","Aguardando confirmação do worker.","NÃO CONFIRMADO")+nocturneInfoCard("Runtime",(bot.runtime||"node").toUpperCase(),"CONFIGURADO")+nocturneInfoCard("Gateway Discord","O status online só será confirmado após o evento READY e heartbeat recente.","VERIFICAÇÃO")+'</div><div id="runtimeStateNotice" class="nocturne-inline-note">Consultando estado real do executor…</div>';
 else if(tab==="logs") content='<div class="nocturne-console"><div class="console-head"><span>LOGS · '+nocturneEsc(bot.name)+'</span><span>LOGS DO WORKER</span></div><pre id="runtimeLogOutput">Carregando logs…</pre></div>';
 else if(tab==="metrics") content='<div class="nocturne-feature-grid">'+nocturneInfoCard("CPU","Sem leitura de uso real.","SEM DADOS")+nocturneInfoCard("Memória RAM","Sem leitura de memória do processo.","SEM DADOS")+nocturneInfoCard("Rede e uptime","Métricas disponíveis após inicialização do worker.","SEM DADOS")+'</div>';
 else if(tab==="variables") content="<section class=\"route-card\"><span class=\"section-eyebrow\">CONFIGURAÇÃO DO BOT</span><h2>Variáveis de ambiente</h2><p>Guarde o token do bot e outras configurações. Os valores são criptografados e nunca serão exibidos novamente.</p><form id=\"botEnvForm\" class=\"app-settings-form\"><label>Nome da variável<input id=\"botEnvName\" maxlength=\"64\" placeholder=\"DISCORD_TOKEN\" autocomplete=\"off\" required></label><label>Valor secreto<input id=\"botEnvValue\" type=\"password\" maxlength=\"16384\" placeholder=\"Cole o valor aqui\" autocomplete=\"new-password\" required></label><button type=\"submit\" class=\"nocturne-save\">Salvar variável</button><p id=\"botEnvStatus\" class=\"upload-status\" role=\"status\">O valor será guardado criptografado.</p></form><div class=\"nocturne-env-list\"><h3>Variáveis salvas</h3><div id=\"botEnvList\">Carregando…</div></div></section><div class=\"nocturne-inline-note\">Exemplo para bot Discord: DISCORD_TOKEN, CLIENT_ID e GUILD_ID. O token não aparece na tela após salvar. A injeção no processo depende da ativação do worker.</div>"
 else if(tab==="files") content='<div class="nocturne-inline-note">Envie pacotes ZIP pela área Arquivos. A navegação e edição de arquivos dentro do container será habilitada com o worker isolado.</div><button class="nocturne-action" id="goStorage">Abrir arquivos enviados</button>';
 else if(tab==="backups") content='<div class="nocturne-inline-note">Nenhum backup foi criado. O recurso será ativado quando o armazenamento e o worker estiverem conectados.</div>';
 else if(tab==="commit") content='<div class="nocturne-inline-note">Commit de código será conectado ao fluxo de upload e ao deploy. Nenhum commit fictício será exibido.</div>';
 else if(tab==="activity") content='<div class="nocturne-inline-note">O histórico individual da aplicação será exibido quando a auditoria estiver conectada.</div>';
 else if(tab==="settings") content='<section class="route-card"><span class="section-eyebrow">CONFIGURAÇÃO DA APLICAÇÃO</span><h2>Editar aplicação</h2><p>Altere o nome e o ambiente de execução deste projeto.</p><form id="appSettingsForm" class="app-settings-form"><label>Nome<input id="appEditName" maxlength="80" required value="'+nocturneEsc(bot.name)+'"></label><label>Runtime<select id="appEditRuntime"><option value="node" '+((bot.runtime||"node")==="node"?"selected":"")+'>Node.js</option><option value="python" '+(bot.runtime==="python"?"selected":"")+'>Python</option></select></label><button type="submit" class="nocturne-save">Salvar alterações</button><p id="appSettingsStatus" class="upload-status" role="status">As alterações serão salvas na sua conta.</p></form></section><section class="route-card app-danger-zone"><span class="section-eyebrow">ZONA DE PERIGO</span><h2>Excluir aplicação</h2><p>Remove o cadastro desta aplicação da sua conta. Esta ação não pode ser desfeita. Arquivos enviados podem exigir limpeza separada.</p><button id="deleteAppButton" class="danger-action" type="button">Excluir aplicação</button></section>';
 else content='<div class="nocturne-feature-grid">'+nocturneInfoCard("Identificação", "Nome: "+nocturneEsc(bot.name),"SALVO")+nocturneInfoCard("Runtime",nocturneEsc(bot.runtime||"node"),"SALVO")+'</div>';
 routeView.innerHTML=nocturnePageShell(nocturneEsc(bot.name),"APPLICATION WORKSPACE","Gerencie os detalhes e recursos desta aplicação.",'<div class="nocturne-app-toolbar"><span id="runtimeToolbarStatus" class="nocturne-state">STATUS NÃO CONFIRMADO</span><div class="nocturne-app-controls"><button data-runtime-action="start">▶ Iniciar</button><button data-runtime-action="restart">↻ Reiniciar</button><button data-runtime-action="stop">■ Parar</button></div></div><div id="runtimeActionNotice" class="nocturne-inline-note">Os comandos são registrados na fila. O worker isolado ainda precisa ser conectado para executá-los.</div><div class="nocturne-tabs">'+tabLinks+'</div><section class="nocturne-tab-content">'+content+'</section>');

async function nocturneLoadRuntimeLogs(id) {
 const output=routeView.querySelector("#runtimeLogOutput"); if(!output)return;
 try {
  const {logs=[]}=await api("/api/bots/"+encodeURIComponent(id)+"/runtime/logs");
  output.textContent=logs.length?logs.slice().reverse().map(x=>"["+new Date(x.created_at).toLocaleString("pt-BR")+"] ["+String(x.level).toUpperCase()+"] "+x.message).join("\n"):"Nenhum log recebido do worker até agora.";
 } catch(error){output.textContent="Falha ao carregar logs: "+error.message;}
}
async function nocturneLoadRuntimeState(id) {
 const notice=routeView.querySelector("#runtimeStateNotice");
 const toolbar=routeView.querySelector("#runtimeToolbarStatus");
 if(!notice&&!toolbar)return;
 try {
  const data=await api("/api/bots/"+encodeURIComponent(id)+"/runtime/state");
  const labels={pending:"EXECUTOR PENDENTE",online:"ONLINE · DISCORD READY",stale:"SEM HEARTBEAT RECENTE",provisioning:"PREPARANDO",starting:"INICIANDO",stopping:"PARANDO",stopped:"PARADO",failed:"FALHA",unknown:"DESCONHECIDO"};
  const status=labels[data.effectiveStatus]||"STATUS NÃO CONFIRMADO";
  if(toolbar)toolbar.textContent=status;
  if(notice){
   const instance=data.instance;
   notice.textContent=data.verifiedOnline
    ?"Bot confirmado online pelo evento READY do Discord e heartbeat recente."
    :instance?.error_message
      ?"Executor: "+status+". "+instance.error_message
      :"Executor: "+status+". O painel não exibirá ONLINE sem confirmação real do worker e do Gateway Discord.";
  }
 } catch(error) {
  if(toolbar)toolbar.textContent="STATUS INDISPONÍVEL";
  if(notice)notice.textContent="Não foi possível verificar o estado real: "+error.message;
 }
}
async function nocturneSendRuntimeAction(id,action) {
 const buttons=[...routeView.querySelectorAll("[data-runtime-action]")], notice=routeView.querySelector("#runtimeActionNotice");
 buttons.forEach(b=>b.disabled=true);
 if(notice)notice.textContent="Registrando comando…";
 try {
  const result=await api("/api/bots/"+encodeURIComponent(id)+"/runtime/actions",{method:"POST",body:JSON.stringify({action})});
  if(notice)notice.textContent=result.message+" ID: "+(result.job?.id||"registrado");
 } catch(error){if(notice)notice.textContent="Não foi possível registrar: "+error.message;}
 finally{buttons.forEach(b=>b.disabled=false);}
}
 routeView.querySelectorAll("[data-app-tab]").forEach(btn=>btn.addEventListener("click",()=>render("app:"+id+":"+btn.dataset.appTab)));
 routeView.querySelectorAll("[data-runtime-action]").forEach(btn=>btn.addEventListener("click",()=>nocturneSendRuntimeAction(id,btn.dataset.runtimeAction)));
 if(tab==="logs")nocturneLoadRuntimeLogs(id);
 if(tab==="overview")nocturneLoadRuntimeState(id);

 routeView.querySelector("#goStorage")?.addEventListener("click",()=>render("storage"));
 if(tab==="variables"){routeView.querySelector("#botEnvForm")?.addEventListener("submit",event=>nocturneSaveEnv(event,id));nocturneLoadEnv(id);}
 routeView.querySelector("#appSettingsForm")?.addEventListener("submit",async event=>{
  event.preventDefault();const button=event.currentTarget.querySelector("button[type=submit]");const status=routeView.querySelector("#appSettingsStatus");button.disabled=true;
  try{await api("/api/bots/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({name:routeView.querySelector("#appEditName").value.trim(),runtime:routeView.querySelector("#appEditRuntime").value})});status.textContent="Alterações salvas.";status.dataset.state="success";await nocturneAppDetail(id,"settings");}
  catch(error){status.textContent="Falha ao salvar: "+error.message;status.dataset.state="error";button.disabled=false;}
 });
 routeView.querySelector("#deleteAppButton")?.addEventListener("click",async()=>{
  if(!confirm("Tem certeza que deseja excluir "+bot.name+"? Esta ação não pode ser desfeita."))return;
  const button=routeView.querySelector("#deleteAppButton");button.disabled=true;button.textContent="Excluindo…";
  try{await api("/api/bots/"+encodeURIComponent(id),{method:"DELETE"});render("applications");}
  catch(error){button.disabled=false;button.textContent="Excluir aplicação";alert(error.message);}
 });
 crumbTitle.textContent=bot.name;
}
render = function(route){
 if(route==="overview"){nocturneLegacyRender("overview");return;}
 if(route.startsWith("app:")){const [,id,tab="overview"]=route.split(":");overviewView.hidden=true;routeView.hidden=false;nocturneAppDetail(id,tab);navLinks.forEach(l=>l.classList.remove("active"));history.replaceState(null,"","#"+route);closeDrawer();return;}
 if(route==="applications"){
  overviewView.hidden=true;routeView.hidden=false;crumbTitle.textContent="Aplicações";
  routeView.innerHTML=nocturnePageShell("Aplicações","APPLICATION MANAGER","Cadastre, organize e abra o painel individual de cada bot.",'<div class="nocturne-route-layout"><section class="route-card"><span class="section-eyebrow">NOVO PROJETO</span><h2>Adicionar aplicação</h2><p>Cadastre o projeto para preparar o envio do código.</p><form id="newBotForm" class="new-bot-form"><label>Nome da aplicação<input id="newBotName" maxlength="80" placeholder="Meu bot Discord" required></label><label>Runtime<select id="newBotRuntime"><option value="node">Node.js</option><option value="python">Python</option></select></label><button type="submit">＋ Criar aplicação</button></form></section><section class="route-card"><div class="route-card-head"><div><span class="section-eyebrow">SEUS PROJETOS</span><h2>Aplicações cadastradas</h2></div><button id="refreshBots" class="small-action">Atualizar</button></div><div id="routeBotList" class="nocturne-app-list"></div></section></div>');
  document.querySelector("#newBotForm")?.addEventListener("submit",createBot);document.querySelector("#refreshBots")?.addEventListener("click",nocturneLoadApplications);nocturneLoadApplications();
 }else if(route==="storage"){
  const page=pages.storage;overviewView.hidden=true;routeView.hidden=false;crumbTitle.textContent="Arquivos";routeView.innerHTML=nocturnePageShell("Arquivos","ARTIFACT STORAGE",page[2],page[3]);document.querySelector("#zipUploadForm")?.addEventListener("submit",uploadBotZip);document.querySelector("#refreshArtifacts")?.addEventListener("click",loadArtifacts);loadStoragePage();
 }else if(route==="settings"){
  const p=nocturneRoutes.settings;overviewView.hidden=true;routeView.hidden=false;crumbTitle.textContent=p[0];routeView.innerHTML=nocturnePageShell(p[0],p[1],p[2],'<section class="route-card settings-card"><div><span class="section-eyebrow">CONTA DISCORD</span><h2 id="settingsIdentity">Conta conectada</h2><p>Autenticação oficial pelo Discord.</p></div><button id="settingsLogout" class="danger-action">Sair da conta</button></section>');const identity=session?.user?.user_metadata?.global_name||session?.user?.user_metadata?.username||"Discord conectado";document.querySelector("#settingsIdentity").textContent=identity;document.querySelector("#settingsLogout")?.addEventListener("click",signOut);
 }else{
  overviewView.hidden=true;routeView.hidden=false;const p=nocturneRoutes[route]||nocturneRoutes.docs;crumbTitle.textContent=p[0];routeView.innerHTML=nocturneGenericPage(route);
 }
 navLinks.forEach(link=>link.classList.toggle("active",link.getAttribute("href")==="#"+route));history.replaceState(null,"","#"+route);closeDrawer();
};

document.querySelector("#addBtn")?.addEventListener("click",()=>render("applications"));
