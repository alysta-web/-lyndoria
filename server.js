
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// Configuration Render
app.set("trust proxy", 1);

// Vérification des variables Render
if (!process.env.SESSION_SECRET) {
  console.error("SESSION_SECRET manquant dans Render.");
  process.exit(1);
}

if (!process.env.PRINCIPAL1_PASSWORD) {
  console.error("PRINCIPAL1_PASSWORD manquant dans Render.");
  process.exit(1);
}

// Base de données
const db = new Database(process.env.DB_FILE || "elyndoria.db");

db.pragma("foreign_keys = ON");

app.use(express.json({ limit: "50kb" }));
app.use(express.urlencoded({ extended: false }));

// Sessions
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

// Rôles disponibles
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

// Création du compte Principal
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

// Vérification connexion
function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({
      error: "Connexion nécessaire."
    });
  }
  next();
}

// Vérification Principal
function requirePrincipal(req, res, next) {
  if (!req.session.user || req.session.user.role !== "principal") {
    return res.status(403).json({
      error: "Accès réservé au Principal."
    });
  }
  next();
}

// Informations publiques du compte
function safeUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    active: Boolean(user.active)
  };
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

    const valid = await bcrypt.compare(password, user.password_hash);

    if (!valid) {
      return res.status(401).json({
        error: "Identifiant ou mot de passe incorrect."
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        console.error(error);
        return res.status(500).json({
          error: "Impossible de créer la session."
        });
      }

      req.session.user = safeUser(user);

      req.session.save((saveError) => {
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

// Vérifier la session
app.get("/api/me", requireLogin, (req, res) => {
  res.json(req.session.user);
});

// Déconnexion
app.post("/api/logout", (req, res) => {
  req.session.destroy((error) => {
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

// Liste des matières
app.get("/api/teacher-subjects", (req, res) => {
  res.json(teacherSubjects);
});

// Ajouter un profil professeur
app.post("/api/admin/teachers", requirePrincipal, (req, res) => {
  const firstName = String(req.body.firstName || "").trim();
  const lastName = String(req.body.lastName || "").trim();
  const username = String(req.body.username || "").trim();
  const subject = String(req.body.subject || "");

  if (!firstName || !lastName || !username ||
      !teacherSubjects.includes(subject)) {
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

// Fichiers publics
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/dashboard.html", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "dashboard.html"));
});

// Démarrage
createPrincipal()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log("ÉLYNDORIA démarré sur le port " + PORT);
    });
  })
  .catch((error) => {
    console.error("Erreur au démarrage :", error);
    process.exit(1);
  });
