import {
  api,
  bindLogout,
  emptyState,
  escapeHtml,
  icon,
  money,
  requireAuth,
  setSession,
  setSessionLabel,
  showToast,
} from "./common.js";

const session = requireAuth("seller");
if (!session) {
  throw new Error("Sessao invalida");
}

const state = {
  user: session.user,
  token: session.token,
  products: [],
  orders: [],
};

setSessionLabel(state.user);
bindLogout();

const els = {
  storeForm: document.getElementById("storeForm"),
  productForm: document.getElementById("productForm"),
  sellerProductsList: document.getElementById("sellerProductsList"),
  sellerOrdersList: document.getElementById("sellerOrdersList"),
};

function renderSellerProducts() {
  if (!state.products.length) {
    els.sellerProductsList.innerHTML = emptyState(
      "Nenhum produto cadastrado",
      "Use o formulario acima para criar seu primeiro produto.",
      "box"
    );
    return;
  }

  els.sellerProductsList.innerHTML = state.products
    .map(
      (product) => `
      <article class="list-item">
        <input type="text" data-name="${product.id}" value="${escapeHtml(product.name)}" />
        <textarea data-description="${product.id}" rows="2">${escapeHtml(product.description || "")}</textarea>
        <div class="split">
          <label>
            Preco
            <input type="number" min="0" step="0.01" data-price="${product.id}" value="${product.price}" />
          </label>
          <label>
            Estoque
            <input type="number" min="0" step="1" data-stock="${product.id}" value="${product.stock}" />
          </label>
        </div>
        <div class="inline">
          <button data-save="${product.id}" class="ghost btn-icon">${icon("spark")}Salvar</button>
          <button data-delete="${product.id}" class="ghost btn-icon">${icon("logout")}Excluir</button>
        </div>
      </article>
    `
    )
    .join("");

  els.sellerProductsList.querySelectorAll("[data-save]").forEach((button) => {
    button.addEventListener("click", async () => {
      const productId = Number(button.dataset.save);
      const name = els.sellerProductsList.querySelector(`input[data-name="${productId}"]`)?.value;
      const description = els.sellerProductsList.querySelector(`textarea[data-description="${productId}"]`)?.value;
      const price = Number(els.sellerProductsList.querySelector(`input[data-price="${productId}"]`)?.value);
      const stock = Number(els.sellerProductsList.querySelector(`input[data-stock="${productId}"]`)?.value);

      try {
        await api(
          `/api/seller/products/${productId}`,
          {
            method: "PUT",
            body: JSON.stringify({ name, description, price, stock }),
          },
          true
        );
        showToast("Produto atualizado.");
        await loadProducts();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  els.sellerProductsList.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await api(`/api/seller/products/${Number(button.dataset.delete)}`, { method: "DELETE" }, true);
        showToast("Produto removido.");
        await loadProducts();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

function renderSellerOrders() {
  if (!state.orders.length) {
    els.sellerOrdersList.innerHTML = emptyState(
      "Sem pedidos recebidos",
      "Assim que um comprador fechar uma compra, o pedido aparece aqui.",
      "order"
    );
    return;
  }

  els.sellerOrdersList.innerHTML = state.orders
    .map(
      (order) => `
      <article class="list-item">
        <p><strong>Pedido #${order.id}</strong></p>
        <p class="muted">Cliente: ${escapeHtml(order.buyerName)} (${escapeHtml(order.buyerEmail)})</p>
        <p class="price">Total: ${money(order.total)}</p>
        <p class="order-status status-${order.status}">Status atual: ${order.status}</p>
        <div class="list">
          ${order.items
            .map(
              (item) =>
                `<span class="muted">${item.quantity}x ${escapeHtml(item.productName)} (${money(item.unitPrice)})</span>`
            )
            .join("")}
        </div>
        ${
          order.status !== "Cancelado"
            ? `
          <div class="inline">
            <select data-status="${order.id}">
              <option value="Pendente" ${order.status === "Pendente" ? "selected" : ""}>Pendente</option>
              <option value="Enviado" ${order.status === "Enviado" ? "selected" : ""}>Enviado</option>
              <option value="Entregue" ${order.status === "Entregue" ? "selected" : ""}>Entregue</option>
            </select>
            <button data-order-update="${order.id}" class="ghost btn-icon">${icon("truck")}Atualizar status</button>
          </div>
        `
            : ""
        }
      </article>
    `
    )
    .join("");

  els.sellerOrdersList.querySelectorAll("[data-order-update]").forEach((button) => {
    button.addEventListener("click", async () => {
      const orderId = Number(button.dataset.orderUpdate);
      const status = els.sellerOrdersList.querySelector(`select[data-status="${orderId}"]`)?.value;

      try {
        await api(
          `/api/seller/orders/${orderId}/status`,
          {
            method: "PATCH",
            body: JSON.stringify({ status }),
          },
          true
        );
        showToast("Status atualizado.");
        await loadOrders();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

async function loadProducts() {
  const data = await api(`/api/products?sellerId=${state.user.id}`);
  state.products = data.products || [];
  renderSellerProducts();
}

async function loadOrders() {
  const data = await api("/api/seller/orders", {}, true);
  state.orders = data.orders || [];
  renderSellerOrders();
}

const storeButton = els.storeForm.querySelector("button[type='submit']");
storeButton.classList.add("btn-icon");
storeButton.innerHTML = `${icon("store")}Salvar loja`;

els.storeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(els.storeForm);
  const payload = Object.fromEntries(formData.entries());

  const original = storeButton.innerHTML;
  storeButton.disabled = true;
  storeButton.innerHTML = `${icon("spark")}Salvando...`;

  try {
    const data = await api(
      "/api/seller/store",
      {
        method: "PUT",
        body: JSON.stringify(payload),
      },
      true
    );

    state.user = data.user;
    setSession(state.token, data.user);
    setSessionLabel(state.user);
    showToast("Dados da loja atualizados.");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    storeButton.disabled = false;
    storeButton.innerHTML = original;
  }
});

const productButton = els.productForm.querySelector("button[type='submit']");
productButton.classList.add("btn-icon");
productButton.innerHTML = `${icon("plus")}Cadastrar produto`;

els.productForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(els.productForm);
  const payload = Object.fromEntries(formData.entries());
  payload.price = Number(payload.price);
  payload.stock = Number(payload.stock);

  const original = productButton.innerHTML;
  productButton.disabled = true;
  productButton.innerHTML = `${icon("spark")}Salvando...`;

  try {
    await api(
      "/api/seller/products",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      true
    );
    els.productForm.reset();
    showToast("Produto cadastrado.");
    await loadProducts();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    productButton.disabled = false;
    productButton.innerHTML = original;
  }
});

(async () => {
  try {
    const storeNameInput = els.storeForm.querySelector("input[name='storeName']");
    const storeDescriptionInput = els.storeForm.querySelector("textarea[name='storeDescription']");
    storeNameInput.value = state.user.storeName || "";
    storeDescriptionInput.value = state.user.storeDescription || "";

    els.sellerProductsList.innerHTML = emptyState("Carregando", "Buscando seus produtos.", "spark");
    await Promise.all([loadProducts(), loadOrders()]);
  } catch (err) {
    showToast(err.message, "error");
  }
})();
