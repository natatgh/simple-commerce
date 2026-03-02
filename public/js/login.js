import { api, ensureGuest, icon, redirectByRole, setSession, showToast } from "./common.js";

ensureGuest();

const form = document.getElementById("loginForm");
const submit = form.querySelector("button[type='submit']");
submit.classList.add("btn-icon");
submit.innerHTML = `${icon("user")}Entrar`;

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());

  const original = submit.innerHTML;
  submit.disabled = true;
  submit.innerHTML = `${icon("spark")}Entrando...`;

  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    setSession(data.token, data.user);
    showToast("Login realizado.");
    setTimeout(() => redirectByRole(data.user), 250);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    submit.disabled = false;
    submit.innerHTML = original;
  }
});
