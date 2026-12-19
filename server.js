
const API = "";

let currentUser = null;
let currentPage = "dashboard";
let currentRecords = [];
let editingId = null;
let allUsers = [];

const modules = {
  students: { title: "Élèves", fields: ["Nom", "Prénom", "Classe", "Identifiant"] },
  teachers: { title: "Professeurs", fields: ["Nom", "Prénom", "Matière", "Identifiant"] },
  classes: { title: "Classes", fields: ["Nom de la classe", "Niveau", "Professeur principal"] },
  timetable: { title: "Emploi du temps", fields: ["Classe", "Jour", "Heure", "Matière", "Salle", "Professeur"] },
  grades: { title: "Notes", fields: ["Élève", "Matière", "Note", "Coefficient", "Date", "Commentaire"] },
  homework: { title: "Devoirs", fields: ["Classe", "Matière", "Titre", "Description", "Date limite"] },
  attendance: { title: "Absences et retards", fields: ["Élève", "Classe", "Type", "Date", "Durée", "Justification"] },
  detention: { title: "Heures de colle", fields: ["Élève", "Classe", "Date", "Heure", "Durée", "Motif"] },
  observations: { title: "Observations", fields: ["Élève", "Classe", "Date", "Observation"] },
  messages: { title: "Messagerie", fields: ["Destinataire", "Sujet", "Message"] },
  agenda: { title: "Agenda", fields: ["Titre", "Date", "Heure", "Description"] },
  documents: { title: "Documents", fields: ["Titre", "Catégorie", "Description", "Lien"] }
};

const navigation = {
  principal: ["dashboard", "requests", ...Object.keys(modules), "accounts", "settings"],
  principal_adjoint: ["dashboard", ...Object.keys(modules)],
  cpe: ["dashboard", "students", "classes", "attendance", "detention", "observations", "messages", "agenda", "documents"],
  professeur: ["dashboard", "students", "classes", "timetable", "grades", "homework", "attendance", "detention", "observations", "messages", "agenda", "documents"],
  eleve: ["dashboard", "timetable", "grades", "homework", "attendance", "detention", "agenda", "documents"],
  parent: ["dashboard", "timetable", "grades", "homework", "attendance", "detention", "agenda", "documents"],
  secretariat: ["dashboard", "students", "teachers", "classes", "attendance", "documents", "messages", "agenda"]
};

const roleNames = {
  principal: "Principal",
  principal_adjoint: "Principal adjoint",
  cpe: "Conseiller principal d'éducation",
  professeur: "Professeur",
  eleve: "Élève",
  parent: "Parent",
  secretariat: "Secrétariat",
  pending: "En attente de validation"
};

const readPermissions = {
  principal: Object.keys(modules),
  principal_adjoint: Object.keys(modules),
  cpe: ["students", "classes", "attendance", "detention", "observations", "messages", "agenda", "documents"],
  professeur: ["students", "classes", "timetable", "grades", "homework", "attendance", "detention", "observations", "messages", "agenda", "documents"],
  eleve: ["timetable", "grades", "homework", "attendance", "detention", "agenda", "documents"],
  parent: ["timetable", "grades", "homework", "attendance", "detention", "agenda", "documents"],
  secretariat: ["students", "teachers", "classes", "attendance", "documents", "messages", "agenda"]
};

const createPermissions = {
  principal: Object.keys(modules),
  principal_adjoint: Object.keys(modules),
  cpe: ["attendance", "detention", "observations", "messages", "agenda", "documents"],
  professeur: ["grades", "homework", "detention", "observations", "messages", "documents"],
  eleve: [],
  parent: [],
  secretariat: ["students", "teachers", "classes", "attendance", "documents", "messages", "agenda"]
};

const updatePermissions = {
  principal: Object.keys(modules),
  principal_adjoint: Object.keys(modules),
  cpe: ["attendance", "detention", "observations", "messages", "agenda", "documents"],
  professeur: ["grades", "homework", "observations", "messages", "documents"],
  eleve: [],
  parent: [],
  secretariat: ["students", "teachers", "classes", "attendance", "documents", "messages", "agenda"]
};

const deletePermissions = {
  principal: Object.keys(modules),
  principal_adjoint: Object.keys(modules),
  cpe: ["attendance", "detention", "observations"],
  professeur: [],
  eleve: [],
  parent: [],
  secretariat: ["students", "teachers", "classes", "attendance"]
};

const $ = id => document.getElementById(id);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

