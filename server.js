'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 5000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'midad.db');
const JWT_SECRET = process.env.JWT_SECRET || 'midad-abu-mniar-secret-key';

app.use(express.json({ limit: '6mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS access_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    access_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    ref_type TEXT,
    ref_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS ministry_info (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    departments_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS directorates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    governorate TEXT DEFAULT '',
    departments_json TEXT DEFAULT '[]',
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS complexes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    directorate_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    area TEXT DEFAULT '',
    departments_json TEXT DEFAULT '[]',
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (directorate_id) REFERENCES directorates(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS schools (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    complex_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    address TEXT DEFAULT '',
    campus_lat REAL DEFAULT 34.7150,
    campus_lng REAL DEFAULT 37.1850,
    campus_radius_m INTEGER DEFAULT 250,
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (complex_id) REFERENCES complexes(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    address TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    photo_url TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    class_name TEXT DEFAULT '',
    permissions_json TEXT DEFAULT '{"can_edit_grades":true,"can_add_stars":true,"can_add_penalties":true}',
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS teacher_attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    school_id INTEGER NOT NULL,
    att_date TEXT NOT NULL,
    check_in_time TEXT DEFAULT '',
    check_out_time TEXT DEFAULT '',
    in_campus INTEGER DEFAULT 1,
    exit_authorized INTEGER DEFAULT 0,
    status TEXT DEFAULT 'present',
    justification TEXT DEFAULT '',
    principal_confirmed INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE,
    FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    parent_name TEXT DEFAULT '',
    grade TEXT DEFAULT '',
    photo_url TEXT DEFAULT '',
    oral_score REAL DEFAULT 0,
    written_score REAL DEFAULT 0,
    max_score REAL DEFAULT 100,
    stars_count INTEGER DEFAULT 0,
    honor_title TEXT DEFAULT '',
    penalties_json TEXT DEFAULT '[]',
    student_code TEXT NOT NULL UNIQUE,
    parent_code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_type TEXT NOT NULL,
    scope_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    author_name TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS donations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_type TEXT NOT NULL,
    scope_id INTEGER NOT NULL,
    decision_ref TEXT NOT NULL,
    campaign_title TEXT NOT NULL,
    sham_cash_account TEXT NOT NULL,
    target_amount REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS parent_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    parent_name TEXT NOT NULL,
    target_role TEXT NOT NULL,
    message_text TEXT NOT NULL,
    reply_text TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );
`);

// ترقية آمنة للأعمدة عند وجود قاعدة بيانات سابقة
const schCols = db.prepare('PRAGMA table_info(schools)').all().map((c) => c.name);
if (!schCols.includes('campus_lat')) db.exec('ALTER TABLE schools ADD COLUMN campus_lat REAL DEFAULT 34.7150');
if (!schCols.includes('campus_lng')) db.exec('ALTER TABLE schools ADD COLUMN campus_lng REAL DEFAULT 37.1850');

const attCols = db.prepare('PRAGMA table_info(teacher_attendance)').all().map((c) => c.name);
if (!attCols.includes('exit_authorized')) db.exec('ALTER TABLE teacher_attendance ADD COLUMN exit_authorized INTEGER DEFAULT 0');

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function generateUniqueCode(prefix, tableName, columnName = 'code') {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let i = 0; i < 100; i++) {
    const p1 = letters[Math.floor(Math.random() * letters.length)];
    const p2 = letters[Math.floor(Math.random() * letters.length)];
    const p3 = letters[Math.floor(Math.random() * letters.length)];
    const num = Math.floor(100 + Math.random() * 900);
    const code = `${prefix}-${p1}${p2}${p3}${num}`;
    const exists = db.prepare(`SELECT 1 FROM ${tableName} WHERE ${columnName} = ?`).get(code);
    if (!exists) return code;
  }
  return `${prefix}-${Date.now().toString().slice(-5)}`;
}

function nowTimeHMS() {
  return new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Damascus',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

function todayDateStr() {
  return new Date().toISOString().slice(0, 10);
}

function evaluateAttendanceRow(row) {
  // إذا سجل حضوراً ولم يسجل خروجاً ولم يُعطَ إذن خروج رسمي، يُحتسب غائباً عن إتمام الدوام
  let effectiveStatus = row.status || 'present';
  let autoFlag = '';
  if (row.check_in_time && !row.check_out_time && !row.exit_authorized && effectiveStatus === 'present') {
    effectiveStatus = 'unexcused_absent';
    autoFlag = 'غائب (سجّل حضوره ولم يسجّل خروجاً بدون إذن)';
  }
  return {
    ...row,
    effective_status: effectiveStatus,
    auto_flag: autoFlag
  };
}

function computeStudentMetrics(st) {
  const oral = Number(st.oral_score || 0);
  const written = Number(st.written_score || 0);
  const maxS = Number(st.max_score || 100) || 100;
  const total = oral + written;
  const pct = Math.max(0, Math.min(100, Number(((total / maxS) * 100).toFixed(1))));
  let frameTier = 'normal';
  let frameLabel = 'إطار عادي';
  if (pct >= 100) {
    frameTier = 'royal-green';
    frameLabel = 'أخضر ملكي (100%)';
  } else if (pct >= 90) {
    frameTier = 'gold';
    frameLabel = 'ذهبي (90%+)';
  } else if (pct >= 80) {
    frameTier = 'silver';
    frameLabel = 'فضي (80%+)';
  }
  let penalties = [];
  try {
    penalties = JSON.parse(st.penalties_json || '[]');
  } catch {
    penalties = [];
  }
  return {
    ...st,
    total_score: total,
    percentage: pct,
    frame_tier: frameTier,
    frame_label: frameLabel,
    penalties
  };
}

function parseJsonArr(str, fallback = []) {
  try {
    const v = JSON.parse(str || '[]');
    return Array.isArray(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function parsePerms(str) {
  const def = { can_edit_grades: true, can_add_stars: true, can_add_penalties: true };
  try {
    return { ...def, ...(JSON.parse(str || '{}') || {}) };
  } catch {
    return def;
  }
}

function seedMinistryOnly() {
  const ministryExists = db.prepare('SELECT id FROM ministry_info LIMIT 1').get();
  if (!ministryExists) {
    db.prepare('INSERT INTO ministry_info (name, departments_json) VALUES (?, ?)').run(
      'وزارة التربية السورية',
      JSON.stringify([
        'مكتب الوزير والتخطيط التربوي',
        'مديرية المناهج والتوجيه التربوي',
        'مديرية التعليم الأساسي والثانوي',
        'مديرية شؤون العاملين والرقابة والتفتيش',
        'مديرية الأبنية المدرسية والتجهيزات'
      ])
    );
  }

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('ministry', 'CVH-123', 'وزارة التربية السورية', 'ministry', 1)
  `).run();
}

seedMinistryOnly();

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'يرجى تسجيل الدخول بالرمز أولاً.' });
  }
  const account = db.prepare('SELECT * FROM access_accounts WHERE id = ?').get(payload.accountId);
  if (!account) {
    return res.status(401).json({ error: 'الحساب غير موجود أو غير صالح.' });
  }
  req.user = account;
  next();
}

app.get('/api/status', (req, res) => {
  res.json({ ok: true, system: 'مِداد الوطنية', author: 'أبو منيار' });
});

