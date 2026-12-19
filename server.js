
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", 1);

if (!process.env.SESSION_SECRET || !process.env.PRINCIPAL1_PASSWORD) {
  console.error("SESSION_SECRET et PRINCIPAL1_PASSWORD doivent être configurés dans Render.");
  process.exit(1);
}

const db = new Database(process.env.DB_FILE || "elyndoria.db");
db.pragma("foreign_keys = ON");
db.pragma("journal_mode = WAL");

app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false }));

app.use(session({
  name: "elyndoria.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  proxy: true,
  cookie: {
    httpOnly: true,
    secure: "auto",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 4
  }
}));

// Rôles
const roles = [
  "principal",
  "principal_adjoint",
  "cpe",
  "professeur",
  "eleve",
  "parent",
  "secretariat",
  "pending"
];

// Matières
const teacherSubjects = [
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

// Modules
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

// Lecture autorisée
const readPermissions = {
  principal: modules,
  principal_adjoint: modules,

  cpe: [
    "students", "classes", "attendance", "detention",
    "observations", "messages", "agenda", "documents"
  ],

  professeur: [
    "students", "classes", "timetable", "grades",
    "homework", "attendance", "detention",
    "observations", "messages", "agenda", "documents"
  ],

  eleve: [
    "timetable", "grades", "homework",
    "attendance", "detention", "agenda", "documents"
  ],

  parent: [
    "timetable", "grades", "homework",
    "attendance", "detention", "agenda", "documents"
  ],

  secretariat: [
    "students", "teachers", "classes", "attendance",
    "documents", "messages", "agenda"
  ]
};

// Création autorisée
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
    "students", "teachers", "classes",
    "attendance", "documents", "messages", "agenda"
  ]
};

// Modification autorisée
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
    "students", "teachers", "classes",
    "attendance", "documents", "messages", "agenda"
  ]
};

// Suppression autorisée
const deletePermissions = {
  principal: modules,
  principal_adjoint: modules,

  cpe: [
    "attendance", "detention", "observations"
  ],

  professeur: [],

  eleve: [],
  parent: [],

  secretariat: [
    "students", "teachers", "classes", "attendance"
  ]
};

// Création des tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'pending',
    active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS teacher_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS school_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module TEXT NOT NULL,
    data TEXT NOT NULL,
    created_by INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(created_by) REFERENCES users(id)
  );
