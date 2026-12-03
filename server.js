'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 5000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'midad.db');
const JWT_SECRET = process.env.JWT_SECRET || 'midad-abu-mniar-secret-key';

app.use(express.json({ limit: '5mb' }));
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
`);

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

app.get('/api/dashboard', authMiddleware, (req, res) => {
  const directorates = db.prepare('SELECT COUNT(*) AS cnt FROM directorates').get().cnt;
  const complexes = db.prepare('SELECT COUNT(*) AS cnt FROM complexes').get().cnt;
  const schools = db.prepare('SELECT COUNT(*) AS cnt FROM schools').get().cnt;
  const teachers = db.prepare('SELECT COUNT(*) AS cnt FROM teachers').get().cnt;
  const students = db.prepare('SELECT COUNT(*) AS cnt FROM students').get().cnt;
  res.json({ directorates, complexes, schools, teachers, students });
});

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
    message: `تمت إضافة المديرية (${name}) وأقسامها • رمز الدخول: ${code}`
  });
});

app.post('/api/directorates/:id/departments', authMiddleware, (req, res) => {
  if (!['ministry', 'directorate'].includes(req.user.role)) {
    return res.status(403).json({ error: 'غير مصرح بإضافة أقسام للمديرية.' });
  }
  const dirId = Number(req.params.id);
  const dept = String(req.body?.department || '').trim();
  if (!dept) return res.status(400).json({ error: 'يرجى إدخال اسم القسم.' });
  const row = db.prepare('SELECT * FROM directorates WHERE id = ?').get(dirId);
  if (!row) return res.status(404).json({ error: 'المديرية غير موجودة.' });
  const list = parseJsonArr(row.departments_json);
  if (!list.includes(dept)) list.push(dept);
  db.prepare('UPDATE directorates SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), dirId);
  res.json({ message: `تمت إضافة القسم (${dept}) إلى المديرية.` });
});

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
    message: `تمت إضافة المجمع (${name}) وأقسامه • رمز الدخول: ${code}`
  });
});

app.post('/api/complexes/:id/departments', authMiddleware, (req, res) => {
  if (!['ministry', 'directorate', 'complex'].includes(req.user.role)) {
    return res.status(403).json({ error: 'غير مصرح بإضافة أقسام للمجمع.' });
  }
  const cmpId = Number(req.params.id);
  const dept = String(req.body?.department || '').trim();
  if (!dept) return res.status(400).json({ error: 'يرجى إدخال اسم القسم.' });
  const row = db.prepare('SELECT * FROM complexes WHERE id = ?').get(cmpId);
  if (!row) return res.status(404).json({ error: 'المجمع غير موجود.' });
  const list = parseJsonArr(row.departments_json);
  if (!list.includes(dept)) list.push(dept);
  db.prepare('UPDATE complexes SET departments_json = ? WHERE id = ?').run(JSON.stringify(list), cmpId);
  res.json({ message: `تمت إضافة القسم (${dept}) إلى المجمع.` });
});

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
  res.json([]);
});

app.post('/api/schools', authMiddleware, (req, res) => {
  if (!['ministry', 'directorate', 'complex'].includes(req.user.role)) {
    return res.status(403).json({ error: 'إضافة المدرسة متاحة للمجمع التربوي أو أعلى.' });
  }
  const name = String(req.body?.name || '').trim();
  const address = String(req.body?.address || '').trim();
  const campusRadiusM = Number(req.body?.campus_radius_m || 250) || 250;
  const complexId = req.user.role === 'complex' ? req.user.ref_id : Number(req.body?.complex_id);
  if (!name || !complexId) return res.status(400).json({ error: 'يرجى إدخال اسم المدرسة وتحديد المجمع.' });

  const code = generateUniqueCode('SCH', 'schools');
  const info = db.prepare(
    'INSERT INTO schools (complex_id, name, address, campus_radius_m, code) VALUES (?, ?, ?, ?, ?)'
  ).run(complexId, name, address, campusRadiusM, code);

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

app.put('/api/schools/:id/campus', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'تعديل حرم المدرسة متاح لمدير المدرسة فقط.' });
  }
  const schoolId = Number(req.params.id);
  if (Number(req.user.ref_id) !== schoolId) {
    return res.status(403).json({ error: 'لا يمكنك تعديل مدرسة أخرى.' });
  }
  const radius = Number(req.body?.campus_radius_m || 250);
  const address = String(req.body?.address || '').trim();
  db.prepare('UPDATE schools SET campus_radius_m = ?, address = COALESCE(NULLIF(?, \'\'), address) WHERE id = ?')
    .run(Math.max(50, Math.min(2000, radius)), address, schoolId);
  res.json({ message: 'تم تحديث إعدادات حرم المدرسة بنجاح.' });
});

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
  const isOwnerTeacher = req.user.role === 'teacher' && Number(req.user.ref_id) === teacherId;
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(teacherId);
  if (!teacher) return res.status(404).json({ error: 'المعلم غير موجود.' });
  const isSchoolPrincipal = req.user.role === 'principal' && Number(req.user.ref_id) === Number(teacher.school_id);
  if (!isOwnerTeacher && !isSchoolPrincipal) {
    return res.status(403).json({ error: 'غير مصرح بتعديل بيانات هذا المعلم.' });
  }

  const fullName = String(req.body?.full_name || teacher.full_name).trim();
  const address = String(req.body?.address ?? teacher.address).trim();
  const phone = String(req.body?.phone ?? teacher.phone).trim();
  const photoUrl = String(req.body?.photo_url ?? teacher.photo_url).trim();
  const subject = String(req.body?.subject ?? teacher.subject).trim();

  db.prepare(`
    UPDATE teachers
    SET full_name = ?, address = ?, phone = ?, photo_url = ?, subject = ?
    WHERE id = ?
  `).run(fullName, address, phone, photoUrl, subject, teacherId);

  db.prepare(`UPDATE access_accounts SET full_name = ? WHERE ref_type = 'teacher' AND ref_id = ?`)
    .run(fullName, teacherId);

  res.json({ message: 'تم حفظ بيانات المعلم بنجاح.' });
});

app.get('/api/attendance', authMiddleware, (req, res) => {
  if (req.user.role === 'ministry') {
    const rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name, c.name AS complex_name, d.name AS directorate_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      JOIN directorates d ON c.directorate_id = d.id
      ORDER BY a.id DESC
    `).all();
    return res.json(rows);
  }
  if (req.user.role === 'directorate') {
    const rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name, c.name AS complex_name, d.name AS directorate_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      JOIN directorates d ON c.directorate_id = d.id
      WHERE d.id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
    return res.json(rows);
  }
  if (req.user.role === 'complex') {
    const rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name, c.name AS complex_name, d.name AS directorate_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      JOIN complexes c ON s.complex_id = c.id
      JOIN directorates d ON c.directorate_id = d.id
      WHERE c.id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
    return res.json(rows);
  }
  if (req.user.role === 'principal') {
    const rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, t.subject, s.name AS school_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      WHERE a.school_id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
    return res.json(rows);
  }
  if (req.user.role === 'teacher') {
    const rows = db.prepare(`
      SELECT a.*, t.full_name AS teacher_name, s.name AS school_name
      FROM teacher_attendance a
      JOIN teachers t ON a.teacher_id = t.id
      JOIN schools s ON a.school_id = s.id
      WHERE a.teacher_id = ?
      ORDER BY a.id DESC
    `).all(req.user.ref_id);
    return res.json(rows);
  }
  res.json([]);
});

