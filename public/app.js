'use strict';

function safeGetToken() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem('midad_token') || '';
    }
  } catch {
    // تجاهل في البيئات التي تمنع الوصول للتخزين المحلي
  }
  return '';
}

function safeSetToken(value) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (value) window.localStorage.setItem('midad_token', value);
      else window.localStorage.removeItem('midad_token');
    }
  } catch {
    // تجاهل في البيئات التي تمنع الوصول للتخزين المحلي
  }
}

const state = {
  token: safeGetToken(),
  user: null,
  selectedRole: 'ministry',
  directorates: [],
  complexes: [],
  schools: [],
  teachers: [],
  students: [],
  expanded: new Set()
};

const ROLE_LABELS = {
  ministry: 'وزارة التربية',
  directorate: 'مديرية التربية',
  complex: 'المجمع التربوي',
  principal: 'المدرسة',
  teacher: 'المعلم',
  parent: 'ولي الأمر'
};

function showNotice(msg, isError = false) {
  const el = document.getElementById('globalNotice');
  if (!el) return;
  el.textContent = msg;
  el.className = `alert ${isError ? 'alert-err' : 'alert-ok'}`;
  el.classList.remove('hidden');
}

function hideNotice() {
  const el = document.getElementById('globalNotice');
  if (el) el.classList.add('hidden');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showNotice(`تم نسخ الرمز: ${text}`);
  } catch {
    showNotice(`الرمز: ${text}`);
  }
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportSystemFile() {
  const payload = {
    system: 'مِداد الوطنية — نظام الإدارة التعليمية',
    designedAndSignedBy: 'أبو منيار',
    exportedAt: new Date().toISOString(),
    exportedBy: state.user
      ? { role: ROLE_LABELS[state.user.role] || state.user.role, code: state.user.access_code }
      : null,
    data: {
      directorates: state.directorates,
      complexes: state.complexes,
      schools: state.schools,
      teachers: state.teachers,
      students: state.students
    }
  };
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(
    JSON.stringify(payload, null, 2),
    `midad-abu-mniar-${stamp}.json`,
    'application/json;charset=utf-8'
  );
  showNotice('تم حفظ ملف JSON بنجاح (بتوقيع أبو منيار).');
}

