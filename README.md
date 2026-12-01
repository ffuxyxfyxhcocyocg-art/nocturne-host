# NOCTURNE HOST

Painel web de gerenciamento de bots Discord com API de controle separada do executor.

## Estado do projeto
Esta é a primeira base funcional do painel e da API. O executor de bots ainda não está habilitado: não execute arquivos ZIP enviados por usuários diretamente no processo da API. A próxima etapa é adicionar um executor isolado, com limites de CPU, memória e armazenamento e validação de arquivos.

## Requisitos
- Node.js 20+
- npm

## Desenvolvimento
```bash
npm install
npm run dev
```
Abra http://localhost:3000.

## API
- `GET /api/health`: estado do painel.
- `GET /api/bots`: requer `Authorization: Bearer ADMIN_API_KEY`.
- `POST /api/bots/:id/start|stop|restart`: requer chave e retorna 503 até o executor ser conectado.

## Railway
Implante o serviço web a partir deste repositório. Configure `ADMIN_API_KEY` como variável secreta no Railway. A API não executa ZIPs enviados e o deploy do painel não significa que os bots já estejam hospedados. Plano gratuito não garante disponibilidade contínua.
