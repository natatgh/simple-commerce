import {
  api,
  bindLogout,
  emptyState,
  escapeHtml,
  icon,
  money,
  requireAuth,
  setSessionLabel,
  showToast,
} from "./common.js";

const session = requireAuth("buyer");
if (!session) {
  throw new Error("Sessao invalida");
}

setSessionLabel(session.user);
bindLogout();

const state = {
  products: [],
  sellers: [],
  cart: [],
  orders: [],
};

const els = {
  sellerFilter: document.getElementById("sellerFilter"),
  productsGrid: document.getElementById("productsGrid"),
  sellersList: document.getElementById("sellersList"),
  sellerDetail: document.getElementById("sellerDetail"),
  cartList: document.getElementById("cartList"),
  cartTotal: document.getElementById("cartTotal"),
  checkoutBtn: document.getElementById("checkoutBtn"),
  ordersList: document.getElementById("buyerOrdersList"),
};

function renderProducts() {
  if (!state.products.length) {
    els.productsGrid.innerHTML = emptyState(
      "Nenhum produto encontrado",
      "Tente trocar o filtro de vendedor para ver mais opcoes.",
      "box"
    );
    return;
  }

  els.productsGrid.innerHTML = state.products
    .map(
      (product) => `
      <article class="card">
        <h4>${escapeHtml(product.name)}</h4>
        <p class="muted">${escapeHtml(product.description || "Sem descricao")}</p>
        <p class="price">${money(product.price)}</p>
        <p class="muted">Estoque: ${product.stock}</p>
        <p class="muted">Loja: ${escapeHtml(product.sellerName || product.sellerOwnerName || "Sem nome")}</p>
        <div class="inline">
          <button data-seller="${product.sellerId}" class="ghost seller-link btn-icon">${icon("store")}Ver vendedor</button>
          <button data-product="${product.id}" class="add-cart-btn btn-icon" ${product.stock <= 0 ? "disabled" : ""}>
            ${icon("cart")}${product.stock > 0 ? "Adicionar" : "Sem estoque"}
          </button>
        </div>
      </article>
    `
    )
    .join("");

  els.productsGrid.querySelectorAll(".add-cart-btn").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await api(
          "/api/buyer/cart",
          {
            method: "POST",
            body: JSON.stringify({ productId: Number(button.dataset.product), quantity: 1 }),
          },
          true
        );
        showToast("Produto adicionado ao carrinho.");
        await Promise.all([loadCart(), loadPublicProducts(els.sellerFilter.value)]);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  els.productsGrid.querySelectorAll(".seller-link").forEach((button) => {
    button.addEventListener("click", () => loadSellerDetail(Number(button.dataset.seller)));
  });
}

function renderSellers() {
  els.sellerFilter.innerHTML =
    `<option value="">Todos</option>` +
    state.sellers
      .map((seller) => `<option value="${seller.id}">${escapeHtml(seller.storeName || seller.name)}</option>`)
      .join("");

  if (!state.sellers.length) {
    els.sellersList.innerHTML = emptyState(
      "Nenhum vendedor registrado",
      "Ainda nao ha lojas disponiveis no catalogo.",
      "store"
    );
    return;
  }

  els.sellersList.innerHTML = state.sellers
    .map(
      (seller) => `
      <article class="list-item">
        <strong>${escapeHtml(seller.storeName || "Loja sem nome")}</strong>
        <p class="muted">Responsavel: ${escapeHtml(seller.name)}</p>
        <p class="muted">${escapeHtml(seller.storeDescription || "Sem descricao")}</p>
        <button data-id="${seller.id}" class="ghost open-seller btn-icon">${icon("user")}Ver perfil</button>
      </article>
    `
    )
    .join("");

  els.sellersList.querySelectorAll(".open-seller").forEach((button) => {
    button.addEventListener("click", () => loadSellerDetail(Number(button.dataset.id)));
  });
}

