# MarmitaFlow

Cardápio digital que conecta pedido, disponibilidade dos pratos e cozinha.
Projeto acadêmico integrador de Vinícius Spejo, Rafael Miquelin, Matheus Nery e João Vitor dos Santos.

## Persistência e pagamentos

Restaurantes, credenciais, cardápios e pedidos são persistidos no Cloudflare D1. Um Worker atende a API no mesmo endereço do site. Cada proprietário acessa apenas a gestão e os pedidos do próprio restaurante; clientes acompanham os pedidos associados ao seu navegador por um cookie protegido. As telas consultam atualizações a cada 8 segundos quando a aba está visível.

Pix e cartão continuam **simulados**: não há cobrança, confirmação bancária ou integração com operadora. O servidor calcula os preços, adicionais, cupom e entrega e revalida o cardápio antes de gravar o pedido. A expedição exige a conferência de todos os itens.

A sacola permanece no `localStorage`. Dados da antiga demonstração local não são enviados automaticamente para o D1: o banco começa com o catálogo inicial e recebe os novos cadastros pela API. Senhas de contas novas são gravadas com hash PBKDF2 e salt; sessões usam cookies HttpOnly, SameSite e Secure em HTTPS. Os cookies de sessão duram 7 dias; o de acompanhamento do cliente, 30 dias. O pagamento usa uma identificação de tentativa para evitar pedidos duplicados em reenvios.

## Executar localmente

Use a versão de Node indicada em `.node-version`.

```powershell
npm.cmd ci
npm.cmd run db:migrate:local
npm.cmd run dev -- --host 0.0.0.0
```

Abra `http://localhost:5173/`. O emulador usa um D1 **local**, separado do banco publicado. Para testar em outro dispositivo na mesma rede, use o endereço de rede mostrado pelo Vite e mantenha o servidor ativo. Caso o Windows solicite acesso à rede, permita para a rede privada usada no teste.

## Contas de demonstração

| Restaurante | E-mail | Senha |
| --- | --- | --- |
| Marmita Flow | admin@marmitaflow.com | 123456 |
| Cantina da Nona | nona@cantina.com | 123456 |

Essas duas contas são públicas e demonstrativas. Por isso, o servidor só permite abrir ou fechar a loja, marcar pratos como esgotados e operar a cozinha, inclusive cancelar pedidos em andamento. Alterar cadastro, cardápio ou cupons retorna um aviso (coluna `is_demo`, migration `0004`). Para editar à vontade, cadastre um restaurante com credenciais próprias. A cozinha exige login do proprietário correspondente.

## Roteiro de apresentação

1. Abra o cardápio do Marmita Flow em uma janela e a cozinha em outra, usando a conta de demonstração do restaurante.
2. Monte uma marmita, escolha entrega ou retirada e confira os valores na sacola. O cupom `MARMITA10` (10%) está cadastrado nas duas contas de demonstração. Na retirada, não há taxa de entrega nem solicitação de endereço.
3. Preencha nome e telefone com DDD; para entrega, informe também o endereço. Use dados fictícios na apresentação. Simule o pagamento Pix ou cartão.
4. Na cozinha, avance o pedido de recebido para em preparo e pronto. Confira todos os itens antes de marcar como entregue. Se precisar, use **Cancelar pedido** em um pedido em andamento: o cliente vê o aviso no acompanhamento.
5. Volte à janela do cliente e mostre o acompanhamento. As atualizações podem levar até 8 segundos.
6. No painel do proprietário, marque um prato como esgotado e mostre a mudança no cardápio do cliente.

Os pedidos da demonstração ficam salvos. Para ensaiar sem alterar o ambiente publicado, execute o projeto com o D1 local.

## Rotas

| Endereço | Função |
| --- | --- |
| `#/plataforma` | Apresentação e restaurantes |
| `#/cardapio/:slug` | Cardápio público, montagem, sacola e acompanhamento |
| `#/criar-restaurante` | Cadastro persistido no D1 |
| `#/admin-login` | Login do proprietário |
| `#/admin` | Marca, cardápio, disponibilidade e QR Code |
| `#/cozinha/:slug` | Comandas, status e checklist |
| `#/sobre` | Projeto e equipe |