app.get('/api/public/topbar', (req, res) => {
  const now = new Date();
  const daysAr = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  res.json({
    date: {
      day_name: daysAr[now.getDay()],
      gregorian_date: now.toLocaleDateString('ar-SY', { timeZone: 'Asia/Damascus' }),
      hijri_date: '1448 هـ'
    },
    clock_hms: nowTimeHMS(),
    weather: {
      location: 'دمشق / حمص',
      temp: '16°C',
      description: 'معتدل'
    },
    prayer: {
      visible: true,
      city: 'دمشق',
      times: {
        fajr: '05:12',
        dhuhr: '11:44',
        asr: '14:25',
        maghrib: '16:46',
        isha: '18:10'
      }
    }
  });
});

app.post('/api/auth/login', (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const role = String(req.body?.role || '').trim();

  if (!code) {
    return res.status(400).json({ error: 'يرجى إدخال الرمز الخاص بك.' });
  }

  let account = db.prepare('SELECT * FROM access_accounts WHERE UPPER(access_code) = ?').get(code);

  if (!account) {
    const studentByParent = db.prepare('SELECT * FROM students WHERE UPPER(parent_code) = ?').get(code);
    if (studentByParent) {
      account = {
        id: -studentByParent.id,
        role: 'parent',
        access_code: studentByParent.parent_code,
        full_name: `ولي أمر الطالب: ${studentByParent.full_name}`,
        ref_type: 'student',
        ref_id: studentByParent.id
      };
    }
  }

  if (!account) {
    return res.status(401).json({ error: 'الرمز المدخل غير صحيح.' });
  }

  if (role && account.role !== role) {
    return res.status(403).json({
      error: `هذا الرمز يخص اختصاص (${account.role}) وليس (${role}). اختر الاختصاص المطابق.`
    });
  }

  const token = signToken({
    accountId: account.id,
    role: account.role,
    refType: account.ref_type,
    refId: account.ref_id,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000
  });

  res.json({
    token,
    user: {
      id: account.id,
      role: account.role,
      access_code: account.access_code,
      full_name: account.full_name,
      ref_type: account.ref_type,
      ref_id: account.ref_id
    }
  });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      role: req.user.role,
      access_code: req.user.access_code,
      full_name: req.user.full_name,
      ref_type: req.user.ref_type,
      ref_id: req.user.ref_id
    }
  });
});

// الوزارة وأقسامها (تعديل وحذف قسم)
app.get('/api/ministry', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM ministry_info LIMIT 1').get();
  if (!row) return res.json({ name: 'وزارة التربية السورية', departments: [] });
  res.json({
    id: row.id,
    name: row.name,
    departments: parseJsonArr(row.departments_json)
  });
});

