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

ensureColumn('users', 'access_code', 'TEXT');
ensureColumn('students', 'parent_code', 'TEXT');
db.exec(`
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_access_code ON users(access_code) WHERE access_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_parent_code ON students(parent_code) WHERE parent_code IS NOT NULL;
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

const insertSetting = db.prepare(`
  INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)
`);
for (const [key, value] of Object.entries(defaultSettings)) {
  insertSetting.run(key, value);
}

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM system_settings').all();
  const map = { ...defaultSettings };
  for (const row of rows) {
    map[row.key] = row.value;
  }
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
  const dayName = new Intl.DateTimeFormat('ar-SY', { weekday: 'long', timeZone }).format(now);
  const gregorianDate = new Intl.DateTimeFormat('ar-SY', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone
  }).format(now);
  const hijriDate = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone
  }).format(now);

  return {
    day_name: dayName,
    gregorian_date: gregorianDate,
    hijri_date: hijriDate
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
    const code = data?.current?.weather_code;
    if (typeof temp !== 'number') return null;
    return {
      temp: `${Math.round(temp)}°C`,
      description: mapWeatherCodeToArabic(code),
      source: 'live'
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const roles = ['ministry', 'directorate', 'complex', 'principal', 'teacher', 'parent', 'guidance', 'student'];

const ROLE_PREFIXES = {
  ministry: 'MIN',
  directorate: 'DIR',
  complex: 'CMP',
  principal: 'SCH',
  teacher: 'CLS',
  parent: 'PRT',
  guidance: 'GUD',
  student: 'STD'
};

function generateCode(prefix = 'COD') {
  const cleanPrefix = String(prefix || 'COD')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3)
    .padEnd(3, 'X');
  const num = crypto.randomInt(100, 999);
  return `${cleanPrefix}-${num}`;
}

function upsertCodeAccount({ code, fullName, role, schoolId = null }) {
  const normCode = String(code || '').trim().toUpperCase();
  if (!normCode) return;
  const existing = db.prepare('SELECT id FROM users WHERE access_code = ? OR username = ?').get(normCode, normCode);
  if (!existing) {
    db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, school_id, access_code)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(normCode, bcrypt.hashSync(normCode, 12), fullName, role, schoolId, normCode);
  }
}

// تفعيل الرموز الأساسية تلقائياً دون الحاجة لمتغيرات بيئة
const defaultAccounts = [
  { code: 'CVH-123', full_name: 'مسؤول وزارة التربية', role: 'ministry' },
  { code: 'KOL-358', full_name: 'مسؤول مديرية التربية', role: 'directorate' },
  { code: 'MKM-410', full_name: 'مسؤول المجمع التربوي', role: 'complex' },
  { code: 'SCH-502', full_name: 'مسؤول المدرسة', role: 'principal' },
  { code: 'CLS-609', full_name: 'مسؤول الصف والشعبة', role: 'teacher' },
  { code: 'PRT-774', full_name: 'ولي أمر', role: 'parent' }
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
    req.user = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT id, username, full_name, role, school_id, access_code, active FROM users WHERE id = ?').get(req.user.id);
    if (!user || !user.active) return res.status(401).json({ error: 'الرمز غير متاح.' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'جلسة الدخول غير صالحة. أدخل الرمز مجدداً.' });
  }
}

function canManageHierarchy(role) {
  return ['ministry', 'directorate', 'complex'].includes(role);
}

function requireHierarchyRole(req, res, next) {
  if (!canManageHierarchy(req.user.role)) {
    return res.status(403).json({ error: 'صلاحية الإضافة هذه مخصصة لمستوى الوزارة أو المديرية أو المجمع التربوي.' });
  }
  next();
}

function requireSchoolOrAbove(req, res, next) {
  if (!['ministry', 'directorate', 'complex', 'principal'].includes(req.user.role)) {
    return res.status(403).json({ error: 'ليست لديك صلاحية إضافة مدرسة.' });
  }
  next();
}

function requireClassOrAbove(req, res, next) {
  if (!['ministry', 'directorate', 'complex', 'principal', 'teacher'].includes(req.user.role)) {
    return res.status(403).json({ error: 'ليست لديك صلاحية إضافة طالب أو ولي أمر.' });
  }
  next();
}

app.get('/api/status', (_req, res) => {
  res.json({ ok: true, name: 'مداد الوطني', version: '1.1.0' });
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
    if (live) {
      weather = {
        location: settings.weather_location,
        ...live
      };
    }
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

app.get('/api/settings', auth, (req, res) => {
  if (!canManageHierarchy(req.user.role)) {
    return res.status(403).json({ error: 'ليست لديك صلاحية الوصول إلى الإعدادات.' });
  }
  res.json(getAllSettings());
});

app.put('/api/settings/prayer-weather', auth, (req, res) => {
  if (!canManageHierarchy(req.user.role)) {
    return res.status(403).json({ error: 'ليست لديك صلاحية تعديل الإعدادات.' });
  }
  const body = req.body || {};
  const current = getAllSettings();

  if (typeof body.show_prayer_times === 'boolean') {
    setSetting('show_prayer_times', body.show_prayer_times ? 'true' : 'false');
  }
  if (typeof body.prayer_city === 'string' && body.prayer_city.trim()) {
    setSetting('prayer_city', body.prayer_city.trim());
  }
  if (body.prayer_times && typeof body.prayer_times === 'object') {
    const allowedKeys = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    const merged = { ...current.prayer_times };
    for (const key of allowedKeys) {
      if (typeof body.prayer_times[key] === 'string' && body.prayer_times[key].trim()) {
        merged[key] = body.prayer_times[key].trim();
      }
    }
    setSetting('prayer_times', JSON.stringify(merged));
  }

  if (body.weather_mode === 'auto' || body.weather_mode === 'manual') {
