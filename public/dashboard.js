
const API = "";

let currentUser = null;
let currentPage = "dashboard";
let currentRecords = [];
let mySubjects = [];
let editingId = null;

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

const roleNames = {
  principal: "Principal",
  professeur: "Professeur",
  eleve: "Élève",
  parent: "Parent"
};

const subjects = [
  "Français",
  "Mathématiques",
  "Histoire-Géographie",
  "SVT",
  "Physique-Chimie",
  "Technologie",
  "Anglais",
  "Espagnol",
  "Allemand",
  "EPS",
  "Arts plastiques",
  "Éducation musicale",
  "Toutes les matières"
];

const navigation = {
  principal: [
    "dashboard", "requests", "students", "teachers",
    "classes", "timetable", "grades", "homework",
    "attendance", "detention", "observations",
    "messages", "agenda", "documents"
  ],
  professeur: [
    "dashboard", "timetable", "grades", "homework",
    "attendance", "detention", "observations",
    "messages", "agenda", "documents"
  ],
  eleve: [
    "dashboard", "timetable", "grades", "homework",
    "attendance", "detention", "agenda", "documents"
  ],
  parent: [
    "dashboard", "timetable", "grades", "homework",
    "attendance", "detention", "agenda", "documents"
  ]
};

const fields = {
  students: [
    ["name", "Nom et prénom"],
    ["username", "Identifiant"],
    ["class", "Classe"],
    ["parent", "Identifiant du parent"]
  ],
  teachers: [
    ["name", "Nom et prénom"],
    ["username", "Identifiant"],
    ["subject", "Matière enseignée", "subject"]
  ],
  classes: [
    ["name", "Nom de la classe"],
    ["level", "Niveau"]
  ],
  timetable: [
    ["class", "Classe"],
    ["day", "Jour"],
    ["time", "Horaire"],
    ["subject", "Matière"],
    ["teacher", "Professeur"],
    ["room", "Salle"]
  ],
  grades: [
    ["student", "Identifiant de l'élève"],
    ["subject", "Matière"],
    ["title", "Évaluation"],
    ["grade", "Note"],
    ["coefficient", "Coefficient"],
    ["date", "Date"]
  ],
  homework: [
    ["subject", "Matière", "subject"],
    ["title", "Titre du devoir"],
    ["description", "Consignes", "textarea"],
    ["class", "Classe concernée"],
    ["dueDate", "Date limite", "date"]
  ],
  attendance: [
    ["username", "Identifiant de l'élève"],
    ["date", "Date", "date"],
    ["status", "Statut"],
    ["reason", "Motif"]
  ],
  detention: [
    ["username", "Identifiant de l'élève"],
    ["date", "Date", "date"],
    ["time", "Horaire"],
    ["duration", "Durée"],
    ["reason", "Motif"]
  ],
  observations: [
    ["username", "Identifiant de l'élève"],
    ["date", "Date", "date"],
    ["description", "Observation", "textarea"]
  ],
  messages: [
    ["recipient", "Destinataire"],
    ["title", "Objet"],
    ["description", "Message", "textarea"]
  ],
  agenda: [
    ["title", "Titre"],
    ["date", "Date", "date"],
    ["description", "Description", "textarea"]
  ],
  documents: [
    ["title", "Nom du document"],
    ["description", "Description"],
    ["url", "Lien du document"]
  ]
};

const pageContent = document.getElementById("pageContent");
const navigationElement = document.getElementById("navigation");
const dashboardElement = document.getElementById("dashboard");
const loadingElement = document.getElementById("dashboardLoading");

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
    ...options,
    credentials: "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.error || "Une erreur est survenue.");
  }

  return result;
}

function showError(message) {
  loadingElement.hidden = false;
  loadingElement.innerHTML = `
    <div class="transition-logo">É</div>
    <h2>ÉLYNDORIA</h2>
    <p>${escapeHTML(message)}</p>
    <button onclick="location.reload()">Réessayer</button>
  `;
}

function showMessage(message) {
  const notice = document.createElement("p");
  notice.className = "success-message";
  notice.textContent = message;
  pageContent.prepend(notice);
}

function canWrite(module) {
  if (currentUser.role === "principal") return true;

  return currentUser.role === "professeur" &&
    ["grades", "homework", "detention",
     "observations", "messages", "documents"].includes(module);
}

function canDelete() {
  return currentUser.role === "principal";
}

async function loadMySubjects() {
  if (currentUser.role !== "professeur") {
    mySubjects = [];
    return;
  }

  const result = await api("/api/my-subjects");
  mySubjects = result.subjects || [];
}

