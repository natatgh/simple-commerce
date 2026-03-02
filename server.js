require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { run, get, all, initDb } = require("./db");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "dev_secret_change_me";
const ORDER_STATUSES = ["Pendente", "Enviado", "Entregue", "Cancelado"];
const publicDir = path.join(__dirname, "public");

app.use(cors());
app.use(express.json());
app.use(express.static(publicDir));

app.get("/login", (_req, res) => {
  res.sendFile(path.join(publicDir, "login.html"));
});

app.get("/register", (_req, res) => {
  res.sendFile(path.join(publicDir, "register.html"));
});

app.get("/buyer", (_req, res) => {
  res.sendFile(path.join(publicDir, "buyer.html"));
});

app.get("/seller", (_req, res) => {
  res.sendFile(path.join(publicDir, "seller.html"));
});

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    storeName: user.store_name || "",
    storeDescription: user.store_description || "",
    createdAt: user.created_at,
  };
}

function makeToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      email: user.email,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function authRequired(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  if (!token) {
    res.status(401).json({ error: "Token ausente." });
    return;
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: Number(payload.sub),
      role: payload.role,
      email: payload.email,
    };
    next();
  } catch (_err) {
    res.status(401).json({ error: "Token invalido ou expirado." });
  }
}

function roleRequired(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      res.status(403).json({ error: "Acesso negado para este perfil." });
      return;
    }
    next();
  };
}

function toPositiveInt(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function toNonNegativeNumber(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

async function attachOrderItems(orders) {
  const hydrated = await Promise.all(
    orders.map(async (order) => {
      const items = await all(
        `
          SELECT id, product_id AS productId, product_name AS productName, quantity, unit_price AS unitPrice
          FROM order_items
          WHERE order_id = ?
          ORDER BY id ASC
        `,
        [order.id]
      );
      return { ...order, items };
    })
  );
  return hydrated;
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password, role } = req.body || {};

    if (!name || !email || !password || !role) {
      res.status(400).json({ error: "Campos obrigatorios: name, email, password, role." });
      return;
    }

    if (!["buyer", "seller"].includes(role)) {
      res.status(400).json({ error: "Role deve ser buyer ou seller." });
      return;
    }

    if (String(password).length < 6) {
      res.status(400).json({ error: "Senha deve ter pelo menos 6 caracteres." });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const exists = await get("SELECT id FROM users WHERE email = ?", [normalizedEmail]);
    if (exists) {
      res.status(409).json({ error: "Email ja cadastrado." });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const insert = await run(
      `
      INSERT INTO users (name, email, password_hash, role)
      VALUES (?, ?, ?, ?)
    `,
      [String(name).trim(), normalizedEmail, passwordHash, role]
    );

    const user = await get("SELECT * FROM users WHERE id = ?", [insert.id]);
    const token = makeToken(user);

    res.status(201).json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    res.status(500).json({ error: "Falha ao registrar usuario.", details: err.message });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: "Campos obrigatorios: email e password." });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await get("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
    if (!user) {
      res.status(401).json({ error: "Credenciais invalidas." });
      return;
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      res.status(401).json({ error: "Credenciais invalidas." });
      return;
    }

    const token = makeToken(user);
    res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    res.status(500).json({ error: "Falha no login.", details: err.message });
  }
});

app.get("/api/auth/me", authRequired, async (req, res) => {
  try {
    const user = await get("SELECT * FROM users WHERE id = ?", [req.user.id]);
    if (!user) {
      res.status(404).json({ error: "Usuario nao encontrado." });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ error: "Falha ao carregar perfil.", details: err.message });
  }
});

app.get("/api/products", async (req, res) => {
  try {
    const { sellerId } = req.query;
    const sellerFilter = sellerId ? toPositiveInt(sellerId) : null;
    if (sellerId && !sellerFilter) {
      res.status(400).json({ error: "sellerId invalido." });
      return;
    }

    const sql = sellerFilter
      ? `
      SELECT p.id, p.seller_id AS sellerId, p.name, p.description, p.price, p.stock, p.created_at AS createdAt,
             u.name AS sellerOwnerName, u.store_name AS sellerName, u.store_description AS sellerDescription
      FROM products p
      JOIN users u ON u.id = p.seller_id
      WHERE p.seller_id = ?
      ORDER BY p.created_at DESC
    `
      : `
      SELECT p.id, p.seller_id AS sellerId, p.name, p.description, p.price, p.stock, p.created_at AS createdAt,
             u.name AS sellerOwnerName, u.store_name AS sellerName, u.store_description AS sellerDescription
      FROM products p
      JOIN users u ON u.id = p.seller_id
      ORDER BY p.created_at DESC
    `;

    const params = sellerFilter ? [sellerFilter] : [];
    const products = await all(sql, params);
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: "Falha ao listar produtos.", details: err.message });
  }
});