async function api(url, options = {}) {
  const response = await fetch(API + url, {
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const text = await response.text();
  let data = {};

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("Réponse du serveur invalide.");
  }

  if (!response.ok) {
    throw new Error(data.error || "Erreur " + response.status);
  }

  return data;
}

function notify(message, error = false) {
  let box = $("notification");

  if (!box) {
    box = document.createElement("div");
    box.id = "notification";
    box.className = "notification";
    document.body.appendChild(box);
  }

  box.textContent = message;
  box.style.display = "block";
  box.style.background = error ? "#b42318" : "#126b48";

  setTimeout(() => {
    box.style.display = "none";
  }, 3500);
}

function canRead(module) {
  return (readPermissions[currentUser.role] || []).includes(module);
}

function canCreate(module) {
  return (createPermissions[currentUser.role] || []).includes(module);
}

function canUpdate(module) {
  return (updatePermissions[currentUser.role] || []).includes(module);
}

function canDelete(module) {
  return (deletePermissions[currentUser.role] || []).includes(module);
}

function getModuleName(key) {
  return modules[key]?.title || key;
}

function renderNavigation() {
  const nav = $("navigation");
  if (!nav) return;

  const items = navigation[currentUser.role] || [];

  nav.innerHTML = items.map(key => {
    let title = key === "dashboard" ? "Tableau de bord" :
      key === "requests" ? "Demandes de comptes" :
      key === "accounts" ? "Gestion des comptes" :
      key === "settings" ? "Paramètres" :
      getModuleName(key);

    return `
      <button type="button"
        class="nav-link ${currentPage === key ? "active" : ""}"
        data-page="${escapeHTML(key)}">
        <span>${escapeHTML(title)}</span>
      </button>`;
  }).join("");

  nav.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      currentPage = button.dataset.page;
      renderNavigation();
      renderPage();
    });
  });
}

function renderDashboard() {
  const content = $("pageContent");
  content.innerHTML = `
    <div class="page-heading">
      <div>
        <p class="eyebrow">VOTRE ESPACE</p>
        <h2>Tableau de bord</h2>
        <p>Bienvenue sur votre portail scolaire ÉLYNDORIA.</p>
      </div>
    </div>
    <div class="stats-grid">
      <article class="stat-card">
        <span>Votre compte</span>
        <strong>${escapeHTML(roleNames[currentUser.role])}</strong>
      </article>
      <article class="stat-card">
        <span>Identifiant</span>
        <strong>${escapeHTML(currentUser.username)}</strong>
      </article>
      <article class="stat-card">
        <span>Statut</span>
        <strong>Actif</strong>
      </article>
    </div>
    <section class="welcome-card">
      <h3>Bienvenue dans ÉLYNDORIA</h3>
      <p>Retrouvez ici les informations et les outils de votre espace scolaire.</p>
    </section>
  `;
}

function renderForm(module, record = null) {
  const fields = modules[module].fields;
  const data = record?.data || {};

  return `
    <form id="recordForm" class="record-form">
      <div class="form-grid">
        ${fields.map(field => {
          const key = field.toLowerCase();
          return `
            <label>
              <span>${escapeHTML(field)}</span>
              <input name="${escapeHTML(key)}"
                value="${escapeHTML(data[key] || "")}"
                placeholder="${escapeHTML(field)}"
                required>
            </label>`;
        }).join("")}
      </div>
      <div class="form-actions">
        <button type="submit" class="primary-button">
          ${record ? "Enregistrer les modifications" : "Ajouter"}
        </button>
        <button type="button" class="secondary-button" id="cancelForm">
          Annuler
        </button>
      </div>
    </form>
  `;
}

function renderRecordCard(record, module) {
  const data = record.data || {};
  const canEditRecord = canUpdate(module) &&
    !(currentUser.role === "professeur" && module === "detention");
  const canDeleteRecord = canDelete(module);

  return `
    <article class="record-card">
      <div class="record-card-content">
        ${Object.entries(data).map(([key, value]) => `
          <p><strong>${escapeHTML(key)} :</strong>
          ${escapeHTML(value)}</p>
        `).join("")}
      </div>
      <div class="record-actions">
        ${canEditRecord ? `
          <button type="button" data-edit="${record.id}" class="secondary-button">
            Modifier
          </button>` : ""}
        ${canDeleteRecord ? `
          <button type="button" data-delete="${record.id}" class="danger-button">
            Supprimer
          </button>` : ""}
      </div>
    </article>
  `;
}

