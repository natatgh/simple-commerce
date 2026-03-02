const TOKEN_KEY = "token";
const USER_KEY = "user";

const ICONS = {
  cart: `<path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 7H7"/><circle cx="10" cy="19" r="1"/><circle cx="17" cy="19" r="1"/>`,
  store: `<path d="M3 10h18"/><path d="M5 10v9h14v-9"/><path d="M4 10l1-5h14l1 5"/><path d="M10 19v-6h4v6"/>`,
  user: `<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>`,
  box: `<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>`,
  order: `<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>`,
  truck: `<path d="M1 4h11v9H1z"/><path d="M12 8h4l3 3v2h-7z"/><circle cx="6" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>`,
  filter: `<path d="M3 5h18"/><path d="M6 12h12"/><path d="M10 19h4"/>`,
  logout: `<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>`,
  plus: `<path d="M12 5v14"/><path d="M5 12h14"/>`,
  spark: `<path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z"/>`,
};

function parseUser(raw) {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch (_err) {
    return null;
  }
}

export function icon(name, className = "icon") {
  const content = ICONS[name] || ICONS.spark;
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">${content}</svg>`;
}

export function emptyState(title, subtitle, iconName = "spark") {
  return `<div class="empty-state">${icon(iconName)}<strong>${title}</strong><span>${subtitle}</span></div>`;
}

export function getSession() {
  const token = localStorage.getItem(TOKEN_KEY) || "";
  const user = parseUser(localStorage.getItem(USER_KEY));
  return { token, user };
}

export function setSession(token, user) {
  if (token && user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    return;
  }
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function clearSession() {
  setSession("", null);
}

export function redirectByRole(user) {
  if (!user) {
    window.location.href = "/login";
    return;
  }

  if (user.role === "buyer") {
    window.location.href = "/buyer";
    return;
  }

  if (user.role === "seller") {
    window.location.href = "/seller";
    return;
  }

  window.location.href = "/login";
}

export function ensureGuest() {
  const { token, user } = getSession();
  if (token && user) {
    redirectByRole(user);
    return false;
  }
  return true;
}

export function requireAuth(role) {
  const { token, user } = getSession();
  if (!token || !user) {
    window.location.href = "/login";
    return null;
  }

  if (role && user.role !== role) {
    redirectByRole(user);
    return null;
  }

  return { token, user };
}

export async function api(path, options = {}, auth = false) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (auth) {
    const { token } = getSession();
    if (!token) {
      throw new Error("Sessao expirada. Faca login novamente.");
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || "Falha na requisicao.");
  }

  return body;
}

export function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function money(value) {
  return `R$ ${Number(value || 0).toFixed(2).replace(".", ",")}`;
}

export function showToast(message, type = "info") {
  const toast = document.getElementById("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.hidden = false;
  toast.style.background = type === "error" ? "#b03b3b" : "#132033";

  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.hidden = true;
  }, 2800);
}

export function bindLogout(buttonId = "logoutBtn") {
  const button = document.getElementById(buttonId);
  if (!button) return;

  button.innerHTML = `${icon("logout")}Sair`;
  button.classList.add("btn-icon");

  button.addEventListener("click", () => {
    clearSession();
    window.location.href = "/login";
  });
}

export function setSessionLabel(user, labelId = "sessionText") {
  const label = document.getElementById(labelId);
  if (!label) return;
  label.textContent = `${user.name} (${user.role})`;
}
