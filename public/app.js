
const API = {
  async request(url, options = {}) {
    const response = await fetch(url, {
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
};

let currentUser = null;

const $ = (selector) => document.querySelector(selector);

function showMessage(message, type = "error") {
  let box = $("#appMessage");

  if (!box) {
    box = document.createElement("div");
    box.id = "appMessage";
    box.setAttribute("role", "status");

    const target = $("#pageContent") || $("#loginSection");
    if (target) target.prepend(box);
  }

  if (box) {
    box.textContent = message;
    box.style.padding = "12px";
    box.style.marginBottom = "15px";
    box.style.borderRadius = "9px";
    box.style.background = type === "success" ? "#dff5e9" : "#fde8e8";
    box.style.color = type === "success" ? "#176b42" : "#a12626";
  }
}

function showSection(section) {
  ["#loginSection", "#registerSection", "#dashboard"].forEach(id => {
    const element = $(id);
    if (element) element.hidden = id !== section;
  });
}

function roleLabel(role) {
  const labels = {
    principal: "Principal",
    professeur: "Professeur",
    cpe: "CPE",
    eleve: "Élève"
  };

  return labels[role] || "Compte en attente";
}

function renderNavigation() {
  const navigation = $("#navigation");
  if (!navigation) return;

  const common = [
    ["Accueil", "home"],
    ["Emploi du temps", "timetable"],
    ["Agenda", "agenda"],
    ["Messagerie", "messages"],
    ["Documents", "documents"]
  ];

  const student = [
    ["Notes et moyennes", "grades"],
    ["Devoirs", "homework"],
    ["Absences et retards", "attendance"],
    ["Bulletins", "reports"]
  ];

  const teacher = [
    ["Classes", "classes"],
    ["Cahier de textes", "diary"],
    ["Notes", "grades"],
    ["Devoirs", "homework"],
    ["Absences", "attendance"]
  ];

  const cpe = [
    ["Vie scolaire", "attendance"],
    ["Observations", "observations"],
    ["Sanctions", "sanctions"],
    ["Heures de colle", "detentions"],
    ["Classes", "classes"]
  ];

  const principal = [
    ["Administration", "administration"],
    ["Gestion des comptes", "users"],
    ["Classes", "classes"],
    ["Notes", "grades"],
    ["Devoirs", "homework"],
    ["Absences", "attendance"],
    ["Observations", "observations"],
    ["Sanctions", "sanctions"],
    ["Heures de colle", "detentions"],
    ["Documents", "documents"]
  ];

  let items = [...common];

  if (currentUser.role === "eleve") items.push(...student);
  if (currentUser.role === "professeur") items.push(...teacher);
  if (currentUser.role === "cpe") items.push(...cpe);
  if (currentUser.role === "principal") items.push(...principal);

  navigation.replaceChildren();

  items.forEach(([label, page], index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.dataset.page = page;

    button.addEventListener("click", () => openPage(page));

    navigation.appendChild(button);

    if (index === 0) button.classList.add("active");
  });
}

function openPage(page) {
  const content = $("#pageContent");
  if (!content) return;

  document.querySelectorAll("#navigation button").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  const titles = {
    home: "Accueil",
    timetable: "Emploi du temps",
    agenda: "Agenda",
    messages: "Messagerie",
    documents: "Documents",
    grades: "Notes et moyennes",
    homework: "Devoirs",
    attendance: "Absences et retards",
    reports: "Bulletins",
    classes: "Classes",
    diary: "Cahier de textes",
    observations: "Observations",
    sanctions: "Sanctions",
    detentions: "Heures de colle",
    administration: "Administration",
    users: "Gestion des comptes"
  };

  content.replaceChildren();

  const heading = document.createElement("h2");
  heading.textContent = titles[page] || "ÉLYNDORIA";
  content.appendChild(heading);

  const message = document.createElement("p");
  message.textContent =
    page === "home"
      ? `Bienvenue dans votre espace ${roleLabel(currentUser.role)}.`
      : "Ce module sera développé dans une prochaine étape. Aucune donnée effective n'est affichée.";

  content.appendChild(message);
}

function showDashboard(user) {
  currentUser = user;

  showSection("#dashboard");

  const welcome = $("#welcomeTitle");
  const role = $("#userRole");

  if (welcome) {
    welcome.textContent = `Bienvenue ${user.name || user.username}`;
  }

  if (role) {
    role.textContent = roleLabel(user.role);
  }

  renderNavigation();
  openPage("home");
}

async function checkSession() {
  try {
    const data = await API.request("/api/me");

    if (data.user) {
      showDashboard(data.user);
    } else {
      showSection("#loginSection");
    }
  } catch {
    showSection("#loginSection");
  }
}

async function login(event) {
  event.preventDefault();

  const username = $("#loginUsername")?.value.trim();
  const password = $("#loginPassword")?.value;

  if (!username || !password) {
    showMessage("Remplis tous les champs.");
    return;
  }

  try {
    const data = await API.request("/api/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });

    showDashboard(data.user);
  } catch (error) {
    showMessage(error.message);
  }
}

async function register(event) {
  event.preventDefault();

  const username = $("#registerUsername")?.value.trim();
  const password = $("#registerPassword")?.value;
  const name = $("#registerName")?.value.trim();

  if (!username || !password) {
    showMessage("Remplis tous les champs obligatoires.");
    return;
  }

  try {
    await API.request("/api/register", {
      method: "POST",
      body: JSON.stringify({ username, password, name })
    });

    showMessage(
      "Demande envoyée. Un Principal devra valider ton compte.",
      "success"
    );

    showSection("#loginSection");
  } catch (error) {
    showMessage(error.message);
  }
}

async function logout() {
  try {
    await API.request("/api/logout", {
      method: "POST"
    });
  } catch (error) {
    showMessage(error.message);
  }

  currentUser = null;
  showSection("#loginSection");
}

function setupEvents() {
  $("#loginForm")?.addEventListener("submit", login);
  $("#registerForm")?.addEventListener("submit", register);
  $("#logoutButton")?.addEventListener("click", logout);

  $("#showRegister")?.addEventListener("click", () => {
    showSection("#registerSection");
  });

  $("#showLogin")?.addEventListener("click", () => {
    showSection("#loginSection");
  });
}

document.addEventListener("DOMContentLoaded", () => {
  setupEvents();
  checkSession();
});