async function renderRecordModule(module) {
  const content = $("pageContent");
  const definition = modules[module];

  if (!definition || !canRead(module)) {
    content.innerHTML = "<p>Tu n'as pas accès à ce module.</p>";
    return;
  }

  content.innerHTML = `
    <div class="page-heading">
      <div>
        <p class="eyebrow">MODULE SCOLAIRE</p>
        <h2>${escapeHTML(definition.title)}</h2>
      </div>
      ${canCreate(module) ? `
        <button type="button" id="addRecord" class="primary-button">
          + Ajouter
        </button>` : ""}
    </div>
    <div id="recordFormContainer"></div>
    <div id="recordsList" class="records-list">
      <p>Chargement...</p>
    </div>
  `;

  const formContainer = $("recordFormContainer");

  if (canCreate(module)) {
    $("addRecord").addEventListener("click", () => {
      editingId = null;
      formContainer.innerHTML = renderForm(module);
      bindRecordForm(module);
    });
  }

  try {
    currentRecords = await api("/api/records/" + module);
    $("recordsList").innerHTML = currentRecords.length
      ? currentRecords.map(record => renderRecordCard(record, module)).join("")
      : `<div class="empty-state">Aucune information enregistrée.</div>`;

    $("recordsList").querySelectorAll("[data-edit]").forEach(button => {
      button.addEventListener("click", () => {
        const record = currentRecords.find(item =>
          Number(item.id) === Number(button.dataset.edit)
        );

        if (!record) return;
        editingId = record.id;
        formContainer.innerHTML = renderForm(module, record);
        bindRecordForm(module);
        formContainer.scrollIntoView({ behavior: "smooth" });
      });
    });

    $("recordsList").querySelectorAll("[data-delete]").forEach(button => {
      button.addEventListener("click", async () => {
        if (!confirm("Supprimer définitivement cet enregistrement ?")) return;

        try {
          await api(`/api/records/${module}/${button.dataset.delete}`, {
            method: "DELETE"
          });
          notify("Enregistrement supprimé.");
          renderRecordModule(module);
        } catch (error) {
          notify(error.message, true);
        }
      });
    });

  } catch (error) {
    $("recordsList").innerHTML =
      `<div class="error-card">${escapeHTML(error.message)}</div>`;
  }
}

