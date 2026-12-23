
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const { Pool } = require("pg");
const path = require("path");

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL manquant dans Render.");
  process.exit(1);
}

if (!process.env.SESSION_SECRET) {
  console.error("SESSION_SECRET manquant dans Render.");
  process.exit(1);
}

if (!process.env.PRINCIPAL1_PASSWORD) {
  console.error("PRINCIPAL1_PASSWORD manquant dans Render.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  name: "elyndoria.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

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

const roles = ["principal", "professeur", "eleve", "parent"];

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

function validModule(module) {
  return modules.includes(module);
}

function parseRecord(record) {
  return {
    id: Number(record.id),
    ...(record.data || {})
  };
}

async function getUser(id) {
  const result = await pool.query(
    `SELECT id, username, role, active
     FROM users WHERE id = $1`,
    [id]
  );

  if (!result.rows.length) return null;

  const user = result.rows[0];

  return {
    id: Number(user.id),
    username: user.username,
    role: user.role,
    active: user.active
  };
}

async function requireLogin(req, res, next) {
  try {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Connexion nécessaire." });
    }

    const user = await getUser(req.session.userId);

    if (!user || !user.active) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: "Compte inactif." });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur du serveur." });
  }
}

function requirePrincipal(req, res, next) {
  if (!req.user || req.user.role !== "principal") {
    return res.status(403).json({ error: "Accès réservé au principal." });
  }

  next();
}

function canAccess(user, module) {
  if (user.role === "principal" || user.role === "professeur") {
    return true;
  }

  if (["eleve", "parent"].includes(user.role)) {
    return [
      "timetable",
      "grades",
      "homework",
      "attendance",
      "detention",
      "agenda",
      "documents"
    ].includes(module);
  }

  return false;
}

function canWrite(user, module) {
  if (user.role === "principal") return true;

  if (user.role === "professeur") {
    return [
      "grades",
      "homework",
      "detention",
      "observations",
      "messages",
      "documents"
    ].includes(module);
  }

  return false;
}

function canEdit(user, module) {
  if (user.role === "principal") return true;

  if (user.role === "professeur") {
    return [
      "grades",
      "homework",
      "observations",
      "messages",
      "documents"
    ].includes(module);
  }

  return false;
}

function canDelete(user) {
  return user.role === "principal";
}

async function getTeacherSubjects(username) {
  const result = await pool.query(
    `SELECT data
     FROM school_records
     WHERE module = 'teachers'
       AND data->>'username' = $1`,
    [username]
  );

  if (!result.rows.length) return [];

  const teacher = result.rows[0].data || {};
  const subject = teacher.subject || teacher.matiere || "";

  if (!subject) return [];

  if (subject === "Toutes les matières") {
    return subjects.filter(s => s !== "Toutes les matières");
  }

  return Array.isArray(subject) ? subject : [subject];
}

async function professorCanUseSubject(user, data) {
  if (user.role !== "professeur") return true;

  if (!["grades", "homework"].includes(data.module)) {
    return true;
  }

  const allowed = await getTeacherSubjects(user.username);

  return allowed.includes(data.subject);
}

// CORRECTION : les élèves sont recherchés avec data.student.
function studentOrParentCanSee(user, data) {
  if (!["eleve", "parent"].includes(user.role)) return true;

  const identifiers = [
    data.student,
    data.username,
    data.identifiant,
    data.identifiant_eleve,
    data.identifiantEleve,
    data.identifiant_parent,
    data.identifiantParent,
    data.parent
  ]
    .filter(Boolean)
    .map(value => String(value).trim().toLowerCase());

  return identifiers.includes(
    String(user.username).trim().toLowerCase()
  );
}

