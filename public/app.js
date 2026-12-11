

  
const API = "";

const navigation = {
  Principal: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["teachers", "Professeurs"],
    ["classes", "Classes"],
    ["timetable", "Emploi du temps"],
    ["grades", "Notes"],
    ["homework", "Devoirs"],
    ["attendance", "Absences"],
    ["detention", "Heures de colle"],
    ["messages", "Messagerie"],
    ["settings", "Administration"]
  ],
  Professeur: [
    ["dashboard", "Tableau de bord"],
    ["timetable", "Emploi du temps"],
    ["homework", "Cahier de textes"],
    ["grades", "Notes"],
    ["attendance", "Absences"],
    ["messages", "Messagerie"]
  ],
  CPE: [
    ["dashboard", "Tableau de bord"],
    ["students", "Élèves"],
    ["attendance", "Absences"],
    ["detention", "Heures de colle"],
    ["messages", "Messagerie"]
  ],
  Élève: [
    ["dashboard", "Tableau de bord"],
    ["timetable", "Emploi du temps"],
    ["grades", "Mes notes"],
    ["homework", "Mes devoirs"],
    ["attendance", "Mes absences"],
    ["messages", "Messagerie"]
  ]
};

const labels = {
  dashboard: "Tableau de bord",
  students: "Gestion des élèves",
  teachers: "Gestion des professeurs",
  classes: "Gestion des classes",
  timetable: "Emploi du temps",
  grades: "Notes et moyennes",
  homework: "Cahier de textes",
  attendance: "Absences et retards",
  detention: "Heures de colle",
  messages: "Messagerie",
  settings: "Administration"
};

let currentUser = null;
let currentPage = "dashboard";

const $ = (selector) => document.querySelector(selector);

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
    throw new Error(data.message || data.error || "Une erreur est survenue.");
  }

  return data;
}

function showMessage(element, message, error = false) {
  if (!element) return;
  element.textContent = message;
  element.style.color = error ? "#c0392b" : "#16804a";
}

function showLogin() {
  $("#loginSection").style.display = "flex";
  $("#registerSection").style.display = "none";
  $("#dashboard").style.display = "none";
}

function showRegister() {
  $("#loginSection").style.display = "none";
  $("#registerSection").style.display = "flex";
  $("#dashboard").style.display = "none";
}

function showDashboard() {
  $("#loginSection").style.display = "none";
  $("#registerSection").style.display = "none";
  $("#dashboard").style.display = "flex";
}

function renderNavigation() {
  const nav = $("#navigation");
  nav.replaceChildren();

  const role = currentUser.role || "Élève";
  const pages = navigation[role] || navigation.Élève;

  pages.forEach(([key, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-button";
    button.textContent = label;
    button.classList.toggle("active", currentPage === key);

    button.addEventListener("click", () => {
      currentPage = key;
      renderNavigation();
      renderPage();
    });

    nav.appendChild(button);
  });
}

function createCard(title, description, action, callback) {
  const card = document.createElement("article");
  card.className = "school-card";

  const heading = document.createElement("h3");
  heading.textContent = title;

  const paragraph = document.createElement("p");
  paragraph.textContent = description;

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = action;
  button.addEventListener("click", callback);

  card.append(heading, paragraph, button);
  return card;
}

function renderPage() {
  const content = $("#pageContent");
  content.replaceChildren();

  const title = document.createElement("h2");
  title.textContent = labels[currentPage] || "ÉLYNDORIA";
  content.appendChild(title);

  if (currentPage === "dashboard") {
    const intro = document.createElement("p");
    intro.textContent = "Bienvenue dans votre espace scolaire ÉLYNDORIA.";
    content.appendChild(intro);

    const cards = document.createElement("div");
    cards.className = "cards-grid";

    const pages = navigation[currentUser.role] || navigation.Élève;

    pages.filter(([key]) => key !== "dashboard").forEach(([key, label]) => {
      cards.appendChild(
        createCard(
          label,
          "Accéder à ce module scolaire.",
          "Ouvrir",
          () => {
            currentPage = key;
            renderNavigation();
            renderPage();
          }
        )
      );
    });

    content.appendChild(cards);
    return;
  }

  const description = document.createElement("p");
  description.textContent =
    "Ce module sera relié à la base de données dans la prochaine étape. Aucune donnée fictive n'est affichée.";
  content.appendChild(description);

  if (currentUser.role === "Principal") {
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.textContent = "Ajouter une nouvelle entrée";
    addButton.addEventListener("click", () => {
      alert("Le formulaire de ce module sera ajouté lors de sa prochaine étape.");
    });
    content.appendChild(addButton);
  }
}

async function loadUser() {
  try {
    const data = await request("/api/me");
    currentUser = data.user;

    if (!currentUser) {
      showLogin();
      return;
    }

    $("#welcomeTitle").textContent =
      "Bienvenue, " + (currentUser.name || currentUser.username);

    $("#userRole").textContent = currentUser.role || "Élève";

    showDashboard();
    renderNavigation();
    renderPage();
  } catch {
    showLogin();
  }
}

$("#loginForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const message = $("#loginMessage");
  try {
    const data = await request("/api/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("#loginUsername").value.trim(),
        password: $("#loginPassword").value
      })
    });

    currentUser = data.user;
    await loadUser();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

$("#registerForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const message = $("#registerMessage");
  try {
    await request("/api/register", {
      method: "POST",
      body: JSON.stringify({
        name: $("#registerName").value.trim(),
        username: $("#registerUsername").value.trim(),
        password: $("#registerPassword").value
      })
    });

    showMessage(
      message,
      "Demande envoyée. Elle doit être validée par un Principal."
    );

    showLogin();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

$("#showRegister")?.addEventListener("click", showRegister);
$("#showLogin")?.addEventListener("click", showLogin);

$("#logoutButton")?.addEventListener("click", async () => {
  try {
    await request("/api/logout", { method: "POST" });
  } finally {
    currentUser = null;
    showLogin();
  }
});

loadUser();
