// Sign in / first-run screen.
import { db } from "../db.js";
import { el, $ } from "../ui.js";
import { isDemo } from "../config.js";

export async function render(main) {
  main.innerHTML = "";
  const email = el("input", { class: "input", type: "email", placeholder: "you@example.com", autocomplete: "email" });
  const password = el("input", { class: "input", type: "password", placeholder: "Password", autocomplete: "current-password" });
  const err = el("p", { class: "form-error", hidden: true });
  const note = el("p", { class: "demo-note", hidden: true });
  const submit = async (mode) => {
    err.hidden = true;
    note.hidden = true;
    try {
      if (mode === "signup") {
        await db.signUp(email.value.trim(), password.value);
        note.textContent = "Account created. Check your email inbox (and spam folder) for the confirmation link from Supabase, then come back here and sign in.";
        note.hidden = false;
        return;
      }
      await db.signIn(email.value.trim(), password.value);
    } catch (e) {
      err.textContent = e.message ?? "Sign in failed";
      err.hidden = false;
    }
  };
  main.append(
    el("div", { class: "login-wrap" },
      el("div", { class: "login-card" },
        el("h1", { class: "login-title" }, "Crusade Tracker"),
        el("p", { class: "login-sub" }, "Order of battle, battles and story for your crusade."),
        el("form", {
          class: "login-form",
          onsubmit: (e) => { e.preventDefault(); submit("signin"); },
        },
          email, password, err, note,
          el("button", { class: "btn btn-primary btn-block", type: "submit" }, "Sign in"),
          el("button", {
            class: "btn btn-ghost btn-block",
            type: "button",
            onclick: () => submit("signup"),
          }, "Create account")),
        isDemo()
          ? el("p", { class: "demo-note" },
              "Demo mode: sign in as cody@demo.army (crusade leader), austin@demo.army, miles@demo.army or julian@demo.army — any password.")
          : null)));
  email.focus();
}