function bindRecordForm(module) {
  const form = $("recordForm");
  if (!form) return;

  $("cancelForm").addEventListener("click", () => {
    $("recordFormContainer").innerHTML = "";
    editingId = null;
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();

    const data = {};

    new FormData(form).forEach((value, key) => {
      data[key] = String(value).trim();
    });

    try {
      if (editingId !== null) {
        await api(`/api/records/${module}/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(data)
        });
        notify("Modification enregistrée.");
      } else {
        await api(`/api/records/${module}`, {
          method: "POST",
          body: JSON.stringify(data)
        });
        notify("Information ajoutée.");
      }

      editingId = null;
      renderRecordModule(module);
    } catch (error) {
      notify(error.message, true);
    }
  });
}

async function renderRequests() {
  const content = $("pageContent");

  content.innerHTML = `
    <div class="page-heading">
      <div><p class="eyebrow">ADMINISTRATION</p>
      <h2>Demandes de comptes</h2></div>
    </div>
    <div id="requestsList">Chargement...</div>
  `;

  try {
    allUsers = await api("/api/admin/users");

    const pending = allUsers.filter(user =>
      user.role === "pending" || !user.active
    );

    $("requestsList").innerHTML = pending.length
      ? pending.map(user => `
        <article class="record-card">
          <h3>${escapeHTML(user.username)}</h3>
          <p>Demande de compte en attente.</p>
          <label>
            Rôle à attribuer
            <select id="role-${user.id}">
              ${Object.entries(roleNames)
                .filter(([role]) => role !== "principal" && role !== "pending")
                .map(([role, name]) =>
                  `<option value="${role}">${escapeHTML(name)}</option>`
                ).join("")}
            </select>
          </label>
          <button class="primary-button" data-approve="${user.id}">
            Valider le compte
          </button>
        </article>
      `).join("")
      : `<div class="empty-state">Aucune demande en attente.</div>`;

    $("requestsList").querySelectorAll("[data-approve]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = Number(button.dataset.approve);
        const role = $("role-" + id).value;

        try {
          await api("/api/admin/users/" + id, {
            method: "PATCH",
            body: JSON.stringify({ role, active: true })
          });
          notify("Compte validé.");
          renderRequests();
        } catch (error) {
          notify(error.message, true);
        }
      });
    });
  } catch (error) {
    $("requestsList").innerHTML =
      `<div class="error-card">${escapeHTML(error.message)}</div>`;
  }
}

async function renderAccounts() {
  const content = $("pageContent");

  content.innerHTML = `
    <div class="page-heading">
      <div><p class="eyebrow">ADMINISTRATION</p>
      <h2>Gestion des comptes</h2></div>
    </div>
    <div id="accountsList">Chargement...</div>
  `;

  try {
    allUsers = await api("/api/admin/users");

    $("accountsList").innerHTML = allUsers.map(user => `
      <article class="record-card">
        <h3>${escapeHTML(user.username)}</h3>
        <label>Rôle
          <select id="user-role-${user.id}">
            ${Object.entries(roleNames).map(([role, name]) => `
              <option value="${role}" ${user.role === role ? "selected" : ""}>
                ${escapeHTML(name)}
              </option>
            `).join("")}
          </select>
        </label>
        <label class="checkbox-label">
          <input type="checkbox" id="user-active-${user.id}"
            ${user.active ? "checked" : ""}>
          Compte actif
        </label>
        <button class="primary-button" data-save-user="${user.id}">
          Enregistrer
        </button>
      </article>
    `).join("");

    $("accountsList").querySelectorAll("[data-save-user]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = Number(button.dataset.saveUser);
        const role = $("user-role-" + id).value;
        const active = $("user-active-" + id).checked;

        try {
          await api("/api/admin/users/" + id, {
            method: "PATCH",
            body: JSON.stringify({ role, active })
          });
          notify("Compte mis à jour.");
          renderAccounts();
        } catch (error) {
          notify(error.message, true);
        }
      });
    });
  } catch (error) {
    $("accountsList").innerHTML =
      `<div class="error-card">${escapeHTML(error.message)}</div>`;
  }
}

function renderSettings() {
  $("pageContent").innerHTML = `
    <div class="page-heading">
      <div><p class="eyebrow">ÉLYNDORIA</p><h2>Paramètres</h2></div>
    </div>
    <div class="welcome-card">
      <h3>Votre compte</h3>
      <p>Identifiant : ${escapeHTML(currentUser.username)}</p>
      <p>Rôle : ${escapeHTML(roleNames[currentUser.role])}</p>
      <p>État : Actif</p>
    </div>
  `;
}

async function renderPage() {
  const content = $("pageContent");

  if (currentPage === "dashboard") {
    renderDashboard();
  } else if (currentPage === "requests" && currentUser.role === "principal") {
    await renderRequests();
  } else if (currentPage === "accounts" && currentUser.role === "principal") {
    await renderAccounts();
  } else if (currentPage === "settings" && currentUser.role === "principal") {
    renderSettings();
  } else if (modules[currentPage]) {
    await renderRecordModule(currentPage);
  } else {
    content.innerHTML = "<p>Cette page n'est pas disponible.</p>";
  }
}

async function logout() {
  try {
    await api("/api/logout", { method: "POST" });
  } catch (error) {
    console.error(error);
  }

  window.location.href = "/";
}

async function initializeDashboard() {
  const dashboard = $("dashboard");
  const loading = $("dashboardLoading");

  try {
    const result = await api("/api/me");
    currentUser = result.user || result;

    if (!currentUser || !currentUser.role) {
      throw new Error("Compte non reconnu.");
    }

    $("welcomeTitle").textContent =
      "Bienvenue, " + currentUser.username;

    $("userRole").textContent =
      roleNames[currentUser.role] || "Espace scolaire";

    dashboard.hidden = false;
    loading.hidden = true;

    currentPage = "dashboard";
    renderNavigation();
    await renderPage();

    $("logoutButton").addEventListener("click", logout);

  } catch (error) {
    console.error("Erreur d'initialisation :", error);

    loading.innerHTML = `
      <div class="transition-logo">É</div>
      <h2>ÉLYNDORIA</h2>
      <p>${escapeHTML(error.message)}</p>
      <button onclick="location.reload()" class="primary-button">
        Réessayer
      </button>
      <button onclick="location.href='/'" class="secondary-button">
        Retour à la connexion
      </button>
    `;

    if (error.message.includes("401")) {
      window.location.href = "/";
    }
  }
}

document.addEventListener("DOMContentLoaded", initializeDashboard);
