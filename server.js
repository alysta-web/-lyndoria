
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
    "ERREUR : configure SESSION_SECRET et PRINCIPAL1_PASSWORD dans Render."
  );
  process.exit(1);
}

app.use(
  session({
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
  })
);

// Base de données
const dbPath =
  process.env.DB_FILE || path.join(__dirname, "elyndoria-v3.db");

const db = new Database(dbPath);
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

const allModules = [...modules];

const readPermissions = {
  principal: allModules,
  principal_adjoint: allModules,
  cpe: [
    "students", "classes", "attendance", "detention",
    "observations", "messages", "agenda", "documents",
    "timetable"
  ],
  professeur: [
    "students", "classes", "timetable", "grades",
    "homework", "attendance", "detention",
    "observations", "messages", "agenda", "documents"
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
  principal: allModules,
  principal_adjoint: allModules,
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
    "students", "teachers", "classes",
    "attendance", "messages", "agenda", "documents"
  ]
};

const updatePermissions = {
  principal: allModules,
  principal_adjoint: allModules,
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
    "students", "teachers", "classes",
    "attendance", "messages", "agenda", "documents"
  ]
};

const deletePermissions = {
  principal: allModules,
  principal_adjoint: allModules,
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
    "students", "teachers", "classes",
    "attendance", "messages", "agenda", "documents"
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

function getUser(req) {
  return req.session.user || null;
}

function requireLogin(req, res, next) {
  if (!getUser(req)) {
    return res.status(401).json({
      error: "Vous devez vous connecter."
    });
  }
  next();
}

function requirePrincipal(req, res, next) {
  if (!getUser(req) || getUser(req).role !== "principal") {
    return res.status(403).json({
      error: "Accès réservé au principal."
    });
  }
  next();
}

function validModule(module) {
  return modules.includes(module);
}

function canAccess(role, permission, module) {
  return Array.isArray(permission[role]) &&
    permission[role].includes(module);
}

function parseRecord(row) {
  return {
    id: row.id,
    ...JSON.parse(row.data),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function studentOrParentCanSee(user, data) {
  const username = String(user.username).toLowerCase();

  const studentIds = [
    data.identifiant,
    data.identifiant_eleve,
    data.identifiantEleve,
    data.eleve,
    data.élève
  ].filter(Boolean).map(value => String(value).toLowerCase());

  const parentIds = [
    data.identifiant_parent,
    data.identifiantParent,
    data.parent
  ].filter(Boolean).map(value => String(value).toLowerCase());

  if (user.role === "eleve") {
    return studentIds.includes(username);
  }

  if (user.role === "parent") {
    return parentIds.includes(username);
  }

  return true;
}

// Création du compte principal
async function createPrincipal() {
  const existing = db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get("l.sanchez");

  if (!existing) {
    const hash = await bcrypt.hash(PRINCIPAL1_PASSWORD, 12);

    db.prepare(`
      INSERT INTO users (username, password_hash, role, active)
      VALUES (?, ?, ?, 1)
    `).run("l.sanchez", hash, "principal");

    console.log("Compte principal créé.");
  }
}

// Inscription : le rôle reste en attente.
// Seul le principal peut ensuite attribuer un rôle.
app.post("/api/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (username.length < 3 || username.length > 40) {
      return res.status(400).json({
        error: "Le nom d'utilisateur doit contenir entre 3 et 40 caractères."
      });
    }

    if (password.length < 10 || password.length > 200) {
      return res.status(400).json({
        error: "Le mot de passe doit contenir au moins 10 caractères."
      });
    }

    const existing = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get(username);

    if (existing) {
      return res.status(409).json({
        error: "Ce nom d'utilisateur existe déjà."
      });
    }

    const hash = await bcrypt.hash(password, 12);

    db.prepare(`
      INSERT INTO users (username, password_hash, role, active)
      VALUES (?, ?, 'pending', 0)
    `).run(username, hash);

    res.status(201).json({
      message: "Demande envoyée. Elle doit être validée par le principal."
    });
  } catch (error) {
    console.error("Erreur inscription :", error);
    res.status(500).json({ error: "Impossible de créer le compte." });
  }
});

// Connexion
app.post("/api/login", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    const user = db.prepare(`
      SELECT * FROM users WHERE username = ?
    `).get(username);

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

    req.session.regenerate((error) => {
      if (error) {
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

      res.json({
        message: "Connexion réussie.",
        user: req.session.user
      });
    });
  } catch (error) {
    console.error("Erreur connexion :", error);
    res.status(500).json({ error: "Erreur pendant la connexion." });
  }
});

