

const API = "";

let currentUser = null;
let allUsers = [];

const navigation = {
  principal: [
    ["dashboard", "Tableau de bord"],
    ["requests", "Demandes de comptes"],
    ["students", "Élèves"],
    ["teachers", "Professeurs"],
    ["classes", "Classes"],
    ["timetable", "Emploi du temps"],
    ["grades", "Notes"],
    ["homework", "Devoirs"],
    ["attendance", "Absences et retards"],
    ["detention", "Heures de colle"],
    ["observations", "Observations"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"],
    ["documents", "Documents"],
    ["settings", "Administration"]
  ],
  professeur: [
    ["dashboard", "Tableau de bord"],
    ["timetable", "Emploi du temps"],
    ["grades", "Notes"],
    ["homework", "Devoirs"],
    ["attendance", "Absences et retards"],
    ["detention", "Heures de colle"],
    ["observations", "Observations"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ],
  cpe: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["attendance", "Absences et retards"],
    ["detention", "Heures de colle"],
    ["observations", "Observations"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ],
  eleve: [
    ["dashboard", "Tableau de bord"],
    ["timetable", "Emploi du temps"],
    ["grades", "Mes notes"],
    ["homework", "Mes devoirs"],
    ["attendance", "Mes absences"],
    ["detention", "Mes heures de colle"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ]
};

const roleNames = {
  principal: "Principal",
  professeur: "Professeur",
  cpe: "CPE",
  eleve: "Élève",
  pending: "En attente"
};

const pageNames = {
  dashboard: "Tableau de bord",
  requests: "Demandes de comptes",
  students: "Élèves",
  teachers: "Professeurs",
  classes: "Classes",
  timetable: "Emploi du temps",
  grades: "Notes",
  homework: "Devoirs",
  attendance: "Absences et retards",
  detention: "Heures de colle",
  observations: "Observations",
  messages: "Messagerie",
  agenda: "Agenda",
  documents: "Documents",
  settings: "Administration"
};

async function request(url, options = {}) {
  const response = await fetch(API + url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || "Une erreur est survenue.");
  }

  return data;
}

function showMessage(elementId, message, success = false) {
  const element = document.getElementById(elementId);
  if (!element) return;

  element.textContent = message;
  element.style.color = success ? "#16834a" : "#d12c2c";
}

function showLogin() {
  document.getElementById("loginSection")?.classList.remove("hidden");
  document.getElementById("registerSection")?.classList.add("hidden");
  document.getElementById("dashboard")?.classList.add("hidden");
}

function showRegister() {
  document.getElementById("loginSection")?.classList.add("hidden");
  document.getElementById("registerSection")?.classList.remove("hidden");
  document.getElementById("dashboard")?.classList.add("hidden");
}

function showDashboard() {
  document.getElementById("loginSection")?.classList.add("hidden");
  document.getElementById("registerSection")?.classList.add("hidden");
  document.getElementById("dashboard")?.classList.remove("hidden");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

async function login(username, password) {
  return request("/api/login", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
}

async function register(username, password) {
  return request("/api/register", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
}

async function logout() {
  try {
    await request("/api/logout", { method: "POST" });
  } catch (error) {
    console.error(error);
  }

  currentUser = null;
  showLogin();
}

function renderNavigation() {
  const container = document.getElementById("navigation");
  if (!container || !currentUser) return;

  const links = navigation[currentUser.role] || navigation.eleve;

  container.innerHTML = links.map(([id, label]) => `
    <button class="nav-button" data-page="${id}">
      ${escapeHTML(label)}
    </button>
  `).join("");

  container.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      renderPage(button.dataset.page);
    });
  });
}

function renderPage(page) {
  const content = document.getElementById("pageContent");
  if (!content) return;

  const title = pageNames[page] || "ÉLYNDORIA";

  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });

  if (page === "dashboard") {
    content.innerHTML = `
      <div class="page-heading">
        <h2>Bienvenue sur ÉLYNDORIA</h2>
        <p>Votre espace scolaire numérique.</p>
      </div>

      <div class="cards-grid">
        <div class="school-card">
          <h3>Mon espace</h3>
          <p>Connecté en tant que ${escapeHTML(roleNames[currentUser.role] || currentUser.role)}.</p>
        </div>

        <div class="school-card">
          <h3>Mon compte</h3>
          <p>${escapeHTML(currentUser.username)}</p>
        </div>

        <div class="school-card">
          <h3>Établissement</h3>
          <p>Bienvenue dans votre portail scolaire.</p>
        </div>
      </div>
    `;
    return;
  }

  if (page === "requests" && currentUser.role === "principal") {
    renderRequests();
    return;
  }

  if (page === "settings" && currentUser.role === "principal") {
    renderUsers();
    return;
  }

  content.innerHTML = `
    <div class="page-heading">
      <h2>${escapeHTML(title)}</h2>
      <p>Votre espace ${escapeHTML(title.toLowerCase())}.</p>
    </div>

    <div class="school-card">
      <h3>Module en préparation</h3>
      <p>
        Ce module sera développé dans une prochaine étape.
        Aucune donnée fictive n'est affichée.
      </p>
    </div>
  `;
}

