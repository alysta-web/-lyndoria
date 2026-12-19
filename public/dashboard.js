
const API = "";

let currentUser = null;
let currentPage = "dashboard";
let editingId = null;
let currentRecords = [];

const moduleNames = {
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
  documents: "Documents"
};

const navigation = {
  principal: [
    ["dashboard", "Tableau de bord"],
    ["requests", "Demandes de comptes"],
    ...Object.entries(moduleNames),
    ["settings", "Administration"]
  ],
  principal_adjoint: [
    ["dashboard", "Tableau de bord"],
    ...Object.entries(moduleNames)
  ],
  cpe: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["classes", "Classes"],
    ["attendance", "Absences et retards"],
    ["detention", "Heures de colle"],
    ["observations", "Observations"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ],
  professeur: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["classes", "Classes"],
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
  eleve: [
    ["dashboard", "Tableau de bord"],
    ["timetable", "Emploi du temps"],
    ["grades", "Notes"],
    ["homework", "Devoirs"],
    ["attendance", "Absences"],
    ["detention", "Heures de colle"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ],
  parent: [
    ["dashboard", "Tableau de bord"],
    ["timetable", "Emploi du temps"],
    ["grades", "Notes"],
    ["homework", "Devoirs"],
    ["attendance", "Absences"],
    ["detention", "Heures de colle"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ],
  secretariat: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["teachers", "Professeurs"],
    ["classes", "Classes"],
    ["attendance", "Absences et retards"],
    ["messages", "Messagerie"],
    ["agenda", "Agenda"],
    ["documents", "Documents"]
  ]
};

const roleNames = {
  principal: "Principal",
  principal_adjoint: "Principal adjoint",
  cpe: "CPE",
  professeur: "Professeur",
  eleve: "Élève",
  parent: "Parent",
  secretariat: "Secrétariat",
  pending: "En attente"
};

const roleOptions = [
  ["eleve", "Élève"],
  ["parent", "Parent"],
  ["professeur", "Professeur"],
  ["cpe", "CPE"],
  ["principal_adjoint", "Principal adjoint"],
  ["secretariat", "Secrétariat"]
];

const subjects = [
  "Français", "Mathématiques", "Histoire-Géographie",
  "SVT", "Physique-Chimie", "Technologie",
  "Anglais", "Espagnol", "Allemand", "EPS",
  "Arts plastiques", "Éducation musicale",
  "Toutes les matières"
];

const fields = {
  students: [
    ["firstName", "Prénom"],
    ["lastName", "Nom"],
    ["className", "Classe"],
    ["username", "Identifiant du compte"]
  ],
  teachers: [
    ["firstName", "Prénom"],
    ["lastName", "Nom"],
    ["subject", "Matière", "select", subjects],
    ["username", "Identifiant du compte"]
  ],
  classes: [
    ["name", "Nom de la classe"],
    ["level", "Niveau"],
    ["schoolYear", "Année scolaire"]
  ],
  timetable: [
    ["className", "Classe"],
    ["day", "Jour", "select", ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"]],
    ["startTime", "Heure de début", "time"],
    ["endTime", "Heure de fin", "time"],
    ["subject", "Matière", "select", subjects],
    ["teacherName", "Professeur"],
    ["room", "Salle"]
  ],
  grades: [
    ["studentName", "Nom de l'élève"],
    ["className", "Classe"],
    ["subject", "Matière", "select", subjects],
    ["value", "Note sur 20", "number"],
    ["coefficient", "Coefficient", "number"],
    ["date", "Date", "date"],
    ["comment", "Commentaire", "textarea"]
  ],
  homework: [
    ["className", "Classe"],
    ["subject", "Matière", "select", subjects],
    ["title", "Titre"],
    ["description", "Consigne", "textarea"],
    ["dueDate", "Date de rendu", "date"]
  ],
  attendance: [
    ["studentName", "Nom de l'élève"],
    ["className", "Classe"],
    ["date", "Date", "date"],
    ["type", "Type", "select", ["Absence", "Retard"]],
    ["reason", "Motif", "textarea"]
  ],
  detention: [
    ["studentName", "Nom de l'élève"],
    ["className", "Classe"],
    ["date", "Date", "date"],
    ["time", "Heure", "time"],
    ["duration", "Durée en minutes", "number"],
    ["reason", "Motif", "textarea"]
  ],
  observations: [
    ["studentName", "Nom de l'élève"],
    ["className", "Classe"],
    ["date", "Date", "date"],
    ["category", "Catégorie", "select", ["Encouragement", "Remarque", "Comportement", "Travail", "Autre"]],
    ["content", "Observation", "textarea"]
  ],
  messages: [
    ["recipient", "Destinataire"],
    ["subject", "Objet"],
    ["content", "Message", "textarea"]
  ],
  agenda: [
    ["title", "Titre"],
    ["date", "Date", "date"],
    ["time", "Heure", "time"],
    ["description", "Description", "textarea"]
  ],
  documents: [
    ["title", "Nom du document"],
    ["category", "Catégorie"],
    ["link", "Lien du document"],
    ["description", "Description", "textarea"]
  ]
};

const pageContent = document.getElementById("pageContent");
const navigationElement = document.getElementById("navigation");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#039;"
  })[c]);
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

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.error || "Une erreur est survenue.");
  }

  return result;
}

