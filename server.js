'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 5000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'midad.db');
const JWT_SECRET = process.env.JWT_SECRET || 'midad-abu-mniar-secret-key';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');

// إنشاء الجداول الهرمية والرموز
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

  CREATE TABLE IF NOT EXISTS directorates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    governorate TEXT DEFAULT '',
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS complexes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    directorate_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    area TEXT DEFAULT '',
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (directorate_id) REFERENCES directorates(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS schools (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    complex_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    address TEXT DEFAULT '',
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (complex_id) REFERENCES complexes(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    subject TEXT DEFAULT '',
    code TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    full_name TEXT NOT NULL,
    parent_name TEXT DEFAULT '',
    grade TEXT DEFAULT '',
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

function seedInitialData() {
  const insertAccount = db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES (?, ?, ?, ?, ?)
  `);

  insertAccount.run('ministry', 'CVH-123', 'وزارة التربية — الإدارة المركزية', 'ministry', 1);

  const dirCount = db.prepare('SELECT COUNT(*) AS cnt FROM directorates').get().cnt;
  if (dirCount === 0) {
    const dirRes = db.prepare(
      'INSERT INTO directorates (name, governorate, code) VALUES (?, ?, ?)'
    ).run('مديرية تربية حمص', 'حمص', 'KOL-358');
    const dirId = dirRes.lastInsertRowid;
    insertAccount.run('directorate', 'KOL-358', 'مديرية تربية حمص', 'directorate', dirId);

    const cmpRes = db.prepare(
      'INSERT INTO complexes (directorate_id, name, area, code) VALUES (?, ?, ?, ?)'
    ).run(dirId, 'مجمع المخرم التربوي', 'المخرم', 'MKM-410');
    const cmpId = cmpRes.lastInsertRowid;
    insertAccount.run('complex', 'MKM-410', 'مجمع المخرم التربوي', 'complex', cmpId);

    const schRes = db.prepare(
      'INSERT INTO schools (complex_id, name, address, code) VALUES (?, ?, ?, ?)'
    ).run(cmpId, 'مدرسة البطمة الأساسية', 'البطمة', 'SCH-502');
    const schId = schRes.lastInsertRowid;
    insertAccount.run('principal', 'SCH-502', 'مدرسة البطمة الأساسية', 'school', schId);

    const tchRes = db.prepare(
      'INSERT INTO teachers (school_id, full_name, subject, code) VALUES (?, ?, ?, ?)'
    ).run(schId, 'أ. محمد المحمد', 'رياضيات - سابع/أ', 'CLS-609');
    const tchId = tchRes.lastInsertRowid;
    insertAccount.run('teacher', 'CLS-609', 'أ. محمد المحمد', 'teacher', tchId);

    const stdRes = db.prepare(`
      INSERT INTO students (teacher_id, full_name, parent_name, grade, student_code, parent_code)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(tchId, 'سامر المحمد', 'أبو سامر المحمد', 'سابع / أ', 'STD-814', 'PRT-774');
    insertAccount.run('parent', 'PRT-774', 'ولي أمر الطالب سامر المحمد', 'student', stdRes.lastInsertRowid);
  }
}

seedInitialData();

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

  // دعم الدخول المباشر برمز ولي الأمر المتولّد لأي طالب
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

app.get('/api/dashboard', authMiddleware, (req, res) => {
  const directorates = db.prepare('SELECT COUNT(*) AS cnt FROM directorates').get().cnt;
  const complexes = db.prepare('SELECT COUNT(*) AS cnt FROM complexes').get().cnt;
  const schools = db.prepare('SELECT COUNT(*) AS cnt FROM schools').get().cnt;
  const teachers = db.prepare('SELECT COUNT(*) AS cnt FROM teachers').get().cnt;
  const students = db.prepare('SELECT COUNT(*) AS cnt FROM students').get().cnt;
  res.json({ directorates, complexes, schools, teachers, students });
});

app.get('/api/directorates', authMiddleware, (req, res) => {
  if (req.user.role === 'directorate') {
    return res.json(db.prepare('SELECT * FROM directorates WHERE id = ?').all(req.user.ref_id));
  }
  if (req.user.role === 'ministry') {
    return res.json(db.prepare('SELECT * FROM directorates ORDER BY id DESC').all());
  }
  res.json([]);
});

app.post('/api/directorates', authMiddleware, (req, res) => {
  if (req.user.role !== 'ministry') {
    return res.status(403).json({ error: 'إضافة المديرية متاحة لوزارة التربية فقط.' });
  }
  const name = String(req.body?.name || '').trim();
  const governorate = String(req.body?.governorate || '').trim();
  if (!name) return res.status(400).json({ error: 'يرجى إدخال اسم المديرية.' });

  const code = generateUniqueCode('DIR', 'directorates');
  const info = db.prepare(
    'INSERT INTO directorates (name, governorate, code) VALUES (?, ?, ?)'
  ).run(name, governorate, code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('directorate', ?, ?, 'directorate', ?)
  `).run(code, name, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المديرية (${name}) وتوليد رمز الدخول الخاص بها: ${code}`
  });
});

app.get('/api/complexes', authMiddleware, (req, res) => {
  if (req.user.role === 'ministry') {
    return res.json(db.prepare('SELECT * FROM complexes ORDER BY id DESC').all());
  }
  if (req.user.role === 'directorate') {
    return res.json(
      db.prepare('SELECT * FROM complexes WHERE directorate_id = ? ORDER BY id DESC').all(req.user.ref_id)
    );
  }
  if (req.user.role === 'complex') {
    return res.json(db.prepare('SELECT * FROM complexes WHERE id = ?').all(req.user.ref_id));
  }
  res.json([]);
});

app.post('/api/complexes', authMiddleware, (req, res) => {
  if (req.user.role !== 'directorate') {
    return res.status(403).json({ error: 'إضافة المجمع التربوي متاحة لمديرية التربية فقط.' });
  }
  const name = String(req.body?.name || '').trim();
  const area = String(req.body?.area || '').trim();
  if (!name) return res.status(400).json({ error: 'يرجى إدخال اسم المجمع التربوي.' });

  const code = generateUniqueCode('CMP', 'complexes');
  const info = db.prepare(
    'INSERT INTO complexes (directorate_id, name, area, code) VALUES (?, ?, ?, ?)'
  ).run(req.user.ref_id, name, area, code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('complex', ?, ?, 'complex', ?)
  `).run(code, name, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المجمع (${name}) وتوليد رمز الدخول الخاص به: ${code}`
  });
});

