
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET doit être configuré dans Render.");
}

if (!process.env.DB_FILE) {
  console.warn("DB_FILE non configuré : utilisation de la base locale.");
}

const db = new Database(process.env.DB_FILE || "elyndoria.db");

app.set("trust proxy", 1);

app.use(express.json({ limit: "50kb" }));
app.use(express.urlencoded({ extended: false }));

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

const findUser = db.prepare(`
  SELECT * FROM users WHERE username = ?
`);

const createUser = db.prepare(`
  INSERT INTO users (username, password_hash, role, active)
  VALUES (?, ?, ?, ?)
`);

const allowedRoles = [
  "eleve",
  "professeur",
  "cpe",
  "principal",
  "pending"
];

// Création des comptes Principaux
async function createPrincipal(username, password) {
  if (!password) {
    throw new Error(
      `Mot de passe manquant pour le compte ${username}.`
    );
  }

  const existing = findUser.get(username);

  if (existing) {
    if (existing.role !== "principal") {
      throw new Error(
        `Le compte ${username} possède un rôle incorrect.`
      );
    }

    db.prepare(`
      UPDATE users SET active = 1 WHERE id = ?
    `).run(existing.id);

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

// Vérification de la connexion
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({
      error: "Connexion nécessaire."
    });
  }

  const user = db.prepare(`
    SELECT id, username, role, active
    FROM users
    WHERE id = ?
  `).get(req.session.userId);

  if (!user || !user.active) {
    return res.status(401).json({
      error: "Compte inactif."
    });
  }

  req.user = user;
  next();
}

// Vérification du rôle Principal
function requirePrincipal(req, res, next) {
  if (!req.user || req.user.role !== "principal") {
    return res.status(403).json({
      error: "Accès réservé au Principal."
    });
  }

  next();
}

// INSCRIPTION
app.post("/api/register", async (req, res) => {
  try {
    const username = String(
      req.body.username || ""
    ).trim();

    const password = String(
      req.body.password || ""
    );

    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
      return res.status(400).json({
        error: "Identifiant invalide."
      });
    }

    if (password.length < 12 || password.length > 200) {
      return res.status(400).json({
        error: "Le mot de passe doit contenir entre 12 et 200 caractères."
      });
    }

    if (findUser.get(username)) {
      return res.status(409).json({
        error: "Cet identifiant existe déjà."
      });
    }

    const hash = await bcrypt.hash(password, 12);

    createUser.run(
      username,
      hash,
      "pending",
      0
    );

    return res.status(201).json({
      message: "Demande envoyée. Attends la validation du Principal."
    });

  } catch (error) {
    console.error("Erreur inscription :", error);

    return res.status(500).json({
      error: "Erreur lors de l'inscription."
    });
  }
});

// CONNEXION
app.post("/api/login", async (req, res) => {
  try {
    const username = String(
      req.body.username || ""
    ).trim();

    const password = String(
      req.body.password || ""
    );

    const user = findUser.get(username);

    if (!user || !user.active) {
      return res.status(401).json({
        error: "Identifiants incorrects ou compte en attente."
      });
    }

    const valid = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!valid) {
      return res.status(401).json({
        error: "Identifiants incorrects."
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        console.error("Erreur session :", error);

        return res.status(500).json({
          error: "Impossible de créer la session."
        });
      }

      req.session.userId = user.id;

      req.session.save((saveError) => {
        if (saveError) {
          console.error("Erreur sauvegarde session :", saveError);

          return res.status(500).json({
            error: "Impossible de sauvegarder la session."
          });
        }

        return res.json({
          message: "Connexion réussie.",
          user: {
            id: user.id,
            username: user.username,
            role: user.role,
            active: Boolean(user.active)
          }
        });
      });
    });

  } catch (error) {
    console.error("Erreur connexion :", error);

    return res.status(500).json({
      error: "Erreur lors de la connexion."
    });
  }
});

// INFORMATIONS DU COMPTE CONNECTÉ
app.get("/api/me", requireLogin, (req, res) => {
  return res.json({
    id: req.user.id,
    username: req.user.username,
    role: req.user.role,
    active: Boolean(req.user.active)
  });
});

// DÉCONNEXION
app.post("/api/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        error: "Erreur lors de la déconnexion."
      });
    }

    res.clearCookie("elyndoria.sid");

    return res.json({
      message: "Déconnexion réussie."
    });
  });
});

// LISTE DES COMPTES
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

    return res.json(users.map(user => ({
      ...user,
      active: Boolean(user.active)
    })));
  }
);

// MODIFICATION DES COMPTES
app.patch(
  "/api/admin/users/:id",
  requireLogin,
  requirePrincipal,
  (req, res) => {
    try {
      const id = Number(req.params.id);

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          error: "Identifiant de compte invalide."
        });
      }

      const role = req.body.role;
      const active = req.body.active;

      if (
        role !== undefined &&
        !allowedRoles.includes(role)
      ) {
        return res.status(400).json({
          error: "Rôle invalide."
        });
      }

      if (
        active !== undefined &&
        typeof active !== "boolean"
      ) {
        return res.status(400).json({
          error: "Statut invalide."
        });
      }

      const target = db.prepare(`
        SELECT id, username, role, active
        FROM users
        WHERE id = ?
      `).get(id);

      if (!target) {
        return res.status(404).json({
          error: "Compte introuvable."
        });
      }

      const newRole = role ?? target.role;
      const newActive = active ?? Boolean(target.active);

      if (target.id === req.user.id) {
        if (newRole !== "principal" || !newActive) {
          return res.status(400).json({
            error: "Tu ne peux pas désactiver ton propre compte Principal."
          });
        }
      }

      const removesPrincipal =
        target.role === "principal" &&
        target.active &&
        (newRole !== "principal" || !newActive);

      if (removesPrincipal) {
        const principalCount = db.prepare(`
          SELECT COUNT(*) AS total
          FROM users
          WHERE role = 'principal' AND active = 1
        `).get().total;

        if (principalCount <= 1) {
          return res.status(400).json({
            error: "Il doit rester au moins un Principal actif."
          });
        }
      }

      db.prepare(`
        UPDATE users
        SET role = ?, active = ?
        WHERE id = ?
      `).run(
        newRole,
        newActive ? 1 : 0,
        id
      );

      return res.json({
        message: "Compte mis à jour."
      });

    } catch (error) {
      console.error("Erreur administration :", error);

      return res.status(500).json({
        error: "Erreur lors de la modification du compte."
      });
    }
  }
);

// FICHIERS DU SITE
app.use(express.static(
  path.join(__dirname, "public")
));

app.get("/", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// ROUTES INCONNUES DE L'API
app.use("/api", (req, res) => {
  res.status(404).json({
    error: "Route API introuvable."
  });
});

// DÉMARRAGE
initialize()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log("ÉLYNDORIA est démarré.");
    });
  })
  .catch((error) => {
    console.error("Erreur de démarrage :", error);
    process.exit(1);
  });
