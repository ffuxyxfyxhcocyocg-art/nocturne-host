# NOCTURNE MCP

Servidor MCP oficial usando o transporte Streamable HTTP do SDK do Model Context Protocol.

## Estado
Serviço separado, iniciado com npm run mcp. Cada chamada exige access token de sessão Supabase do próprio usuário; o token é validado em /auth/v1/user e as consultas usam o mesmo token para preservar RLS. Nenhuma service-role key é usada pelo MCP.

Endpoint: POST /mcp
Health: GET /health

## Ferramentas
- nocturne_list_bots: lista bots da conta autenticada.
- nocturne_get_runtime: consulta estado; só considera online com READY do Discord e heartbeat recente.
- nocturne_request_bot_action: coloca start/stop/restart na fila. Não executa o bot.
- nocturne_update_bot_settings: altera nome e runtime node/python de um bot próprio.

## Configuração
Defina SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e opcionalmente MCP_PORT (padrão 8090).
Instale dependências com npm install e inicie com npm run mcp.

O cliente MCP precisa suportar Streamable HTTP e enviar o token Supabase do usuário no cabeçalho Authorization: Bearer. Não cole tokens em conversas, commits, URLs ou logs. Não use service-role key como credencial de cliente.

## Limitações e segurança
Este serviço ainda não tem OAuth MCP próprio nem emissão/rotação de tokens de integração. A conexão inicial depende de token Supabase de usuário e de um cliente que permita configurar o cabeçalho Authorization.
Não exponha o endpoint publicamente até configurar HTTPS, limites de requisição, proteção contra abuso e fluxo seguro de credenciais.
Ações start/stop/restart apenas entram na fila enquanto o executor isolado não estiver implementado. Não existe promessa de execução 24/7.
