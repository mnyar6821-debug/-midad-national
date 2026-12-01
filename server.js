'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const Database = require('better-sqlite3');

const app = express();
const PORT = Number(process.env.PORT || 5000);
const JWT_SECRET = process.env.JWT_SECRET || '';

if (JWT_SECRET.length < 32) {
  throw new Error('يجب ضبط JWT_SECRET في إعدادات التطبيق بطول 32 محرفاً على الأقل.');
}

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, 'midad.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'teacher',
  school_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS schools (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT UNIQUE,
  directorate TEXT,
  complex_name TEXT,
  address TEXT,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  school_id INTEGER,
  grade TEXT,
  section TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  school_id INTEGER,
  subject TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE SET NULL
);
`);

const roles = ['ministry', 'directorate', 'complex', 'principal', 'guidance', 'teacher', 'parent', 'student'];

if (process.env.BOOTSTRAP_ADMIN === 'true') {
  const username = String(process.env.ADMIN_USERNAME || '').trim();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const fullName = String(process.env.ADMIN_NAME || 'مدير النظام').trim();
  if (!username || password.length < 16) {
    throw new Error('إنشاء المدير الأول يتطلب ADMIN_USERNAME و ADMIN_PASSWORD بطول 16 محرفاً على الأقل.');
  }
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (!existing) {
    db.prepare('INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)')
      .run(username, bcrypt.hashSync(password, 12), fullName, 'ministry');
    console.log('تم إنشاء حساب المدير الأول.');
  }
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'محاولات كثيرة. حاول مرة أخرى بعد قليل.' }
});

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'يرجى تسجيل الدخول.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT id, username, full_name, role, school_id, active FROM users WHERE id = ?').get(req.user.id);
    if (!user || !user.active) return res.status(401).json({ error: 'الحساب غير متاح.' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'جلسة الدخول غير صالحة. سجل الدخول مجدداً.' });
  }
}

function ministryOnly(req, res, next) {
  if (req.user.role !== 'ministry') return res.status(403).json({ error: 'ليست لديك صلاحية تنفيذ هذا الإجراء.' });
  next();
}

app.get('/api/status', (_req, res) => {
  res.json({ ok: true, name: 'مداد الوطني', version: '1.0.0' });
});

app.post('/api/auth/login', loginLimiter, (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) return res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور.' });

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !user.active || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
  }

  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '8h' });
  res.json({
    token,
    user: { id: user.id, username: user.username, full_name: user.full_name, role: user.role, school_id: user.school_id }
  });
});

app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

app.get('/api/dashboard', auth, (_req, res) => {
  const count = (table) => db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get().total;
  res.json({
    schools: count('schools'),
    students: count('students'),
    teachers: count('teachers'),
    users: count('users')
  });
});

app.get('/api/schools', auth, (req, res) => {
  const rows = db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id) AS students_count,
      (SELECT COUNT(*) FROM teachers t WHERE t.school_id = s.id) AS teachers_count
    FROM schools s ORDER BY s.id DESC LIMIT 1000
  `).all();
  res.json(rows);
});

app.post('/api/schools', auth, ministryOnly, (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم المدرسة مطلوب.' });
  try {
    const result = db.prepare(`
      INSERT INTO schools (name, code, directorate, complex_name, address, phone)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      name,
      body.code ? String(body.code).trim() : null,
      body.directorate ? String(body.directorate).trim() : null,
      body.complex_name ? String(body.complex_name).trim() : null,
      body.address ? String(body.address).trim() : null,
      body.phone ? String(body.phone).trim() : null
    );
    res.status(201).json({ id: result.lastInsertRowid, message: 'تمت إضافة المدرسة.' });
  } catch (error) {
    if (String(error.code || '').includes('CONSTRAINT')) return res.status(409).json({ error: 'رمز المدرسة مستخدم مسبقاً.' });
    res.status(500).json({ error: 'تعذر حفظ المدرسة.' });
  }
});

app.get('/api/users', auth, ministryOnly, (_req, res) => {
  const rows = db.prepare(`
    SELECT id, username, full_name, role, school_id, active, created_at
    FROM users ORDER BY id DESC LIMIT 1000
  `).all();
  res.json(rows);
});

app.post('/api/users', auth, ministryOnly, (req, res) => {
  const body = req.body || {};
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  const fullName = String(body.full_name || '').trim();
  const role = String(body.role || '');
  if (!username || !fullName || !roles.includes(role) || password.length < 12) {
    return res.status(400).json({ error: 'أدخل الاسم واسم المستخدم والدور، وكلمة مرور لا تقل عن 12 محرفاً.' });
  }
  try {
    const result = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, school_id)
      VALUES (?, ?, ?, ?, ?)
    `).run(username, bcrypt.hashSync(password, 12), fullName, role, body.school_id || null);
    res.status(201).json({ id: result.lastInsertRowid, message: 'تم إنشاء المستخدم.' });
  } catch (error) {
    if (String(error.code || '').includes('CONSTRAINT')) return res.status(409).json({ error: 'اسم المستخدم مستخدم مسبقاً.' });
    res.status(500).json({ error: 'تعذر إنشاء المستخدم.' });
  }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'المسار غير موجود.' }));

app.use(express.static(path.join(__dirname, 'public')));
app.get(/.*/, (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Midad server listening on ${PORT}`);
});
