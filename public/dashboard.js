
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
  principal_adjoint: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["teachers", "Professeurs"],
    ["classes", "Classes"],
    ["timetable", "Emploi du temps"],
    ["grades", "Notes"],
    ["homework", "Devoirs"],
    ["attendance", "Absences et retards"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"]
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
  ],
  parent: [
    ["dashboard", "Tableau de bord"],
    ["grades", "Notes"],
    ["homework", "Devoirs"],
    ["attendance", "Absences"],
    ["timetable", "Emploi du temps"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ],
  secretariat: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["teachers", "Professeurs"],
    ["classes", "Classes"],
    ["attendance", "Absences et retards"],
    ["documents", "Documents"],
    ["messages", "Messagerie"]
  ]
};

const roleNames = {
  principal: "Principal",
  principal_adjoint: "Principal adjoint",
  professeur: "Professeur",
  cpe: "Conseiller principal d'éducation",
  eleve: "Élève",
  parent: "Parent",
  secretariat: "Secrétariat",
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
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || `Erreur HTTP ${response.status}`);
  }

  return data;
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

function showError(message) {
  document.getElementById("dashboardLoading").hidden = true;
  document.getElementById("dashboard").hidden = false;

  document.getElementById("pageContent").innerHTML = `
    <div class="school-card">
      <h2>Impossible de charger votre espace</h2>
      <p>${escapeHTML(message)}</p>
      <button onclick="location.reload()">Réessayer</button>
    </div>`;
}

function renderNavigation() {
  const container = document.getElementById("navigation");
  const links = navigation[currentUser.role];

  if (!links) {
    showError("Le rôle de ce compte n'est pas configuré.");
    return;
  }

  container.innerHTML = links.map(([id, label]) => `
    <button type="button" class="nav-button" data-page="${id}">
      ${escapeHTML(label)}
    </button>
  `).join("");

  container.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => renderPage(button.dataset.page));
  });
}

function renderPage(page) {
  const content = document.getElementById("pageContent");
  const allowed = navigation[currentUser.role] || [];

  if (!allowed.some(item => item[0] === page)) {
    showError("Tu n'as pas accès à cette rubrique.");
    return;
  }

  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  if (page === "dashboard") {
    content.innerHTML = `
      <div class="page-heading">
        <p class="eyebrow">VOTRE ESPACE</p>
        <h2>Bienvenue sur ÉLYNDORIA</h2>
        <p>Votre portail scolaire numérique.</p>
      </div>
      <div class="cards-grid">
        <div class="school-card">
          <div class="card-symbol">◈</div>
          <h3>Mon compte</h3>
          <p>${escapeHTML(currentUser.username)}</p>
        </div>
        <div class="school-card">
          <div class="card-symbol">♙</div>
          <h3>Mon rôle</h3>
          <p>${escapeHTML(roleNames[currentUser.role] || currentUser.role)}</p>
        </div>
        <div class="school-card">
          <div class="card-symbol">✦</div>
          <h3>ÉLYNDORIA</h3>
          <p>Votre espace scolaire est prêt.</p>
        </div>
      </div>`;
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
      <p class="eyebrow">ÉLYNDORIA</p>
      <h2>${escapeHTML(pageNames[page] || page)}</h2>
      <p>Gestion de votre espace scolaire.</p>
    </div>
    <div class="school-card">
      <h3>Module à développer</h3>
      <p>Cette fonctionnalité n'est pas encore opérationnelle.</p>
    </div>`;
}

async function renderRequests() {
  const content = document.getElementById("pageContent");
  content.innerHTML = "<h2>Demandes de comptes</h2><p>Chargement...</p>";

  try {
    allUsers = await request("/api/admin/users");
    const pending = allUsers.filter(user =>
      user.role === "pending" && !user.active
    );

    if (!pending.length) {
      content.innerHTML = `
        <div class="page-heading">
          <h2>Demandes de comptes</h2>
          <p>Aucune demande en attente.</p>
        </div>`;
      return;
    }

    content.innerHTML = `
      <div class="page-heading">
        <h2>Demandes de comptes</h2>
        <p>${pending.length} demande(s) en attente.</p>
      </div>
      <div class="cards-grid">
        ${pending.map(user => `
          <div class="school-card">
            <h3>${escapeHTML(user.username)}</h3>
            <label for="role-${user.id}">Rôle à attribuer</label>
            <select id="role-${user.id}">
              <option value="eleve">Élève</option>
              <option value="professeur">Professeur</option>
              <option value="cpe">CPE</option>
              <option value="parent">Parent</option>
              <option value="secretariat">Secrétariat</option>
              <option value="principal_adjoint">Principal adjoint</option>
            </select>
            <button type="button" data-accept="${user.id}">Accepter le compte</button>
          </div>
        `).join("")}
      </div>`;

    content.querySelectorAll("[data-accept]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.accept;
        const role = document.getElementById(`role-${id}`).value;

        try {
          await request(`/api/admin/users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ role, active: true })
          });
          await renderRequests();
        } catch (error) {
          alert(error.message);
        }
      });
    });
  } catch (error) {
    showError(error.message);
  }
}

async function renderUsers() {
  const content = document.getElementById("pageContent");
  content.innerHTML = "<h2>Administration des comptes</h2><p>Chargement...</p>";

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
            <label for="role-${user.id}">Rôle</label>
            <select id="role-${user.id}" ${user.role === "principal" ? "disabled" : ""}>
              ${Object.entries(roleNames).map(([value, label]) => `
                <option value="${value}" ${user.role === value ? "selected" : ""}>
                  ${escapeHTML(label)}
                </option>
              `).join("")}
            </select>
            <label class="checkbox-label">
              <input type="checkbox" id="active-${user.id}"
                ${user.active ? "checked" : ""} ${user.role === "principal" ? "disabled" : ""}>
              Compte actif
            </label>
            ${user.role !== "principal" ? `<button type="button" data-save="${user.id}">Enregistrer</button>` : ""}
          </div>
        `).join("")}
      </div>`;

    content.querySelectorAll("[data-save]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.save;
        const role = document.getElementById(`role-${id}`).value;
        const active = document.getElementById(`active-${id}`).checked;

        try {
          await request(`/api/admin/users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ role, active })
          });
          alert("Modifications enregistrées.");
          await renderUsers();
        } catch (error) {
          alert(error.message);
        }
      });
    });
  } catch (error) {
    showError(error.message);
  }
}

async function logout() {
  try {
    await request("/api/logout", { method: "POST" });
  } catch (error) {
    console.error(error);
  }
  window.location.replace("/");
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    const response = await request("/api/me");
    currentUser = response;

    if (!currentUser || !currentUser.active) {
      throw new Error("Session invalide ou compte inactif.");
    }

    document.getElementById("welcomeTitle").textContent =
      `Bienvenue, ${currentUser.username}`;

    document.getElementById("userRole").textContent =
      roleNames[currentUser.role] || currentUser.role;

    renderNavigation();
    renderPage("dashboard");

    document.getElementById("dashboardLoading").hidden = true;
    document.getElementById("dashboard").hidden = false;

    document.getElementById("logoutButton").addEventListener("click", logout);

  } catch (error) {
    showError(error.message);
  }
});
