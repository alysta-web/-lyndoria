
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const db = new Database(process.env.DB_FILE || "elyndoria.db");

const PORT = process.env.PORT || 3000;

if (!process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET doit être configuré dans Render.");
}

app.use(express.json({ limit: "50kb" }));
app.use(express.urlencoded({ extended: false }));

app.set("trust proxy", 1);

app.use(session({
  name: "elyndoria.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: "auto",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'pending',
    active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

const findUser = db.prepare(
  "SELECT * FROM users WHERE username = ?"
);

const createUser = db.prepare(`
  INSERT INTO users (username, password_hash, role, active)
  VALUES (?, ?, ?, ?)
`);

async function createPrincipal(username, password) {
  if (!password) {
    throw new Error("Mot de passe Principal manquant dans Render.");
  }

  const existing = findUser.get(username);

  if (existing) {
    if (existing.role !== "principal") {
      throw new Error("Compte Principal déjà présent avec un rôle incorrect.");
    }
    return;
  }

  const hash = await bcrypt.hash(password, 12);
  createUser.run(username, hash, "principal", 1);
}

async function initialize() {
  await createPrincipal(
    "l.sanchez",
    process.env.PRINCIPAL1_PASSWORD
  );

  await createPrincipal(
    "l.damain",
    process.env.PRINCIPAL2_PASSWORD
  );
}

function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Connexion nécessaire." });
  }

  const user = db.prepare(
    "SELECT id, username, role, active FROM users WHERE id = ?"
  ).get(req.session.userId);

  if (!user || !user.active) {
    return res.status(401).json({ error: "Compte inactif." });
  }

  req.user = user;
  next();
}

function requirePrincipal(req, res, next) {
  if (req.user.role !== "principal") {
    return res.status(403).json({
      error: "Accès réservé au Principal."
    });
  }

  next();
}

// Inscription : aucun rôle ne peut être choisi par l'utilisateur.
app.post("/api/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");

    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
      return res.status(400).json({
        error: "Identifiant invalide."
      });
    }

    if (password.length < 12 || password.length > 200) {
      return res.status(400).json({
        error: "Le mot de passe doit contenir au moins 12 caractères."
      });
    }

    if (findUser.get(username)) {
      return res.status(409).json({
        error: "Cet identifiant existe déjà."
      });
    }

    const hash = await bcrypt.hash(password, 12);

    createUser.run(username, hash, "pending", 0);

    res.status(201).json({
      message: "Demande envoyée. Attends la validation du Principal."
    });
  } catch (error) {
    res.status(500).json({ error: "Erreur lors de l'inscription." });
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
        error: "Identifiants incorrects ou compte en attente."
      });
    }

    const valid = await bcrypt.compare(password, user.password_hash);

    if (!valid) {
      return res.status(401).json({
        error: "Identifiants incorrects."
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        return res.status(500).json({ error: "Erreur de session." });
      }

      req.session.userId = user.id;

      res.json({
        message: "Connexion réussie.",
        user: {
          username: user.username,
          role: user.role
        }
      });
    });
  } catch (error) {
    res.status(500).json({ error: "Erreur de connexion." });
  }
});

// Informations du compte connecté
app.get("/api/me", requireLogin, (req, res) => {
  res.json({ user: req.user });
});

// Déconnexion
app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("elyndoria.sid");
    res.json({ message: "Déconnexion réussie." });
  });
});

// Liste des comptes : Principal uniquement
app.get(
  "/api/admin/users",
  requireLogin,
  requirePrincipal,
  (req, res) => {
    const users = db.prepare(`
      SELECT id, username, role, active, created_at
      FROM users
      ORDER BY id
    `).all();

    res.json({ users });
  }
);

// Validation et attribution des rôles : Principal uniquement
app.patch(
  "/api/admin/users/:id",
  requireLogin,
  requirePrincipal,
  (req, res) => {
    const role = req.body.role;
    const active = req.body.active;

    const allowedRoles = [
      "eleve",
      "professeur",
      "cpe",
      "principal",
      "pending"
    ];

    if (role !== undefined && !allowedRoles.includes(role)) {
      return res.status(400).json({ error: "Rôle invalide." });
    }

    if (active !== undefined && typeof active !== "boolean") {
      return res.status(400).json({ error: "Statut invalide." });
    }

    const target = db.prepare(
      "SELECT id, username FROM users WHERE id = ?"
    ).get(req.params.id);

    if (!target) {
      return res.status(404).json({ error: "Compte introuvable." });
    }

    if (target.id === req.user.id && role && role !== "principal") {
      return res.status(400).json({
        error: "Tu ne peux pas retirer ton propre rôle Principal."
      });
    }

    if (role !== undefined) {
      db.prepare("UPDATE users SET role = ? WHERE id = ?")
        .run(role, target.id);
    }

    if (active !== undefined) {
      db.prepare("UPDATE users SET active = ? WHERE id = ?")
        .run(active ? 1 : 0, target.id);
    }

    res.json({ message: "Compte mis à jour." });
  }
);

// Site
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

initialize()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log("Serveur ÉLYNDORIA démarré.");
    });
  })
  .catch((error) => {
    console.error("Erreur de démarrage :", error.message);
    process.exit(1);
  });