app.get("/api/sellers", async (_req, res) => {
  try {
    const sellers = await all(
      `
      SELECT id, name, email, store_name AS storeName, store_description AS storeDescription, created_at AS createdAt
      FROM users
      WHERE role = 'seller'
      ORDER BY created_at DESC
    `
    );
    res.json({ sellers });
  } catch (err) {
    res.status(500).json({ error: "Falha ao listar vendedores.", details: err.message });
  }
});

app.get("/api/sellers/:id", async (req, res) => {
  try {
    const sellerId = toPositiveInt(req.params.id);
    if (!sellerId) {
      res.status(400).json({ error: "ID de vendedor invalido." });
      return;
    }

    const seller = await get(
      `
      SELECT id, name, email, store_name AS storeName, store_description AS storeDescription, created_at AS createdAt
      FROM users
      WHERE id = ? AND role = 'seller'
      `,
      [sellerId]
    );
    if (!seller) {
      res.status(404).json({ error: "Vendedor nao encontrado." });
      return;
    }
    res.json({ seller });
  } catch (err) {
    res.status(500).json({ error: "Falha ao carregar vendedor.", details: err.message });
  }
});

app.get("/api/sellers/:id/products", async (req, res) => {
  try {
    const sellerId = toPositiveInt(req.params.id);
    if (!sellerId) {
      res.status(400).json({ error: "ID de vendedor invalido." });
      return;
    }
    const products = await all(
      `
      SELECT id, seller_id AS sellerId, name, description, price, stock, created_at AS createdAt
      FROM products
      WHERE seller_id = ?
      ORDER BY created_at DESC
    `,
      [sellerId]
    );
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: "Falha ao listar produtos do vendedor.", details: err.message });
  }
});

app.put("/api/seller/store", authRequired, roleRequired("seller"), async (req, res) => {
  try {
    const storeName = String(req.body?.storeName || "").trim();
    const storeDescription = String(req.body?.storeDescription || "").trim();

    if (!storeName) {
      res.status(400).json({ error: "storeName e obrigatorio." });
      return;
    }

    await run(
      `
      UPDATE users
      SET store_name = ?, store_description = ?
      WHERE id = ?
      `,
      [storeName, storeDescription, req.user.id]
    );

    const user = await get("SELECT * FROM users WHERE id = ?", [req.user.id]);
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ error: "Falha ao atualizar loja.", details: err.message });
  }
});

app.post("/api/seller/products", authRequired, roleRequired("seller"), async (req, res) => {
  try {
    const { name, description = "", price, stock = 0 } = req.body || {};
    const priceNum = toNonNegativeNumber(price);
    const stockNum = Number(stock);

    if (!name || priceNum === null || !Number.isInteger(stockNum) || stockNum < 0) {
      res.status(400).json({ error: "Dados invalidos para produto." });
      return;
    }

    const insert = await run(
      `
      INSERT INTO products (seller_id, name, description, price, stock)
      VALUES (?, ?, ?, ?, ?)
      `,
      [req.user.id, String(name).trim(), String(description).trim(), priceNum, stockNum]
    );

    const product = await get(
      `
      SELECT id, seller_id AS sellerId, name, description, price, stock, created_at AS createdAt
      FROM products
      WHERE id = ?
      `,
      [insert.id]
    );
    res.status(201).json({ product });
  } catch (err) {
    res.status(500).json({ error: "Falha ao criar produto.", details: err.message });
  }
});

app.put("/api/seller/products/:id", authRequired, roleRequired("seller"), async (req, res) => {
  try {
    const productId = toPositiveInt(req.params.id);
    if (!productId) {
      res.status(400).json({ error: "ID de produto invalido." });
      return;
    }

    const exists = await get("SELECT id FROM products WHERE id = ? AND seller_id = ?", [
      productId,
      req.user.id,
    ]);
    if (!exists) {
      res.status(404).json({ error: "Produto nao encontrado para este vendedor." });
      return;
    }

    const { name, description = "", price, stock } = req.body || {};
    const priceNum = toNonNegativeNumber(price);
    const stockNum = Number(stock);
    if (!name || priceNum === null || !Number.isInteger(stockNum) || stockNum < 0) {
      res.status(400).json({ error: "Dados invalidos para atualizacao." });
      return;
    }

    await run(
      `
      UPDATE products
      SET name = ?, description = ?, price = ?, stock = ?
      WHERE id = ? AND seller_id = ?
      `,
      [String(name).trim(), String(description).trim(), priceNum, stockNum, productId, req.user.id]
    );

    const product = await get(
      `
      SELECT id, seller_id AS sellerId, name, description, price, stock, created_at AS createdAt
      FROM products
      WHERE id = ?
      `,
      [productId]
    );
    res.json({ product });
  } catch (err) {
    res.status(500).json({ error: "Falha ao editar produto.", details: err.message });
  }
});