app.post('/api/ministry/departments', authMiddleware, (req, res) => {
  if (req.user.role !== 'ministry') {
    return res.status(403).json({ error: 'إضافة أقسام الوزارة متاحة للوزارة فقط.' });
  }
  const dept = String(req.body?.department || '').trim();
  if (!dept) return res.status(400).json({ error: 'يرجى إدخال اسم القسم.' });
  const row = db.prepare('SELECT * FROM ministry_info LIMIT 1').get();
  const list = parseJsonArr(row?.departments_json);
  if (!list.includes(dept)) list.push(dept);
  db.prepare('UPDATE ministry_info SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), row.id);
  res.json({ message: `تمت إضافة القسم (${dept}) إلى ملف الوزارة.` });
});

app.put('/api/ministry/departments', authMiddleware, (req, res) => {
  if (req.user.role !== 'ministry') return res.status(403).json({ error: 'غير مصرح.' });
  const oldDept = String(req.body?.old_department || '').trim();
  const newDept = String(req.body?.new_department || '').trim();
  if (!oldDept || !newDept) return res.status(400).json({ error: 'يرجى تحديد القسم القديم والجديد.' });
  const row = db.prepare('SELECT * FROM ministry_info LIMIT 1').get();
  const list = parseJsonArr(row?.departments_json).map((d) => (d === oldDept ? newDept : d));
  db.prepare('UPDATE ministry_info SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), row.id);
  res.json({ message: `تم تعديل القسم إلى (${newDept}).` });
});

app.delete('/api/ministry/departments', authMiddleware, (req, res) => {
  if (req.user.role !== 'ministry') return res.status(403).json({ error: 'غير مصرح.' });
  const dept = String(req.body?.department || '').trim();
  const row = db.prepare('SELECT * FROM ministry_info LIMIT 1').get();
  const list = parseJsonArr(row?.departments_json).filter((d) => d !== dept);
  db.prepare('UPDATE ministry_info SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), row.id);
  res.json({ message: `تم حذف القسم (${dept}).` });
});

app.get('/api/dashboard', authMiddleware, (req, res) => {
  const directorates = db.prepare('SELECT COUNT(*) AS cnt FROM directorates').get().cnt;
  const complexes = db.prepare('SELECT COUNT(*) AS cnt FROM complexes').get().cnt;
  const schools = db.prepare('SELECT COUNT(*) AS cnt FROM schools').get().cnt;
  const teachers = db.prepare('SELECT COUNT(*) AS cnt FROM teachers').get().cnt;
  const students = db.prepare('SELECT COUNT(*) AS cnt FROM students').get().cnt;
  res.json({ directorates, complexes, schools, teachers, students });
});

// المديريات (إضافة، تعديل، حذف، وأقسامها)
app.get('/api/directorates', authMiddleware, (req, res) => {
  let rows = [];
  if (req.user.role === 'directorate') {
    rows = db.prepare('SELECT * FROM directorates WHERE id = ?').all(req.user.ref_id);
  } else if (req.user.role === 'ministry') {
    rows = db.prepare('SELECT * FROM directorates ORDER BY id ASC').all();
  }
  res.json(rows.map((r) => ({ ...r, departments: parseJsonArr(r.departments_json) })));
});

app.post('/api/directorates', authMiddleware, (req, res) => {
  if (req.user.role !== 'ministry') {
    return res.status(403).json({ error: 'إضافة المديرية متاحة لوزارة التربية فقط.' });
  }
  const name = String(req.body?.name || '').trim();
  const governorate = String(req.body?.governorate || '').trim();
  const rawDepts = String(req.body?.departments || '').trim();
  if (!name) return res.status(400).json({ error: 'يرجى إدخال اسم المديرية.' });

  const departments = rawDepts
    ? rawDepts.split(/[,،\n]+/).map((s) => s.trim()).filter(Boolean)
    : ['قسم التعليم العام', 'قسم التوجيه التربوي', 'قسم الشؤون الإدارية'];

  const code = generateUniqueCode('DIR', 'directorates');
  const info = db.prepare(
    'INSERT INTO directorates (name, governorate, departments_json, code) VALUES (?, ?, ?, ?)'
  ).run(name, governorate, JSON.stringify(departments), code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('directorate', ?, ?, 'directorate', ?)
  `).run(code, name, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المديرية (${name}) • رمز الدخول: ${code}`
  });
});

app.put('/api/directorates/:id', authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const canEdit = req.user.role === 'ministry' || (req.user.role === 'directorate' && Number(req.user.ref_id) === id);
  if (!canEdit) return res.status(403).json({ error: 'غير مصرح بتعديل المديرية.' });
  const row = db.prepare('SELECT * FROM directorates WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'المديرية غير موجودة.' });
  const name = String(req.body?.name || row.name).trim();
  const governorate = String(req.body?.governorate ?? row.governorate).trim();
  db.prepare('UPDATE directorates SET name = ?, governorate = ? WHERE id = ?').run(name, governorate, id);
  db.prepare(`UPDATE access_accounts SET full_name = ? WHERE ref_type = 'directorate' AND ref_id = ?`).run(name, id);
  res.json({ message: `تم تحديث بيانات المديرية (${name}).` });
});

app.delete('/api/directorates/:id', authMiddleware, (req, res) => {
  if (req.user.role !== 'ministry') return res.status(403).json({ error: 'حذف المديرية متاح للوزارة فقط.' });
  const id = Number(req.params.id);
  db.prepare('DELETE FROM directorates WHERE id = ?').run(id);
  db.prepare(`DELETE FROM access_accounts WHERE ref_type = 'directorate' AND ref_id = ?`).run(id);
  res.json({ message: 'تم حذف المديرية.' });
});

app.post('/api/directorates/:id/departments', authMiddleware, (req, res) => {
  const dirId = Number(req.params.id);
  const allowed = req.user.role === 'ministry' || (req.user.role === 'directorate' && Number(req.user.ref_id) === dirId);
  if (!allowed) return res.status(403).json({ error: 'غير مصرح بإضافة أقسام للمديرية.' });
  const dept = String(req.body?.department || '').trim();
  if (!dept) return res.status(400).json({ error: 'يرجى إدخال اسم القسم.' });
  const row = db.prepare('SELECT * FROM directorates WHERE id = ?').get(dirId);
  if (!row) return res.status(404).json({ error: 'المديرية غير موجودة.' });
  const list = parseJsonArr(row.departments_json);
  if (!list.includes(dept)) list.push(dept);
  db.prepare('UPDATE directorates SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), dirId);
  res.json({ message: `تمت إضافة القسم (${dept}) إلى المديرية.` });
});

app.put('/api/directorates/:id/departments', authMiddleware, (req, res) => {
  const dirId = Number(req.params.id);
  const allowed = req.user.role === 'ministry' || (req.user.role === 'directorate' && Number(req.user.ref_id) === dirId);
  if (!allowed) return res.status(403).json({ error: 'غير مصرح.' });
  const oldDept = String(req.body?.old_department || '').trim();
  const newDept = String(req.body?.new_department || '').trim();
  const row = db.prepare('SELECT * FROM directorates WHERE id = ?').get(dirId);
  if (!row) return res.status(404).json({ error: 'المديرية غير موجودة.' });
  const list = parseJsonArr(row.departments_json).map((d) => (d === oldDept ? newDept : d));
  db.prepare('UPDATE directorates SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), dirId);
  res.json({ message: `تم تعديل القسم إلى (${newDept}).` });
});

app.delete('/api/directorates/:id/departments', authMiddleware, (req, res) => {
  const dirId = Number(req.params.id);
  const allowed = req.user.role === 'ministry' || (req.user.role === 'directorate' && Number(req.user.ref_id) === dirId);
  if (!allowed) return res.status(403).json({ error: 'غير مصرح.' });
  const dept = String(req.body?.department || '').trim();
  const row = db.prepare('SELECT * FROM directorates WHERE id = ?').get(dirId);
  if (!row) return res.status(404).json({ error: 'المديرية غير موجودة.' });
  const list = parseJsonArr(row.departments_json).filter((d) => d !== dept);
  db.prepare('UPDATE directorates SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), dirId);
  res.json({ message: `تم حذف القسم (${dept}).` });
});

// المجمعات (إضافة، تعديل، حذف، وأقسامها)
app.get('/api/complexes', authMiddleware, (req, res) => {
  let rows = [];
  if (req.user.role === 'ministry') {
    rows = db.prepare('SELECT * FROM complexes ORDER BY id ASC').all();
  } else if (req.user.role === 'directorate') {
    rows = db.prepare('SELECT * FROM complexes WHERE directorate_id = ? ORDER BY id ASC').all(req.user.ref_id);
  } else if (req.user.role === 'complex') {
    rows = db.prepare('SELECT * FROM complexes WHERE id = ?').all(req.user.ref_id);
  }
  res.json(rows.map((r) => ({ ...r, departments: parseJsonArr(r.departments_json) })));
});

app.post('/api/complexes', authMiddleware, (req, res) => {
  if (!['ministry', 'directorate'].includes(req.user.role)) {
    return res.status(403).json({ error: 'إضافة المجمع التربوي متاحة للمديرية أو الوزارة.' });
  }
  const name = String(req.body?.name || '').trim();
  const area = String(req.body?.area || '').trim();
  const rawDepts = String(req.body?.departments || '').trim();
  const dirId = req.user.role === 'directorate' ? req.user.ref_id : Number(req.body?.directorate_id);
  if (!name || !dirId) return res.status(400).json({ error: 'يرجى إدخال اسم المجمع وتحديد المديرية.' });

  const departments = rawDepts
    ? rawDepts.split(/[,،\n]+/).map((s) => s.trim()).filter(Boolean)
    : ['شعبة الشؤون التعليمية', 'شعبة المتابعة والتوجيه', 'شعبة الشؤون الإدارية'];

  const code = generateUniqueCode('CMP', 'complexes');
  const info = db.prepare(
    'INSERT INTO complexes (directorate_id, name, area, departments_json, code) VALUES (?, ?, ?, ?, ?)'
  ).run(dirId, name, area, JSON.stringify(departments), code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('complex', ?, ?, 'complex', ?)
  `).run(code, name, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المجمع (${name}) • رمز الدخول: ${code}`
  });
});

app.put('/api/complexes/:id', authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM complexes WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'المجمع غير موجود.' });
  const allowed =
    req.user.role === 'ministry' ||
    (req.user.role === 'directorate' && Number(req.user.ref_id) === Number(row.directorate_id)) ||
    (req.user.role === 'complex' && Number(req.user.ref_id) === id);
  if (!allowed) return res.status(403).json({ error: 'غير مصرح.' });

  const name = String(req.body?.name || row.name).trim();
  const area = String(req.body?.area ?? row.area).trim();
  db.prepare('UPDATE complexes SET name = ?, area = ? WHERE id = ?').run(name, area, id);
  db.prepare(`UPDATE access_accounts SET full_name = ? WHERE ref_type = 'complex' AND ref_id = ?`).run(name, id);
  res.json({ message: `تم تحديث بيانات المجمع (${name}).` });
});

app.delete('/api/complexes/:id', authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM complexes WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'المجمع غير موجود.' });
  const allowed =
    req.user.role === 'ministry' ||
    (req.user.role === 'directorate' && Number(req.user.ref_id) === Number(row.directorate_id));
  if (!allowed) return res.status(403).json({ error: 'غير مصرح بحذف المجمع.' });
  db.prepare('DELETE FROM complexes WHERE id = ?').run(id);
  db.prepare(`DELETE FROM access_accounts WHERE ref_type = 'complex' AND ref_id = ?`).run(id);
  res.json({ message: 'تم حذف المجمع.' });
});