app.post('/api/attendance/check-in', authMiddleware, (req, res) => {
  if (req.user.role !== 'teacher') {
    return res.status(403).json({ error: 'تسجيل الحضور متاح للمعلم.' });
  }
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(req.user.ref_id);
  if (!teacher) return res.status(404).json({ error: 'حساب المعلم غير موجود.' });

  const inCampus = req.body?.in_campus === false ? 0 : 1;
  if (!inCampus) {
    return res.status(400).json({ error: 'يجب أن يكون المعلم ضمن الحرم المحدد للمدرسة لتسجيل الحضور.' });
  }

  const now = new Date();
  const attDate = now.toISOString().slice(0, 10);
  const timeStr = now.toLocaleTimeString('ar-SY', { timeZone: 'Asia/Damascus', hour: '2-digit', minute: '2-digit' });

  const existing = db.prepare('SELECT * FROM teacher_attendance WHERE teacher_id = ? AND att_date = ?').get(teacher.id, attDate);
  if (existing) {
    db.prepare(`
      UPDATE teacher_attendance
      SET check_in_time = COALESCE(NULLIF(check_in_time, ''), ?), in_campus = 1, status = 'present'
      WHERE id = ?
    `).run(timeStr, existing.id);
  } else {
    db.prepare(`
      INSERT INTO teacher_attendance (teacher_id, school_id, att_date, check_in_time, check_out_time, in_campus, status, justification, principal_confirmed)
      VALUES (?, ?, ?, ?, '', 1, 'present', '', 0)
    `).run(teacher.id, teacher.school_id, attDate, timeStr);
  }

  res.json({ message: `تم تسجيل حضورك ضمن الحرم الساعة ${timeStr}.` });
});

