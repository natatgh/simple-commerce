# Simple Commerce

Simple Commerce e um mini e-commerce full-stack com interface web responsiva, autenticacao JWT e persistencia em SQLite.

## Stack

- Frontend: HTML, CSS e JavaScript puro (sem framework)
- Backend: Node.js + Express
- Banco: SQLite
- Auth: JWT
- Testes: Node test runner + Supertest

## Funcionalidades

### Autenticacao

- Registro de conta (`buyer` ou `seller`)
- Login com emissao de token JWT
- Sessao persistida no navegador
- Redirecionamento por perfil (`/buyer` e `/seller`)

### Comprador

- Navegar catalogo de produtos
- Filtrar por vendedor
- Ver perfil e produtos de vendedor
- Adicionar/remover itens do carrinho
- Atualizar quantidade no carrinho
- Finalizar compra
- Ver historico de pedidos
- Cancelar pedidos pendentes

### Vendedor

- Configurar loja (nome e descricao)
- Cadastrar, editar e excluir produtos
- Ver pedidos recebidos
- Atualizar status de pedido (`Pendente`, `Enviado`, `Entregue`)

### UX/UI

- Layout responsivo para desktop e mobile
- Iconografia SVG nas telas e acoes
- Estados vazios com mensagens orientativas
- Feedback visual de carregamento em acoes principais
- Toasts de sucesso/erro

## Rotas web

- `/login`
- `/register`
- `/buyer` (acesso de comprador)
- `/seller` (acesso de vendedor)

## Endpoints principais (API)

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/products`
- `GET /api/sellers`
- `GET /api/sellers/:id`
- `GET /api/sellers/:id/products`
- `PUT /api/seller/store`
- `POST /api/seller/products`
- `PUT /api/seller/products/:id`
- `DELETE /api/seller/products/:id`
- `GET /api/seller/orders`
- `PATCH /api/seller/orders/:id/status`
- `GET /api/buyer/cart`
- `POST /api/buyer/cart`
- `PATCH /api/buyer/cart/:itemId`
- `DELETE /api/buyer/cart/:itemId`
- `POST /api/buyer/checkout`
- `GET /api/buyer/orders`
- `PATCH /api/buyer/orders/:id/cancel`

## Como rodar

```bash
npm install
copy .env.example .env
npm start
```

App: `http://localhost:3000`

## Seed de dados

```bash
npm run seed
```

O seed recria dados de exemplo (usuarios, produtos, carrinhos e pedidos).

Usuarios padrao (senha `123456`):

- `ana.seller@example.com`
- `carlos.seller@example.com`
- `mariana.seller@example.com`
- `bruno.buyer@example.com`
- `patricia.buyer@example.com`
- `juliana.buyer@example.com`

## Testes automatizados

```bash
npm test
```

Cobertura atual inclui:

- disponibilidade das paginas web principais
- registro, login e perfil autenticado
- checkout com reducao de estoque
- bloqueio de cancelamento apos envio
- reposicao de estoque ao cancelar pedido pendente

## Estrutura do projeto

- `server.js`: API e regras de negocio
- `db.js`: conexao e schema do SQLite
- `public/`: frontend (paginas, estilos e scripts)
- `scripts/seed.js`: carga de dados de exemplo
- `test/api.test.js`: testes de integracao da API