function renderNavigation() {
  const items = navigation[currentUser.role] || [];

  navigationElement.innerHTML = items.map(item => {
    const label = item === "dashboard"
      ? "Accueil"
      : item === "requests"
        ? "Demandes de comptes"
        : moduleNames[item];

    return `
      <button
        type="button"
        class="nav-item ${currentPage === item ? "active" : ""}"
        data-page="${item}">
        ${escapeHTML(label)}
      </button>
    `;
  }).join("");

  navigationElement.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      currentPage = button.dataset.page;
      editingId = null;
      renderPage();
    });
  });
}

function renderDashboard() {
  pageContent.innerHTML = `
    <div class="page-heading">
      <p class="eyebrow">ÉLYNDORIA</p>
      <h2>Bienvenue dans votre espace scolaire</h2>
      <p>Connecté en tant que ${escapeHTML(roleNames[currentUser.role])}.</p>
    </div>

    <div class="dashboard-cards">
      ${navigation[currentUser.role]
        .filter(item => item !== "dashboard")
        .map(item => `
          <button class="module-card" data-open="${item}">
            <h3>${escapeHTML(item === "requests"
              ? "Demandes de comptes"
              : moduleNames[item])}</h3>
            <p>Accéder à cet espace</p>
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

function makeField(field, value = "") {
  const [name, label, type] = field;

  if (type === "subject") {
    const allowed = currentUser.role === "professeur" &&
      mySubjects.length &&
      !mySubjects.includes("Toutes les matières")
      ? mySubjects
      : subjects;

    return `
      <label class="form-field">
        ${escapeHTML(label)}
        <select name="${name}" required>
          <option value="">Choisir une matière</option>
          ${allowed.map(subject => `
            <option value="${escapeHTML(subject)}"
              ${value === subject ? "selected" : ""}>
              ${escapeHTML(subject)}
            </option>
          `).join("")}
        </select>
      </label>
    `;
  }

  if (type === "textarea") {
    return `
      <label class="form-field">
        ${escapeHTML(label)}
        <textarea name="${name}" rows="4">${escapeHTML(value)}</textarea>
      </label>
    `;
  }

  return `
    <label class="form-field">
      ${escapeHTML(label)}
      <input
        name="${name}"
        type="${type || "text"}"
        value="${escapeHTML(value)}"
        ${name === "title" ? "required" : ""}>
    </label>
  `;
}

function renderRecordCard(record, module) {
  const entries = Object.entries(record).filter(
    ([key]) => key !== "id"
  );

  return `
    <article class="record-card">
      ${entries.map(([key, value]) => `
        <p>
          <strong>${escapeHTML(key)} :</strong>
          ${escapeHTML(value)}
        </p>
      `).join("")}

      ${canWrite(module) ? `
        <button data-edit="${record.id}">Modifier</button>
      ` : ""}

      ${canDelete() ? `
        <button data-delete="${record.id}">Supprimer</button>
      ` : ""}
    </article>
  `;
}

function renderHomeworkBySubject(records) {
  const grouped = {};

  records.forEach(record => {
    const subject = record.subject || "Autres matières";

    if (!grouped[subject]) grouped[subject] = [];
    grouped[subject].push(record);
  });

  if (!records.length) {
    return "<p>Aucun devoir pour le moment.</p>";
  }

  return Object.keys(grouped)
    .sort((a, b) => a.localeCompare(b, "fr"))
    .map(subject => `
      <section class="homework-subject">
        <h2>${escapeHTML(subject)}</h2>

        <div class="homework-list">
          ${grouped[subject].map(record => `
            <article class="record-card">
              <h3>${escapeHTML(record.title || "Devoir")}</h3>
              <p>${escapeHTML(record.description || "")}</p>

              ${record.class ? `
                <p><strong>Classe :</strong>
                ${escapeHTML(record.class)}</p>
              ` : ""}

              ${record.dueDate ? `
                <p><strong>À rendre le :</strong>
                ${escapeHTML(record.dueDate)}</p>
              ` : ""}

              ${canWrite("homework") ? `
                <button data-edit="${record.id}">Modifier</button>
              ` : ""}

              ${canDelete() ? `
                <button data-delete="${record.id}">Supprimer</button>
              ` : ""}
            </article>
          `).join("")}
        </div>
      </section>
    `).join("");
}

async function renderRecordModule(module) {
  pageContent.innerHTML = "<p>Chargement...</p>";

  try {
    await loadMySubjects();

    currentRecords = await api("/api/records/" + module);

    let html = `
      <div class="page-heading">
        <h2>${escapeHTML(moduleNames[module])}</h2>
      </div>
    `;

    if (canWrite(module)) {
      const record = currentRecords.find(
        item => item.id === editingId
      );

      html += `
        <form id="recordForm" class="record-form">
          <h3>${record ? "Modifier" : "Ajouter"} une information</h3>

          ${(fields[module] || []).map(field =>
            makeField(field, record ? record[field[0]] : "")
          ).join("")}

          <button type="submit">
            ${record ? "Enregistrer les modifications" : "Ajouter"}
          </button>

          ${record ? `
            <button type="button" id="cancelEdit">Annuler</button>
          ` : ""}
        </form>
      `;
    }

    if (module === "homework") {
      html += renderHomeworkBySubject(currentRecords);
    } else {
      html += currentRecords.length
        ? currentRecords.map(record =>
            renderRecordCard(record, module)
          ).join("")
        : "<p>Aucune information disponible.</p>";
    }

    pageContent.innerHTML = html;

    const form = document.getElementById("recordForm");

    if (form) {
      form.addEventListener("submit", async event => {
        event.preventDefault();

        const data = Object.fromEntries(new FormData(form).entries());

        try {
          const editing = currentRecords.find(
            item => item.id === editingId
          );

          const url = editing
            ? `/api/records/${module}/${editingId}`
            : `/api/records/${module}`;

          await api(url, {
            method: editing ? "PATCH" : "POST",
            body: JSON.stringify(data)
          });

          editingId = null;
          showMessage("Enregistrement effectué avec succès.");
          await renderRecordModule(module);

        } catch (error) {
          alert(error.message);
        }
      });
    }

    document.getElementById("cancelEdit")?.addEventListener(
      "click", () => {
        editingId = null;
        renderRecordModule(module);
      }
    );

    pageContent.querySelectorAll("[data-edit]").forEach(button => {
      button.addEventListener("click", () => {
        editingId = Number(button.dataset.edit);
        renderRecordModule(module);
      });
    });

    pageContent.querySelectorAll("[data-delete]").forEach(button => {
      button.addEventListener("click", async () => {
        if (!confirm("Supprimer cette information ?")) return;

        try {
          await api(
            `/api/records/${module}/${button.dataset.delete}`,
            { method: "DELETE" }
          );

          await renderRecordModule(module);
        } catch (error) {
          alert(error.message);
        }
      });
    });

  } catch (error) {
    pageContent.innerHTML =
      `<p class="error-message">${escapeHTML(error.message)}</p>`;
  }
}

async function renderRequests() {
  pageContent.innerHTML = "<p>Chargement des demandes...</p>";

  try {
    const users = await api("/api/admin/users");
    const pending = users.filter(user => !user.active);

    if (!pending.length) {
      pageContent.innerHTML = `
        <h2>Demandes de comptes</h2>
        <p>Aucune demande en attente.</p>
      `;
      return;
    }

    pageContent.innerHTML = `
      <h2>Demandes de comptes</h2>

      ${pending.map(user => `
        <article class="record-card">
          <h3>${escapeHTML(user.username)}</h3>

          <label>
            Rôle
            <select id="role-${user.id}">
              <option value="eleve">Élève</option>
              <option value="parent">Parent</option>
              <option value="professeur">Professeur</option>
            </select>
          </label>

          <button type="button" data-approve="${user.id}">
            Valider le compte
          </button>

          <button type="button" data-reject="${user.id}">
            Refuser
          </button>
        </article>
      `).join("")}
    `;

    pageContent.querySelectorAll("[data-approve]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = Number(button.dataset.approve);
        const role = document.getElementById(`role-${id}`).value;

        try {
          await api(`/api/admin/users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ role, active: true })
          });

          await renderRequests();
          showMessage("Compte validé avec succès.");

        } catch (error) {
          alert(error.message);
        }
      });
    });

    pageContent.querySelectorAll("[data-reject]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = Number(button.dataset.reject);

        if (!confirm("Désactiver ce compte ?")) return;

        try {
          await api(`/api/admin/users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ active: false })
          });

          await renderRequests();
        } catch (error) {
          alert(error.message);
        }
      });
    });

  } catch (error) {
    pageContent.innerHTML =
      `<p class="error-message">${escapeHTML(error.message)}</p>`;
  }
}

async function renderPage() {
  renderNavigation();

  if (currentPage === "dashboard") {
    renderDashboard();
  } else if (currentPage === "requests") {
    await renderRequests();
  } else if (moduleNames[currentPage]) {
    await renderRecordModule(currentPage);
  }
}

async function initializeDashboard() {
  try {
    const result = await api("/api/me");

    currentUser = result.user;

    if (!currentUser) {
      throw new Error("Compte introuvable.");
    }

    document.getElementById("welcomeTitle").textContent =
      "Bienvenue " + currentUser.username;

    document.getElementById("userRole").textContent =
      roleNames[currentUser.role] || currentUser.role;

    loadingElement.hidden = true;
    dashboardElement.hidden = false;

    document.getElementById("logoutButton")
      .addEventListener("click", async () => {
        try {
          await api("/api/logout", { method: "POST" });
          location.href = "/";
        } catch (error) {
          alert(error.message);
        }
      });

    await renderPage();

  } catch (error) {
    showError(error.message);
  }
}

document.addEventListener(
  "DOMContentLoaded",
  initializeDashboard
);