app.post('/api/complexes/:id/departments', authMiddleware, (req, res) => {
  const cmpId = Number(req.params.id);
  const row = db.prepare('SELECT * FROM complexes WHERE id = ?').get(cmpId);
  if (!row) return res.status(404).json({ error: 'المجمع غير موجود.' });
  const allowed =
    req.user.role === 'ministry' ||
    (req.user.role === 'directorate' && Number(req.user.ref_id) === Number(row.directorate_id)) ||
    (req.user.role === 'complex' && Number(req.user.ref_id) === cmpId);
  if (!allowed) return res.status(403).json({ error: 'غير مصرح.' });
  const dept = String(req.body?.department || '').trim();
  if (!dept) return res.status(400).json({ error: 'يرجى إدخال اسم القسم.' });
  const list = parseJsonArr(row.departments_json);
  if (!list.includes(dept)) list.push(dept);
  db.prepare('UPDATE complexes SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), cmpId);
  res.json({ message: `تمت إضافة القسم (${dept}) إلى المجمع.` });
});

app.put('/api/complexes/:id/departments', authMiddleware, (req, res) => {
  const cmpId = Number(req.params.id);
  const row = db.prepare('SELECT * FROM complexes WHERE id = ?').get(cmpId);
  if (!row) return res.status(404).json({ error: 'المجمع غير موجود.' });
  const oldDept = String(req.body?.old_department || '').trim();
  const newDept = String(req.body?.new_department || '').trim();
  const list = parseJsonArr(row.departments_json).map((d) => (d === oldDept ? newDept : d));
  db.prepare('UPDATE complexes SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), cmpId);
  res.json({ message: `تم تعديل القسم إلى (${newDept}).` });
});

app.delete('/api/complexes/:id/departments', authMiddleware, (req, res) => {
  const cmpId = Number(req.params.id);
  const row = db.prepare('SELECT * FROM complexes WHERE id = ?').get(cmpId);
  if (!row) return res.status(404).json({ error: 'المجمع غير موجود.' });
  const dept = String(req.body?.department || '').trim();
  const list = parseJsonArr(row.departments_json).filter((d) => d !== dept);
  db.prepare('UPDATE complexes SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), cmpId);
  res.json({ message: `تم حذف القسم (${dept}).` });
});

// المدارس وتثبيت الخرائط (إضافة، تعديل، حذف)
app.get('/api/schools', authMiddleware, (req, res) => {
  if (req.user.role === 'ministry') {
    return res.json(db.prepare('SELECT * FROM schools ORDER BY id ASC').all());
  }
  if (req.user.role === 'directorate') {
    return res.json(
      db.prepare(`
        SELECT s.* FROM schools s
        JOIN complexes c ON s.complex_id = c.id
        WHERE c.directorate_id = ?
        ORDER BY s.id ASC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'complex') {
    return res.json(
      db.prepare('SELECT * FROM schools WHERE complex_id = ? ORDER BY id ASC').all(req.user.ref_id)
    );
  }
  if (req.user.role === 'principal') {
    return res.json(db.prepare('SELECT * FROM schools WHERE id = ?').all(req.user.ref_id));
  }
  if (req.user.role === 'teacher') {
    return res.json(
      db.prepare(`
        SELECT s.* FROM schools s
        JOIN teachers t ON t.school_id = s.id
        WHERE t.id = ?
      `).all(req.user.ref_id)
    );
  }
  res.json([]);
});

app.post('/api/schools', authMiddleware, (req, res) => {
  if (!['ministry', 'directorate', 'complex'].includes(req.user.role)) {
    return res.status(403).json({ error: 'إضافة المدرسة متاحة للمجمع التربوي أو أعلى.' });
  }
  const name = String(req.body?.name || '').trim();
  const address = String(req.body?.address || '').trim();
  const campusLat = Number(req.body?.campus_lat ?? 34.7150);
  const campusLng = Number(req.body?.campus_lng ?? 37.1850);
  const campusRadiusM = Math.max(20, Math.min(5000, Number(req.body?.campus_radius_m || 250) || 250));
  const complexId = req.user.role === 'complex' ? req.user.ref_id : Number(req.body?.complex_id);
  if (!name || !complexId) return res.status(400).json({ error: 'يرجى إدخال اسم المدرسة وتحديد المجمع.' });

  const code = generateUniqueCode('SCH', 'schools');
  const info = db.prepare(
    'INSERT INTO schools (complex_id, name, address, campus_lat, campus_lng, campus_radius_m, code) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(complexId, name, address, campusLat, campusLng, campusRadiusM, code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('principal', ?, ?, 'school', ?)
  `).run(code, name, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المدرسة (${name}) • رمز مدير المدرسة: ${code}`
  });
});

app.put('/api/schools/:id', authMiddleware, (req, res) => {
  const schoolId = Number(req.params.id);
  const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId);
  if (!school) return res.status(404).json({ error: 'المدرسة غير موجودة.' });

  const cmp = db.prepare('SELECT * FROM complexes WHERE id = ?').get(school.complex_id);
  const allowed =
    req.user.role === 'ministry' ||
    (req.user.role === 'directorate' && cmp && Number(req.user.ref_id) === Number(cmp.directorate_id)) ||
    (req.user.role === 'complex' && Number(req.user.ref_id) === Number(school.complex_id)) ||
    (req.user.role === 'principal' && Number(req.user.ref_id) === schoolId);

  if (!allowed) return res.status(403).json({ error: 'غير مصرح بتعديل بيانات المدرسة.' });

  const name = String(req.body?.name || school.name).trim();
  const address = String(req.body?.address ?? school.address).trim();
  const campusLat = req.body?.campus_lat !== undefined ? Number(req.body.campus_lat) : school.campus_lat;
  const campusLng = req.body?.campus_lng !== undefined ? Number(req.body.campus_lng) : school.campus_lng;
  const campusRadiusM = req.body?.campus_radius_m !== undefined
    ? Math.max(20, Math.min(5000, Number(req.body.campus_radius_m) || 250))
    : school.campus_radius_m;

  db.prepare(`
    UPDATE schools
    SET name = ?, address = ?, campus_lat = ?, campus_lng = ?, campus_radius_m = ?
    WHERE id = ?
  `).run(name, address, campusLat, campusLng, campusRadiusM, schoolId);

  db.prepare(`UPDATE access_accounts SET full_name = ? WHERE ref_type = 'school' AND ref_id = ?`).run(name, schoolId);
  res.json({ message: `تم تحديث بيانات وحرم المدرسة (${name}).` });
});

app.delete('/api/schools/:id', authMiddleware, (req, res) => {
  const schoolId = Number(req.params.id);
  const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId);
  if (!school) return res.status(404).json({ error: 'المدرسة غير موجودة.' });
  const cmp = db.prepare('SELECT * FROM complexes WHERE id = ?').get(school.complex_id);
  const allowed =
    req.user.role === 'ministry' ||
    (req.user.role === 'directorate' && cmp && Number(req.user.ref_id) === Number(cmp.directorate_id)) ||
    (req.user.role === 'complex' && Number(req.user.ref_id) === Number(school.complex_id));
  if (!allowed) return res.status(403).json({ error: 'غير مصرح بحذف المدرسة.' });

  db.prepare('DELETE FROM schools WHERE id = ?').run(schoolId);
  db.prepare(`DELETE FROM access_accounts WHERE ref_type = 'school' AND ref_id = ?`).run(schoolId);
  res.json({ message: 'تم حذف المدرسة.' });
});

// المعلمون (إضافة، تعديل، حذف، صلاحيات)
app.get('/api/teachers', authMiddleware, (req, res) => {
  let rows = [];
  if (req.user.role === 'ministry') {
    rows = db.prepare('SELECT * FROM teachers ORDER BY id ASC').all();
  } else if (req.user.role === 'directorate') {
    rows = db.prepare(`
      SELECT t.* FROM teachers t
      JOIN schools s ON t.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      WHERE c.directorate_id = ?
      ORDER BY t.id ASC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'complex') {
    rows = db.prepare(`
      SELECT t.* FROM teachers t
      JOIN schools s ON t.school_id = s.id
      WHERE s.complex_id = ?
      ORDER BY t.id ASC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'principal') {
    rows = db.prepare('SELECT * FROM teachers WHERE school_id = ? ORDER BY id ASC').all(req.user.ref_id);
  } else if (req.user.role === 'teacher') {
    rows = db.prepare('SELECT * FROM teachers WHERE id = ?').all(req.user.ref_id);
  }
  res.json(rows.map((t) => ({ ...t, permissions: parsePerms(t.permissions_json) })));
});

app.post('/api/teachers', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'إضافة المعلم متاحة لمدير المدرسة فقط.' });
  }
  const fullName = String(req.body?.full_name || '').trim();
  const address = String(req.body?.address || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const photoUrl = String(req.body?.photo_url || '').trim();
  const subject = String(req.body?.subject || '').trim();
  const className = String(req.body?.class_name || '').trim();
  if (!fullName) return res.status(400).json({ error: 'يرجى إدخال اسم المعلم.' });

  const perms = parsePerms(JSON.stringify(req.body?.permissions || {}));
  const code = generateUniqueCode('TCH', 'teachers');
  const info = db.prepare(`
    INSERT INTO teachers (school_id, full_name, address, phone, photo_url, subject, class_name, permissions_json, code)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.ref_id, fullName, address, phone, photoUrl, subject, className, JSON.stringify(perms), code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('teacher', ?, ?, 'teacher', ?)
  `).run(code, fullName, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المعلم (${fullName}) • رمز الدخول الخاص به: ${code}`
  });
});

app.put('/api/teachers/:id/permissions', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'تعديل صلاحيات المعلم متاح لمدير المدرسة فقط.' });
  }
  const teacherId = Number(req.params.id);
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ? AND school_id = ?').get(teacherId, req.user.ref_id);
  if (!teacher) return res.status(404).json({ error: 'المعلم غير تابع لمدرستك.' });

  const perms = parsePerms(JSON.stringify(req.body?.permissions || {}));
  const className = req.body?.class_name !== undefined ? String(req.body.class_name).trim() : teacher.class_name;
  db.prepare('UPDATE teachers SET permissions_json = ?, class_name = ? WHERE id = ?')
    .run(JSON.stringify(perms), className, teacherId);

  res.json({ message: `تم تحديث صلاحيات المعلم (${teacher.full_name}).` });
});

app.put('/api/teachers/:id/profile', authMiddleware, (req, res) => {
  const teacherId = Number(req.params.id);
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(teacherId);
  if (!teacher) return res.status(404).json({ error: 'المعلم غير موجود.' });
  const isOwnerTeacher = req.user.role === 'teacher' && Number(req.user.ref_id) === teacherId;
  const isSchoolPrincipal = req.user.role === 'principal' && Number(req.user.ref_id) === Number(teacher.school_id);
  if (!isOwnerTeacher && !isSchoolPrincipal) {
    return res.status(403).json({ error: 'غير مصرح بتعديل بيانات هذا المعلم.' });
  }

  const fullName = String(req.body?.full_name || teacher.full_name).trim();
  const address = String(req.body?.address ?? teacher.address).trim();
  const phone = String(req.body?.phone ?? teacher.phone).trim();
  const photoUrl = String(req.body?.photo_url ?? teacher.photo_url).trim();
  const subject = String(req.body?.subject ?? teacher.subject).trim();
  const className = String(req.body?.class_name ?? teacher.class_name).trim();

  db.prepare(`
    UPDATE teachers
    SET full_name = ?, address = ?, phone = ?, photo_url = ?, subject = ?, class_name = ?
    WHERE id = ?
  `).run(fullName, address, phone, photoUrl, subject, className, teacherId);

  db.prepare(`UPDATE access_accounts SET full_name = ? WHERE ref_type = 'teacher' AND ref_id = ?`).run(fullName, teacherId);
  res.json({ message: 'تم حفظ بيانات المعلم بنجاح.' });
});

app.delete('/api/teachers/:id', authMiddleware, (req, res) => {
  const teacherId = Number(req.params.id);
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(teacherId);
  if (!teacher) return res.status(404).json({ error: 'المعلم غير موجود.' });
  const isSchoolPrincipal = req.user.role === 'principal' && Number(req.user.ref_id) === Number(teacher.school_id);
  if (req.user.role !== 'ministry' && !isSchoolPrincipal) {
    return res.status(403).json({ error: 'غير مصرح بحذف المعلم.' });
  }
  db.prepare('DELETE FROM teachers WHERE id = ?').run(teacherId);
  db.prepare(`DELETE FROM access_accounts WHERE ref_type = 'teacher' AND ref_id = ?`).run(teacherId);
  res.json({ message: 'تم حذف المعلم.' });
});

// الحضور والانصراف (ساعة:دقيقة:ثانية) + قاعدة عدم تسجيل الخروج + إذن الخروج + تعديل وحذف
app.get('/api/attendance', authMiddleware, (req, res) => {
  let rows = [];
  if (req.user.role === 'ministry') {
    rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name, c.name AS complex_name, d.name AS directorate_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      JOIN directorates d ON c.directorate_id = d.id
      ORDER BY a.id DESC
    `).all();
  } else if (req.user.role === 'directorate') {
    rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name, c.name AS complex_name, d.name AS directorate_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      JOIN directorates d ON c.directorate_id = d.id
      WHERE d.id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'complex') {
    rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name, c.name AS complex_name, d.name AS directorate_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      JOIN directorates d ON c.directorate_id = d.id
      WHERE c.id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'principal') {
    rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      WHERE a.school_id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'teacher') {
    rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, s.name AS school_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      WHERE a.teacher_id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
  }
  res.json(rows.map(evaluateAttendanceRow));
});

app.post('/api/attendance/check-in', authMiddleware, (req, res) => {
  if (req.user.role !== 'teacher') {
    return res.status(403).json({ error: 'تسجيل الحضور متاح للمعلم.' });
  }
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(req.user.ref_id);
  if (!teacher) return res.status(404).json({ error: 'حساب المعلم غير موجود.' });

  const inCampus = req.body?.in_campus === false ? 0 : 1;
  if (!inCampus) {
    return res.status(400).json({ error: 'يجب أن يكون المعلم ضمن الحرم المحدد لتسجيل الحضور.' });
  }

  const attDate = todayDateStr();
  const hms = nowTimeHMS();

  const existing = db.prepare('SELECT * FROM teacher_attendance WHERE teacher_id = ? AND att_date = ?').get(teacher.id, attDate);
  if (existing) {
    db.prepare(`
      UPDATE teacher_attendance
      SET check_in_time = COALESCE(NULLIF(check_in_time, ''), ?), in_campus = 1, status = 'present'
      WHERE id = ?
    `).run(hms, existing.id);
  } else {
    db.prepare(`
      INSERT INTO teacher_attendance (teacher_id, school_id, att_date, check_in_time, check_out_time, in_campus, exit_authorized, status, justification, principal_confirmed)
      VALUES (?, ?, ?, ?, '', 1, 0, 'present', '', 0)
    `).run(teacher.id, teacher.school_id, attDate, hms);
  }

  res.json({ message: `تم تسجيل الحضور ضمن الحرم الساعة ${hms}.` });
});

app.post('/api/attendance/check-out', authMiddleware, (req, res) => {
  if (req.user.role !== 'teacher') {
    return res.status(403).json({ error: 'تسجيل الخروج متاح للمعلم.' });
  }
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(req.user.ref_id);
  if (!teacher) return res.status(404).json({ error: 'حساب المعلم غير موجود.' });

  const inCampus = req.body?.in_campus === false ? 0 : 1;
  if (!inCampus) {
    return res.status(400).json({ error: 'يجب تسجيل الخروج من ضمن الحرم المحدد.' });
  }

  const attDate = todayDateStr();
  const hms = nowTimeHMS();

  const existing = db.prepare('SELECT * FROM teacher_attendance WHERE teacher_id = ? AND att_date = ?').get(teacher.id, attDate);
  if (existing) {
    db.prepare('UPDATE teacher_attendance SET check_out_time = ?, in_campus = 1 WHERE id = ?').run(hms, existing.id);
  } else {
    db.prepare(`
      INSERT INTO teacher_attendance (teacher_id, school_id, att_date, check_in_time, check_out_time, in_campus, exit_authorized, status, justification, principal_confirmed)
      VALUES (?, ?, ?, '', ?, 1, 0, 'present', '', 0)
    `).run(teacher.id, teacher.school_id, attDate, hms);
  }

  res.json({ message: `تم تسجيل الخروج ضمن الحرم الساعة ${hms}.` });
});

app.post('/api/attendance/record', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'إدارة وتأكيد حضور/غياب وإذن خروج الكادر متاحة لمدير المدرسة فقط.' });
  }
  const teacherId = Number(req.body?.teacher_id);
  const attDate = String(req.body?.att_date || todayDateStr()).trim();
  const status = ['present', 'excused_absent', 'unexcused_absent'].includes(req.body?.status)
    ? req.body.status
    : 'present';
  const justification = String(req.body?.justification || '').trim();
  const exitAuthorized = req.body?.exit_authorized ? 1 : 0;
  const checkIn = String(req.body?.check_in_time || '').trim();
  const checkOut = String(req.body?.check_out_time || '').trim();
  const confirm = req.body?.principal_confirmed === false ? 0 : 1;

  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ? AND school_id = ?').get(teacherId, req.user.ref_id);
  if (!teacher) return res.status(404).json({ error: 'المعلم غير تابع لمدرستك.' });

  if (status === 'excused_absent' && !justification) {
    return res.status(400).json({ error: 'يرجى كتابة حجة / مبرر الغياب المبرر.' });
  }

  const existing = db.prepare('SELECT * FROM teacher_attendance WHERE teacher_id = ? AND att_date = ?').get(teacherId, attDate);
  if (existing) {
    db.prepare(`
      UPDATE teacher_attendance
      SET status = ?, justification = ?, exit_authorized = ?,
          check_in_time = COALESCE(NULLIF(?, ''), check_in_time),
          check_out_time = COALESCE(NULLIF(?, ''), check_out_time),
          principal_confirmed = ?
      WHERE id = ?
    `).run(status, justification, exitAuthorized, checkIn, checkOut, confirm, existing.id);
  } else {
    db.prepare(`
      INSERT INTO teacher_attendance (teacher_id, school_id, att_date, check_in_time, check_out_time, in_campus, exit_authorized, status, justification, principal_confirmed)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(teacherId, req.user.ref_id, attDate, checkIn, checkOut, exitAuthorized, status, justification, confirm);
  }

  res.json({ message: `تم تحديث وتأكيد سجل المعلم (${teacher.full_name}).` });
});

app.put('/api/attendance/:id', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'تعديل سجل الحضور متاح لمدير المدرسة فقط.' });
  }
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM teacher_attendance WHERE id = ? AND school_id = ?').get(id, req.user.ref_id);
  if (!row) return res.status(404).json({ error: 'السجل غير موجود.' });

  const status = req.body?.status && ['present', 'excused_absent', 'unexcused_absent'].includes(req.body.status)
    ? req.body.status
    : row.status;
  const justification = req.body?.justification !== undefined ? String(req.body.justification).trim() : row.justification;
  const exitAuthorized = req.body?.exit_authorized !== undefined ? (req.body.exit_authorized ? 1 : 0) : row.exit_authorized;
  const principalConfirmed = req.body?.principal_confirmed !== undefined ? (req.body.principal_confirmed ? 1 : 0) : row.principal_confirmed;

  db.prepare(`
    UPDATE teacher_attendance
    SET status = ?, justification = ?, exit_authorized = ?, principal_confirmed = ?
    WHERE id = ?
  `).run(status, justification, exitAuthorized, principalConfirmed, id);

  res.json({ message: 'تم تعديل سجل الحضور.' });
});