// Vérification et création des tables
async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.users (
      id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'pending',
      active BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.school_records (
      id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      module TEXT NOT NULL,
      owner_id BIGINT REFERENCES public.users(id),
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS school_records_module_idx
    ON public.school_records(module);
  `);

  const hash = await bcrypt.hash(
    process.env.PRINCIPAL1_PASSWORD,
    12
  );

  await pool.query(
    `INSERT INTO users (username, password_hash, role, active)
     VALUES ($1, $2, 'principal', TRUE)
     ON CONFLICT (username) DO NOTHING`,
    ["l.sanchez", hash]
  );

  console.log("Base de données Supabase connectée.");
}

// Inscription
app.post("/api/register", async (req, res) => {
  try {
    const { username, password } = req.body;

    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      username.trim().length < 3 ||
      password.length < 8
    ) {
      return res.status(400).json({
        error: "Identifiant ou mot de passe invalide."
      });
    }

    const cleanUsername = username.trim();

    const existing = await pool.query(
      "SELECT id FROM users WHERE username = $1",
      [cleanUsername]
    );

    if (existing.rows.length) {
      return res.status(409).json({
        error: "Cet identifiant existe déjà."
      });
    }

    const hash = await bcrypt.hash(password, 12);

    await pool.query(
      `INSERT INTO users (username, password_hash, role, active)
       VALUES ($1, $2, 'pending', FALSE)`,
      [cleanUsername, hash]
    );

    res.json({
      success: true,
      message: "Demande envoyée au principal."
    });
  } catch (error) {
    console.error(error);

    if (error.code === "23505") {
      return res.status(409).json({
        error: "Cet identifiant existe déjà."
      });
    }

    res.status(500).json({ error: "Erreur lors de l'inscription." });
  }
});

// Connexion
app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    const result = await pool.query(
      "SELECT * FROM users WHERE username = $1",
      [String(username || "").trim()]
    );

    if (!result.rows.length) {
      return res.status(401).json({
        error: "Identifiant ou mot de passe incorrect."
      });
    }

    const user = result.rows[0];

    const validPassword = await bcrypt.compare(
      String(password || ""),
      user.password_hash
    );

    if (!validPassword) {
      return res.status(401).json({
        error: "Identifiant ou mot de passe incorrect."
      });
    }

    if (!user.active || !roles.includes(user.role)) {
      return res.status(403).json({
        error: "Ton compte attend la validation du principal."
      });
    }

    req.session.regenerate(error => {
      if (error) {
        console.error(error);
        return res.status(500).json({ error: "Erreur de connexion." });
      }

      req.session.userId = Number(user.id);

      req.session.save(saveError => {
        if (saveError) {
          console.error(saveError);
          return res.status(500).json({ error: "Erreur de session." });
        }

        res.json({
          success: true,
          user: {
            id: Number(user.id),
            username: user.username,
            role: user.role,
            active: user.active
          }
        });
      });
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur de connexion." });
  }
});

// Utilisateur connecté
app.get("/api/me", requireLogin, (req, res) => {
  res.json({ user: req.user });
});

// Déconnexion
app.post("/api/logout", (req, res) => {
  req.session.destroy(error => {
    if (error) {
      return res.status(500).json({ error: "Erreur de déconnexion." });
    }

    res.clearCookie("elyndoria.sid");
    res.json({ success: true });
  });
});

// Demandes de comptes
app.get("/api/admin/users", requireLogin, requirePrincipal, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, username, role, active, created_at
       FROM users ORDER BY created_at DESC`
    );

    res.json(result.rows.map(user => ({
      id: Number(user.id),
      username: user.username,
      role: user.role,
      active: user.active,
      created_at: user.created_at
    })));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Impossible de charger les comptes." });
  }
});

// Validation et modification des comptes
app.patch("/api/admin/users/:id", requireLogin, requirePrincipal, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { role, active } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Identifiant invalide." });
    }

    const existing = await pool.query(
      "SELECT id, username FROM users WHERE id = $1",
      [id]
    );

    if (!existing.rows.length) {
      return res.status(404).json({ error: "Compte introuvable." });
    }

    if (existing.rows[0].username === "l.sanchez") {
      return res.status(403).json({
        error: "Le compte principal ne peut pas être modifié ici."
      });
    }

    if (role !== undefined && !roles.includes(role)) {
      return res.status(400).json({ error: "Rôle invalide." });
    }

    if (active !== undefined && typeof active !== "boolean") {
      return res.status(400).json({ error: "Statut invalide." });
    }

    const current = await pool.query(
      "SELECT role, active FROM users WHERE id = $1",
      [id]
    );

    await pool.query(
      `UPDATE users
       SET role = $1, active = $2
       WHERE id = $3`,
      [
        role !== undefined ? role : current.rows[0].role,
        active !== undefined ? active : current.rows[0].active,
        id
      ]
    );

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Impossible de modifier le compte." });
  }
});

// Matières du professeur connecté
app.get("/api/my-subjects", requireLogin, async (req, res) => {
  try {
    if (req.user.role !== "professeur") {
      return res.json({ subjects: [] });
    }

    const teacherSubjects = await getTeacherSubjects(req.user.username);

    res.json({ subjects: teacherSubjects });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Impossible de charger les matières." });
  }
});

