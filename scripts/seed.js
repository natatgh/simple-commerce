const bcrypt = require("bcryptjs");
const { initDb, run, get, dbPath, closeDb } = require("../db");

const DEFAULT_PASSWORD = "123456";

async function resetData() {
  await run("DELETE FROM order_items");
  await run("DELETE FROM orders");
  await run("DELETE FROM cart_items");
  await run("DELETE FROM products");
  await run("DELETE FROM users");
  await run("DELETE FROM sqlite_sequence");
}

async function createUser({ name, email, role, storeName = "", storeDescription = "" }) {
  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
  const created = await run(
    `
    INSERT INTO users (name, email, password_hash, role, store_name, store_description)
    VALUES (?, ?, ?, ?, ?, ?)
    `,
    [name, email, passwordHash, role, storeName, storeDescription]
  );
  return created.id;
}

async function createProduct({ sellerId, name, description, price, stock }) {
  const created = await run(
    `
    INSERT INTO products (seller_id, name, description, price, stock)
    VALUES (?, ?, ?, ?, ?)
    `,
    [sellerId, name, description, price, stock]
  );
  return created.id;
}

async function createOrder({ buyerId, sellerId, status, items, productMap }) {
  let total = 0;
  for (const item of items) {
    const product = productMap.get(item.productId);
    total += product.price * item.quantity;
  }

  const order = await run(
    `
    INSERT INTO orders (buyer_id, seller_id, status, total)
    VALUES (?, ?, ?, ?)
    `,
    [buyerId, sellerId, status, Number(total.toFixed(2))]
  );

  for (const item of items) {
    const product = productMap.get(item.productId);
    await run(
      `
      INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price)
      VALUES (?, ?, ?, ?, ?)
      `,
      [order.id, item.productId, product.name, item.quantity, product.price]
    );

    if (status !== "Cancelado") {
      const nextStock = product.stock - item.quantity;
      if (nextStock < 0) {
        throw new Error(`Estoque insuficiente no seed para produto: ${product.name}`);
      }
      product.stock = nextStock;
      await run("UPDATE products SET stock = ? WHERE id = ?", [product.stock, item.productId]);
    }
  }

  return order.id;
}

async function seed() {
  await initDb();
  await resetData();

  const sellerIds = {
    seller1: await createUser({
      name: "Ana Silva",
      email: "ana.seller@example.com",
      role: "seller",
      storeName: "Atelie Ana",
      storeDescription: "Bolsas artesanais e acessorios premium",
    }),
    seller2: await createUser({
      name: "Carlos Souza",
      email: "carlos.seller@example.com",
      role: "seller",
      storeName: "Tech Carlos",
      storeDescription: "Eletronicos e gadgets para o dia a dia",
    }),
    seller3: await createUser({
      name: "Mariana Lima",
      email: "mariana.seller@example.com",
      role: "seller",
      storeName: "Casa da Mari",
      storeDescription: "Decoracao e utilidades para casa",
    }),
  };

  const buyerIds = {
    buyer1: await createUser({
      name: "Bruno Costa",
      email: "bruno.buyer@example.com",
      role: "buyer",
    }),
    buyer2: await createUser({
      name: "Patricia Nunes",
      email: "patricia.buyer@example.com",
      role: "buyer",
    }),
    buyer3: await createUser({
      name: "Juliana Melo",
      email: "juliana.buyer@example.com",
      role: "buyer",
    }),
  };

  const productMap = new Map();
  const products = [
    {
      key: "p1",
      sellerId: sellerIds.seller1,
      name: "Bolsa Aurora",
      description: "Bolsa de couro legitimo com acabamento artesanal",
      price: 239.9,
      stock: 18,
    },
    {
      key: "p2",
      sellerId: sellerIds.seller1,
      name: "Carteira Minimal",
      description: "Carteira compacta com protecao RFID",
      price: 89.9,
      stock: 30,
    },
    {
      key: "p3",
      sellerId: sellerIds.seller2,
      name: "Fone Wave Pro",
      description: "Fone bluetooth com cancelamento de ruido",
      price: 329.5,
      stock: 22,
    },
    {
      key: "p4",
      sellerId: sellerIds.seller2,
      name: "Teclado Mecanico TKL",
      description: "Switches lineares e iluminacao RGB",
      price: 279.0,
      stock: 16,
    },
    {
      key: "p5",
      sellerId: sellerIds.seller2,
      name: "Mouse Ergo X",
      description: "Mouse ergonomico para produtividade",
      price: 149.9,
      stock: 25,
    },
    {
      key: "p6",
      sellerId: sellerIds.seller3,
      name: "Luminaria Orb",
      description: "Luminaria de mesa com ajuste de intensidade",
      price: 119.9,
      stock: 20,
    },
    {
      key: "p7",
      sellerId: sellerIds.seller3,
      name: "Jogo de Organizadores",
      description: "Kit com 4 caixas organizadoras dobraveis",
      price: 79.9,
      stock: 35,
    },
  ];

  for (const p of products) {
    const productId = await createProduct(p);
    productMap.set(productId, { name: p.name, price: p.price, stock: p.stock });
    p.id = productId;
  }

  const byKey = Object.fromEntries(products.map((p) => [p.key, p.id]));

  await run(
    `
    INSERT INTO cart_items (buyer_id, product_id, quantity)
    VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)
    `,
    [
      buyerIds.buyer1,
      byKey.p2,
      1,
      buyerIds.buyer1,
      byKey.p6,
      2,
      buyerIds.buyer2,
      byKey.p3,
      1,
    ]
  );

  await createOrder({
    buyerId: buyerIds.buyer1,
    sellerId: sellerIds.seller2,
    status: "Entregue",
    items: [
      { productId: byKey.p3, quantity: 1 },
      { productId: byKey.p5, quantity: 1 },
    ],
    productMap,
  });

  await createOrder({
    buyerId: buyerIds.buyer2,
    sellerId: sellerIds.seller1,
    status: "Pendente",
    items: [{ productId: byKey.p1, quantity: 1 }],
    productMap,
  });

  await createOrder({
    buyerId: buyerIds.buyer3,
    sellerId: sellerIds.seller3,
    status: "Enviado",
    items: [
      { productId: byKey.p6, quantity: 2 },
      { productId: byKey.p7, quantity: 1 },
    ],
    productMap,
  });

  await createOrder({
    buyerId: buyerIds.buyer1,
    sellerId: sellerIds.seller1,
    status: "Cancelado",
    items: [{ productId: byKey.p2, quantity: 2 }],
    productMap,
  });

  const counts = {
    users: (await get("SELECT COUNT(*) AS c FROM users")).c,
    products: (await get("SELECT COUNT(*) AS c FROM products")).c,
    cartItems: (await get("SELECT COUNT(*) AS c FROM cart_items")).c,
    orders: (await get("SELECT COUNT(*) AS c FROM orders")).c,
    orderItems: (await get("SELECT COUNT(*) AS c FROM order_items")).c,
  };

  // eslint-disable-next-line no-console
  console.log("Seed concluido com sucesso.");
  // eslint-disable-next-line no-console
  console.log(`Banco: ${dbPath}`);
  // eslint-disable-next-line no-console
  console.table(counts);
  // eslint-disable-next-line no-console
  console.log("Senha padrao para todos os usuarios: 123456");
}

seed()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error("Erro ao executar seed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb().catch(() => {});
  });