// Utilisateur connecté
app.get("/api/me", requireLogin, (req, res) => {
  res.json({ user: getUser(req) });
});

// Déconnexion
app.post("/api/logout", requireLogin, (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        error: "Impossible de fermer la session."
      });
    }

    res.clearCookie("elyndoria.sid");
    res.json({ message: "Déconnexion réussie." });
  });
});

// Gestion des comptes : principal uniquement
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

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "Identifiant invalide." });
  }

  if (!allowedRoles.includes(role)) {
    return res.status(400).json({ error: "Rôle invalide." });
  }

  if (typeof active !== "boolean") {
    return res.status(400).json({ error: "État du compte invalide." });
  }

  const target = db.prepare(
    "SELECT id, username, role FROM users WHERE id = ?"
  ).get(id);

  if (!target) {
    return res.status(404).json({ error: "Compte introuvable." });
  }

  if (target.role === "principal" || target.username === "l.sanchez") {
    return res.status(403).json({
      error: "Le compte principal ne peut pas être modifié ici."
    });
  }

  db.prepare(`
    UPDATE users SET role = ?, active = ? WHERE id = ?
  `).run(role, active ? 1 : 0, id);

  res.json({ message: "Compte mis à jour." });
});

// Lecture des modules
app.get("/api/records/:module", requireLogin, (req, res) => {
  const module = req.params.module;
  const user = getUser(req);

  if (!validModule(module)) {
    return res.status(404).json({ error: "Module inconnu." });
  }

  if (!canAccess(user.role, readPermissions, module)) {
    return res.status(403).json({ error: "Accès refusé." });
  }

  const rows = db.prepare(`
    SELECT * FROM school_records
    WHERE module = ?
    ORDER BY id DESC
  `).all(module);

  let records = rows.map(parseRecord);

  if (user.role === "eleve" || user.role === "parent") {
    records = records.filter(record =>
      studentOrParentCanSee(user, record)
    );
  }

  res.json(records);
});

// Création d'une fiche
app.post("/api/records/:module", requireLogin, (req, res) => {
  const module = req.params.module;
  const user = getUser(req);
  const data = req.body;

  if (!validModule(module)) {
    return res.status(404).json({ error: "Module inconnu." });
  }

  if (!canAccess(user.role, createPermissions, module)) {
    return res.status(403).json({ error: "Création interdite." });
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return res.status(400).json({ error: "Données invalides." });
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

// Modification d'une fiche
app.patch("/api/records/:module/:id", requireLogin, (req, res) => {
  const module = req.params.module;
  const id = Number(req.params.id);
  const user = getUser(req);
  const data = req.body;

  if (!validModule(module)) {
    return res.status(404).json({ error: "Module inconnu." });
  }

  if (!canAccess(user.role, updatePermissions, module)) {
    return res.status(403).json({ error: "Modification interdite." });
  }

  if (!Number.isInteger(id) || id < 1 ||
      !data || typeof data !== "object" || Array.isArray(data)) {
    return res.status(400).json({ error: "Données invalides." });
  }

  const result = db.prepare(`
    UPDATE school_records
    SET data = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND module = ?
  `).run(JSON.stringify(data), id, module);

  if (result.changes === 0) {
    return res.status(404).json({ error: "Fiche introuvable." });
  }

  res.json({ id, ...data });
});

// Suppression d'une fiche
app.delete("/api/records/:module/:id", requireLogin, (req, res) => {
  const module = req.params.module;
  const id = Number(req.params.id);
  const user = getUser(req);

  if (!validModule(module)) {
    return res.status(404).json({ error: "Module inconnu." });
  }

  if (!canAccess(user.role, deletePermissions, module)) {
    return res.status(403).json({ error: "Suppression interdite." });
  }

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "Identifiant invalide." });
  }

  const result = db.prepare(`
    DELETE FROM school_records WHERE id = ? AND module = ?
  `).run(id, module);

  if (result.changes === 0) {
    return res.status(404).json({ error: "Fiche introuvable." });
  }

  res.json({ message: "Fiche supprimée." });
});

// Fichiers du site
app.use(express.static(path.join(__dirname, "public")));

app.get("/dashboard", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "dashboard.html"));
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Erreurs générales
app.use((err, req, res, next) => {
  console.error("Erreur serveur :", err);
  res.status(500).json({
    error: "Une erreur interne est survenue."
  });
});

// Démarrage
createPrincipal()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`ÉLYNDORIA démarré sur le port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Impossible de démarrer ÉLYNDORIA :", error);
    process.exit(1);
  });
