'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const helmet = require('helmet');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const Database = require('better-sqlite3');

const app = express();
const PORT = Number(process.env.PORT || 5000);
const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : 'midad-national-default-secret-key-2026-syria';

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
  directorate_id INTEGER,
  complex_id INTEGER,
  school_id INTEGER,
  teacher_id INTEGER,
  access_code TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS directorates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  governorate TEXT,
  created_by_user_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS complexes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  directorate_id INTEGER,
  area TEXT,
  created_by_user_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (directorate_id) REFERENCES directorates(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS schools (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  directorate_id INTEGER,
  complex_id INTEGER,
  directorate TEXT,
  complex_name TEXT,
  address TEXT,
  phone TEXT,
  created_by_user_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (directorate_id) REFERENCES directorates(id) ON DELETE SET NULL,
  FOREIGN KEY (complex_id) REFERENCES complexes(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  school_id INTEGER,
  subject TEXT,
  grade TEXT,
  section TEXT,
  created_by_user_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  student_code TEXT UNIQUE NOT NULL,
  parent_name TEXT,
  parent_code TEXT UNIQUE NOT NULL,
  teacher_id INTEGER,
  school_id INTEGER,
  grade TEXT,
  section TEXT,
  created_by_user_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE SET NULL,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('users', 'directorate_id', 'INTEGER');
ensureColumn('users', 'complex_id', 'INTEGER');
ensureColumn('users', 'school_id', 'INTEGER');
ensureColumn('users', 'teacher_id', 'INTEGER');
ensureColumn('users', 'access_code', 'TEXT');
ensureColumn('schools', 'directorate_id', 'INTEGER');
ensureColumn('schools', 'complex_id', 'INTEGER');
ensureColumn('students', 'parent_name', 'TEXT');
ensureColumn('students', 'teacher_id', 'INTEGER');

db.exec(`
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_access_code ON users(access_code) WHERE access_code IS NOT NULL;
`);

const defaultSettings = {
  show_prayer_times: 'true',
  prayer_city: 'حمص - المخرم',
  prayer_times: JSON.stringify({
    fajr: '05:10',
    dhuhr: '11:35',
    asr: '14:15',
    maghrib: '16:40',
    isha: '18:00'
  }),
  weather_mode: 'auto',
  weather_location: 'حمص',
  weather_lat: '34.7324',
  weather_lon: '36.7137',
  manual_weather_temp: '14°C',
  manual_weather_desc: 'غائم جزئياً'
};

for (const [key, value] of Object.entries(defaultSettings)) {
  db.prepare('INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)').run(key, value);
}

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM system_settings').all();
  const map = { ...defaultSettings };
  for (const row of rows) map[row.key] = row.value;
  let prayerTimes = {};
  try {
    prayerTimes = JSON.parse(map.prayer_times);
  } catch {
    prayerTimes = JSON.parse(defaultSettings.prayer_times);
  }
  return {
    show_prayer_times: map.show_prayer_times === 'true',
    prayer_city: map.prayer_city,
    prayer_times: prayerTimes,
    weather_mode: map.weather_mode === 'manual' ? 'manual' : 'auto',
    weather_location: map.weather_location,
    weather_lat: map.weather_lat,
    weather_lon: map.weather_lon,
    manual_weather_temp: map.manual_weather_temp,
    manual_weather_desc: map.manual_weather_desc
  };
}

function setSetting(key, value) {
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `).run(key, String(value));
}

function formatArabicDateInfo(timeZone = 'Asia/Damascus') {
  const now = new Date();
  return {
    day_name: new Intl.DateTimeFormat('ar-SY', { weekday: 'long', timeZone }).format(now),
    gregorian_date: new Intl.DateTimeFormat('ar-SY', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone
    }).format(now),
    hijri_date: new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone
    }).format(now)
  };
}

function mapWeatherCodeToArabic(code) {
  const c = Number(code);
  if (c === 0) return 'صحو';
  if ([1, 2].includes(c)) return 'غائم جزئياً';
  if (c === 3) return 'غائم';
  if ([45, 48].includes(c)) return 'ضباب';
  if ([51, 53, 55, 61, 63, 80, 81].includes(c)) return 'أمطار';
  if ([65, 82].includes(c)) return 'أمطار غزيرة';
  if ([71, 73, 75, 77, 85, 86].includes(c)) return 'ثلوج';
  if ([95, 96, 99].includes(c)) return 'عاصفة رعدية';
  return 'معتدل';
}

async function fetchLiveWeather(lat, lon) {
  if (typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code&timezone=auto`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const temp = data?.current?.temperature_2m;
    if (typeof temp !== 'number') return null;
    return {
      temp: `${Math.round(temp)}°C`,
      description: mapWeatherCodeToArabic(data?.current?.weather_code),
      source: 'live'
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const roles = ['ministry', 'directorate', 'complex', 'principal', 'teacher', 'parent'];

function generateCode(prefix = 'COD') {
  const cleanPrefix = String(prefix || 'COD')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3)
    .padEnd(3, 'X');
  return `${cleanPrefix}-${crypto.randomInt(100, 999)}`;
}

function generateUniqueCode(prefix = 'COD') {
  let code = generateCode(prefix);
  while (
    db.prepare('SELECT id FROM users WHERE UPPER(access_code) = ? OR UPPER(username) = ?').get(code, code) ||
    db.prepare('SELECT id FROM directorates WHERE UPPER(code) = ?').get(code) ||
    db.prepare('SELECT id FROM complexes WHERE UPPER(code) = ?').get(code) ||
    db.prepare('SELECT id FROM schools WHERE UPPER(code) = ?').get(code) ||
    db.prepare('SELECT id FROM teachers WHERE UPPER(code) = ?').get(code) ||
    db.prepare('SELECT id FROM students WHERE UPPER(student_code) = ? OR UPPER(parent_code) = ?').get(code, code)
  ) {
    code = generateCode(prefix);
  }
  return code;
}

function upsertCodeAccount({
  code,
  fullName,
  role,
  directorateId = null,
  complexId = null,
  schoolId = null,
  teacherId = null
}) {
  const normCode = String(code || '').trim().toUpperCase();
  const safeName = String(fullName || normCode).trim();
  if (!normCode) return;

  const existing = db.prepare('SELECT id FROM users WHERE UPPER(access_code) = ? OR UPPER(username) = ?').get(normCode, normCode);
  if (!existing) {
    db.prepare(`
      INSERT INTO users (
        username, password_hash, full_name, role,
        directorate_id, complex_id, school_id, teacher_id, access_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      normCode,
      bcrypt.hashSync(normCode, 12),
      safeName,
      role,
      directorateId,
      complexId,
      schoolId,
      teacherId,
      normCode
    );
  }
}

// الحسابات التجريبية الأساسية الستة
const defaultAccounts = [
  { code: 'CVH-123', fullName: 'مسؤول وزارة التربية', role: 'ministry' },
  { code: 'KOL-358', fullName: 'مسؤول مديرية التربية', role: 'directorate' },
  { code: 'MKM-410', fullName: 'مسؤول المجمع التربوي', role: 'complex' },
  { code: 'SCH-502', fullName: 'إدارة المدرسة', role: 'principal' },
  { code: 'CLS-609', fullName: 'معلم الصف والشعبة', role: 'teacher' },
  { code: 'PRT-774', fullName: 'ولي أمر', role: 'parent' }
];

for (const acc of defaultAccounts) {
  upsertCodeAccount(acc);
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'محاولات كثيرة. حاول مرة أخرى بعد قليل.' }
});

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'يرجى تسجيل الدخول بالرمز.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.prepare(`
      SELECT id, username, access_code, full_name, role,
        directorate_id, complex_id, school_id, teacher_id, active
      FROM users WHERE id = ?
    `).get(payload.id);
    if (!user || !user.active) return res.status(401).json({ error: 'الرمز غير متاح.' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'جلسة الدخول غير صالحة. أدخل الرمز مجدداً.' });
  }
}

function allowRoles(...allowed) {
  return (req, res, next) => {
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'هذا الإجراء غير متاح لاختصاصك الحالي.' });
    }
    next();
  };
}

app.get('/api/status', (_req, res) => {
  res.json({ ok: true, name: 'مداد الوطنية', version: '2.0.0' });
});

app.get('/api/public/topbar', async (_req, res) => {
  const settings = getAllSettings();
  const dateInfo = formatArabicDateInfo('Asia/Damascus');
  let weather = {
    location: settings.weather_location,
    temp: settings.manual_weather_temp,
    description: settings.manual_weather_desc,
    source: 'manual'
  };
  if (settings.weather_mode === 'auto') {
    const live = await fetchLiveWeather(settings.weather_lat, settings.weather_lon);
    if (live) weather = { location: settings.weather_location, ...live };
  }
  res.json({
    date: dateInfo,
    weather,
    prayer: {
      visible: settings.show_prayer_times,
      city: settings.prayer_city,
      times: settings.show_prayer_times ? settings.prayer_times : null
    }
  });
});

app.get('/api/settings', auth, allowRoles('ministry', 'directorate', 'complex'), (_req, res) => {
  res.json(getAllSettings());
});

app.put('/api/settings/prayer-weather', auth, allowRoles('ministry', 'directorate', 'complex'), (req, res) => {
  const body = req.body || {};
  const current = getAllSettings();
  if (typeof body.show_prayer_times === 'boolean') {
    setSetting('show_prayer_times', body.show_prayer_times ? 'true' : 'false');
  }
  if (typeof body.prayer_city === 'string' && body.prayer_city.trim()) {
    setSetting('prayer_city', body.prayer_city.trim());
  }
  if (body.prayer_times && typeof body.prayer_times === 'object') {
    const merged = { ...current.prayer_times };
    for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) {
      if (typeof body.prayer_times[k] === 'string' && body.prayer_times[k].trim()) {
        merged[k] = body.prayer_times[k].trim();
      }
    }
    setSetting('prayer_times', JSON.stringify(merged));
  }
  if (body.weather_mode === 'auto' || body.weather_mode === 'manual') {
    setSetting('weather_mode', body.weather_mode);
  }
  if (typeof body.weather_location === 'string' && body.weather_location.trim()) {
    setSetting('weather_location', body.weather_location.trim());
  }
  if (typeof body.manual_weather_temp === 'string' && body.manual_weather_temp.trim()) {
    setSetting('manual_weather_temp', body.manual_weather_temp.trim());
  }
  if (typeof body.manual_weather_desc === 'string' && body.manual_weather_desc.trim()) {
    setSetting('manual_weather_desc', body.manual_weather_desc.trim());
  }
  res.json({ message: 'تم حفظ الإعدادات بنجاح.', settings: getAllSettings() });
});

app.post('/api/auth/login', loginLimiter, (req, res) => {
  const rawCode = String(req.body?.code || req.body?.password || req.body?.username || '').trim();
  const requestedRole = String(req.body?.role || '').trim();
  if (!rawCode) return res.status(400).json({ error: 'أدخل الرمز الخاص باختصاصك.' });

  const upperCode = rawCode.toUpperCase();
  const user = db.prepare('SELECT * FROM users WHERE UPPER(access_code) = ? OR UPPER(username) = ?').get(upperCode, upperCode);
  if (!user || !user.active || (!bcrypt.compareSync(rawCode, user.password_hash) && !bcrypt.compareSync(upperCode, user.password_hash))) {
    return res.status(401).json({ error: 'الرمز غير صحيح.' });
  }
  if (requestedRole && roles.includes(requestedRole) && user.role !== requestedRole) {
    return res.status(403).json({ error: 'هذا الرمز تابع لاختصاص آخر. اختر الاختصاص الصحيح.' });
  }

  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '8h' });
  res.json({
    token,
    user: {
      id: user.id,
      access_code: user.access_code || user.username,
      full_name: user.full_name,
      role: user.role,
      directorate_id: user.directorate_id,
      complex_id: user.complex_id,
      school_id: user.school_id,
      teacher_id: user.teacher_id
    }
  });
});

app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

app.get('/api/dashboard', auth, (_req, res) => {
  const count = (table) => db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get().total;
  res.json({
    directorates: count('directorates'),
    complexes: count('complexes'),
    schools: count('schools'),
    teachers: count('teachers'),
    students: count('students')
  });
});

// 1) الوزارة تضيف المديريات التابعة لها
app.get('/api/directorates', auth, (req, res) => {
  if (req.user.role === 'directorate' && req.user.directorate_id) {
    return res.json(db.prepare('SELECT * FROM directorates WHERE id = ?').all(req.user.directorate_id));
  }
  res.json(db.prepare('SELECT * FROM directorates ORDER BY id DESC LIMIT 1000').all());
});

app.post('/api/directorates', auth, allowRoles('ministry'), (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم المديرية مطلوب.' });

  const code = generateUniqueCode('DIR');
  const governorate = body.governorate ? String(body.governorate).trim() : null;
  const info = db.prepare(`
    INSERT INTO directorates (name, code, governorate, created_by_user_id)
    VALUES (?, ?, ?, ?)
  `).run(name, code, governorate, req.user.id);

  upsertCodeAccount({
    code,
    fullName: `مديرية ${name}`,
    role: 'directorate',
    directorateId: info.lastInsertRowid
  });

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المديرية (${name}) وتوليد رمز الدخول: ${code}`
  });
});

// 2) كل مديرية تضيف المجمعات التابعة لها
app.get('/api/complexes', auth, (req, res) => {
  if (req.user.role === 'directorate' && req.user.directorate_id) {
    return res.json(
      db.prepare('SELECT * FROM complexes WHERE directorate_id = ? ORDER BY id DESC').all(req.user.directorate_id)
    );
  }
  if (req.user.role === 'complex' && req.user.complex_id) {
    return res.json(db.prepare('SELECT * FROM complexes WHERE id = ?').all(req.user.complex_id));
  }
  res.json(db.prepare('SELECT * FROM complexes ORDER BY id DESC LIMIT 1000').all());
});

app.post('/api/complexes', auth, allowRoles('directorate', 'ministry'), (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم المجمع التربوي مطلوب.' });

  const directorateId =
    req.user.role === 'directorate'
      ? req.user.directorate_id
      : (body.directorate_id ? Number(body.directorate_id) : null);

  if (req.user.role === 'directorate' && !directorateId) {
    return res.status(400).json({ error: 'حساب المديرية غير مرتبط بمديرية محددة.' });
  }

  const code = generateUniqueCode('CMP');
  const area = body.area ? String(body.area).trim() : null;
  const info = db.prepare(`
    INSERT INTO complexes (name, code, directorate_id, area, created_by_user_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(name, code, directorateId, area, req.user.id);

  upsertCodeAccount({
    code,
    fullName: `مجمع ${name}`,
    role: 'complex',
    directorateId,
    complexId: info.lastInsertRowid
  });

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المجمع (${name}) وتوليد رمز الدخول: ${code}`
  });
});

// 3) كل مجمع يضيف المدارس التابعة له
app.get('/api/schools', auth, (req, res) => {
  if (req.user.role === 'complex' && req.user.complex_id) {
    return res.json(
      db.prepare('SELECT * FROM schools WHERE complex_id = ? ORDER BY id DESC').all(req.user.complex_id)
    );
  }
  if (req.user.role === 'directorate' && req.user.directorate_id) {
    return res.json(
      db.prepare('SELECT * FROM schools WHERE directorate_id = ? ORDER BY id DESC').all(req.user.directorate_id)
    );
  }
  if (req.user.role === 'principal' && req.user.school_id) {
    return res.json(db.prepare('SELECT * FROM schools WHERE id = ?').all(req.user.school_id));
  }
  res.json(db.prepare('SELECT * FROM schools ORDER BY id DESC LIMIT 1000').all());
});

app.post('/api/schools', auth, allowRoles('complex', 'directorate', 'ministry'), (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم المدرسة مطلوب.' });

  const complexId =
    req.user.role === 'complex'
      ? req.user.complex_id
      : (body.complex_id ? Number(body.complex_id) : null);

  const complexRow = complexId
    ? db.prepare('SELECT id, name, directorate_id FROM complexes WHERE id = ?').get(complexId)
    : null;

  const directorateId =
    req.user.role === 'directorate'
      ? req.user.directorate_id
      : (complexRow?.directorate_id || (body.directorate_id ? Number(body.directorate_id) : null));

  const code = generateUniqueCode('SCH');
  const info = db.prepare(`
    INSERT INTO schools (
      name, code, directorate_id, complex_id, complex_name, address, phone, created_by_user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    name,
    code,
    directorateId,
    complexId,
    complexRow?.name || (body.complex_name ? String(body.complex_name).trim() : null),
    body.address ? String(body.address).trim() : null,
    body.phone ? String(body.phone).trim() : null,
    req.user.id
  );

  upsertCodeAccount({
    code,
    fullName: `مدرسة ${name}`,
    role: 'principal',
    directorateId,
    complexId,
    schoolId: info.lastInsertRowid
  });

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المدرسة (${name}) وتوليد رمز الدخول: ${code}`
  });
});