`);

const findUser = db.prepare(
  "SELECT * FROM users WHERE username = ?"
);

const getUserById = db.prepare(
  "SELECT * FROM users WHERE id = ?"
);

// Création du Principal
async function createPrincipal() {
  const username = "l.sanchez";
  const password = process.env.PRINCIPAL1_PASSWORD;
  const existing = findUser.get(username);
  const hash = await bcrypt.hash(password, 12);

  if (existing) {
    db.prepare(`
      UPDATE users
      SET password_hash = ?, role = 'principal', active = 1
      WHERE username = ?
    `).run(hash, username);
  } else {
    db.prepare(`
      INSERT INTO users (username, password_hash, role, active)
      VALUES (?, ?, 'principal', 1)
    `).run(username, hash);
  }
}

// Informations publiques
function safeUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    active: Boolean(user.active)
  };
}

// Vérification de connexion
function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({
      error: "Connexion nécessaire."
    });
  }

  const user = getUserById.get(req.session.user.id);

  if (!user || !user.active) {
    return req.session.destroy(() => {
      res.status(401).json({
        error: "Votre compte est désactivé."
      });
    });
  }

  // Actualiser le rôle depuis la base de données
  req.session.user = safeUser(user);
  next();
}

// Vérification Principal
function requirePrincipal(req, res, next) {
  if (
    !req.session.user ||
    req.session.user.role !== "principal"
  ) {
    return res.status(403).json({
      error: "Accès réservé au Principal."
    });
  }

  next();
}

// Vérification du module
function checkModuleAccess(req, res, next) {
  const moduleName = req.params.module;
  const role = req.session.user.role;

  if (!modules.includes(moduleName)) {
    return res.status(404).json({
      error: "Module introuvable."
    });
  }

  if (!(readPermissions[role] || []).includes(moduleName)) {
    return res.status(403).json({
      error: "Tu n'as pas accès à ce module."
    });
  }

  next();
}

// Vérification création
function checkCreateAccess(req, res, next) {
  const moduleName = req.params.module;
  const role = req.session.user.role;

  if (!(createPermissions[role] || []).includes(moduleName)) {
    return res.status(403).json({
      error: "Tu ne peux pas ajouter d'informations dans ce module."
    });
  }

  next();
}

// Vérification modification
function checkUpdateAccess(req, res, next) {
  const moduleName = req.params.module;
  const role = req.session.user.role;

  if (!(updatePermissions[role] || []).includes(moduleName)) {
    return res.status(403).json({
      error: "Tu ne peux pas modifier ce module."
    });
  }

  next();
}

// Vérification suppression
function checkDeleteAccess(req, res, next) {
  const moduleName = req.params.module;
  const role = req.session.user.role;

  if (!(deletePermissions[role] || []).includes(moduleName)) {
    return res.status(403).json({
      error: "Tu ne peux pas supprimer dans ce module."
    });
  }

  next();
}

// Vérifier les données reçues
function validRecordData(data) {
  return (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    Object.keys(data).length > 0
  );
}

// Inscription
app.post("/api/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
      return res.status(400).json({
        error: "Identifiant invalide."
      });
    }

    if (password.length < 12 || password.length > 200) {
      return res.status(400).json({
        error: "Le mot de passe doit contenir au moins 12 caractères."
      });
    }

    const hash = await bcrypt.hash(password, 12);

    db.prepare(`
      INSERT INTO users (username, password_hash, role, active)
      VALUES (?, ?, 'pending', 0)
    `).run(username, hash);

    res.status(201).json({
      message: "Demande envoyée au Principal."
    });

  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({
        error: "Cet identifiant existe déjà."
      });
    }

    console.error(error);

    res.status(500).json({
      error: "Erreur pendant l'inscription."
    });
  }
});

// Connexion
app.post("/api/login", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    const user = findUser.get(username);

    if (!user || !user.active) {
      return res.status(401).json({
        error: "Compte introuvable ou non validé."
      });
    }

    const valid = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!valid) {
      return res.status(401).json({
        error: "Identifiant ou mot de passe incorrect."
      });
    }

    req.session.regenerate(error => {
      if (error) {
        console.error(error);

        return res.status(500).json({
          error: "Impossible de créer la session."
        });
      }

      req.session.user = safeUser(user);

      req.session.save(saveError => {
        if (saveError) {
          console.error(saveError);

          return res.status(500).json({
            error: "Impossible d'enregistrer la session."
          });
        }

        res.json({
          message: "Connexion réussie.",
          user: safeUser(user)
        });
      });
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Erreur pendant la connexion."
    });
  }
});

// Compte connecté
app.get("/api/me", requireLogin, (req, res) => {
  res.json({
    user: req.session.user
  });
});

// Déconnexion
app.post("/api/logout", (req, res) => {
  req.session.destroy(error => {
    if (error) {
      return res.status(500).json({
        error: "Erreur pendant la déconnexion."
      });
    }

    res.clearCookie("elyndoria.sid", {
      httpOnly: true,
      secure: "auto",
      sameSite: "lax"
    });

    res.json({
      message: "Déconnexion réussie."
    });
  });
});

// Liste des comptes
app.get("/api/admin/users", requirePrincipal, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, role, active, created_at
    FROM users
    ORDER BY created_at DESC
  `).all();

  res.json(users);
});

// Modifier un compte
app.patch("/api/admin/users/:id", requirePrincipal, (req, res) => {
  const id = Number(req.params.id);
  const role = String(req.body.role || "");
  const active = req.body.active;

  if (!Number.isInteger(id) || id < 1 || !roles.includes(role)) {
    return res.status(400).json({
      error: "Informations invalides."
    });
  }

  if (typeof active !== "boolean") {
    return res.status(400).json({
      error: "État du compte invalide."
    });
  }

  if (role === "principal" || id === req.session.user.id) {
    return res.status(403).json({
      error: "Modification de ce compte interdite."
    });
  }

  const result = db.prepare(`
    UPDATE users
    SET role = ?, active = ?
    WHERE id = ?
  `).run(role, active ? 1 : 0, id);

  if (!result.changes) {
    return res.status(404).json({
      error: "Compte introuvable."
    });
  }

  res.json({
    message: "Compte mis à jour."
  });
});

// Matières
app.get("/api/teacher-subjects", (req, res) => {
  res.json(teacherSubjects);
});

// Ajouter un profil professeur
app.post("/api/admin/teachers", requirePrincipal, (req, res) => {
  const firstName = String(req.body.firstName || "").trim();
  const lastName = String(req.body.lastName || "").trim();
  const username = String(req.body.username || "").trim();
  const subject = String(req.body.subject || "");

  if (
    !firstName ||
    !lastName ||
    !username ||
    !teacherSubjects.includes(subject)
  ) {
    return res.status(400).json({
      error: "Informations du professeur invalides."
    });
  }

  const user = findUser.get(username);

  if (!user || user.role !== "professeur" || !user.active) {
    return res.status(400).json({
      error: "Compte professeur actif introuvable."
    });
  }

  try {
    db.prepare(`
      INSERT INTO teacher_profiles
      (user_id, first_name, last_name, subject)
      VALUES (?, ?, ?, ?)
    `).run(user.id, firstName, lastName, subject);

    res.status(201).json({
      message: "Profil professeur créé."
    });

  } catch (error) {
    res.status(409).json({
      error: "Ce professeur possède déjà un profil."
    });
  }
});

