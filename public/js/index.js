import { getSession, redirectByRole } from "./common.js";

const { token, user } = getSession();
if (token && user) {
  redirectByRole(user);
} else {
  window.location.href = "/login";
}
