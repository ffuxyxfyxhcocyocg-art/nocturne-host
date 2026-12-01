# NOCTURNE HOST

Painel de controle web para uma futura plataforma de hospedagem de bots Discord.

## Estado verificado
- Interface web: implementada.
- API de saúde: implementada.
- Rotas de controle protegidas por chave: presentes, mas retornam indisponibilidade até a conexão do executor.
- Executor de bots: **não implementado/conectado**.
- Upload de ZIP, logs reais, banco de dados e métricas de recursos: ainda não habilitados.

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