function showError(message) {
  pageContent.innerHTML = `
    <section class="content-panel">
      <h2>Une erreur est survenue</h2>
      <p>${escapeHTML(message)}</p>
      <button onclick="renderPage()">Réessayer</button>
    </section>
  `;
}

function showMessage(message) {
  const old = document.getElementById("appMessage");
  if (old) old.remove();

  const notice = document.createElement("div");
  notice.id = "appMessage";
  notice.className = "app-notice";
  notice.textContent = message;
  pageContent.prepend(notice);

  setTimeout(() => notice.remove(), 3500);
}

function canWrite(moduleName) {
  const permissions = {
    principal: Object.keys(moduleNames),
    principal_adjoint: Object.keys(moduleNames),
    cpe: ["attendance", "detention", "observations", "messages", "agenda", "documents"],
    professeur: ["grades", "homework", "detention", "observations", "messages", "documents"],
    eleve: [],
    parent: [],
    secretariat: ["students", "teachers", "classes", "attendance", "documents", "messages", "agenda"]
  };

  return (permissions[currentUser.role] || []).includes(moduleName);
}

function canEdit(moduleName) {
  if (["principal", "principal_adjoint"].includes(currentUser.role)) return true;

  const permissions = {
    cpe: ["attendance", "detention", "observations", "messages", "agenda", "documents"],
    professeur: ["grades", "homework", "observations", "messages", "documents"],
    secretariat: ["students", "teachers", "classes", "attendance", "documents", "messages", "agenda"]
  };

  return (permissions[currentUser.role] || []).includes(moduleName);
}

function canDelete(moduleName) {
  if (["principal", "principal_adjoint"].includes(currentUser.role)) return true;

  const permissions = {
    cpe: ["attendance", "detention", "observations"],
    secretariat: ["students", "teachers", "classes", "attendance"]
  };

  return (permissions[currentUser.role] || []).includes(moduleName);
}

function renderNavigation() {
  const items = navigation[currentUser.role] || [];

  navigationElement.innerHTML = items.map(([id, label]) => `
    <button type="button"
      class="nav-link ${currentPage === id ? "active" : ""}"
      data-page="${id}">
      <span>${escapeHTML(label)}</span>
    </button>
  `).join("");

  navigationElement.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      currentPage = button.dataset.page;
      editingId = null;
      renderPage();
    });
  });
}

function renderDashboard() {
  const items = navigation[currentUser.role] || [];

  pageContent.innerHTML = `
    <div class="dashboard-intro">
      <p class="eyebrow">VOTRE ESPACE</p>
      <h2>Bienvenue sur ÉLYNDORIA</h2>
      <p>Retrouvez les fonctionnalités de votre espace scolaire.</p>
    </div>
    <div class="dashboard-grid">
      ${items.filter(item => item[0] !== "dashboard").map(([id, label]) => `
        <button class="module-card" data-open="${id}" type="button">
          <span class="module-card-title">${escapeHTML(label)}</span>
          <span class="module-card-arrow">→</span>
        </button>
      `).join("")}
    </div>
  `;

  pageContent.querySelectorAll("[data-open]").forEach(button => {
    button.addEventListener("click", () => {
      currentPage = button.dataset.open;
      renderPage();
    });
  });
}