// 4) كل مدرسة تضيف المعلمين التابعين لها
app.get('/api/teachers', auth, (req, res) => {
  if (req.user.role === 'principal' && req.user.school_id) {
    return res.json(
      db.prepare('SELECT * FROM teachers WHERE school_id = ? ORDER BY id DESC').all(req.user.school_id)
    );
  }
  if (req.user.role === 'teacher' && req.user.teacher_id) {
    return res.json(db.prepare('SELECT * FROM teachers WHERE id = ?').all(req.user.teacher_id));
  }
  res.json(db.prepare('SELECT * FROM teachers ORDER BY id DESC LIMIT 1000').all());
});

app.post('/api/teachers', auth, allowRoles('principal', 'complex', 'directorate', 'ministry'), (req, res) => {
  const body = req.body || {};
  const fullName = String(body.full_name || '').trim();
  if (!fullName) return res.status(400).json({ error: 'اسم المعلم مطلوب.' });

  const schoolId =
    req.user.role === 'principal'
      ? req.user.school_id
      : (body.school_id ? Number(body.school_id) : null);

  if (req.user.role === 'principal' && !schoolId) {
    return res.status(400).json({ error: 'حساب المدرسة غير مرتبط بمدرسة محددة.' });
  }

  const schoolRow = schoolId
    ? db.prepare('SELECT id, directorate_id, complex_id FROM schools WHERE id = ?').get(schoolId)
    : null;

  const code = generateUniqueCode('CLS');
  const info = db.prepare(`
    INSERT INTO teachers (full_name, code, school_id, subject, grade, section, created_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    fullName,
    code,
    schoolId,
    body.subject ? String(body.subject).trim() : null,
    body.grade ? String(body.grade).trim() : null,
    body.section ? String(body.section).trim() : null,
    req.user.id
  );

  upsertCodeAccount({
    code,
    fullName: `المعلم ${fullName}`,
    role: 'teacher',
    directorateId: schoolRow?.directorate_id || null,
    complexId: schoolRow?.complex_id || null,
    schoolId,
    teacherId: info.lastInsertRowid
  });

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المعلم (${fullName}) وتوليد رمز الدخول: ${code}`
  });
});