A API usa `/api/state`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/password`, `/api/restaurants`, `/api/products`, `/api/coupons` e `/api/orders`. O cardápio público vem de `GET /api/restaurants/:slug/menu` e traz só aquele restaurante. O `/api/state` entrega ao dono os pedidos ativos, os 30 mais recentes e os totais por etapa. O desempenho é calculado no servidor em `GET /api/restaurants/:id/performance?days=7|30|90`. Dados de clientes e credenciais não são incluídos no cardápio público. Alterações exigem sessão e autorização do restaurante no servidor. Solicitações de origens diferentes são recusadas. Há limites por IP para login (30 em 15 min), troca de senha (10 em 15 min), cadastro (10 por hora) e pedidos (40 em 15 min; reenvios do mesmo pedido não contam) e consulta de cupons (30 em 15 min). Cada cardápio aceita até 200 itens e 50 cupons. Os valores ficam em `server/limits.js`. Um Cron Trigger (`wrangler.toml`, a cada 6 h) remove sessões e tentativas de login expiradas; localmente, ele pode ser disparado pelo Local Explorer em `/cdn-cgi/local/explorer`.

No **Catálogo**, o dono pode digitar uma categoria ou reutilizar uma categoria dos seus itens. Além do item direto e da marmita com montagem padrão, o item personalizável permite criar grupos com limites de escolha e acréscimos. O servidor valida a seleção e recalcula o preço. A comanda registra as opções escolhidas no momento do pedido, mesmo que o catálogo mude depois.

Na aba **Minha Marca & Configurações**, o dono cria, pausa e exclui cupons de desconto (de 1% a 90% sobre o subtotal). Cada cupom vale só no restaurante que o criou. O servidor confere o cupom ao gravar o pedido, e o pedido guarda o código e o desconto aplicado. Na mesma aba, o dono troca a senha informando a atual; a sessão em uso continua e as outras sessões da conta são encerradas. Nas contas de demonstração a troca é bloqueada.

A aba **Desempenho** reúne pedidos recebidos, total simulado, ticket médio, evolução e itens mais pedidos nos últimos 7, 30 ou 90 dias, pelo horário de Brasília. O total considera as taxas e os descontos incluídos nos pedidos simulados. Pedidos cancelados ficam fora das métricas, do painel e do desempenho.

## Verificação

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run check:api
```

`lint` roda o ESLint (também no CI). `format` aplica o Prettier e `format:check` só verifica. `npm test` inclui testes da API com SQLite, isolamento entre contas, login/logout, preços calculados no servidor, estoque, idempotência e checklist. `check:api` testa o Worker em execução em `http://127.0.0.1:5173`, criando um pedido de demonstração e concluindo-o; use apenas em ambiente de teste. A URL pode ser alterada com `MARMITAFLOW_URL`.

O build gera `dist/client` para o navegador e `dist/marmitaflow` para o Worker. O Wrangler usa a configuração gerada pelo plugin do Vite para publicar ambos.

## Publicar na Cloudflare

O banco `marmitaflow-db` está associado ao binding `DB` em `wrangler.toml`. O ID de banco não é uma credencial. Login e tokens da Cloudflare ficam na configuração local da ferramenta, fora do código.

```powershell
npx.cmd wrangler login
npm.cmd run db:migrate:remote
npm.cmd run deploy
```

As migrations em `migrations/` criam as tabelas e o catálogo inicial uma única vez. Não edite uma migration já aplicada: crie a próxima para mudanças no banco. `scripts/generate-seed.mjs` foi usado para gerar os dados iniciais; não é necessário executá-lo no uso normal.

O fluxo GitHub Actions valida testes e build. Para publicação automática, configure os secrets `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` no repositório ou no ambiente `production`. O token precisa das permissões de publicação de Workers e edição de D1 para a conta do projeto. Sem os secrets, a publicação é pulada com um aviso; a validação continua.

GitHub Pages sozinho não executa a API e não pode hospedar esta versão completa. Publique o Worker com seus assets pela Cloudflare.

## Estrutura

- `server/`: API, validação, preços, autenticação e acesso ao D1.
- `migrations/`: estrutura SQL e catálogo de demonstração.
- `src/data/catalog.js`: catálogo inicial e opções de montagem compartilhadas.
- `src/store.js` e `src/api.js`: estado da interface e comunicação com o servidor.
- `src/views/`: telas do cliente, proprietário e cozinha.
- `tests/`: regras do carrinho e testes da API.
- `public/assets/`: imagens do projeto.


Desenvolvido para fins acadêmicos. Todos os direitos reservados à equipe.