app.post('/api/attendance/check-out', authMiddleware, (req, res) => {
  if (req.user.role !== 'teacher') {
    return res.status(403).json({ error: 'تسجيل الخروج متاح للمعلم.' });
  }
  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ?').get(req.user.ref_id);
  if (!teacher) return res.status(404).json({ error: 'حساب المعلم غير موجود.' });

  const inCampus = req.body?.in_campus === false ? 0 : 1;
  if (!inCampus) {
    return res.status(400).json({ error: 'يجب تسجيل الخروج من ضمن الحرم المحدد للمدرسة.' });
  }

  const now = new Date();
  const attDate = now.toISOString().slice(0, 10);
  const timeStr = now.toLocaleTimeString('ar-SY', { timeZone: 'Asia/Damascus', hour: '2-digit', minute: '2-digit' });

  const existing = db.prepare('SELECT * FROM teacher_attendance WHERE teacher_id = ? AND att_date = ?').get(teacher.id, attDate);
  if (existing) {
    db.prepare('UPDATE teacher_attendance SET check_out_time = ?, in_campus = 1 WHERE id = ?').run(timeStr, existing.id);
  } else {
    db.prepare(`
      INSERT INTO teacher_attendance (teacher_id, school_id, att_date, check_in_time, check_out_time, in_campus, status, justification, principal_confirmed)
      VALUES (?, ?, ?, '', ?, 1, 'present', '', 0)
    `).run(teacher.id, teacher.school_id, attDate, timeStr);
  }

  res.json({ message: `تم تسجيل خروجك ضمن الحرم الساعة ${timeStr}.` });
});

app.post('/api/attendance/record', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'اعتماد وتسجيل حضور/غياب الكادر متاح لمدير المدرسة فقط.' });
  }
  const teacherId = Number(req.body?.teacher_id);
  const attDate = String(req.body?.att_date || new Date().toISOString().slice(0, 10)).trim();
  const status = ['present', 'excused_absent', 'unexcused_absent'].includes(req.body?.status)
    ? req.body.status
    : 'present';
  const justification = String(req.body?.justification || '').trim();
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
      SET status = ?, justification = ?, check_in_time = COALESCE(NULLIF(?, ''), check_in_time),
          check_out_time = COALESCE(NULLIF(?, ''), check_out_time), principal_confirmed = ?
      WHERE id = ?
    `).run(status, justification, checkIn, checkOut, confirm, existing.id);
  } else {
    db.prepare(`
      INSERT INTO teacher_attendance (teacher_id, school_id, att_date, check_in_time, check_out_time, in_campus, status, justification, principal_confirmed)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).run(teacherId, req.user.ref_id, attDate, checkIn, checkOut, status, justification, confirm);
  }

  res.json({ message: `تم تحديث وتأكيد سجل المعلم (${teacher.full_name}).` });
});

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
  } else if (req.body?.stars_count !== undefined && isSchoolPrincipal) {
    starsCount = Math.max(0, Number(req.body.stars_count) || 0);
  }

  let honorTitle = student.honor_title;
  if (req.body?.honor_title !== undefined) {
    if (!isSchoolPrincipal && !isOwnerTeacher) {
      return res.status(403).json({ error: 'تسمية الطالب متاحة للمدير أو المعلم المصرح له.' });
    }
    honorTitle = String(req.body.honor_title).trim();
  }

  const penalties = parseJsonArr(student.penalties_json);
  if (req.body?.penalty_note) {
    if (isOwnerTeacher && !perms.can_add_penalties) {
      return res.status(403).json({ error: 'صلاحية إضافة العقوبات غير مفعلة لهذا المعلم.' });
    }
    penalties.push({
      note: String(req.body.penalty_note).trim(),
      date: new Date().toLocaleDateString('ar-SY', { timeZone: 'Asia/Damascus' })
    });
  }

  const photoUrl = req.body?.photo_url !== undefined ? String(req.body.photo_url).trim() : student.photo_url;

  db.prepare(`
    UPDATE students
    SET oral_score = ?, written_score = ?, stars_count = ?, honor_title = ?, penalties_json = ?, photo_url = ?
    WHERE id = ?
  `).run(oralScore, writtenScore, starsCount, honorTitle, JSON.stringify(penalties), photoUrl, studentId);

  const updated = computeStudentMetrics(db.prepare('SELECT * FROM students WHERE id = ?').get(studentId));
  res.json({ student: updated, message: `تم تحديث ملف الطالب (${updated.full_name}).` });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Midad server listening on ${PORT}`);
});