// Lecture des modules
app.get("/api/records/:module", requireLogin, async (req, res) => {
  try {
    const module = req.params.module;

    if (!validModule(module)) {
      return res.status(404).json({ error: "Module introuvable." });
    }

    if (!canAccess(req.user, module)) {
      return res.status(403).json({ error: "Accès refusé." });
    }

    const result = await pool.query(
      `SELECT id, data
       FROM school_records
       WHERE module = $1
       ORDER BY created_at DESC`,
      [module]
    );

    let records = result.rows.map(parseRecord);

    if (["eleve", "parent"].includes(req.user.role)) {
      records = records.filter(record =>
        studentOrParentCanSee(req.user, record)
      );
    }

    if (
      req.user.role === "professeur" &&
      ["grades", "homework"].includes(module)
    ) {
      const allowed = await getTeacherSubjects(req.user.username);

      records = records.filter(record =>
        allowed.includes(record.subject)
      );
    }

    res.json(records);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Impossible de charger les données." });
  }
});

// Création d'un enregistrement
app.post("/api/records/:module", requireLogin, async (req, res) => {
  try {
    const module = req.params.module;

    if (!validModule(module)) {
      return res.status(404).json({ error: "Module introuvable." });
    }

    if (!canWrite(req.user, module)) {
      return res.status(403).json({ error: "Tu ne peux pas ajouter ici." });
    }

    const data = req.body;

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return res.status(400).json({ error: "Données invalides." });
    }

    if (
      req.user.role === "professeur" &&
      ["grades", "homework"].includes(module)
    ) {
      const allowed = await getTeacherSubjects(req.user.username);

      if (!allowed.includes(data.subject)) {
        return res.status(403).json({
          error: "Cette matière ne fait pas partie de tes matières attribuées."
        });
      }
    }

    const result = await pool.query(
      `INSERT INTO school_records (module, owner_id, data)
       VALUES ($1, $2, $3::jsonb)
       RETURNING id, data`,
      [module, req.user.id, JSON.stringify(data)]
    );

    res.status(201).json(parseRecord(result.rows[0]));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Impossible d'enregistrer les données." });
  }
});

// Modification d'un enregistrement
app.patch("/api/records/:module/:id", requireLogin, async (req, res) => {
  try {
    const module = req.params.module;
    const id = Number(req.params.id);

    if (!validModule(module) || !Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Demande invalide." });
    }

    if (!canEdit(req.user, module)) {
      return res.status(403).json({ error: "Modification interdite." });
    }

    const existing = await pool.query(
      `SELECT id, data
       FROM school_records
       WHERE id = $1 AND module = $2`,
      [id, module]
    );

    if (!existing.rows.length) {
      return res.status(404).json({ error: "Élément introuvable." });
    }

    const data = req.body;

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return res.status(400).json({ error: "Données invalides." });
    }

    if (
      req.user.role === "professeur" &&
      ["grades", "homework"].includes(module)
    ) {
      const allowed = await getTeacherSubjects(req.user.username);

      if (!allowed.includes(data.subject)) {
        return res.status(403).json({
          error: "Cette matière ne fait pas partie de tes matières attribuées."
        });
      }
    }

    const result = await pool.query(
      `UPDATE school_records
       SET data = $1::jsonb, updated_at = NOW()
       WHERE id = $2 AND module = $3
       RETURNING id, data`,
      [JSON.stringify(data), id, module]
    );

    res.json(parseRecord(result.rows[0]));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Impossible de modifier les données." });
  }
});

// Suppression : principal uniquement
app.delete("/api/records/:module/:id", requireLogin, async (req, res) => {
  try {
    const module = req.params.module;
    const id = Number(req.params.id);

    if (!validModule(module) || !Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Demande invalide." });
    }

    if (!canDelete(req.user)) {
      return res.status(403).json({
        error: "Seul le principal peut supprimer des données."
      });
    }

    const result = await pool.query(
      `DELETE FROM school_records
       WHERE id = $1 AND module = $2
       RETURNING id`,
      [id, module]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: "Élément introuvable." });
    }

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Impossible de supprimer les données." });
  }
});

// Fichiers du site
app.use(express.static(path.join(__dirname, "public")));

app.get("/dashboard", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "dashboard.html"));
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Démarrage
async function start() {
  try {
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`ÉLYNDORIA connecté à Supabase sur le port ${PORT}`);
    });
  } catch (error) {
    console.error("Erreur de démarrage :", error);
    process.exit(1);
  }
}

start();
