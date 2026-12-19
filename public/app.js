

const API = "";

async function request(url, options = {}) {
  const response = await fetch(API + url, {
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || "Erreur de connexion.");
  }

  return data;
}

function showMessage(id, message, success = false) {
  const element = document.getElementById(id);
  if (!element) return;

  element.textContent = message;
  element.className = success
    ? "form-message success"
    : "form-message error";
}

function showLogin() {
  document.getElementById("loginSection").hidden = false;
  document.getElementById("registerSection").hidden = true;
}

function showRegister() {
  document.getElementById("loginSection").hidden = true;
  document.getElementById("registerSection").hidden = false;
}

async function startTransition() {
  const screen = document.getElementById("transitionScreen");

  if (screen) {
    screen.hidden = false;
    screen.classList.add("transition-visible");
  }

  await new Promise(resolve => setTimeout(resolve, 1500));

  window.location.replace("/dashboard.html");
}

document.addEventListener("DOMContentLoaded", async () => {
  const showRegisterButton = document.getElementById("showRegister");
  const showLoginButton = document.getElementById("showLogin");
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");

  showRegisterButton?.addEventListener("click", showRegister);
  showLoginButton?.addEventListener("click", showLogin);

  // Vérifier si l'utilisateur est déjà connecté.
  try {
    await request("/api/me");
    window.location.replace("/dashboard.html");
    return;
  } catch {
    showLogin();
  }

  // Connexion
  loginForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const button = document.getElementById("loginButton");
    const username = document.getElementById("loginUsername").value.trim();
    const password = document.getElementById("loginPassword").value;

    button.disabled = true;
    button.textContent = "Connexion...";

    try {
      await request("/api/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });

      await startTransition();

    } catch (error) {
      showMessage("loginMessage", error.message);
      button.disabled = false;
      button.textContent = "Se connecter";
    }
  });

  // Inscription
  registerForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const username = document.getElementById("registerUsername").value.trim();
    const password = document.getElementById("registerPassword").value;

    try {
      const result = await request("/api/register", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });

      showMessage("registerMessage", result.message, true);
      registerForm.reset();

    } catch (error) {
      showMessage("registerMessage", error.message);
    }
  });
});
