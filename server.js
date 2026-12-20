
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

if (!process.env.SESSION_SECRET || !process.env.PRINCIPAL1_PASSWORD) {
  console.error("Variables SESSION_SECRET et PRINCIPAL1_PASSWORD manquantes.");
  process.exit(1);
}

app.use(session({
  name: "elyndoria.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000
  }
}));

// Conserver la même base de données.
const db = new Database(
  process.env.DB_FILE || path.join(__dirname, "elyndoria-v3.db")
);

db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'pending',
    active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS school_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

const roles = [
  "principal",
  "professeur",
  "eleve",
  "parent"
];

const modules = [
  "students",
  "teachers",
  "classes",
  "timetable",
  "grades",
  "homework",
  "attendance",
  "detention",
  "observations",
  "messages",
  "agenda",
  "documents"
];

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

const principal = db.prepare(
  "SELECT id FROM users WHERE username = ?"
).get("l.sanchez");

if (!principal) {
  const password = bcrypt.hashSync(
    process.env.PRINCIPAL1_PASSWORD,
    12
  );

  db.prepare(`
    INSERT INTO users (username, password, role, active)
    VALUES (?, ?, 'principal', 1)
  `).run("l.sanchez", password);
}

function getUser(id) {
  return db.prepare(`
    SELECT id, username, role, active
    FROM users
    WHERE id = ?
  `).get(id);
}

function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({
      error: "Vous devez vous connecter."
    });
  }

  const user = getUser(req.session.user.id);

  if (!user || !user.active) {
    return res.status(401).json({
      error: "Compte inactif ou introuvable."
    });
  }

  req.user = user;
  next();
}

function requirePrincipal(req, res, next) {
  if (req.user.role !== "principal") {
    return res.status(403).json({
      error: "Accès réservé au principal."
    });
  }

  next();
}

function validModule(module) {
  return modules.includes(module);
}

function canAccess(role, module) {
  if (role === "principal") return true;

  const permissions = {
    professeur: [
      "students", "teachers", "classes", "timetable",
      "grades", "homework", "attendance", "detention",
      "observations", "messages", "agenda", "documents"
    ],
    eleve: [
      "timetable", "grades", "homework",
      "attendance", "detention", "agenda", "documents"
    ],
    parent: [
      "timetable", "grades", "homework",
      "attendance", "detention", "agenda", "documents"
    ]
  };

  return (permissions[role] || []).includes(module);
}

function canWrite(role, module) {
  const permissions = {
    principal: modules,
    professeur: [
      "grades", "homework", "detention",
      "observations", "messages", "documents"
    ]
  };

  return (permissions[role] || []).includes(module);
}

function canEdit(role, module) {
  const permissions = {
    principal: modules,
    professeur: [
      "grades", "homework", "observations",
      "messages", "documents"
    ]
  };

  return (permissions[role] || []).includes(module);
}

function canDelete(role, module) {
  return role === "principal";
}

function getTeacherSubjects(username) {
  const records = db.prepare(`
    SELECT data FROM school_records
    WHERE module = 'teachers'
  `).all();

  return [...new Set(
    records.flatMap(record => {
      try {
        const data = JSON.parse(record.data);

        return data.username === username
          ? [data.subject]
          : [];
      } catch {
        return [];
      }
    }).filter(Boolean)
  )];
}

function parseRecord(record) {
  return {
    id: record.id,
    ...JSON.parse(record.data)
  };
}

function professorCanUseSubject(req, module, data) {
  if (
    req.user.role !== "professeur" ||
    !["grades", "homework"].includes(module)
  ) {
    return true;
  }

  const assigned = getTeacherSubjects(req.user.username);

  return assigned.includes("Toutes les matières") ||
    assigned.includes(data.subject);
}

function studentOrParentCanSee(user, data) {
  const identifiers = [
    data.username,
    data.identifiant,
    data.identifiant_eleve,
    data.identifiantEleve,
    data.identifiant_parent,
    data.identifiantParent,
    data.parent
  ];

  return identifiers.includes(user.username);
}

// INSCRIPTION
app.post("/api/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (username.length < 3 || password.length < 8) {
      return res.status(400).json({
        error: "Identifiant ou mot de passe invalide."
      });
    }

    const existing = db.prepare(
      "SELECT id FROM users WHERE username = ?"
    ).get(username);

    if (existing) {
      return res.status(409).json({
        error: "Cet identifiant existe déjà."
      });
    }

    const hash = await bcrypt.hash(password, 12);

    db.prepare(`
      INSERT INTO users (username, password, role, active)
      VALUES (?, ?, 'pending', 0)
    `).run(username, hash);

    res.json({
      success: true,
      message: "Demande envoyée au principal."
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Impossible de créer le compte."
    });
  }
});

