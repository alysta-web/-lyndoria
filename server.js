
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

const SESSION_SECRET = process.env.SESSION_SECRET;
const PRINCIPAL1_PASSWORD = process.env.PRINCIPAL1_PASSWORD;

if (!SESSION_SECRET || !PRINCIPAL1_PASSWORD) {
  console.error(
    "Configure SESSION_SECRET et PRINCIPAL1_PASSWORD dans Render."
  );
  process.exit(1);
}

app.use(session({
  name: "elyndoria.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

const db = new Database(
  process.env.DB_FILE || path.join(__dirname, "elyndoria-v3.db")
);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'pending',
    active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS school_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module TEXT NOT NULL,
    owner_id INTEGER,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(owner_id) REFERENCES users(id)
  );
`);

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

const readPermissions = {
  principal: modules,
  principal_adjoint: modules,

  cpe: [
    "students", "classes", "attendance", "detention",
    "observations", "messages", "agenda", "documents", "timetable"
  ],

  professeur: [
    "students", "classes", "timetable", "grades", "homework",
    "attendance", "detention", "observations", "messages",
    "agenda", "documents"
  ],

  eleve: [
    "timetable", "grades", "homework", "attendance",
    "detention", "observations", "messages", "agenda", "documents"
  ],

  parent: [
    "timetable", "grades", "homework", "attendance",
    "detention", "observations", "messages", "agenda", "documents"
  ],

  secretariat: [
    "students", "teachers", "classes", "attendance",
    "messages", "agenda", "documents"
  ]
};

const createPermissions = {
  principal: modules,
  principal_adjoint: modules,

  cpe: [
    "attendance", "detention", "observations",
    "messages", "agenda", "documents"
  ],

  professeur: [
    "grades", "homework", "detention",
    "observations", "messages", "documents"
  ],

  eleve: [],
  parent: [],

  secretariat: [
    "students", "teachers", "classes", "attendance",
    "messages", "agenda", "documents"
  ]
};

const updatePermissions = {
  principal: modules,
  principal_adjoint: modules,

  cpe: [
    "attendance", "detention", "observations",
    "messages", "agenda", "documents"
  ],

  professeur: [
    "grades", "homework", "observations",
    "messages", "documents"
  ],

  eleve: [],
  parent: [],

  secretariat: [
    "students", "teachers", "classes", "attendance",
    "messages", "agenda", "documents"
  ]
};

const deletePermissions = {
  principal: modules,
  principal_adjoint: modules,

  cpe: [
    "attendance", "detention", "observations",
    "messages", "agenda", "documents"
  ],

  professeur: [
    "grades", "homework", "observations"
  ],

  eleve: [],
  parent: [],

  secretariat: [
    "students", "teachers", "classes", "attendance"
  ]
};

function getUser(req) {
  return req.session.user || null;
}

function requireLogin(req, res, next) {
  const user = getUser(req);

  if (!user || !user.active) {
    return res.status(401).json({
      error: "Vous devez vous connecter."
    });
  }

  next();
}

function requirePrincipal(req, res, next) {
  const user = getUser(req);

  if (!user || user.role !== "principal") {
    return res.status(403).json({
      error: "Accès réservé au principal."
    });
  }

  next();
}

function validModule(module) {
  return modules.includes(module);
}

function canAccess(role, permissions, module) {
  return Array.isArray(permissions[role]) &&
    permissions[role].includes(module);
}

function parseRecord(row) {
  return {
    id: row.id,
    ...JSON.parse(row.data),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function getTeacherSubjects(username) {
  const rows = db.prepare(`
    SELECT data
    FROM school_records
    WHERE module = 'teachers'
  `).all();

  return [...new Set(
    rows
      .map(row => JSON.parse(row.data))
      .filter(teacher =>
        String(teacher.username || "").trim().toLowerCase() ===
        String(username).trim().toLowerCase()
      )
      .map(teacher => teacher.subject)
      .filter(subject => subjects.includes(subject))
  )];
}

function professorCanUseSubject(user, module, subject) {
  if (user.role !== "professeur") {
    return true;
  }

  if (!["homework", "grades"].includes(module)) {
    return true;
  }

  const assigned = getTeacherSubjects(user.username);

  return (
    assigned.includes("Toutes les matières") ||
    assigned.includes(subject)
  );
}

function studentOrParentCanSee(user, data) {
  const username = String(user.username).toLowerCase();

  const studentIds = [
    data.identifiant,
    data.identifiant_eleve,
    data.identifiantEleve,
    data.eleve,
    data.élève
  ]
    .filter(Boolean)
    .map(value => String(value).toLowerCase());

  const parentIds = [
    data.identifiant_parent,
    data.identifiantParent,
    data.parent
  ]
    .filter(Boolean)
    .map(value => String(value).toLowerCase());

  if (user.role === "eleve") {
    return studentIds.includes(username);
  }

  if (user.role === "parent") {
    return parentIds.includes(username);
  }

  return true;
}

async function createPrincipal() {
  const existing = db.prepare(
    "SELECT id FROM users WHERE username = ?"
  ).get("l.sanchez");

  if (!existing) {
    const hash = await bcrypt.hash(PRINCIPAL1_PASSWORD, 12);

    db.prepare(`
      INSERT INTO users (username, password_hash, role, active)
      VALUES (?, ?, 'principal', 1)
    `).run("l.sanchez", hash);

    console.log("Compte principal créé.");
  }
}

// INSCRIPTION
app.post("/api/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (username.length < 3 || username.length > 40) {
      return res.status(400).json({
        error: "Identifiant : entre 3 et 40 caractères."
      });
    }

    if (password.length < 10 || password.length > 200) {
      return res.status(400).json({
        error: "Le mot de passe doit contenir au moins 10 caractères."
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
      INSERT INTO users (username, password_hash, role, active)
      VALUES (?, ?, 'pending', 0)
    `).run(username, hash);

    res.status(201).json({
      message: "Demande envoyée au principal."
    });

  } catch (error) {
    console.error("Erreur inscription :", error);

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

    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({
        error: "Identifiant ou mot de passe incorrect."
      });
    }

    if (!user.active || user.role === "pending") {
      return res.status(403).json({
        error: "Votre compte attend la validation du principal."
      });
    }

    req.session.regenerate(error => {
      if (error) {
        console.error("Erreur session :", error);

        return res.status(500).json({
          error: "Impossible d'ouvrir la session."
        });
      }

      req.session.user = {
        id: user.id,
        username: user.username,
        role: user.role,
        active: true
      };

      req.session.save(saveError => {
        if (saveError) {
          console.error("Erreur sauvegarde session :", saveError);

          return res.status(500).json({
            error: "Impossible d'enregistrer la session."
          });
        }

        res.json({
          message: "Connexion réussie.",
          user: req.session.user
        });
      });
    });

  } catch (error) {
    console.error("Erreur connexion :", error);

    res.status(500).json({
      error: "Erreur pendant la connexion."
    });
  }
});