app.delete('/api/attendance/:id', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'حذف سجل الحضور متاح لمدير المدرسة فقط.' });
  }
  const id = Number(req.params.id);
  db.prepare('DELETE FROM teacher_attendance WHERE id = ? AND school_id = ?').run(id, req.user.ref_id);
  res.json({ message: 'تم حذف سجل الحضور.' });
});

// الطلاب وأولياء الأمور (إضافة، تعديل، حذف، رسائل 60 حرف للمعلم و40 حرف للمدير)
app.get('/api/students', authMiddleware, (req, res) => {
  let rows = [];
  if (req.user.role === 'ministry') {
    rows = db.prepare('SELECT * FROM students ORDER BY id ASC').all();
  } else if (req.user.role === 'directorate') {
    rows = db.prepare(`
      SELECT st.* FROM students st
      JOIN teachers t ON st.teacher_id = t.id
      JOIN schools s ON t.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      WHERE c.directorate_id = ?
      ORDER BY st.id ASC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'complex') {
    rows = db.prepare(`
      SELECT st.* FROM students st
      JOIN teachers t ON st.teacher_id = t.id
      JOIN schools s ON t.school_id = s.id
      WHERE s.complex_id = ?
      ORDER BY st.id ASC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'principal') {
    rows = db.prepare(`
      SELECT st.* FROM students st
      JOIN teachers t ON st.teacher_id = t.id
      WHERE t.school_id = ?
      ORDER BY st.id ASC
    `).all(req.user.ref_id);
  } else if (req.user.role === 'teacher') {
    rows = db.prepare('SELECT * FROM students WHERE teacher_id = ? ORDER BY id ASC').all(req.user.ref_id);
  } else if (req.user.role === 'parent') {
    rows = db.prepare('SELECT * FROM students WHERE id = ?').all(req.user.ref_id);
  }
  res.json(rows.map(computeStudentMetrics));
});

app.post('/api/students', authMiddleware, (req, res) => {
  let teacherId = null;
  if (req.user.role === 'teacher') {
    teacherId = req.user.ref_id;
  } else if (req.user.role === 'principal') {
    teacherId = Number(req.body?.teacher_id);
    const t = db.prepare('SELECT id FROM teachers WHERE id = ? AND school_id = ?').get(teacherId, req.user.ref_id);
    if (!t) return res.status(400).json({ error: 'اختر معلماً تابعاً لمدرستك.' });
  } else {
    return res.status(403).json({ error: 'إضافة الطالب متاحة للمعلم أو مدير المدرسة.' });
  }

  const fullName = String(req.body?.full_name || '').trim();
  const parentName = String(req.body?.parent_name || '').trim();
  const grade = String(req.body?.grade || '').trim();
  const photoUrl = String(req.body?.photo_url || '').trim();
  const oralScore = Number(req.body?.oral_score ?? 0) || 0;
  const writtenScore = Number(req.body?.written_score ?? 0) || 0;
  const maxScore = Number(req.body?.max_score ?? 100) || 100;
  if (!fullName) return res.status(400).json({ error: 'يرجى إدخال اسم الطالب.' });

  const studentCode = generateUniqueCode('STD', 'students', 'student_code');
  const parentCode = generateUniqueCode('PRT', 'students', 'parent_code');

  const info = db.prepare(`
    INSERT INTO students (teacher_id, full_name, parent_name, grade, photo_url, oral_score, written_score, max_score, stars_count, honor_title, penalties_json, student_code, parent_code)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, '', '[]', ?, ?)
  `).run(teacherId, fullName, parentName, grade, photoUrl, oralScore, writtenScore, maxScore, studentCode, parentCode);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('parent', ?, ?, 'student', ?)
  `).run(parentCode, parentName || `ولي أمر ${fullName}`, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    student_code: studentCode,
    parent_code: parentCode,
    message: `تمت إضافة الطالب (${fullName}) • رمز ولي الأمر: ${parentCode}`
  });
});

app.put('/api/students/:id/record', authMiddleware, (req, res) => {
  const studentId = Number(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(studentId);
  if (!student) return res.status(404).json({ error: 'الطالب غير موجود.' });

  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(student.teacher_id);
  const perms = parsePerms(teacher?.permissions_json);

  const isOwnerTeacher = req.user.role === 'teacher' && Number(req.user.ref_id) === Number(student.teacher_id);
  const isSchoolPrincipal = req.user.role === 'principal' && Number(req.user.ref_id) === Number(teacher?.school_id);

  if (!isOwnerTeacher && !isSchoolPrincipal) {
    return res.status(403).json({ error: 'غير مصرح بتعديل ملف هذا الطالب.' });
  }

  let oralScore = student.oral_score;
  let writtenScore = student.written_score;
  if (req.body?.oral_score !== undefined || req.body?.written_score !== undefined) {
    if (isOwnerTeacher && !perms.can_edit_grades) {
      return res.status(403).json({ error: 'صلاحية تعديل العلامات غير مفعلة لهذا المعلم من قبل المدير.' });
    }
    if (req.body?.oral_score !== undefined) oralScore = Number(req.body.oral_score) || 0;
    if (req.body?.written_score !== undefined) writtenScore = Number(req.body.written_score) || 0;
  }

  let starsCount = student.stars_count;
  if (req.body?.add_star) {
    if (isOwnerTeacher && !perms.can_add_stars) {
      return res.status(403).json({ error: 'صلاحية إضافة النجمات غير مفعلة لهذا المعلم.' });
    }
    starsCount += Number(req.body.add_star) || 1;
  } else if (req.body?.stars_count !== undefined) {
    starsCount = Math.max(0, Number(req.body.stars_count) || 0);
  }

  let honorTitle = student.honor_title;
  if (req.body?.honor_title !== undefined) {
    honorTitle = String(req.body.honor_title).trim();
  }

  let penalties = parseJsonArr(student.penalties_json);
  if (req.body?.penalty_note) {
    if (isOwnerTeacher && !perms.can_add_penalties) {
      return res.status(403).json({ error: 'صلاحية إضافة العقوبات غير مفعلة لهذا المعلم.' });
    }
    penalties.push({
      note: String(req.body.penalty_note).trim(),
      date: new Date().toLocaleDateString('ar-SY', { timeZone: 'Asia/Damascus' })
    });
  }
  if (req.body?.clear_penalties) {
    penalties = [];
  }

  const fullName = req.body?.full_name !== undefined ? String(req.body.full_name).trim() || student.full_name : student.full_name;
  const parentName = req.body?.parent_name !== undefined ? String(req.body.parent_name).trim() : student.parent_name;
  const grade = req.body?.grade !== undefined ? String(req.body.grade).trim() : student.grade;
  const photoUrl = req.body?.photo_url !== undefined ? String(req.body.photo_url).trim() : student.photo_url;

  db.prepare(`
    UPDATE students
    SET full_name = ?, parent_name = ?, grade = ?, oral_score = ?, written_score = ?, stars_count = ?, honor_title = ?, penalties_json = ?, photo_url = ?
    WHERE id = ?
  `).run(fullName, parentName, grade, oralScore, writtenScore, starsCount, honorTitle, JSON.stringify(penalties), photoUrl, studentId);

  if (parentName) {
    db.prepare(`UPDATE access_accounts SET full_name = ? WHERE role = 'parent' AND ref_type = 'student' AND ref_id = ?`)
      .run(parentName, studentId);
  }

  const updated = computeStudentMetrics(db.prepare('SELECT * FROM students WHERE id = ?').get(studentId));
  res.json({ student: updated, message: `تم تحديث ملف الطالب (${updated.full_name}).` });
});

app.delete('/api/students/:id', authMiddleware, (req, res) => {
  const studentId = Number(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(studentId);
  if (!student) return res.status(404).json({ error: 'الطالب غير موجود.' });
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(student.teacher_id);
  const isOwnerTeacher = req.user.role === 'teacher' && Number(req.user.ref_id) === Number(student.teacher_id);
  const isSchoolPrincipal = req.user.role === 'principal' && Number(req.user.ref_id) === Number(teacher?.school_id);
  if (!isOwnerTeacher && !isSchoolPrincipal) {
    return res.status(403).json({ error: 'غير مصرح بحذف الطالب.' });
  }
  db.prepare('DELETE FROM students WHERE id = ?').run(studentId);
  db.prepare(`DELETE FROM access_accounts WHERE role = 'parent' AND ref_type = 'student' AND ref_id = ?`).run(studentId);
  res.json({ message: 'تم حذف الطالب وولي أمره من النظام.' });
});

// رسائل ولي الأمر (60 حرف للمعلم و40 حرف للمدير)
app.get('/api/messages', authMiddleware, (req, res) => {
  if (req.user.role === 'parent') {
    return res.json(db.prepare('SELECT * FROM parent_messages WHERE student_id = ? ORDER BY id DESC').all(req.user.ref_id));
  }
  if (req.user.role === 'teacher') {
    return res.json(
      db.prepare(`
        SELECT m.*, s.full_name AS student_name
        FROM parent_messages m
        JOIN students s ON m.student_id = s.id
        WHERE s.teacher_id = ? AND m.target_role = 'teacher'
        ORDER BY m.id DESC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'principal') {
    return res.json(
      db.prepare(`
        SELECT m.*, s.full_name AS student_name
        FROM parent_messages m
        JOIN students s ON m.student_id = s.id
        JOIN teachers t ON s.teacher_id = t.id
        WHERE t.school_id = ? AND m.target_role = 'principal'
        ORDER BY m.id DESC
      `).all(req.user.ref_id)
    );
  }
  res.json([]);
});