function renderField(field, value = "") {
  const [name, label, type = "text", options = []] = field;

  if (type === "textarea") {
    return `
      <label class="form-field">
        <span>${escapeHTML(label)}</span>
        <textarea name="${name}" rows="3">${escapeHTML(value)}</textarea>
      </label>
    `;
  }

  if (type === "select") {
    return `
      <label class="form-field">
        <span>${escapeHTML(label)}</span>
        <select name="${name}" required>
          <option value="">Choisir...</option>
          ${options.map(option => `
            <option value="${escapeHTML(option)}" ${value === option ? "selected" : ""}>
              ${escapeHTML(option)}
            </option>
          `).join("")}
        </select>
      </label>
    `;
  }

  return `
    <label class="form-field">
      <span>${escapeHTML(label)}</span>
      <input type="${type}" name="${name}"
        value="${escapeHTML(value)}"
        ${type === "number" ? 'min="0" step="any"' : ""}
        required>
    </label>
  `;
}

function renderRecordCard(record, moduleName) {
  const data = record.data || {};

  const details = (fields[moduleName] || []).map(([key, label]) => {
    const value = data[key];
    if (value === undefined || value === null || value === "") return "";

    if (key === "link" && /^https?:\/\//i.test(String(value))) {
      return `<p><strong>${escapeHTML(label)} :</strong>
        <a href="${escapeHTML(value)}" target="_blank" rel="noopener noreferrer">Ouvrir le document</a></p>`;
    }

    return `<p><strong>${escapeHTML(label)} :</strong> ${escapeHTML(value)}</p>`;
  }).join("");

  const edit = canEdit(moduleName) && !(currentUser.role === "professeur" && moduleName === "detention");
  const remove = canDelete(moduleName);

  return `
    <article class="record-card">
      ${details || "<p>Aucune information.</p>"}
      ${(edit || remove) ? `
        <div class="record-actions">
          ${edit ? `<button type="button" data-edit="${record.id}">Modifier</button>` : ""}
          ${remove ? `<button type="button" data-delete="${record.id}">Supprimer</button>` : ""}
        </div>
      ` : ""}
    </article>
  `;
}

async function renderRecordModule(moduleName) {
  const title = moduleNames[moduleName];

  pageContent.innerHTML = `<h2>${escapeHTML(title)}</h2><p>Chargement...</p>`;

  try {
    currentRecords = await api("/api/records/" + moduleName);

    const editable = canWrite(moduleName);
    const recordBeingEdited = currentRecords.find(item => item.id === editingId);

    const formHTML = editable ? `
      <section class="module-form-panel">
        <h3>${editingId ? "Modifier une information" : "Ajouter une information"}</h3>
        <form id="recordForm" class="record-form">
          ${(fields[moduleName] || []).map(field =>
            renderField(field, recordBeingEdited ? recordBeingEdited.data[field[0]] : "")
          ).join("")}
          <div class="form-actions">
            <button type="submit" class="primary-button">
              ${editingId ? "Enregistrer" : "Ajouter"}
            </button>
            ${editingId ? `<button type="button" id="cancelEdit">Annuler</button>` : ""}
          </div>
        </form>
      </section>
    ` : "";

    const recordsHTML = currentRecords.length
      ? currentRecords.map(record => renderRecordCard(record, moduleName)).join("")
      : "<p class='empty-state'>Aucune information enregistrée pour le moment.</p>";

    pageContent.innerHTML = `
      <div class="module-heading">
        <div>
          <p class="eyebrow">ÉLYNDORIA • GESTION SCOLAIRE</p>
          <h2>${escapeHTML(title)}</h2>
          <p>${currentRecords.length} élément(s) enregistré(s)</p>
        </div>
      </div>
      ${formHTML}
      <section class="records-section">
        <h3>Informations enregistrées</h3>
        <div class="records-list">${recordsHTML}</div>
      </section>
    `;

    const form = document.getElementById("recordForm");

    if (form) {
      form.addEventListener("submit", async event => {
        event.preventDefault();

        const data = {};
        for (const [key, value] of new FormData(form).entries()) {
          data[key] = value.trim();
        }

        for (const key of ["value", "coefficient", "duration"]) {
          if (data[key] !== undefined && data[key] !== "") data[key] = Number(data[key]);
        }

        if (moduleName === "grades" &&
          (data.value < 0 || data.value > 20 || data.coefficient <= 0)) {
          alert("La note doit être entre 0 et 20 et le coefficient supérieur à zéro.");
          return;
        }

        if (moduleName === "detention" && data.duration <= 0) {
          alert("La durée doit être supérieure à zéro.");
          return;
        }

        try {
          if (editingId) {
            if (!canEdit(moduleName)) throw new Error("Modification interdite.");
            await api(`/api/records/${moduleName}/${editingId}`, {
              method: "PATCH",
              body: JSON.stringify(data)
            });
            editingId = null;
            showMessage("Modification enregistrée.");
          } else {
            await api(`/api/records/${moduleName}`, {
              method: "POST",
              body: JSON.stringify(data)
            });
            showMessage("Information ajoutée.");
          }
          renderRecordModule(moduleName);
        } catch (error) {
          alert(error.message);
        }
      });
    }

    document.getElementById("cancelEdit")?.addEventListener("click", () => {
      editingId = null;
      renderRecordModule(moduleName);
    });

    pageContent.querySelectorAll("[data-edit]").forEach(button => {
      button.addEventListener("click", () => {
        editingId = Number(button.dataset.edit);
        renderRecordModule(moduleName);
      });
    });

    pageContent.querySelectorAll("[data-delete]").forEach(button => {
      button.addEventListener("click", async () => {
        if (!canDelete(moduleName)) return;
        if (!confirm("Veux-tu vraiment supprimer cette information ?")) return;

        try {
          await api(`/api/records/${moduleName}/${button.dataset.delete}`, {
            method: "DELETE"
          });
          editingId = null;
          showMessage("Information supprimée.");
          renderRecordModule(moduleName);
        } catch (error) {
          alert(error.message);
        }
      });
    });

  } catch (error) {
    showError(error.message);
  }
}

