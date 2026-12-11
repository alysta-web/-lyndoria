
const $ = (id) => document.getElementById(id);

let currentUser = null;

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...options
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Une erreur est survenue.");
  }

  return data;
}

function showMessage(id, message) {
  $(id).textContent = message;
}

function showLogin() {
  $("loginSection").hidden = false;
  $("registerSection").hidden = true;
  $("dashboard").hidden = true;
}

function showRegister() {
  $("loginSection").hidden = true;
  $("registerSection").hidden = false;
  $("dashboard").hidden = true;
}

function showDashboard(user) {
  currentUser = user;

  $("loginSection").hidden = true;
  $("registerSection").hidden = true;
  $("dashboard").hidden = false;

  $("welcomeTitle").textContent = "Bienvenue " + user.username;
  
  const roles = {
    eleve: "Élève",
    professeur: "Professeur",
    cpe: "CPE",
    principal: "Principal",
    pending: "Compte en attente"
  };

  $("userRole").textContent =
    "Espace : " + (roles[user.role] || user.role);

  const navigation = $("navigation");
  navigation.replaceChildren();

  const pages = [
    "Accueil",
    "Emploi du temps",
    "Notes",
    "Devoirs",
    "Cahier de textes",
    "Absences et retards",
    "Messagerie",
    "Agenda",
    "Documents",
    "Observations",
    "Sanctions",
    "Heures de colle"
  ];

  if (user.role === "principal") {
    pages.push("Administration des comptes");
  }

  pages.forEach((page) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = page;
    button.addEventListener("click", () => openPage(page));
    navigation.appendChild(button);
  });

  openPage("Accueil");
}

function openPage(page) {
  const content = $("pageContent");
  content.replaceChildren();

  const heading = document.createElement("h3");
  heading.textContent = page;
  content.appendChild(heading);

  if (page === "Accueil") {
    const message = document.createElement("p");
    message.textContent =
      "Bienvenue dans votre portail scolaire ÉLYNDORIA.";
    content.appendChild(message);
    return;
  }

  if (page === "Administration des comptes" &&
      currentUser.role === "principal") {
    loadUsers();
    return;
  }

  const message = document.createElement("p");
  message.textContent =
    "Ce module sera développé dans une prochaine étape. Aucune donnée fictive n'est affichée.";
  content.appendChild(message);
}

async function loadUsers() {
  const content = $("pageContent");
  const message = document.createElement("p");
  message.textContent = "Chargement des comptes...";
  content.appendChild(message);

  try {
    const data = await api("/api/admin/users");
    content.replaceChildren();

    const heading = document.createElement("h3");
    heading.textContent = "Gestion des comptes";
    content.appendChild(heading);

    data.users.forEach((user) => {
      const card = document.createElement("div");
      card.className = "user-card";

      const name = document.createElement("p");
      name.textContent =
        user.username + " — " + user.role;
      card.appendChild(name);

      const role = document.createElement("select");

      [
        ["pending", "En attente"],
        ["eleve", "Élève"],
        ["professeur", "Professeur"],
        ["cpe", "CPE"],
        ["principal", "Principal"]
      ].forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        role.appendChild(option);
      });

      role.value = user.role;
      card.appendChild(role);

      const active = document.createElement("input");
      active.type = "checkbox";
      active.checked = Boolean(user.active);

      const activeLabel = document.createElement("label");
      activeLabel.textContent = "Compte actif";
      activeLabel.appendChild(active);
      card.appendChild(activeLabel);

      const save = document.createElement("button");
      save.type = "button";
      save.textContent = "Enregistrer";

      save.addEventListener("click", async () => {
        try {
          await api("/api/admin/users/" + user.id, {
            method: "PATCH",
            body: JSON.stringify({
              role: role.value,
              active: active.checked
            })
          });

          alert("Compte mis à jour !");
          openPage("Administration des comptes");
        } catch (error) {
          alert(error.message);
        }
      });

      card.appendChild(save);
      content.appendChild(card);
    });
  } catch (error) {
    message.textContent = error.message;
  }
}

$("showRegister").addEventListener("click", showRegister);
$("showLogin").addEventListener("click", showLogin);

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const data = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("loginIdentifier").value.trim(),
        password: $("loginPassword").value
      })
    });

    showDashboard(data.user);
  } catch (error) {
    showMessage("loginMessage", error.message);
  }
});

$("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    await api("/api/register", {
      method: "POST",
      body: JSON.stringify({
        username: $("registerIdentifier").value.trim(),
        password: $("registerPassword").value
      })
    });

    showMessage(
      "registerMessage",
      "Demande envoyée ! Elle doit être validée par un Principal."
    );

    $("registerForm").reset();
  } catch (error) {
    showMessage("registerMessage", error.message);
  }
});

$("logoutButton").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
  } finally {
    currentUser = null;
    $("loginForm").reset();
    showLogin();
  }
});

async function checkSession() {
  try {
    const data = await api("/api/me");
    showDashboard(data.user);
  } catch {
    showLogin();
  }
}

checkSession();