// CONNEXION
app.post("/api/login", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    const user = db.prepare(
      "SELECT * FROM users WHERE username = ?"
    ).get(username);

    if (!user || !await bcrypt.compare(password, user.password)) {
      return res.status(401).json({
        error: "Identifiant ou mot de passe incorrect."
      });
    }

    if (!user.active) {
      return res.status(403).json({
        error: "Votre compte attend la validation du principal."
      });
    }

    await new Promise((resolve, reject) => {
      req.session.regenerate(error => {
        if (error) reject(error);
        else resolve();
      });
    });

    req.session.user = { id: user.id };

    await new Promise((resolve, reject) => {
      req.session.save(error => {
        if (error) reject(error);
        else resolve();
      });
    });

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        role: user.role
      }
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Erreur pendant la connexion."
    });
  }
});

// UTILISATEUR CONNECTÉ
app.get("/api/me", requireLogin, (req, res) => {
  res.json({ user: req.user });
});

// DÉCONNEXION
app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("elyndoria.sid");
    res.json({ success: true });
  });
});

// ADMINISTRATION DES COMPTES
app.get(
  "/api/admin/users",
  requireLogin,
  requirePrincipal,
  (req, res) => {
    const users = db.prepare(`
      SELECT id, username, role, active, created_at
      FROM users
      ORDER BY created_at DESC
    `).all();

    res.json(users);
  }
);

app.patch(
  "/api/admin/users/:id",
  requireLogin,
  requirePrincipal,
  (req, res) => {
    const id = Number(req.params.id);
    const user = db.prepare(
      "SELECT id, username, role FROM users WHERE id = ?"
    ).get(id);

    if (!user) {
      return res.status(404).json({
        error: "Utilisateur introuvable."
      });
    }

    if (user.role === "principal") {
      return res.status(403).json({
        error: "Modification du compte principal interdite."
      });
    }

    const role = req.body.role;
    const active = req.body.active;

    if (role !== undefined && !roles.includes(role)) {
      return res.status(400).json({
        error: "Rôle invalide."
      });
    }

    if (active !== undefined && typeof active !== "boolean") {
      return res.status(400).json({
        error: "Statut invalide."
      });
    }

    db.prepare(`
      UPDATE users
      SET role = ?, active = ?
      WHERE id = ?
    `).run(
      role || user.role,
      active === undefined ? 0 : Number(active),
      id
    );

    res.json({ success: true });
  }
);

// MATIÈRES DU PROFESSEUR
app.get("/api/my-subjects", requireLogin, (req, res) => {
  if (req.user.role !== "professeur") {
    return res.json({ subjects: [] });
  }

  res.json({
    subjects: getTeacherSubjects(req.user.username)
  });
});

// LECTURE DES MODULES
app.get("/api/records/:module", requireLogin, (req, res) => {
  const module = req.params.module;

  if (!validModule(module) || !canAccess(req.user.role, module)) {
    return res.status(403).json({
      error: "Accès interdit."
    });
  }

  let records = db.prepare(`
    SELECT * FROM school_records
    WHERE module = ?
    ORDER BY id DESC
  `).all(module).map(parseRecord);

  if (["eleve", "parent"].includes(req.user.role)) {
    records = records.filter(record =>
      studentOrParentCanSee(req.user, record)
    );
  }

  if (
    req.user.role === "professeur" &&
    ["grades", "homework"].includes(module)
  ) {
    const assigned = getTeacherSubjects(req.user.username);

    if (!assigned.includes("Toutes les matières")) {
      records = records.filter(record =>
        assigned.includes(record.subject)
      );
    }
  }

  res.json(records);
});

// AJOUT
app.post("/api/records/:module", requireLogin, (req, res) => {
  const module = req.params.module;

  if (
    !validModule(module) ||
    !canWrite(req.user.role, module)
  ) {
    return res.status(403).json({
      error: "Vous ne pouvez pas ajouter dans ce module."
    });
  }

  const data = req.body;

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return res.status(400).json({
      error: "Données invalides."
    });
  }

  if (!professorCanUseSubject(req, module, data)) {
    return res.status(403).json({
      error: "Cette matière ne vous est pas attribuée."
    });
  }

  const result = db.prepare(`
    INSERT INTO school_records (module, data)
    VALUES (?, ?)
  `).run(module, JSON.stringify(data));

  res.json({
    success: true,
    id: result.lastInsertRowid
  });
});