app.get('/api/schools', authMiddleware, (req, res) => {
  if (req.user.role === 'ministry') {
    return res.json(db.prepare('SELECT * FROM schools ORDER BY id DESC').all());
  }
  if (req.user.role === 'directorate') {
    return res.json(
      db.prepare(`
        SELECT s.* FROM schools s
        JOIN complexes c ON s.complex_id = c.id
        WHERE c.directorate_id = ?
        ORDER BY s.id DESC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'complex') {
    return res.json(
      db.prepare('SELECT * FROM schools WHERE complex_id = ? ORDER BY id DESC').all(req.user.ref_id)
    );
  }
  if (req.user.role === 'principal') {
    return res.json(db.prepare('SELECT * FROM schools WHERE id = ?').all(req.user.ref_id));
  }
  res.json([]);
});

app.post('/api/schools', authMiddleware, (req, res) => {
  if (req.user.role !== 'complex') {
    return res.status(403).json({ error: 'إضافة المدرسة متاحة للمجمع التربوي فقط.' });
  }
  const name = String(req.body?.name || '').trim();
  const address = String(req.body?.address || '').trim();
  if (!name) return res.status(400).json({ error: 'يرجى إدخال اسم المدرسة.' });

  const code = generateUniqueCode('SCH', 'schools');
  const info = db.prepare(
    'INSERT INTO schools (complex_id, name, address, code) VALUES (?, ?, ?, ?)'
  ).run(req.user.ref_id, name, address, code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('principal', ?, ?, 'school', ?)
  `).run(code, name, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المدرسة (${name}) وتوليد رمز الدخول الخاص بها: ${code}`
  });
});

app.get('/api/teachers', authMiddleware, (req, res) => {
  if (req.user.role === 'ministry') {
    return res.json(db.prepare('SELECT * FROM teachers ORDER BY id DESC').all());
  }
  if (req.user.role === 'directorate') {
    return res.json(
      db.prepare(`
        SELECT t.* FROM teachers t
        JOIN schools s ON t.school_id = s.id
        JOIN complexes c ON s.complex_id = c.id
        WHERE c.directorate_id = ?
        ORDER BY t.id DESC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'complex') {
    return res.json(
      db.prepare(`
        SELECT t.* FROM teachers t
        JOIN schools s ON t.school_id = s.id
        WHERE s.complex_id = ?
        ORDER BY t.id DESC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'principal') {
    return res.json(
      db.prepare('SELECT * FROM teachers WHERE school_id = ? ORDER BY id DESC').all(req.user.ref_id)
    );
  }
  if (req.user.role === 'teacher') {
    return res.json(db.prepare('SELECT * FROM teachers WHERE id = ?').all(req.user.ref_id));
  }
  res.json([]);
});

app.post('/api/teachers', authMiddleware, (req, res) => {
  if (req.user.role !== 'principal') {
    return res.status(403).json({ error: 'إضافة المعلم متاحة لإدارة المدرسة فقط.' });
  }
  const fullName = String(req.body?.full_name || '').trim();
  const subject = String(req.body?.subject || '').trim();
  if (!fullName) return res.status(400).json({ error: 'يرجى إدخال اسم المعلم.' });

  const code = generateUniqueCode('TCH', 'teachers');
  const info = db.prepare(
    'INSERT INTO teachers (school_id, full_name, subject, code) VALUES (?, ?, ?, ?)'
  ).run(req.user.ref_id, fullName, subject, code);

  db.prepare(`
    INSERT OR IGNORE INTO access_accounts (role, access_code, full_name, ref_type, ref_id)
    VALUES ('teacher', ?, ?, 'teacher', ?)
  `).run(code, fullName, info.lastInsertRowid);

  res.status(201).json({
    id: info.lastInsertRowid,
    code,
    message: `تمت إضافة المعلم (${fullName}) وتوليد رمز الدخول الخاص به: ${code}`
  });
});

app.get('/api/students', authMiddleware, (req, res) => {
  if (req.user.role === 'ministry') {
    return res.json(db.prepare('SELECT * FROM students ORDER BY id DESC').all());
  }
  if (req.user.role === 'directorate') {
    return res.json(
      db.prepare(`
        SELECT st.* FROM students st
        JOIN teachers t ON st.teacher_id = t.id
        JOIN schools s ON t.school_id = s.id
        JOIN complexes c ON s.complex_id = c.id
        WHERE c.directorate_id = ?
        ORDER BY st.id DESC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'complex') {
    return res.json(
      db.prepare(`
        SELECT st.* FROM students st
        JOIN teachers t ON st.teacher_id = t.id
        JOIN schools s ON t.school_id = s.id
        WHERE s.complex_id = ?
        ORDER BY st.id DESC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'principal') {
    return res.json(
      db.prepare(`
        SELECT st.* FROM students st
        JOIN teachers t ON st.teacher_id = t.id
        WHERE t.school_id = ?
        ORDER BY st.id DESC
      `).all(req.user.ref_id)
    );
  }
  if (req.user.role === 'teacher') {
    return res.json(
      db.prepare('SELECT * FROM students WHERE teacher_id = ? ORDER BY id DESC').all(req.user.ref_id)
    );
  }
  if (req.user.role === 'parent') {
    return res.json(db.prepare('SELECT * FROM students WHERE id = ?').all(req.user.ref_id));
  }
  res.json([]);
});

app.post('/api/students', authMiddleware, (req, res) => {
  if (req.user.role !== 'teacher') {
    return res.status(403).json({ error: 'إضافة الطالب متاحة للمعلم فقط.' });
  }
  const fullName = String(req.body?.full_name || '').trim();
  const parentName = String(req.body?.parent_name || '').trim();
  const grade = String(req.body?.grade || '').trim();
  if (!fullName) return res.status(400).json({ error: 'يرجى إدخال اسم الطالب.' });

  const studentCode = generateUniqueCode('STD', 'students', 'student_code');
  const parentCode = generateUniqueCode('PRT', 'students', 'parent_code');

  const info = db.prepare(`
    INSERT INTO students (teacher_id, full_name, parent_name, grade, student_code, parent_code)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.ref_id, fullName, parentName, grade, studentCode, parentCode);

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

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Midad server listening on ${PORT}`);
});