function escapeCsvCell(val) {
  const str = String(val ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

function exportCsvFile() {
  const rows = [
    ['النوع', 'الاسم', 'الرمز الأساسي', 'معلومات إضافية / ولي الأمر', 'رمز ولي الأمر', 'المصمم والموقّع']
  ];

  state.directorates.forEach((d) => {
    rows.push(['مديرية', d.name, d.code, d.governorate || '', '', 'أبو منيار']);
  });
  state.complexes.forEach((c) => {
    rows.push(['مجمع تربوي', c.name, c.code, c.area || '', '', 'أبو منيار']);
  });
  state.schools.forEach((s) => {
    rows.push(['مدرسة', s.name, s.code, s.address || s.complex_name || '', '', 'أبو منيار']);
  });
  state.teachers.forEach((t) => {
    rows.push(['معلم', t.full_name, t.code, t.subject || '', '', 'أبو منيار']);
  });
  state.students.forEach((st) => {
    rows.push([
      'طالب',
      st.full_name,
      st.student_code,
      `ولي الأمر: ${st.parent_name || ''}${st.grade ? ` - ${st.grade}` : ''}`,
      st.parent_code || '',
      'أبو منيار'
    ]);
  });

  const csvContent = '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(csvContent, `midad-abu-mniar-${stamp}.csv`, 'text/csv;charset=utf-8;');
  showNotice('تم حفظ ملف CSV بنجاح (بتوقيع أبو منيار).');
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حدث خطأ في الطلب.');
  return data;
}

async function loadTopbar() {
  const statusEl = document.getElementById('connStatus');
  try {
    await api('/api/status');
    statusEl.textContent = 'متصل بالخادم';
  } catch {
    statusEl.textContent = 'غير متصل';
  }

  try {
    const info = await api('/api/public/topbar');
    if (info.date) {
      document.getElementById('topDate').textContent =
        `${info.date.day_name} • ${info.date.gregorian_date} • ${info.date.hijri_date}`;
    }
    if (info.weather) {
      document.getElementById('topWeather').textContent =
        `${info.weather.location}: ${info.weather.temp} (${info.weather.description})`;
    }
    if (info.prayer?.visible && info.prayer?.times) {
      const t = info.prayer.times;
      document.getElementById('topPrayer').textContent =
        `الصلاة (${info.prayer.city}): فجر ${t.fajr} | ظهر ${t.dhuhr} | عصر ${t.asr} | مغرب ${t.maghrib} | عشاء ${t.isha}`;
    } else {
      document.getElementById('topPrayer').textContent = '';
    }
  } catch {
    // تجاهل بصمت إذا لم يتوفر الشريط
  }
}

function renderRoleForm() {
  const role = state.user?.role;
  const titleEl = document.getElementById('formTitle');
  const box = document.getElementById('formContainer');

  if (role === 'ministry') {
    titleEl.textContent = 'إضافة مديرية تابعة للوزارة';
    box.innerHTML = `
      <form id="addDirForm">
        <div class="field">
          <label>اسم المديرية</label>
          <input name="name" required placeholder="مثال: مديرية تربية حمص" />
        </div>
        <div class="field">
          <label>المحافظة / المنطقة</label>
          <input name="governorate" placeholder="مثال: حمص" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ وتوليد رمز المديرية</button>
      </form>
    `;
    document.getElementById('addDirForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/directorates', {
          method: 'POST',
          body: JSON.stringify({ name: fd.get('name'), governorate: fd.get('governorate') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) {
        showNotice(err.message, true);
      }
    });
    return;
  }

  if (role === 'directorate') {
    titleEl.textContent = 'إضافة مجمع تربوي تابع للمديرية';
    box.innerHTML = `
      <form id="addCmpForm">
        <div class="field">
          <label>اسم المجمع التربوي</label>
          <input name="name" required placeholder="مثال: مجمع المخرم التربوي" />
        </div>
        <div class="field">
          <label>البلدة أو القطاع</label>
          <input name="area" placeholder="مثال: المخرم" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ وتوليد رمز المجمع</button>
      </form>
    `;
    document.getElementById('addCmpForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/complexes', {
          method: 'POST',
          body: JSON.stringify({ name: fd.get('name'), area: fd.get('area') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) {
        showNotice(err.message, true);
      }
    });
    return;
  }

  if (role === 'complex') {
    titleEl.textContent = 'إضافة مدرسة تابعة للمجمع';
    box.innerHTML = `
      <form id="addSchForm">
        <div class="field">
          <label>اسم المدرسة</label>
          <input name="name" required placeholder="مثال: مدرسة البطمة الأساسية" />
        </div>
        <div class="field">
          <label>العنوان</label>
          <input name="address" placeholder="مثال: قرية البطمة" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ وتوليد رمز المدرسة</button>
      </form>
    `;
    document.getElementById('addSchForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/schools', {
          method: 'POST',
          body: JSON.stringify({ name: fd.get('name'), address: fd.get('address') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) {
        showNotice(err.message, true);
      }
    });
    return;
  }

  if (role === 'principal') {
    titleEl.textContent = 'إضافة معلم تابع للمدرسة';
    box.innerHTML = `
      <form id="addTchForm">
        <div class="field">
          <label>اسم المعلم الكامل</label>
          <input name="full_name" required placeholder="مثال: أ. محمد المحمد" />
        </div>
        <div class="field">
          <label>المادة / الصف والشعبة</label>
          <input name="subject" placeholder="مثال: رياضيات - سابع/أ" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ وتوليد رمز المعلم</button>
      </form>
    `;
    document.getElementById('addTchForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/teachers', {
          method: 'POST',
          body: JSON.stringify({ full_name: fd.get('full_name'), subject: fd.get('subject') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) {
        showNotice(err.message, true);
      }
    });
    return;
  }

  if (role === 'teacher') {
    titleEl.textContent = 'إضافة طالب وولي أمره';
    box.innerHTML = `
      <form id="addStdForm">
        <div class="field">
          <label>اسم الطالب الكامل</label>
          <input name="full_name" required placeholder="مثال: سامر المحمد" />
        </div>
        <div class="field">
          <label>اسم ولي الأمر</label>
          <input name="parent_name" placeholder="مثال: أبو سامر المحمد" />
        </div>
        <div class="field">
          <label>الصف والشعبة</label>
          <input name="grade" placeholder="مثال: سابع / أ" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إضافة الطالب وتوليد رمز ولي الأمر</button>
      </form>
    `;
    document.getElementById('addStdForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/students', {
          method: 'POST',
          body: JSON.stringify({
            full_name: fd.get('full_name'),
            parent_name: fd.get('parent_name'),
            grade: fd.get('grade')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) {
        showNotice(err.message, true);
      }
    });
    return;
  }

  titleEl.textContent = 'متابعة الطالب';
  box.innerHTML = `<p class="brand-sub">حساب ولي الأمر مخصص لمتابعة بيانات الطالب المرتبط برمزه في الشجرة.</p>`;
}

function toggleExpand(key) {
  if (state.expanded.has(key)) state.expanded.delete(key);
  else state.expanded.add(key);
  renderTree();
}

function makeBadge(code) {
  return `<span class="code-badge">${code}</span> <button type="button" class="btn btn-copy" onclick="event.stopPropagation(); copyText('${code}')">نسخ</button>`;
}

function renderTree() {
  const container = document.getElementById('treeContainer');
  if (!container) return;

  const renderStudents = (list) => {
    if (!list.length) return `<div class="muted-note">لا يوجد طلاب مضافون هنا بعد.</div>`;
    return list.map((st) => `
      <div class="tree-node">
        <div class="node-header" style="cursor:default;">
          <div>
            <strong>طالب: ${st.full_name}</strong>
            <div class="muted-note" style="margin:2px 0 0;">ولي الأمر: ${st.parent_name || 'ولي أمر'} ${st.grade ? `• ${st.grade}` : ''}</div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <span class="muted-note" style="margin:0;">رمز ولي الأمر:</span>
            ${makeBadge(st.parent_code)}
          </div>
        </div>
      </div>
    `).join('');
  };

  const renderTeachers = (schoolId) => {
    const list = state.teachers.filter((t) => Number(t.school_id) === Number(schoolId));
    if (!list.length) return `<div class="muted-note">لا يوجد معلمون مضافون في هذه المدرسة بعد.</div>`;
    return list.map((t) => {
      const key = `tch-${t.id}`;
      const open = state.expanded.has(key);
      const tStudents = state.students.filter((s) => Number(s.teacher_id) === Number(t.id));
      return `
        <div class="tree-node">
          <div class="node-header" onclick="toggleExpand('${key}')">
            <div>
              <strong>${open ? '▼' : '◀'} معلم: ${t.full_name}</strong>
              ${t.subject ? `<span class="muted-note">(${t.subject})</span>` : ''}
            </div>
            <div>${makeBadge(t.code)}</div>
          </div>
          ${open ? `<div class="node-children">${renderStudents(tStudents)}</div>` : ''}
        </div>
      `;
    }).join('');
  };

  const renderSchools = (complexId) => {
    const list = state.schools.filter((s) => Number(s.complex_id) === Number(complexId));
    if (!list.length) return `<div class="muted-note">لا توجد مدارس تابعة لهذا المجمع بعد.</div>`;
    return list.map((s) => {
      const key = `sch-${s.id}`;
      const open = state.expanded.has(key);
      return `
        <div class="tree-node">
          <div class="node-header" onclick="toggleExpand('${key}')">
            <div><strong>${open ? '▼' : '◀'} مدرسة: ${s.name}</strong></div>
            <div>${makeBadge(s.code)}</div>
          </div>
          ${open ? `<div class="node-children">${renderTeachers(s.id)}</div>` : ''}
        </div>
      `;
    }).join('');
  };

  const renderComplexes = (dirId) => {
    const list = state.complexes.filter((c) => Number(c.directorate_id) === Number(dirId));
    if (!list.length) return `<div class="muted-note">لا توجد مجمعات تابعة لهذه المديرية بعد.</div>`;
    return list.map((c) => {
      const key = `cmp-${c.id}`;
      const open = state.expanded.has(key);
      return `
        <div class="tree-node">
          <div class="node-header" onclick="toggleExpand('${key}')">
            <div><strong>${open ? '▼' : '◀'} مجمع: ${c.name}</strong></div>
            <div>${makeBadge(c.code)}</div>
          </div>
          ${open ? `<div class="node-children">${renderSchools(c.id)}</div>` : ''}
        </div>
      `;
    }).join('');
  };

  if (state.user?.role === 'parent') {
    container.innerHTML = renderStudents(state.students);
    return;
  }

  if (state.user?.role === 'teacher') {
    container.innerHTML = `
      <div class="tree-node">
        <div class="node-header" style="cursor:default;">
          <div><strong>${state.user.full_name}</strong></div>
          <div>${makeBadge(state.user.access_code)}</div>
        </div>
        <div class="node-children">${renderStudents(state.students)}</div>
      </div>
    `;
    return;
  }

  if (!state.directorates.length && state.complexes.length) {
    container.innerHTML = state.complexes.map((c) => {
      const key = `cmp-${c.id}`;
      const open = state.expanded.has(key);
      return `
        <div class="tree-node">
          <div class="node-header" onclick="toggleExpand('${key}')">
            <div><strong>${open ? '▼' : '◀'} مجمع: ${c.name}</strong></div>
            <div>${makeBadge(c.code)}</div>
          </div>
          ${open ? `<div class="node-children">${renderSchools(c.id)}</div>` : ''}
        </div>
      `;
    }).join('');
    return;
  }

  if (!state.directorates.length) {
    container.innerHTML = `<div class="muted-note">لا توجد مديريات مضافة بعد. ابدأ بإضافة مديرية من اللوحة المجاورة.</div>`;
    return;
  }

  container.innerHTML = state.directorates.map((d) => {
    const key = `dir-${d.id}`;
    const open = state.expanded.has(key);
    return `
      <div class="tree-node">
        <div class="node-header" onclick="toggleExpand('${key}')">
          <div><strong>${open ? '▼' : '◀'} مديرية: ${d.name}</strong></div>
          <div>${makeBadge(d.code)}</div>
        </div>
        ${open ? `<div class="node-children">${renderComplexes(d.id)}</div>` : ''}
      </div>
    `;
  }).join('');
}

async function refreshAll() {
  const [dash, dirs, cmps, schs, tchs, stds] = await Promise.all([
    api('/api/dashboard').catch(() => ({})),
    api('/api/directorates').catch(() => []),
    api('/api/complexes').catch(() => []),
    api('/api/schools').catch(() => []),
    api('/api/teachers').catch(() => []),
    api('/api/students').catch(() => [])
  ]);

  document.getElementById('stDirectorates').textContent = dash.directorates ?? dirs.length ?? 0;
  document.getElementById('stComplexes').textContent = dash.complexes ?? cmps.length ?? 0;
  document.getElementById('stSchools').textContent = dash.schools ?? schs.length ?? 0;
  document.getElementById('stTeachers').textContent = dash.teachers ?? tchs.length ?? 0;
  document.getElementById('stStudents').textContent = dash.students ?? stds.length ?? 0;

  state.directorates = dirs;
  state.complexes = cmps;
  state.schools = schs;
  state.teachers = tchs;
  state.students = stds;

  dirs.forEach((d) => state.expanded.add(`dir-${d.id}`));
  cmps.forEach((c) => state.expanded.add(`cmp-${c.id}`));
  schs.forEach((s) => state.expanded.add(`sch-${s.id}`));
  tchs.forEach((t) => state.expanded.add(`tch-${t.id}`));

  renderTree();
}

function enterApp(user) {
  state.user = user;
  document.getElementById('loginSection').classList.add('hidden');
  document.getElementById('appSection').classList.remove('hidden');
  const badge = document.getElementById('currentUserBadge');
  badge.textContent = `${ROLE_LABELS[user.role] || user.role} • ${user.access_code}`;
  document.getElementById('sessionBar').classList.remove('hidden');
  renderRoleForm();
  refreshAll();
}

function logout() {
  state.token = '';
  state.user = null;
  safeSetToken('');
  document.getElementById('appSection').classList.add('hidden');
  document.getElementById('sessionBar').classList.add('hidden');
  document.getElementById('loginSection').classList.remove('hidden');
  hideNotice();
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', async () => {
    await loadTopbar();

    document.querySelectorAll('.role-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.role-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.selectedRole = btn.dataset.role;
      });
    });

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideNotice();
      const code = document.getElementById('accessCodeInput').value.trim();
      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ code, role: state.selectedRole })
        });
        state.token = res.token;
        safeSetToken(res.token);
        document.getElementById('accessCodeInput').value = '';
        enterApp(res.user);
      } catch (err) {
        showNotice(err.message, true);
      }
    });

    document.getElementById('logoutBtn').addEventListener('click', logout);
    document.getElementById('refreshTreeBtn').addEventListener('click', () => refreshAll());
    document.getElementById('printTreeBtn').addEventListener('click', () => window.print());
    document.getElementById('exportCsvBtn').addEventListener('click', exportCsvFile);
    document.getElementById('exportFileBtn').addEventListener('click', exportSystemFile);

    if (state.token) {
      try {
        const me = await api('/api/auth/me');
        enterApp(me.user);
      } catch {
        logout();
      }
    }
  });
}