app.post('/api/messages', authMiddleware, (req, res) => {
  if (req.user.role !== 'parent') {
    return res.status(403).json({ error: 'إرسال الرسائل متاح لولي الأمر.' });
  }
  const targetRole = req.body?.target_role === 'principal' ? 'principal' : 'teacher';
  const maxChars = targetRole === 'teacher' ? 60 : 40;
  const text = String(req.body?.message_text || '').trim();

  if (!text) return res.status(400).json({ error: 'يرجى كتابة نص الرسالة.' });
  if (text.length > maxChars) {
    return res.status(400).json({
      error: `الحد الأقصى للرسالة إلى ${targetRole === 'teacher' ? 'المعلم' : 'المدير'} هو ${maxChars} حرفاً (الحالي: ${text.length}).`
    });
  }

  const st = db.prepare('SELECT * FROM students WHERE id = ?').get(req.user.ref_id);
  if (!st) return res.status(404).json({ error: 'ملف الطالب غير موجود.' });

  const info = db.prepare(`
    INSERT INTO parent_messages (student_id, parent_name, target_role, message_text)
    VALUES (?, ?, ?, ?)
  `).run(st.id, st.parent_name || req.user.full_name, targetRole, text);

  res.status(201).json({ id: info.lastInsertRowid, message: 'تم إرسال رسالتك بنجاح.' });
});