app.delete("/api/seller/products/:id", authRequired, roleRequired("seller"), async (req, res) => {
  try {
    const productId = toPositiveInt(req.params.id);
    if (!productId) {
      res.status(400).json({ error: "ID de produto invalido." });
      return;
    }

    const removed = await run("DELETE FROM products WHERE id = ? AND seller_id = ?", [
      productId,
      req.user.id,
    ]);
    if (!removed.changes) {
      res.status(404).json({ error: "Produto nao encontrado para este vendedor." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Falha ao remover produto.", details: err.message });
  }
});

app.get("/api/seller/orders", authRequired, roleRequired("seller"), async (req, res) => {
  try {
    const orders = await all(
      `
      SELECT o.id, o.buyer_id AS buyerId, o.seller_id AS sellerId, o.status, o.total, o.created_at AS createdAt,
             u.name AS buyerName, u.email AS buyerEmail
      FROM orders o
      JOIN users u ON u.id = o.buyer_id
      WHERE o.seller_id = ?
      ORDER BY o.created_at DESC
      `,
      [req.user.id]
    );

    res.json({ orders: await attachOrderItems(orders) });
  } catch (err) {
    res.status(500).json({ error: "Falha ao listar pedidos recebidos.", details: err.message });
  }
});

app.patch("/api/seller/orders/:id/status", authRequired, roleRequired("seller"), async (req, res) => {
  try {
    const orderId = toPositiveInt(req.params.id);
    if (!orderId) {
      res.status(400).json({ error: "ID de pedido invalido." });
      return;
    }

    const status = String(req.body?.status || "").trim();
    if (!ORDER_STATUSES.includes(status)) {
      res.status(400).json({ error: "Status invalido." });
      return;
    }
    if (status === "Cancelado") {
      res.status(400).json({ error: "Vendedor nao pode cancelar pedido por este endpoint." });
      return;
    }

    const order = await get("SELECT * FROM orders WHERE id = ? AND seller_id = ?", [orderId, req.user.id]);
    if (!order) {
      res.status(404).json({ error: "Pedido nao encontrado para este vendedor." });
      return;
    }
    if (order.status === "Cancelado") {
      res.status(400).json({ error: "Pedido cancelado nao pode ser atualizado." });
      return;
    }

    await run("UPDATE orders SET status = ? WHERE id = ? AND seller_id = ?", [
      status,
      orderId,
      req.user.id,
    ]);
    const updated = await get(
      `
      SELECT id, buyer_id AS buyerId, seller_id AS sellerId, status, total, created_at AS createdAt
      FROM orders
      WHERE id = ?
      `,
      [orderId]
    );
    res.json({ order: updated });
  } catch (err) {
    res.status(500).json({ error: "Falha ao atualizar status do pedido.", details: err.message });
  }
});

app.get("/api/buyer/cart", authRequired, roleRequired("buyer"), async (req, res) => {
  try {
    const items = await all(
      `
      SELECT c.id, c.product_id AS productId, c.quantity,
             p.name AS productName, p.price, p.stock, p.seller_id AS sellerId,
             u.store_name AS sellerName
      FROM cart_items c
      JOIN products p ON p.id = c.product_id
      JOIN users u ON u.id = p.seller_id
      WHERE c.buyer_id = ?
      ORDER BY c.created_at DESC
      `,
      [req.user.id]
    );

    const mapped = items.map((item) => ({
      ...item,
      subtotal: Number(item.price) * Number(item.quantity),
    }));

    res.json({ items: mapped });
  } catch (err) {
    res.status(500).json({ error: "Falha ao listar carrinho.", details: err.message });
  }
});

app.post("/api/buyer/cart", authRequired, roleRequired("buyer"), async (req, res) => {
  try {
    const productId = toPositiveInt(req.body?.productId);
    const quantity = toPositiveInt(req.body?.quantity || 1);
    if (!productId || !quantity) {
      res.status(400).json({ error: "productId e quantity validos sao obrigatorios." });
      return;
    }

    const product = await get("SELECT id, stock FROM products WHERE id = ?", [productId]);
    if (!product) {
      res.status(404).json({ error: "Produto nao encontrado." });
      return;
    }

    const existing = await get(
      "SELECT id, quantity FROM cart_items WHERE buyer_id = ? AND product_id = ?",
      [req.user.id, productId]
    );
    const nextQty = existing ? existing.quantity + quantity : quantity;
    if (nextQty > product.stock) {
      res.status(400).json({ error: "Quantidade solicitada maior que o estoque disponivel." });
      return;
    }

    if (existing) {
      await run("UPDATE cart_items SET quantity = ? WHERE id = ?", [nextQty, existing.id]);
    } else {
      await run(
        `
        INSERT INTO cart_items (buyer_id, product_id, quantity)
        VALUES (?, ?, ?)
        `,
        [req.user.id, productId, quantity]
      );
    }

    const items = await all(
      `
      SELECT c.id, c.product_id AS productId, c.quantity,
             p.name AS productName, p.price, p.stock, p.seller_id AS sellerId,
             u.store_name AS sellerName
      FROM cart_items c
      JOIN products p ON p.id = c.product_id
      JOIN users u ON u.id = p.seller_id
      WHERE c.buyer_id = ?
      ORDER BY c.created_at DESC
      `,
      [req.user.id]
    );
    const mapped = items.map((item) => ({
      ...item,
      subtotal: Number(item.price) * Number(item.quantity),
    }));
    res.status(201).json({ items: mapped });
  } catch (err) {
    res.status(500).json({ error: "Falha ao adicionar ao carrinho.", details: err.message });
  }
});

app.patch("/api/buyer/cart/:itemId", authRequired, roleRequired("buyer"), async (req, res) => {
  try {
    const itemId = toPositiveInt(req.params.itemId);
    const quantity = toPositiveInt(req.body?.quantity);
    if (!itemId || !quantity) {
      res.status(400).json({ error: "itemId e quantity validos sao obrigatorios." });
      return;
    }

    const item = await get(
      `
      SELECT c.id, c.product_id AS productId, p.stock
      FROM cart_items c
      JOIN products p ON p.id = c.product_id
      WHERE c.id = ? AND c.buyer_id = ?
      `,
      [itemId, req.user.id]
    );
    if (!item) {
      res.status(404).json({ error: "Item de carrinho nao encontrado." });
      return;
    }
    if (quantity > item.stock) {
      res.status(400).json({ error: "Quantidade solicitada maior que o estoque disponivel." });
      return;
    }

    await run("UPDATE cart_items SET quantity = ? WHERE id = ? AND buyer_id = ?", [
      quantity,
      itemId,
      req.user.id,
    ]);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Falha ao atualizar carrinho.", details: err.message });
  }
});

app.delete("/api/buyer/cart/:itemId", authRequired, roleRequired("buyer"), async (req, res) => {
  try {
    const itemId = toPositiveInt(req.params.itemId);
    if (!itemId) {
      res.status(400).json({ error: "ID de item invalido." });
      return;
    }

    const removed = await run("DELETE FROM cart_items WHERE id = ? AND buyer_id = ?", [
      itemId,
      req.user.id,
    ]);
    if (!removed.changes) {
      res.status(404).json({ error: "Item de carrinho nao encontrado." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Falha ao remover item do carrinho.", details: err.message });
  }
});

app.post("/api/buyer/checkout", authRequired, roleRequired("buyer"), async (req, res) => {
  try {
    const cartItems = await all(
      `
      SELECT c.id, c.product_id AS productId, c.quantity,
             p.name AS productName, p.price, p.stock, p.seller_id AS sellerId
      FROM cart_items c
      JOIN products p ON p.id = c.product_id
      WHERE c.buyer_id = ?
      ORDER BY c.id ASC
      `,
      [req.user.id]
    );
    if (!cartItems.length) {
      res.status(400).json({ error: "Carrinho vazio." });
      return;
    }

    await run("BEGIN TRANSACTION");
    try {
      const ordersBySeller = new Map();

      for (const item of cartItems) {
        const product = await get("SELECT id, price, stock, seller_id AS sellerId, name FROM products WHERE id = ?", [
          item.productId,
        ]);
        if (!product) {
          throw new Error(`Produto ${item.productId} nao encontrado no checkout.`);
        }
        if (Number(product.stock) < Number(item.quantity)) {
          throw new Error(`Estoque insuficiente para produto "${product.name}".`);
        }

        if (!ordersBySeller.has(product.sellerId)) {
          ordersBySeller.set(product.sellerId, { total: 0, items: [] });
        }
        const sellerOrder = ordersBySeller.get(product.sellerId);
        const subtotal = Number(product.price) * Number(item.quantity);
        sellerOrder.total += subtotal;
        sellerOrder.items.push({
          productId: item.productId,
          productName: product.name,
          quantity: item.quantity,
          unitPrice: Number(product.price),
        });
      }

      const createdOrderIds = [];

      for (const [sellerId, orderDraft] of ordersBySeller.entries()) {
        const orderInsert = await run(
          `
          INSERT INTO orders (buyer_id, seller_id, status, total)
          VALUES (?, ?, 'Pendente', ?)
          `,
          [req.user.id, sellerId, Number(orderDraft.total.toFixed(2))]
        );
        createdOrderIds.push(orderInsert.id);

        for (const item of orderDraft.items) {
          await run(
            `
            INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price)
            VALUES (?, ?, ?, ?, ?)
            `,
            [orderInsert.id, item.productId, item.productName, item.quantity, item.unitPrice]
          );

          await run("UPDATE products SET stock = stock - ? WHERE id = ?", [item.quantity, item.productId]);
        }
      }

      await run("DELETE FROM cart_items WHERE buyer_id = ?", [req.user.id]);
      await run("COMMIT");

      res.status(201).json({ orderIds: createdOrderIds });
    } catch (txErr) {
      await run("ROLLBACK");
      res.status(400).json({ error: txErr.message || "Falha no checkout." });
    }
  } catch (err) {
    res.status(500).json({ error: "Falha no checkout.", details: err.message });
  }
});

app.get("/api/buyer/orders", authRequired, roleRequired("buyer"), async (req, res) => {
  try {
    const orders = await all(
      `
      SELECT o.id, o.buyer_id AS buyerId, o.seller_id AS sellerId, o.status, o.total, o.created_at AS createdAt,
             u.store_name AS sellerName, u.name AS sellerOwnerName
      FROM orders o
      JOIN users u ON u.id = o.seller_id
      WHERE o.buyer_id = ?
      ORDER BY o.created_at DESC
      `,
      [req.user.id]
    );
    res.json({ orders: await attachOrderItems(orders) });
  } catch (err) {
    res.status(500).json({ error: "Falha ao listar pedidos do comprador.", details: err.message });
  }
});

app.patch("/api/buyer/orders/:id/cancel", authRequired, roleRequired("buyer"), async (req, res) => {
  try {
    const orderId = toPositiveInt(req.params.id);
    if (!orderId) {
      res.status(400).json({ error: "ID de pedido invalido." });
      return;
    }

    const order = await get("SELECT * FROM orders WHERE id = ? AND buyer_id = ?", [orderId, req.user.id]);
    if (!order) {
      res.status(404).json({ error: "Pedido nao encontrado para este comprador." });
      return;
    }
    if (order.status !== "Pendente") {
      res
        .status(400)
        .json({ error: "Somente pedidos pendentes podem ser cancelados pelo comprador." });
      return;
    }

    await run("BEGIN TRANSACTION");
    try {
      await run("UPDATE orders SET status = 'Cancelado' WHERE id = ? AND buyer_id = ?", [orderId, req.user.id]);

      const items = await all("SELECT product_id AS productId, quantity FROM order_items WHERE order_id = ?", [
        orderId,
      ]);
      for (const item of items) {
        if (item.productId) {
          await run("UPDATE products SET stock = stock + ? WHERE id = ?", [item.quantity, item.productId]);
        }
      }

      await run("COMMIT");
      res.json({ ok: true });
    } catch (txErr) {
      await run("ROLLBACK");
      res.status(400).json({ error: txErr.message || "Falha ao cancelar pedido." });
    }
  } catch (err) {
    res.status(500).json({ error: "Falha ao cancelar pedido.", details: err.message });
  }
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Endpoint nao encontrado." });
});

async function start() {
  await initDb();
  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`Servidor rodando em http://localhost:${PORT}`);
      resolve(server);
    });
    server.on("error", reject);
  });
}

if (require.main === module) {
  start().catch((err) => {
    // eslint-disable-next-line no-console
    console.error("Erro ao iniciar aplicacao:", err);
    process.exit(1);
  });
}

module.exports = {
  app,
  start,
};