async function renderRequests() {
  pageContent.innerHTML = "<h2>Demandes de comptes</h2><p>Chargement...</p>";

  try {
    const users = await api("/api/admin/users");
    const requests = users.filter(user => !user.active);

    pageContent.innerHTML = `
      <h2>Demandes de comptes</h2>
      <p>${requests.length} demande(s) en attente</p>
      <div class="records-list">
        ${requests.length ? requests.map(user => `
          <article class="record-card">
            <h3>${escapeHTML(user.username)}</h3>
            <p>Compte en attente de validation</p>
            <label class="form-field">
              <span>Attribuer un rôle</span>
              <select id="role-${user.id}">
                ${roleOptions.map(([value, label]) =>
                  `<option value="${value}">${label}</option>`
                ).join("")}
              </select>
            </label>
            <button type="button" data-approve="${user.id}">Valider le compte</button>
          </article>
        `).join("") : "<p class='empty-state'>Aucune demande en attente.</p>"}
      </div>
    `;

    pageContent.querySelectorAll("[data-approve]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.approve;
        const role = document.getElementById("role-" + id).value;

        try {
          await api("/api/admin/users/" + id, {
            method: "PATCH",
            body: JSON.stringify({ role, active: true })
          });
          showMessage("Compte validé.");
          renderRequests();
        } catch (error) {
          alert(error.message);
        }
      });
    });
  } catch (error) {
    showError(error.message);
  }
}

async function renderSettings() {
  pageContent.innerHTML = "<h2>Administration</h2><p>Chargement...</p>";

  try {
    const users = await api("/api/admin/users");

    pageContent.innerHTML = `
      <h2>Administration</h2>
      <p>Gestion des comptes du portail.</p>
      <div class="records-list">
        ${users.map(user => `
          <article class="record-card">
            <h3>${escapeHTML(user.username)}</h3>
            <p>Rôle : ${escapeHTML(roleNames[user.role] || user.role)}</p>
            <p>Statut : ${user.active ? "Actif" : "En attente"}</p>
            ${user.role !== "principal" ? `
              <label class="form-field">
                <span>Modifier le rôle</span>
                <select id="user-role-${user.id}">
                  ${roleOptions.map(([value, label]) => `
                    <option value="${value}" ${user.role === value ? "selected" : ""}>
                      ${label}
                    </option>
                  `).join("")}
                </select>
              </label>
              <button type="button" data-save-user="${user.id}">Enregistrer</button>
              <button type="button" data-toggle-user="${user.id}">
                ${user.active ? "Désactiver" : "Activer"}
              </button>
            ` : ""}
          </article>
        `).join("")}
      </div>
    `;

    pageContent.querySelectorAll("[data-save-user]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.saveUser;
        const role = document.getElementById("user-role-" + id).value;
        const user = users.find(item => item.id === Number(id));

        try {
          await api("/api/admin/users/" + id, {
            method: "PATCH",
            body: JSON.stringify({ role, active: Boolean(user.active) })
          });
          showMessage("Rôle modifié.");
          renderSettings();
        } catch (error) {
          alert(error.message);
        }
      });
    });

    pageContent.querySelectorAll("[data-toggle-user]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.toggleUser;
        const user = users.find(item => item.id === Number(id));

        try {
          await api("/api/admin/users/" + id, {
            method: "PATCH",
            body: JSON.stringify({
          