// Liste des professeurs
app.get("/api/admin/teachers", requirePrincipal, (req, res) => {
  const teachers = db.prepare(`
    SELECT
      users.id,
      users.username,
      teacher_profiles.first_name,
      teacher_profiles.last_name,
      teacher_profiles.subject
    FROM users
    LEFT JOIN teacher_profiles
      ON users.id = teacher_profiles.user_id
    WHERE users.role = 'professeur'
    ORDER BY users.username
  `).all();

  res.json(teachers);
});

// Filtrer les enregistrements selon le rôle
function filterRecordsForUser(records, user) {
  if (["principal", "principal_adjoint", "cpe", "secretariat"].includes(user.role)) {
    return records;
  }

  if (user.role === "eleve") {
    return records.filter(record =>
      record.data.studentUsername === user.username
    );
  }

  if (user.role === "parent") {
    return records.filter(record =>
      record.data.parentUsername === user.username
    );
  }

  if (user.role === "professeur") {
    return records.filter(record =>
      record.created_by === user.id ||
      record.data.teacherUsername === user.username
    );
  }

  return [];
}

// Lire les données d'un module
app.get(
  "/api/records/:module",
  requireLogin,
  checkModuleAccess,
  (req, res) => {
    const records = db.prepare(`
      SELECT id, module, data, created_by, created_at
      FROM school_records
      WHERE module = ?
      ORDER BY id DESC
    `).all(req.params.module);

    const parsedRecords = records.map(record => ({
      id: record.id,
      module: record.module,
      data: JSON.parse(record.data),
      created_by: record.created_by,
      createdAt: record.created_at
    }));

    const filteredRecords = filterRecordsForUser(
      parsedRecords,
      req.session.user
    );

    res.json(filteredRecords.map(record => ({
      id: record.id,
      module: record.module,
      data: record.data,
      createdBy: record.created_by,
      createdAt: record.createdAt
    })));
  }
);

// Ajouter une donnée
app.post(
  "/api/records/:module",
  requireLogin,
  checkModuleAccess,
  checkCreateAccess,
  (req, res) => {
    const data = req.body;

    if (!validRecordData(data)) {
      return res.status(400).json({
        error: "Les informations sont invalides."
      });
    }

    try {
      const result = db.prepare(`
        INSERT INTO school_records
        (module, data, created_by)
        VALUES (?, ?, ?)
      `).run(
        req.params.module,
        JSON.stringify(data),
        req.session.user.id
      );

      res.status(201).json({
        message: "Enregistrement créé.",
        id: result.lastInsertRowid
      });

    } catch (error) {
      console.error(error);

      res.status(500).json({
        error: "Impossible d'enregistrer les informations."
      });
    }
  }
);

// Modifier une donnée
app.patch(
  "/api/records/:module/:id",
  requireLogin,
  checkModuleAccess,
  checkUpdateAccess,
  (req, res) => {
    const id = Number(req.params.id);
    const data = req.body;
    const user = req.session.user;

    if (
      !Number.isInteger(id) ||
      id < 1 ||
      !validRecordData(data)
    ) {
      return res.status(400).json({
        error: "Informations invalides."
      });
    }

    const record = db.prepare(`
      SELECT id, created_by
      FROM school_records
      WHERE id = ? AND module = ?
    `).get(id, req.params.module);

    if (!record) {
      return res.status(404).json({
        error: "Enregistrement introuvable."
      });
    }

    // Un professeur ne modifie que ses propres enregistrements.
    if (
      user.role === "professeur" &&
      record.created_by !== user.id
    ) {
      return res.status(403).json({
        error: "Tu ne peux modifier que tes propres enregistrements."
      });
    }

    const result = db.prepare(`
      UPDATE school_records
      SET data = ?
      WHERE id = ? AND module = ?
    `).run(
      JSON.stringify(data),
      id,
      req.params.module
    );

    if (!result.changes) {
      return res.status(404).json({
        error: "Enregistrement introuvable."
      });
    }

    res.json({
      message: "Enregistrement modifié."
    });
  }
);

// Supprimer une donnée
app.delete(
  "/api/records/:module/:id",
  requireLogin,
  checkModuleAccess,
  checkDeleteAccess,
  (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({
        error: "Identifiant invalide."
      });
    }

    const result = db.prepare(`
      DELETE FROM school_records
      WHERE id = ? AND module = ?
    `).run(id, req.params.module);

    if (!result.changes) {
      return res.status(404).json({
        error: "Enregistrement introuvable."
      });
    }

    res.json({
      message: "Enregistrement supprimé."
    });
  }
);

// Fichiers publics
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/dashboard.html", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "dashboard.html"));
});

// Gestion des erreurs
app.use((error, req, res, next) => {
  console.error("Erreur serveur :", error);

  res.status(500).json({
    error: "Une erreur interne est survenue."
  });
});

// Démarrage
createPrincipal()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log("ÉLYNDORIA 3.0 démarré sur le port " + PORT);
    });
  })
  .catch(error => {
    console.error("Erreur au démarrage :", error);
    process.exit(1);
  });