function renderCart() {
  if (!state.cart.length) {
    els.cartList.innerHTML = emptyState(
      "Seu carrinho esta vazio",
      "Adicione produtos do catalogo para finalizar um pedido.",
      "cart"
    );
    els.cartTotal.textContent = "Total: R$ 0,00";
    return;
  }

  els.cartList.innerHTML = state.cart
    .map(
      (item) => `
      <article class="list-item">
        <strong>${escapeHtml(item.productName)}</strong>
        <p class="muted">Loja: ${escapeHtml(item.sellerName || "Sem nome")}</p>
        <p class="price">${money(item.price)} x ${item.quantity} = ${money(item.subtotal)}</p>
        <div class="inline">
          <input type="number" min="1" max="${item.stock}" value="${item.quantity}" data-qty="${item.id}" />
          <button data-update="${item.id}" class="ghost btn-icon">${icon("spark")}Atualizar</button>
          <button data-remove="${item.id}" class="ghost btn-icon">${icon("logout")}Remover</button>
        </div>
      </article>
    `
    )
    .join("");

  const total = state.cart.reduce((sum, item) => sum + Number(item.subtotal), 0);
  els.cartTotal.textContent = `Total: ${money(total)}`;

  els.cartList.querySelectorAll("[data-update]").forEach((button) => {
    button.addEventListener("click", async () => {
      const itemId = Number(button.dataset.update);
      const input = els.cartList.querySelector(`input[data-qty="${itemId}"]`);
      const quantity = Number(input?.value || 1);

      try {
        await api(
          `/api/buyer/cart/${itemId}`,
          {
            method: "PATCH",
            body: JSON.stringify({ quantity }),
          },
          true
        );
        await loadCart();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  els.cartList.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await api(`/api/buyer/cart/${Number(button.dataset.remove)}`, { method: "DELETE" }, true);
        await loadCart();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

function renderOrders() {
  if (!state.orders.length) {
    els.ordersList.innerHTML = emptyState(
      "Nenhum pedido ainda",
      "Seus pedidos aparecerao aqui com status em tempo real.",
      "order"
    );
    return;
  }

  els.ordersList.innerHTML = state.orders
    .map(
      (order) => `
      <article class="list-item">
        <p><strong>Pedido #${order.id}</strong></p>
        <p class="muted">Loja: ${escapeHtml(order.sellerName || "Sem nome")}</p>
        <p class="muted">Criado em ${new Date(order.createdAt).toLocaleString("pt-BR")}</p>
        <p class="order-status status-${order.status}">Status: ${order.status}</p>
        <p class="price">Total: ${money(order.total)}</p>
        <div class="list">
          ${order.items
            .map(
              (item) =>
                `<span class="muted">${item.quantity}x ${escapeHtml(item.productName)} (${money(item.unitPrice)})</span>`
            )
            .join("")}
        </div>
        ${
          order.status === "Pendente"
            ? `<button data-cancel="${order.id}" class="ghost btn-icon">${icon("logout")}Cancelar pedido</button>`
            : ""
        }
      </article>
    `
    )
    .join("");

  els.ordersList.querySelectorAll("[data-cancel]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await api(`/api/buyer/orders/${Number(button.dataset.cancel)}/cancel`, { method: "PATCH" }, true);
        showToast("Pedido cancelado.");
        await Promise.all([loadOrders(), loadPublicProducts(els.sellerFilter.value)]);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

async function loadPublicProducts(sellerId = "") {
  const query = sellerId ? `?sellerId=${sellerId}` : "";
  const data = await api(`/api/products${query}`);
  state.products = data.products || [];
  renderProducts();
}

async function loadSellers() {
  const data = await api("/api/sellers");
  state.sellers = data.sellers || [];
  renderSellers();
}

async function loadSellerDetail(sellerId) {
  try {
    const [sellerResponse, productResponse] = await Promise.all([
      api(`/api/sellers/${sellerId}`),
      api(`/api/sellers/${sellerId}/products`),
    ]);

    const seller = sellerResponse.seller;
    const products = productResponse.products || [];

    els.sellerDetail.hidden = false;
    els.sellerDetail.innerHTML = `
      <h3 class="title-row">${icon("store")}${escapeHtml(seller.storeName || seller.name)}</h3>
      <p class="muted">Responsavel: ${escapeHtml(seller.name)} | ${escapeHtml(seller.email)}</p>
      <p>${escapeHtml(seller.storeDescription || "Sem descricao da loja")}</p>
      <h4>Produtos desse vendedor</h4>
      <div class="list">
        ${
          products.length
            ? products
                .map(
                  (product) => `
                <div class="list-item">
                  <strong>${escapeHtml(product.name)}</strong>
                  <span class="price">${money(product.price)}</span>
                  <span class="muted">Estoque: ${product.stock}</span>
                </div>
              `
                )
                .join("")
            : emptyState("Sem produtos", "Este vendedor ainda nao cadastrou produtos.", "box")
        }
      </div>
    `;
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadCart() {
  const data = await api("/api/buyer/cart", {}, true);
  state.cart = data.items || [];
  renderCart();
}

async function loadOrders() {
  const data = await api("/api/buyer/orders", {}, true);
  state.orders = data.orders || [];
  renderOrders();
}

els.sellerFilter.addEventListener("change", async (event) => {
  try {
    await loadPublicProducts(event.target.value);
  } catch (err) {
    showToast(err.message, "error");
  }
});

els.checkoutBtn.innerHTML = `${icon("cart")}Finalizar compra`;
els.checkoutBtn.classList.add("btn-icon");

els.checkoutBtn.addEventListener("click", async () => {
  const original = els.checkoutBtn.innerHTML;
  els.checkoutBtn.disabled = true;
  els.checkoutBtn.innerHTML = `${icon("spark")}Processando...`;

  try {
    await api("/api/buyer/checkout", { method: "POST" }, true);
    showToast("Compra finalizada.");
    await Promise.all([loadCart(), loadOrders(), loadPublicProducts(els.sellerFilter.value)]);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    els.checkoutBtn.disabled = false;
    els.checkoutBtn.innerHTML = original;
  }
});

(async () => {
  try {
    els.productsGrid.innerHTML = emptyState("Carregando catalogo", "Buscando produtos e vendedores.", "spark");
    await Promise.all([loadSellers(), loadPublicProducts(), loadCart(), loadOrders()]);
  } catch (err) {
    showToast(err.message, "error");
  }
})();
