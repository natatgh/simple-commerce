const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const request = require("supertest");

process.env.DB_PATH = path.join(__dirname, "test.sqlite");
process.env.JWT_SECRET = "jwt_test_secret";

const { app } = require("../server");
const { initDb, run, closeDb } = require("../db");

const api = request(app);

async function clearDb() {
  await run("DELETE FROM order_items");
  await run("DELETE FROM orders");
  await run("DELETE FROM cart_items");
  await run("DELETE FROM products");
  await run("DELETE FROM users");
  await run("DELETE FROM sqlite_sequence");
}

async function registerUser({ name, email, password, role }) {
  const res = await api.post("/api/auth/register").send({ name, email, password, role });
  assert.equal(res.status, 201);
  return res.body;
}

test.before(async () => {
  await initDb();
  await clearDb();
});

test.beforeEach(async () => {
  await clearDb();
});

test.after(async () => {
  await closeDb();
  if (fs.existsSync(process.env.DB_PATH)) {
    fs.unlinkSync(process.env.DB_PATH);
  }
});

test("deve servir as paginas web principais", async () => {
  const pages = ["/", "/login", "/register", "/buyer", "/seller"];
  for (const page of pages) {
    const res = await api.get(page);
    assert.equal(res.status, 200);
    assert.match(res.headers["content-type"] || "", /text\/html/);
  }
});

test("deve registrar, logar e retornar perfil autenticado", async () => {
  const created = await registerUser({
    name: "Vendedor Teste",
    email: "seller@test.com",
    password: "123456",
    role: "seller",
  });

  assert.ok(created.token);
  assert.equal(created.user.role, "seller");
  assert.equal(created.user.email, "seller@test.com");

  const login = await api.post("/api/auth/login").send({
    email: "seller@test.com",
    password: "123456",
  });
  assert.equal(login.status, 200);
  assert.ok(login.body.token);

  const me = await api
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${login.body.token}`);
  assert.equal(me.status, 200);
  assert.equal(me.body.user.name, "Vendedor Teste");
});

test("deve permitir checkout e reduzir estoque", async () => {
  const seller = await registerUser({
    name: "Seller One",
    email: "seller.one@test.com",
    password: "123456",
    role: "seller",
  });

  const store = await api
    .put("/api/seller/store")
    .set("Authorization", `Bearer ${seller.token}`)
    .send({ storeName: "Loja One", storeDescription: "Descricao" });
  assert.equal(store.status, 200);

  const product = await api
    .post("/api/seller/products")
    .set("Authorization", `Bearer ${seller.token}`)
    .send({ name: "Produto A", description: "A", price: 50, stock: 4 });
  assert.equal(product.status, 201);

  const buyer = await registerUser({
    name: "Buyer One",
    email: "buyer.one@test.com",
    password: "123456",
    role: "buyer",
  });

  const add = await api
    .post("/api/buyer/cart")
    .set("Authorization", `Bearer ${buyer.token}`)
    .send({ productId: product.body.product.id, quantity: 2 });
  assert.equal(add.status, 201);

  const checkout = await api
    .post("/api/buyer/checkout")
    .set("Authorization", `Bearer ${buyer.token}`);
  assert.equal(checkout.status, 201);
  assert.equal(checkout.body.orderIds.length, 1);

  const orders = await api
    .get("/api/buyer/orders")
    .set("Authorization", `Bearer ${buyer.token}`);
  assert.equal(orders.status, 200);
  assert.equal(orders.body.orders.length, 1);
  assert.equal(orders.body.orders[0].status, "Pendente");

  const products = await api.get(`/api/products?sellerId=${seller.user.id}`);
  assert.equal(products.status, 200);
  assert.equal(products.body.products[0].stock, 2);
});

test("deve bloquear cancelamento apos envio e restaurar estoque ao cancelar pendente", async () => {
  const seller = await registerUser({
    name: "Seller Two",
    email: "seller.two@test.com",
    password: "123456",
    role: "seller",
  });

  const product = await api
    .post("/api/seller/products")
    .set("Authorization", `Bearer ${seller.token}`)
    .send({ name: "Produto B", description: "B", price: 100, stock: 5 });
  assert.equal(product.status, 201);
  const productId = product.body.product.id;

  const buyer = await registerUser({
    name: "Buyer Two",
    email: "buyer.two@test.com",
    password: "123456",
    role: "buyer",
  });

  const authBuyer = { Authorization: `Bearer ${buyer.token}` };
  const authSeller = { Authorization: `Bearer ${seller.token}` };

  await api.post("/api/buyer/cart").set(authBuyer).send({ productId, quantity: 1 });
  const checkout1 = await api.post("/api/buyer/checkout").set(authBuyer);
  assert.equal(checkout1.status, 201);
  const orderId1 = checkout1.body.orderIds[0];

  const shipped = await api
    .patch(`/api/seller/orders/${orderId1}/status`)
    .set(authSeller)
    .send({ status: "Enviado" });
  assert.equal(shipped.status, 200);

  const cancelShipped = await api
    .patch(`/api/buyer/orders/${orderId1}/cancel`)
    .set(authBuyer);
  assert.equal(cancelShipped.status, 400);

  await api.post("/api/buyer/cart").set(authBuyer).send({ productId, quantity: 1 });
  const checkout2 = await api.post("/api/buyer/checkout").set(authBuyer);
  const orderId2 = checkout2.body.orderIds[0];

  const cancelPending = await api
    .patch(`/api/buyer/orders/${orderId2}/cancel`)
    .set(authBuyer);
  assert.equal(cancelPending.status, 200);

  const products = await api.get(`/api/products?sellerId=${seller.user.id}`);
  assert.equal(products.status, 200);
  assert.equal(products.body.products[0].stock, 4);
});