// MODIFICATION
app.patch(
  "/api/records/:module/:id",
  requireLogin,
  (req, res) => {
    const module = req.params.module;
    const id = Number(req.params.id);

    if (
      !validModule(module) ||
      !canEdit(req.user.role, module)
    ) {
      return res.status(403).json({
        error: "Modification interdite."
      });
    }

    const record = db.prepare(`
      SELECT * FROM school_records
      WHERE id = ? AND module = ?
    `).get(id, module);

    if (!record) {
      return res.status(404).json({
        error: "Information introuvable."
      });
    }

    const data = req.body;

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return res.status(400).json({
        error: "Données invalides."
      });
    }

    if (!professorCanUseSubject(req, module, data)) {
      return res.status(403).json({
        error: "Cette matière ne vous est pas attribuée."
      });
    }

    db.prepare(`
      UPDATE school_records
      SET data = ?
      WHERE id = ? AND module = ?
    `).run(JSON.stringify(data), id, module);

    res.json({ success: true });
  }
);

// SUPPRESSION
app.delete(
  "/api/records/:module/:id",
  requireLogin,
  (req, res) => {
    const module = req.params.module;
    const id = Number(req.params.id);

    if (
      !validModule(module) ||
      !canDelete(req.user.role, module)
    ) {
      return res.status(403).json({
        error: "Suppression interdite."
      });
    }

    const result = db.prepare(`
      DELETE FROM school_records
      WHERE id = ? AND module = ?
    `).run(id, module);

    if (!result.changes) {
      return res.status(404).json({
        error: "Information introuvable."
      });
    }

    res.json({ success: true });
  }
);

// FICHIERS DU SITE
app.use(express.static(path.join(__dirname, "public")));

app.get("/dashboard", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "dashboard.html"));
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ERREURS
app.use((error, req, res, next) => {
  console.error(error);

  res.status(500).json({
    error: "Une erreur interne est survenue."
  });
});

app.listen(PORT, () => {
  console.log(`ÉLYNDORIA démarré sur le port ${PORT}`);
});

                  <option value="${value}"
                    ${user.role === value ? "selected" : ""}>
                    ${escapeHTML(label)}
                  </option>
                `).join("")}
                </select>
              </label>
            ` : ""}

            <label class="form-field">
              <span>Statut du compte</span>
              <select id="active-${user.id}">
                <option value="true" ${user.active ? "selected" : ""}>
                  Actif
                </option>
                <option value="false" ${!user.active ? "selected" : ""}>
                  Inactif
                </option>
              </select>
            </label>

            ${user.role !== "principal" ? `
              <button type="button" data-save-user="${user.id}"
                class="primary-button">
                Enregistrer
              </button>
            ` : ""}
          </article>
        `).join("")}
      </div>
    `;

    pageContent.querySelectorAll("[data-save-user]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = Number(button.dataset.saveUser);
        const user = users.find(item => item.id === id);

        const role = document.getElementById(`role-${id}`).value;
        const active = document.getElementById(`active-${id}`).value === "true";

        try {
          await api(`/api/admin/users/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ role, active })
          });

          showMessage("Compte mis à jour.");
          await renderSettings();
        } catch (error) {
          alert(error.message);
        }
      });
    });

  } catch (error) {
    showError(error.message);
  }
}

async function renderPage() {
  renderNavigation();

  if (currentPage === "dashboard") {
    renderDashboard();
    return;
  }

  if (currentPage === "requests") {
    await renderRequests();
    return;
  }

  if (currentPage === "settings") {
    await renderSettings();
    return;
  }

  if (moduleNames[currentPage]) {
    await renderRecordModule(currentPage);
    return;
  }

  currentPage = "dashboard";
  renderDashboard();
}

async function initializeDashboard() {
  try {
    if (
      !pageContent ||
      !navigationElement ||
      !dashboardElement ||
      !loadingElement
    ) {
      throw new Error("Un élément du tableau de bord est introuvable.");
    }

    const result = await api("/api/me");

    if (!result.user) {
      throw new Error("Impossible de récupérer votre compte.");
    }

    currentUser = result.user;

    document.getElementById("welcomeTitle").textContent =
      `Bienvenue, ${currentUser.username}`;

    document.getElementById("userRole").textContent =
      roleNames[currentUser.role] || currentUser.role;

    await loadMySubjects();

    loadingElement.hidden = true;
    dashboardElement.hidden = false;

    document.getElementById("logoutButton")
      ?.addEventListener("click", async () => {
        try {
          await api("/api/logout", { method: "POST" });
          window.location.replace("/");
        } catch (error) {
          alert(error.message);
        }
      });

    await renderPage();

  } catch (error) {
    showError(error.message);
  }
}

document.addEventListener("DOMContentLoaded", initializeDashboard);