app.put('/api/messages/:id/reply', authMiddleware, (req, res) => {
  if (!['teacher', 'principal'].includes(req.user.role)) {
    return res.status(403).json({ error: 'الرد متاح للمعلم أو مدير المدرسة.' });
  }
  const msgId = Number(req.params.id);
  const replyText = String(req.body?.reply_text || '').trim();
  db.prepare('UPDATE parent_messages SET reply_text = ? WHERE id = ?').run(replyText, msgId);
  res.json({ message: 'تم حفظ الرد.' });
});

app.delete('/api/messages/:id', authMiddleware, (req, res) => {
  const msgId = Number(req.params.id);
  if (req.user.role === 'parent') {
    db.prepare('DELETE FROM parent_messages WHERE id = ? AND student_id = ?').run(msgId, req.user.ref_id);
  } else if (['teacher', 'principal'].includes(req.user.role)) {
    db.prepare('DELETE FROM parent_messages WHERE id = ?').run(msgId);
  } else {
    return res.status(403).json({ error: 'غير مصرح.' });
  }
  res.json({ message: 'تم حذف الرسالة.' });
});

// الإعلانات (وزارة، مديرية، مجمع، مدرسة، صف/معلم) + تعديل وحذف
app.get('/api/announcements', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM announcements ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/announcements', authMiddleware, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!title || !body) return res.status(400).json({ error: 'يرجى إدخال عنوان الإعلان ونصه.' });

  let scopeType = 'ministry';
  let scopeId = 1;
  if (req.user.role === 'ministry') { scopeType = 'ministry'; scopeId = 1; }
  else if (req.user.role === 'directorate') { scopeType = 'directorate'; scopeId = req.user.ref_id; }
  else if (req.user.role === 'complex') { scopeType = 'complex'; scopeId = req.user.ref_id; }
  else if (req.user.role === 'principal') { scopeType = 'school'; scopeId = req.user.ref_id; }
  else if (req.user.role === 'teacher') { scopeType = 'class'; scopeId = req.user.ref_id; }
  else return res.status(403).json({ error: 'غير مصرح بنشر إعلان.' });

  const info = db.prepare(`
    INSERT INTO announcements (scope_type, scope_id, title, body, author_name)
    VALUES (?, ?, ?, ?, ?)
  `).run(scopeType, scopeId, title, body, req.user.full_name);

  res.status(201).json({ id: info.lastInsertRowid, message: 'تم نشر الإعلان في الشريط الإعلاني.' });
});