async function renderRequests() {
  const content = document.getElementById("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div class="page-heading">
      <h2>Demandes de comptes</h2>
      <p>Validez les demandes d'inscription.</p>
    </div>
    <p>Chargement des demandes...</p>
  `;

  try {
    allUsers = await request("/api/admin/users");

    const pendingUsers = allUsers.filter(user =>
      user.role === "pending" && !user.active
    );

    if (pendingUsers.length === 0) {
      content.innerHTML = `
        <div class="page-heading">
          <h2>Demandes de comptes</h2>
          <p>Aucune demande en attente.</p>
        </div>
      `;
      return;
    }

    content.innerHTML = `
      <div class="page-heading">
        <h2>Demandes de comptes</h2>
        <p>${pendingUsers.length} demande(s) en attente.</p>
      </div>

      <div class="cards-grid">
        ${pendingUsers.map(user => `
          <div class="school-card">
            <h3>${escapeHTML(user.username)}</h3>

            <label for="role-${user.id}">Rôle à attribuer</label>

            <select id="role-${user.id}" class="role-select">
              <option value="eleve">Élève</option>
              <option value="professeur">Professeur</option>
              <option value="cpe">CPE</option>
            </select>

            <div class="card-actions">
              <button class="accept-button" data-accept="${user.id}">
                Accepter
              </button>

              <button class="refuse-button" data-refuse="${user.id}">
                Refuser
              </button>
            </div>
          </div>
        `).join("")}
      </div>
    `;

    content.querySelectorAll("[data-accept]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.accept;
        const role = document.getElementById(`role-${id}`).value;

        try {
          await request(`/api/admin/users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({
              role,
              active: true
            })
          });

          alert("Compte accepté !");
          renderRequests();
        } catch (error) {
          alert(error.message);
        }
      });
    });

    content.querySelectorAll("[data-refuse]").forEach(button => {
      button.addEventListener("click", () => {
        alert("Le refus définitif nécessite encore une route côté serveur.");
      });
    });

  } catch (error) {
    content.innerHTML = `
      <div class="school-card">
        <h3>Erreur</h3>
        <p>${escapeHTML(error.message)}</p>
      </div>
    `;
  }
}

async function renderUsers() {
  const content = document.getElementById("pageContent");
  if (!content) return;

  content.innerHTML = `
    <div class="page-heading">
      <h2>Administration des comptes</h2>
      <p>Gestion des utilisateurs d'ÉLYNDORIA.</p>
    </div>
    <p>Chargement...</p>
  `;

  try {
    allUsers = await request("/api/admin/users");

    content.innerHTML = `
      <div class="page-heading">
        <h2>Administration des comptes</h2>
        <p>${allUsers.length} compte(s).</p>
      </div>

      <div class="cards-grid">
        ${allUsers.map(user => `
          <div class="school-card">
            <h3>${escapeHTML(user.username)}</h3>
            <p>Rôle actuel : ${escapeHTML(roleNames[user.role] || user.role)}</p>

            <label for="user-role-${user.id}">Modifier le rôle</label>

            <select id="user-role-${user.id}" class="role-select">
              <option value="pending" ${user.role === "pending" ? "selected" : ""}>En attente</option>
              <option value="eleve" ${user.role === "eleve" ? "selected" : ""}>Élève</option>
              <option value="professeur" ${user.role === "professeur" ? "selected" : ""}>Professeur</option>
              <option value="cpe" ${user.role === "cpe" ? "selected" : ""}>CPE</option>
              <option value="principal" ${user.role === "principal" ? "selected" : ""}>Principal</option>
            </select>

            <label>
              <input
                type="checkbox"
                id="user-active-${user.id}"
                ${user.active ? "checked" : ""}
              >
              Compte actif
            </label>

            <button class="accept-button" data-save="${user.id}">
              Enregistrer
            </button>
          </div>
        `).join("")}
      </div>
    `;

    content.querySelectorAll("[data-save]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.save;
        const role = document.getElementById(`user-role-${id}`).value;
        const active = document.getElementById(`user-active-${id}`).checked;

        try {
          await request(`/api/admin/users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ role, active })
          });

          alert("Modifications enregistrées !");
          renderUsers();
        } catch (error) {
          alert(error.message);
        }
      });
    });

  } catch (error) {
    content.innerHTML = `
      <div class="school-card">
        <h3>Erreur</h3>
        <p>${escapeHTML(error.message)}</p>
      </div>
    `;
  }
}

async function startApp() {
  try {
    const data = await request("/api/me");

    if (!data || !data.username) {
      showLogin();
      return;
    }

    currentUser = data;

    if (!currentUser.active) {
      showLogin();
      showMessage(
        "loginMessage",
        "Votre compte est en attente de validation."
      );
      return;
    }

    showDashboard();

    const welcome = document.getElementById("welcomeTitle");
    const role = document.getElementById("userRole");

    if (welcome) {
      welcome.textContent = `Bienvenue, ${currentUser.username}`;
    }

    if (role) {
      role.textContent = roleNames[currentUser.role] || currentUser.role;
    }

    renderNavigation();
    renderPage("dashboard");

  } catch (error) {
    showLogin();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("showRegister")?.addEventListener("click", showRegister);
  document.getElementById("showLogin")?.addEventListener("click", showLogin);

  document.getElementById("loginForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const username = document.getElementById("loginUsername")?.value.trim();
    const password = document.getElementById("loginPassword")?.value;

    try {
      await login(username, password);
      showMessage("loginMessage", "Connexion réussie !", true);
      await startApp();
    } catch (error) {
      showMessage("loginMessage", error.message);
    }
  });

  document.getElementById("registerForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const username = document.getElementById("registerUsername")?.value.trim();
    const password = document.getElementById("registerPassword")?.value;

    try {
      await register(username, password);
      showMessage(
        "registerMessage",
        "Demande envoyée ! Elle doit être validée par un Principal.",
        true
      );
      document.getElementById("registerForm").reset();
    } catch (error) {
      showMessage("registerMessage", error.message);
    }
  });

  document.getElementById("logoutButton")?.addEventListener("click", logout);

  startApp();
});