// UTILISATEUR CONNECTÉ
app.get("/api/me", requireLogin, (req, res) => {
  res.json({
    user: getUser(req)
  });
});

// DÉCONNEXION
app.post("/api/logout", requireLogin, (req, res) => {
  req.session.destroy(error => {
    if (error) {
      return res.status(500).json({
        error: "Impossible de fermer la session."
      });
    }

    res.clearCookie("elyndoria.sid", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax"
    });

    res.json({
      message: "Déconnexion réussie."
    });
  });
});

// COMPTES
app.get("/api/admin/users", requirePrincipal, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, role, active, created_at
    FROM users
    ORDER BY created_at DESC
  `).all();

  res.json(users);
});

app.patch("/api/admin/users/:id", requirePrincipal, (req, res) => {
  const id = Number(req.params.id);
  const role = String(req.body.role || "");
  const active = req.body.active;

  const allowedRoles = [
    "principal_adjoint",
    "cpe",
    "professeur",
    "eleve",
    "parent",
    "secretariat",
    "pending"
  ];

  if (
    !Number.isInteger(id) ||
    id < 1 ||
    !allowedRoles.includes(role) ||
    typeof active !== "boolean"
  ) {
    return res.status(400).json({
      error: "Données invalides."
    });
  }

  const target = db.prepare(
    "SELECT id, username, role FROM users WHERE id = ?"
  ).get(id);

  if (!target) {
    return res.status(404).json({
      error: "Compte introuvable."
    });
  }

  if (
    target.role === "principal" ||
    target.username === "l.sanchez"
  ) {
    return res.status(403).json({
      error: "Le compte principal ne peut pas être modifié."
    });
  }

  db.prepare(`
    UPDATE users
    SET role = ?, active = ?
    WHERE id = ?
  `).run(role, active ? 1 : 0, id);

  res.json({
    message: "Compte mis à jour."
  });
});

// MATIÈRES DU PROFESSEUR CONNECTÉ
app.get("/api/my-subjects", requireLogin, (req, res) => {
  const user = getUser(req);

  if (user.role !== "professeur") {
    return res.status(403).json({
      error: "Accès réservé aux professeurs."
    });
  }

  res.json({
    subjects: getTeacherSubjects(user.username)
  });
});

// LECTURE DES MODULES
app.get("/api/records/:module", requireLogin, (req, res) => {
  const module = req.params.module;
  const user = getUser(req);

  if (!validModule(module)) {
    return res.status(404).json({
      error: "Module inconnu."
    });
  }

  if (!canAccess(user.role, readPermissions, module)) {
    return res.status(403).json({
      error: "Accès refusé."
    });
  }

  const rows = db.prepare(`
    SELECT *
    FROM school_records
    WHERE module = ?
    ORDER BY id DESC
  `).all(module);

  let records = rows.map(parseRecord);

  if (user.role === "eleve" || user.role === "parent") {
    records = records.filter(record =>
      studentOrParentCanSee(user, record)
    );
  }

  if (
    user.role === "professeur" &&
    ["homework", "grades"].includes(module)
  ) {
    const assigned = getTeacherSubjects(user.username);

    records = records.filter(record =>
      assigned.includes("Toutes les matières") ||
      assigned.includes(record.subject)
    );
  }

  res.json(records);
});

// CRÉATION
app.post("/api/records/:module", requireLogin, (req, res) => {
  const module = req.params.module;
  const user = getUser(req);
  const data = req.body;

  if (!validModule(module)) {
    return res.status(404).json({
      error: "Module inconnu."
    });
  }

  if (!canAccess(user.role, createPermissions, module)) {
    return res.status(403).json({
      error: "Création interdite."
    });
  }

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return res.status(400).json({
      error: "Données invalides."
    });
  }

  if (
    !professorCanUseSubject(user, module, data.subject)
  ) {
    return res.status(403).json({
      error: "Cette matière ne vous est pas attribuée."
    });
  }

  const result = db.prepare(`
    INSERT INTO school_records (module, owner_id, data)
    VALUES (?, ?, ?)
  `).run(module, user.id, JSON.stringify(data));

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    ...data
  });
});

// MODIFICATION
app.patch("/api/records/:module/:id", requireLogin, (req, res) => {
  const module = req.params.module;
  const id = Number(req.params.id);
  const user = getUser(req);
  const data = req.body;

  if (!validModule(module)) {
    return res.status(404).json({
      error: "Module inconnu."
    });
  }

  if (!canAccess(user.role, updatePermissions, module)) {
    return res.status(403).json({
      error: "Modification interdite."
    });
  }

  if (
    !Number.isInteger(id) ||
    id < 1 ||
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return res.status(400).json({
      error: "Données invalides."
    });
  }

  if (
    !professorCanUseSubject(user, module, data.subject)
  ) {
    return res.status(403).json({
      error: "Cette matière ne vous est pas attribuée."
    });
  }

  const result = db.prepare(`
    UPDATE school_records
    SET data = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND module = ?
  `).run(JSON.stringify(data), id, module);

  if (!result.changes) {
    return res.status(404).json({
      error: "Fiche introuvable."
    });
  }

  res.json({
    id,
    ...data
  });
});

// SUPPRESSION
app.delete("/api/records/:module/:id", requireLogin, (req, res) => {
  const module = req.params.module;
  const id = Number(req.params.id);
  const user = getUser(req);

  if (!validModule(module)) {
    return res.status(404).json({
      error: "Module inconnu."
    });
  }

  if (!canAccess(user.role, deletePermissions, module)) {
    return res.status(403).json({
      error: "Suppression interdite."
    });
  }

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({
      error: "Identifiant invalide."
    });
  }

  const result = db.prepare(`
    DELETE FROM school_records
    WHERE id = ? AND module = ?
  `).run(id, module);

  if (!result.changes) {
    return res.status(404).json({
      error: "Fiche introuvable."
    });
  }

  res.json({
    message: "Fiche supprimée."
  });
});

// FICHIERS DU SITE
app.use(express.static(path.join(__dirname, "public")));

app.get("/dashboard", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "dashboard.html")
  );
});

app.get("/", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// ERREURS
app.use((err, req, res, next) => {
  console.error("Erreur serveur :", err);

  res.status(500).json({
    error: "Une erreur interne est survenue."
  });
});

// DÉMARRAGE
createPrincipal()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(
        `ÉLYNDORIA démarré sur le port ${PORT}`
      );
    });
  })
  .catch(error => {
    console.error(
      "Impossible de démarrer ÉLYNDORIA :",
      error
    );

    process.exit(1);
  });