app.put('/api/announcements/:id', authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'الإعلان غير موجود.' });
  const title = String(req.body?.title || row.title).trim();
  const body = String(req.body?.body || row.body).trim();
  db.prepare('UPDATE announcements SET title = ?, body = ? WHERE id = ?').run(title, body, id);
  res.json({ message: 'تم تعديل الإعلان.' });
});

app.delete('/api/announcements/:id', authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  res.json({ message: 'تم حذف الإعلان.' });
});

// التبرعات عبر شام كاش بقرار المسؤول + تعديل وحذف
app.get('/api/donations', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM donations ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/donations', authMiddleware, (req, res) => {
  if (!['ministry', 'directorate', 'complex', 'principal'].includes(req.user.role)) {
    return res.status(403).json({ error: 'جمع التبرعات بقرار متاح للمسؤولين والمديرين فقط.' });
  }
  const decisionRef = String(req.body?.decision_ref || '').trim();
  const campaignTitle = String(req.body?.campaign_title || '').trim();
  const shamCashAccount = String(req.body?.sham_cash_account || '').trim();
  const targetAmount = Number(req.body?.target_amount || 0) || 0;
  const notes = String(req.body?.notes || '').trim();

  if (!decisionRef || !campaignTitle || !shamCashAccount) {
    return res.status(400).json({ error: 'يرجى إدخال رقم القرار، عنوان التبرع، وحساب شام كاش.' });
  }

  let scopeType = req.user.role;
  let scopeId = req.user.ref_id || 1;
  if (req.user.role === 'principal') scopeType = 'school';

  const info = db.prepare(`
    INSERT INTO donations (scope_type, scope_id, decision_ref, campaign_title, sham_cash_account, target_amount, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(scopeType, scopeId, decisionRef, campaignTitle, shamCashAccount, targetAmount, notes, req.user.full_name);

  res.status(201).json({ id: info.lastInsertRowid, message: 'تم اعتماد قسم التبرعات عبر شام كاش بنجاح.' });
});

app.put('/api/donations/:id', authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM donations WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'سجل التبرع غير موجود.' });
  const decisionRef = String(req.body?.decision_ref || row.decision_ref).trim();
  const campaignTitle = String(req.body?.campaign_title || row.campaign_title).trim();
  const shamCashAccount = String(req.body?.sham_cash_account || row.sham_cash_account).trim();
  const targetAmount = req.body?.target_amount !== undefined ? Number(req.body.target_amount) || 0 : row.target_amount;
  const notes = String(req.body?.notes ?? row.notes).trim();

  db.prepare(`
    UPDATE donations
    SET decision_ref = ?, campaign_title = ?, sham_cash_account = ?, target_amount = ?, notes = ?
    WHERE id = ?
  `).run(decisionRef, campaignTitle, shamCashAccount, targetAmount, notes, id);

  res.json({ message: 'تم تعديل بيانات التبرع.' });
});

app.delete('/api/donations/:id', authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM donations WHERE id = ?').run(id);
  res.json({ message: 'تم حذف قسم التبرع.' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Midad server listening on ${PORT}`);
});