// 5) كل معلم يضيف الطلاب التابعين له ويضيف مع الطالب ولي أمر الطالب
app.get('/api/students', auth, (req, res) => {
  if (req.user.role === 'parent') {
    return res.json(
      db.prepare('SELECT * FROM students WHERE UPPER(parent_code) = UPPER(?) ORDER BY id DESC').all(req.user.access_code || req.user.username)
    );
  }
  if (req.user.role === 'teacher' && req.user.teacher_id) {
    return res.json(
      db.prepare('SELECT * FROM students WHERE teacher_id = ? ORDER BY id DESC').all(req.user.teacher_id)
    );
  }
  if (req.user.role === 'principal' && req.user.school_id) {
    return res.json(
      db.prepare('SELECT * FROM students WHERE school_id = ? ORDER BY id DESC').all(req.user.school_id)
    );
  }
  res.json(db.prepare('SELECT * FROM students ORDER BY id DESC LIMIT 1000').all());
});

app.post('/api/students', auth, allowRoles('teacher', 'principal', 'complex', 'directorate', 'ministry'), (req, res) => {
  const body = req.body || {};
  const fullName = String(body.full_name || '').trim();
  if (!fullName) return res.status(400).json({ error: 'اسم الطالب مطلوب.' });

  const teacherId =
    req.user.role === 'teacher'
      ? req.user.teacher_id
      : (body.teacher_id ? Number(body.teacher_id) : null);

  const teacherRow = teacherId
    ? db.prepare('SELECT id, school_id, grade, section FROM teachers WHERE id = ?').get(teacherId)
    : null;

  const schoolId = teacherRow?.school_id || req.user.school_id || (body.school_id ? Number(body.school_id) : null);
  const parentName = body.parent_name ? String(body.parent_name).trim() : `ولي أمر ${fullName}`;
  const studentCode = generateUniqueCode('STD');
  const parentCode = generateUniqueCode('PRT');

  const info = db.prepare(`
    INSERT INTO students (
      full_name, student_code, parent_name, parent_code,
      teacher_id, school_id, grade, section, created_by_user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    fullName,
    studentCode,
    parentName,
    parentCode,
    teacherId,
    schoolId,
    body.grade ? String(body.grade).trim() : (teacherRow?.grade || null),
    body.section ? String(body.section).trim() : (teacherRow?.section || null),
    req.user.id
  );

  upsertCodeAccount({
    code: parentCode,
    fullName: parentName,
    role: 'parent',
    schoolId,
    teacherId
  });

  res.status(201).json({
    id: info.lastInsertRowid,
    student_code: studentCode,
    parent_code: parentCode,
    parent_name: parentName,
    message: `تمت إضافة الطالب (${fullName}) وولي الأمر (${parentName}) — رمز ولي الأمر: ${parentCode}`
  });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'المسار غير موجود.' }));

app.use(express.static(path.join(__dirname, 'public')));
app.get(/.*/, (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Midad server listening on ${PORT}`);
});
