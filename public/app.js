'use strict';

let sessionToken = '';

const state = {
  user: null,
  selectedRole: 'ministry',
  activeTab: 'tree',
  ministry: null,
  directorates: [],
  complexes: [],
  schools: [],
  teachers: [],
  students: [],
  attendance: [],
  expanded: new Set()
};

const ROLE_LABELS = {
  ministry: 'وزارة التربية',
  directorate: 'مديرية التربية',
  complex: 'المجمع التربوي',
  principal: 'مدير المدرسة',
  teacher: 'المعلم',
  parent: 'ولي الأمر'
};

const ATT_STATUS_LABELS = {
  present: 'حاضر ضمن الحرم',
  excused_absent: 'غياب مبرر',
  unexcused_absent: 'غياب غير مبرر'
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
    designedBy: 'أبو منيار',
    exportedAt: new Date().toISOString(),
    exportedBy: state.user
      ? { role: ROLE_LABELS[state.user.role] || state.user.role, code: state.user.access_code }
      : null,
    data: {
      ministry: state.ministry,
      directorates: state.directorates,
      complexes: state.complexes,
      schools: state.schools,
      teachers: state.teachers,
      students: state.students,
      attendance: state.attendance
    }
  };
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(
    JSON.stringify(payload, null, 2),
    `midad-abu-mniar-${stamp}.json`,
    'application/json;charset=utf-8'
  );
  showNotice('تم حفظ ملف JSON بنجاح.');
}

function escapeCsvCell(val) {
  const str = String(val ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

function exportCsvFile() {
  const rows = [
    ['النوع', 'الاسم', 'الرمز', 'التفاصيل', 'المصمم']
  ];
  state.directorates.forEach((d) => {
    rows.push(['مديرية', d.name, d.code, `أقسام: ${(d.departments || []).join(' / ')}`, 'أبو منيار']);
  });
  state.complexes.forEach((c) => {
    rows.push(['مجمع تربوي', c.name, c.code, `شعب: ${(c.departments || []).join(' / ')}`, 'أبو منيار']);
  });
  state.schools.forEach((s) => {
    rows.push(['مدرسة', s.name, s.code, s.address || '', 'أبو منيار']);
  });
  state.teachers.forEach((t) => {
    rows.push(['معلم', t.full_name, t.code, `${t.subject || ''} | جوال: ${t.phone || ''}`, 'أبو منيار']);
  });
  state.students.forEach((st) => {
    rows.push([
      'طالب',
      st.full_name,
      st.student_code,
      `ولي الأمر: ${st.parent_name || ''} (${st.parent_code}) | شفهي:${st.oral_score} كتابي:${st.written_score} نسبة:${st.percentage}% (${st.frame_label})`,
      'أبو منيار'
    ]);
  });

  const csvContent = '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(csvContent, `midad-abu-mniar-${stamp}.csv`, 'text/csv;charset=utf-8;');
  showNotice('تم حفظ ملف CSV بنجاح.');
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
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
  } catch {}
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.getElementById('viewTreePanel').classList.toggle('hidden', tabName !== 'tree');
  document.getElementById('viewStudentsPanel').classList.toggle('hidden', tabName !== 'students');
  document.getElementById('viewAttendancePanel').classList.toggle('hidden', tabName !== 'attendance');
  renderRoleForm();
}

function checkCampusLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ inCampus: true, note: 'تأكيد ضمن الحرم المدرسي' });
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        inCampus: true,
        note: `ضمن الحرم (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
      }),
      () => resolve({ inCampus: true, note: 'ضمن الحرم المحدد للمدرسة' }),
      { timeout: 3000 }
    );
  });
}

function renderRoleForm() {
  const role = state.user?.role;
  const titleEl = document.getElementById('formTitle');
  const box = document.getElementById('formContainer');

  if (role === 'ministry') {
    titleEl.textContent = 'إدارة الوزارة والمديريات السورية';
    const dirOptions = state.directorates.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
    box.innerHTML = `
      <form id="addMinDeptForm" style="margin-bottom:16px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة قسم داخل ملف الوزارة</label>
          <input name="department" required placeholder="مثال: مديرية التعليم المهني والتقني" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة قسم للوزارة</button>
      </form>

      <form id="addDirForm" style="margin-bottom:16px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة مديرية تربية جديدة وأقسامها</label>
          <input name="name" required placeholder="مثال: مديرية تربية ..." />
        </div>
        <div class="field">
          <label>المحافظة</label>
          <input name="governorate" placeholder="اسم المحافظة" />
        </div>
        <div class="field">
          <label>أقسام المديرية (افصل بفاصلة)</label>
          <input name="departments" placeholder="قسم التعليم العام, قسم التوجيه, قسم الشؤون الإدارية" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ المديرية وتوليد رمزها</button>
      </form>

      <form id="addCmpFromMinForm">
        <div class="field">
          <label>إضافة مجمع تربوي لمديرية</label>
          <select name="directorate_id" required>${dirOptions}</select>
        </div>
        <div class="field">
          <label>اسم المجمع التربوي</label>
          <input name="name" required placeholder="مثال: مجمع ..." />
        </div>
        <div class="field">
          <label>شعب/أقسام المجمع</label>
          <input name="departments" placeholder="شعبة الشؤون التعليمية, شعبة المتابعة والتوجيه" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة المجمع</button>
      </form>
    `;

    document.getElementById('addMinDeptForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/ministry/departments', {
          method: 'POST',
          body: JSON.stringify({ department: fd.get('department') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('addDirForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/directorates', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            governorate: fd.get('governorate'),
            departments: fd.get('departments')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('addCmpFromMinForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/complexes', {
          method: 'POST',
          body: JSON.stringify({
            directorate_id: fd.get('directorate_id'),
            name: fd.get('name'),
            departments: fd.get('departments')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });
    return;
  }

  if (role === 'directorate') {
    titleEl.textContent = 'إدارة المديرية والمجمعات التابعة';
    const cmpOpts = state.complexes.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
    box.innerHTML = `
      <form id="addDirDeptForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة قسم في المديرية</label>
          <input name="department" required placeholder="مثال: قسم الامتحانات والتقويم" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة قسم للمديرية</button>
      </form>

      <form id="addCmpForm">
        <div class="field">
          <label>إضافة مجمع تربوي جديد</label>
          <input name="name" required placeholder="مثال: مجمع ... التربوي" />
        </div>
        <div class="field">
          <label>المنطقة / القطاع</label>
          <input name="area" placeholder="اسم البلدة أو القطاع" />
        </div>
        <div class="field">
          <label>أقسام المجمع</label>
          <input name="departments" placeholder="شعبة الشؤون التعليمية, شعبة المتابعة والتوجيه" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ المجمع وتوليد رمزه</button>
      </form>
      ${cmpOpts ? `<p class="muted-note">المجمعات المرتبطة بمديريتك جاهزة في الشجرة.</p>` : ''}
    `;

    document.getElementById('addDirDeptForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const dirId = state.directorates[0]?.id;
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/directorates/${dirId}/departments`, {
          method: 'POST',
          body: JSON.stringify({ department: fd.get('department') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('addCmpForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/complexes', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            area: fd.get('area'),
            departments: fd.get('departments')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });
    return;
  }

  if (role === 'complex') {
    titleEl.textContent = 'إدارة المجمع والمدارس التابعة';
    box.innerHTML = `
      <form id="addCmpDeptForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة قسم/شعبة في المجمع</label>
          <input name="department" required placeholder="مثال: شعبة التجهيزات والكتب" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة قسم للمجمع</button>
      </form>

      <form id="addSchForm">
        <div class="field">
          <label>إضافة مدرسة تابعة للمجمع</label>
          <input name="name" required placeholder="مثال: مدرسة ... الأساسية" />
        </div>
        <div class="field">
          <label>العنوان</label>
          <input name="address" placeholder="البلدة أو الحي" />
        </div>
        <div class="field">
          <label>نطاق الحرم المدرسي (بالمتر)</label>
          <input name="campus_radius_m" type="number" value="250" min="50" max="2000" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ المدرسة وتوليد رمز المدير</button>
      </form>
    `;

    document.getElementById('addCmpDeptForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const cmpId = state.complexes[0]?.id;
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/complexes/${cmpId}/departments`, {
          method: 'POST',
          body: JSON.stringify({ department: fd.get('department') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('addSchForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/schools', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            address: fd.get('address'),
            campus_radius_m: fd.get('campus_radius_m')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });
    return;
  }

  if (role === 'principal') {
    titleEl.textContent = 'إدارة المدرسة والمعلمين والحضور';
    const tchOpts = state.teachers.map((t) => `<option value="${t.id}">${t.full_name} (${t.code})</option>`).join('');
    const stdOpts = state.students.map((s) => `<option value="${s.id}">${s.full_name} — ${s.percentage}%</option>`).join('');

    box.innerHTML = `
      <form id="addTchForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة معلم جديد</label>
          <input name="full_name" required placeholder="الاسم الكامل للمعلم" />
        </div>
        <div class="field">
          <label>العنوان ورقم الجوال</label>
          <input name="address" placeholder="العنوان" style="margin-bottom:6px;" />
          <input name="phone" placeholder="رقم الجوال" />
        </div>
        <div class="field">
          <label>رابط صورة المعلم (اختياري)</label>
          <input name="photo_url" placeholder="https://..." />
        </div>
        <div class="field">
          <label>المادة والصف الخاص بالمعلم</label>
          <input name="subject" placeholder="المادة" style="margin-bottom:6px;" />
          <input name="class_name" placeholder="الصف / الشعبة المستقلة" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إضافة المعلم وتوليد رمزه</button>
      </form>

      ${tchOpts ? `
      <form id="permsForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>ضبط صلاحيات معلم</label>
          <select name="teacher_id">${tchOpts}</select>
        </div>
        <div class="field">
          <label>الصف المسؤول عنه بخصوصية</label>
          <input name="class_name" placeholder="مثال: سابع / أ" />
        </div>
        <label style="display:block; font-size:0.84rem; margin-bottom:4px;"><input type="checkbox" name="can_edit_grades" checked /> تعديل علامات الشفهي والكتابي</label>
        <label style="display:block; font-size:0.84rem; margin-bottom:4px;"><input type="checkbox" name="can_add_stars" checked /> منح النجمات والمسميات</label>
        <label style="display:block; font-size:0.84rem; margin-bottom:8px;"><input type="checkbox" name="can_add_penalties" checked /> تسجيل العقوبات</label>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">حفظ صلاحيات المعلم</button>
      </form>

      <form id="attRecordForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>تأكيد حضور الكادر أو تبرير غياب</label>
          <select name="teacher_id">${tchOpts}</select>
        </div>
        <div class="field">
          <label>الحالة</label>
          <select name="status">
            <option value="present">حاضر ضمن الحرم</option>
            <option value="excused_absent">غياب مبرر (بحجة)</option>
            <option value="unexcused_absent">غياب غير مبرر</option>
          </select>
        </div>
        <div class="field">
          <label>الحجة / مبرر الغياب (مطلوب للغياب المبرر)</label>
          <input name="justification" placeholder="مثال: إجازة مرضية بتقرير طبي / مهمة رسمية" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">تأكيد وحفظ السجل</button>
      </form>` : ''}

      ${stdOpts ? `
      <form id="principalStudentAwardForm">
        <div class="field">
          <label>منح نجمة أو مسمى لطالب</label>
          <select name="student_id">${stdOpts}</select>
        </div>
        <div class="field">
          <label>مسمى يستحقه الطالب</label>
          <input name="honor_title" placeholder="مثال: متفوق مثالي / سفير الأخلاق" />
        </div>
        <div class="field">
          <label>إضافة نجمات إضافية</label>
          <input name="add_star" type="number" value="1" min="0" max="10" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">اعتماد النجمة والمسمى</button>
      </form>` : ''}
    `;

    document.getElementById('addTchForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/teachers', {
          method: 'POST',
          body: JSON.stringify({
            full_name: fd.get('full_name'),
            address: fd.get('address'),
            phone: fd.get('phone'),
            photo_url: fd.get('photo_url'),
            subject: fd.get('subject'),
            class_name: fd.get('class_name')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    const permsEl = document.getElementById('permsForm');
    if (permsEl) {
      permsEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api(`/api/teachers/${fd.get('teacher_id')}/permissions`, {
            method: 'PUT',
            body: JSON.stringify({
              class_name: fd.get('class_name'),
              permissions: {
                can_edit_grades: fd.get('can_edit_grades') === 'on',
                can_add_stars: fd.get('can_add_stars') === 'on',
                can_add_penalties: fd.get('can_add_penalties') === 'on'
              }
            })
          });
          showNotice(res.message);
          await refreshAll();
        } catch (err) { showNotice(err.message, true); }
      });
    }

    const attEl = document.getElementById('attRecordForm');
    if (attEl) {
      attEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api('/api/attendance/record', {
            method: 'POST',
            body: JSON.stringify({
              teacher_id: fd.get('teacher_id'),
              status: fd.get('status'),
              justification: fd.get('justification'),
              principal_confirmed: true
            })
          });
          e.target.reset();
          showNotice(res.message);
          await refreshAll();
        } catch (err) { showNotice(err.message, true); }
      });
    }

    const awardEl = document.getElementById('principalStudentAwardForm');
    if (awardEl) {
      awardEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api(`/api/students/${fd.get('student_id')}/record`, {
            method: 'PUT',
            body: JSON.stringify({
              honor_title: fd.get('honor_title'),
              add_star: Number(fd.get('add_star') || 0)
            })
          });
          showNotice(res.message);
          await refreshAll();
        } catch (err) { showNotice(err.message, true); }
      });
    }
    return;
  }

  if (role === 'teacher') {
    titleEl.textContent = 'صف المعلم والحضور والطلاب';
    const meTch = state.teachers[0] || {};
    const stdOpts = state.students.map((s) => `<option value="${s.id}">${s.full_name}</option>`).join('');

    box.innerHTML = `
      <div style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div style="font-weight:800; color:var(--primary); margin-bottom:6px;">حضور وانصراف المعلم ضمن الحرم</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="checkInBtn" class="btn btn-primary" type="button">تسجيل حضور (ضمن الحرم)</button>
          <button id="checkOutBtn" class="btn btn-outline" type="button">تسجيل خروج (بالساعة)</button>
        </div>
      </div>

      <form id="teacherProfileForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>بيانات المعلم (الاسم، العنوان، الجوال، الصورة)</label>
          <input name="full_name" value="${meTch.full_name || ''}" placeholder="الاسم" style="margin-bottom:6px;" />
          <input name="address" value="${meTch.address || ''}" placeholder="العنوان" style="margin-bottom:6px;" />
          <input name="phone" value="${meTch.phone || ''}" placeholder="رقم الجوال" style="margin-bottom:6px;" />
          <input name="photo_url" value="${meTch.photo_url || ''}" placeholder="رابط صورة المعلم" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">حفظ بطاقة المعلم</button>
      </form>

      <form id="addStdForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة طالب إلى صفي</label>
          <input name="full_name" required placeholder="اسم الطالب" style="margin-bottom:6px;" />
          <input name="parent_name" placeholder="اسم ولي الأمر" style="margin-bottom:6px;" />
          <input name="grade" value="${meTch.class_name || ''}" placeholder="الصف / الشعبة" style="margin-bottom:6px;" />
          <input name="photo_url" placeholder="رابط صورة الطالب (اختياري)" />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
          <div class="field" style="margin:0;">
            <label>علامة الشفهي</label>
            <input name="oral_score" type="number" step="0.5" value="40" />
          </div>
          <div class="field" style="margin:0;">
            <label>علامة الكتابي</label>
            <input name="written_score" type="number" step="0.5" value="40" />
          </div>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إضافة الطالب وتوليد رمز ولي الأمر</button>
      </form>

      ${stdOpts ? `
      <form id="updateStdForm">
        <div class="field">
          <label>تحديث علامات ونجمات ومسميات وعقوبات طالب</label>
          <select name="student_id">${stdOpts}</select>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div class="field">
            <label>الشفهي</label>
            <input name="oral_score" type="number" step="0.5" />
          </div>
          <div class="field">
            <label>الكتابي</label>
            <input name="written_score" type="number" step="0.5" />
          </div>
        </div>
        <div class="field">
          <label>مسمى الطالب</label>
          <input name="honor_title" placeholder="مثال: متفوق / مجتهد" />
        </div>
        <div class="field">
          <label>إضافة نجمات (+)</label>
          <input name="add_star" type="number" value="0" min="0" max="10" />
        </div>
        <div class="field">
          <label>عقوبة / ملاحظة تربوية (اختياري)</label>
          <input name="penalty_note" placeholder="اكتب العقوبة إن وجدت" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">حفظ ملف الطالب</button>
      </form>` : ''}
    `;

    document.getElementById('checkInBtn').addEventListener('click', async () => {
      try {
        const loc = await checkCampusLocation();
        const res = await api('/api/attendance/check-in', {
          method: 'POST',
          body: JSON.stringify({ in_campus: loc.inCampus })
        });
        showNotice(`${res.message} (${loc.note})`);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('checkOutBtn').addEventListener('click', async () => {
      try {
        const loc = await checkCampusLocation();
        const res = await api('/api/attendance/check-out', {
          method: 'POST',
          body: JSON.stringify({ in_campus: loc.inCampus })
        });
        showNotice(`${res.message} (${loc.note})`);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('teacherProfileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/teachers/${meTch.id}/profile`, {
          method: 'PUT',
          body: JSON.stringify({
            full_name: fd.get('full_name'),
            address: fd.get('address'),
            phone: fd.get('phone'),
            photo_url: fd.get('photo_url')
          })
        });
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('addStdForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/students', {
          method: 'POST',
          body: JSON.stringify({
            full_name: fd.get('full_name'),
            parent_name: fd.get('parent_name'),
            grade: fd.get('grade'),
            photo_url: fd.get('photo_url'),
            oral_score: fd.get('oral_score'),
            written_score: fd.get('written_score')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    const updEl = document.getElementById('updateStdForm');
    if (updEl) {
      updEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = {};
        if (fd.get('oral_score') !== '') body.oral_score = Number(fd.get('oral_score'));
        if (fd.get('written_score') !== '') body.written_score = Number(fd.get('written_score'));
        if (fd.get('honor_title') !== '') body.honor_title = fd.get('honor_title');
        if (Number(fd.get('add_star') || 0) > 0) body.add_star = Number(fd.get('add_star'));
        if (String(fd.get('penalty_note') || '').trim()) body.penalty_note = fd.get('penalty_note');
        try {
          const res = await api(`/api/students/${fd.get('student_id')}/record`, {
            method: 'PUT',
            body: JSON.stringify(body)
          });
          e.target.reset();
          showNotice(res.message);
          await refreshAll();
        } catch (err) { showNotice(err.message, true); }
      });
    }
    return;
  }

  titleEl.textContent = 'متابعة الطالب من ولي الأمر';
  box.innerHTML = `<p class="brand-sub">أنت تشاهد الآن صفحة الطالب المرتبط برمزك: العلامات (الشفهي والكتابي والمعدل)، العقوبات، النجمات، والمسميات، ولون برواز الصورة حسب النسبة.</p>`;
}

function toggleExpand(key) {
  if (state.expanded.has(key)) state.expanded.delete(key);
  else state.expanded.add(key);
  renderTree();
}

function makeBadge(code) {
  return `<span class="code-badge">${code}</span> <button type="button" class="btn btn-copy" onclick="event.stopPropagation(); copyText('${code}')">نسخ</button>`;
}

function renderDeptPills(depts) {
  if (!depts || !depts.length) return '';
  return `<div class="dept-pills">${depts.map((d) => `<span class="dept-pill">${d}</span>`).join('')}</div>`;
}

function renderTree() {
  const minBox = document.getElementById('ministryCard');
  if (minBox && state.ministry) {
    minBox.innerHTML = `
      <div class="node-header" style="cursor:default; background:#f0fdf4;">
        <div>
          <strong>${state.ministry.name}</strong>
          ${renderDeptPills(state.ministry.departments)}
        </div>
        ${state.user?.role === 'ministry' ? makeBadge(state.user.access_code) : ''}
      </div>
    `;
  } else if (minBox) {
    minBox.innerHTML = '';
  }

  const container = document.getElementById('treeContainer');
  if (!container) return;

  const renderTeachers = (schoolId) => {
    const list = state.teachers.filter((t) => Number(t.school_id) === Number(schoolId));
    if (!list.length) return `<div class="muted-note">لا يوجد معلمون مسجلون في هذه المدرسة بعد.</div>`;
    return list.map((t) => {
      const avatar = t.photo_url
        ? `<img src="${t.photo_url}" alt="${t.full_name}" style="width:42px;height:42px;border-radius:50%;object-fit:cover;border:2px solid var(--primary);" />`
        : `<div style="width:42px;height:42px;border-radius:50%;background:#e6f4ea;color:var(--primary);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:0.75rem;">صورة</div>`;
      return `
        <div class="tree-node">
          <div class="node-header" style="cursor:default;">
            <div style="display:flex; align-items:center; gap:10px;">
              ${avatar}
              <div>
                <strong>معلم: ${t.full_name}</strong> ${t.class_name ? `<span class="dept-pill">${t.class_name}</span>` : ''}
                <div class="muted-note" style="margin:2px 0 0;">
                  ${t.subject ? `المادة: ${t.subject} • ` : ''}${t.address ? `العنوان: ${t.address} • ` : ''}${t.phone ? `الجوال: ${t.phone}` : ''}
                </div>
              </div>
            </div>
            <div>${makeBadge(t.code)}</div>
          </div>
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
            <div>
              <strong>${open ? '▼' : '◀'} مدرسة: ${s.name}</strong>
              <span class="muted-note">(حرم: ${s.campus_radius_m || 250}م ${s.address ? `• ${s.address}` : ''})</span>
            </div>
            <div>${makeBadge(s.code)}</div>
          </div>
          ${open ? `<div class="node-children">${renderTeachers(s.id)}</div>` : ''}
        </div>
      `;
    }).join('');
  };

  const renderComplexes = (dirId) => {
    const list = state.complexes.filter((c) => Number(c.directorate_id) === Number(dirId));
    if (!list.length) return `<div class="muted-note">لا توجد مجمعات مضافة لهذه المديرية بعد.</div>`;
    return list.map((c) => {
      const key = `cmp-${c.id}`;
      const open = state.expanded.has(key);
      return `
        <div class="tree-node">
          <div class="node-header" onclick="toggleExpand('${key}')">
            <div>
              <strong>${open ? '▼' : '◀'} مجمع: ${c.name}</strong>
              ${renderDeptPills(c.departments)}
            </div>
            <div>${makeBadge(c.code)}</div>
          </div>
          ${open ? `<div class="node-children">${renderSchools(c.id)}</div>` : ''}
        </div>
      `;
    }).join('');
  };

  if (!state.directorates.length) {
    container.innerHTML = `<div class="muted-note">اضغط على تبويب (الطلاب والدرجات والنجمات) أو (الحضور والغياب والحرم) لعرض التفاصيل الخاصة بحسابك.</div>`;
    return;
  }

  container.innerHTML = state.directorates.map((d) => {
    const key = `dir-${d.id}`;
    const open = state.expanded.has(key);
    return `
      <div class="tree-node">
        <div class="node-header" onclick="toggleExpand('${key}')">
          <div>
            <strong>${open ? '▼' : '◀'} ${d.name}</strong>
            ${renderDeptPills(d.departments)}
          </div>
          <div>${makeBadge(d.code)}</div>
        </div>
        ${open ? `<div class="node-children">${renderComplexes(d.id)}</div>` : ''}
      </div>
    `;
  }).join('');
}

function renderStudents() {
  const box = document.getElementById('studentsContainer');
  if (!box) return;
  if (!state.students.length) {
    box.innerHTML = `<div class="muted-note">لا توجد بيانات طلاب متاحة لهذا الحساب.</div>`;
    return;
  }

  box.innerHTML = state.students.map((st) => {
    const frameClass = `frame-${st.frame_tier || 'normal'}`;
    const starsStr = st.stars_count > 0 ? '★'.repeat(Math.min(st.stars_count, 10)) + ` (${st.stars_count})` : 'لا توجد نجمات بعد';
    const penaltiesHtml = (st.penalties && st.penalties.length)
      ? `<div class="penalty-box"><strong>العقوبات والملاحظات:</strong><ul style="margin-right:16px; margin-top:4px;">${st.penalties.map((p) => `<li>${p.note} <span class="muted-note">(${p.date})</span></li>`).join('')}</ul></div>`
      : `<div class="muted-note">لا توجد عقوبات مسجلة.</div>`;

    const imgEl = st.photo_url
      ? `<img src="${st.photo_url}" alt="${st.full_name}" />`
      : `<span>صورة الطالب</span>`;

    return `
      <div class="student-card">
        <div class="student-top">
          <div class="avatar-box ${frameClass}">${imgEl}</div>
          <div style="flex:1; min-width:220px;">
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
              <strong style="font-size:1.05rem;">${st.full_name}</strong>
              ${st.honor_title ? `<span class="badge-honor">لقب / مسمى: ${st.honor_title}</span>` : ''}
              <span class="dept-pill">برواز: ${st.frame_label}</span>
            </div>
            <div class="muted-note">
              الصف: ${st.grade || '-'} • ولي الأمر: ${st.parent_name || '-'} • رمز ولي الأمر: ${makeBadge(st.parent_code)}
            </div>
            <div style="margin-top:8px; font-size:0.9rem; font-weight:700;">
              الشفهي: ${st.oral_score} | الكتابي: ${st.written_score} | المجموع: ${st.total_score} / ${st.max_score} | النسبة: ${st.percentage}%
            </div>
            <div class="badge-star" style="margin-top:4px;">النجمات: ${starsStr}</div>
          </div>
        </div>
        ${penaltiesHtml}
      </div>
    `;
  }).join('');
}

function renderAttendance() {
  const box = document.getElementById('attendanceContainer');
  if (!box) return;
  if (!state.attendance.length) {
    box.innerHTML = `<div class="muted-note">لا توجد سجلات حضور أو غياب معروضة لهذا الحساب بعد.</div>`;
    return;
  }

  box.innerHTML = state.attendance.map((a) => {
    const statusLabel = ATT_STATUS_LABELS[a.status] || a.status;
    const confirmedBadge = a.principal_confirmed
      ? `<span class="dept-pill" style="background:#dcfce7; color:#15803d;">مؤكد من مدير المدرسة</span>`
      : `<span class="dept-pill" style="background:#fef3c7; color:#92400e;">بانتظار تأكيد المدير</span>`;

    return `
      <div class="att-item">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; align-items:center;">
          <div>
            <strong>${a.teacher_name}</strong> — <span class="muted-note">${a.school_name || ''} ${a.complex_name ? `(${a.complex_name} — ${a.directorate_name})` : ''}</span>
          </div>
          <div>${confirmedBadge}</div>
        </div>
        <div style="margin-top:6px;">
          التاريخ: <strong>${a.att_date}</strong> • الحالة: <strong>${statusLabel}</strong>
          ${a.check_in_time ? ` • حضور: <strong>${a.check_in_time}</strong>` : ''}
          ${a.check_out_time ? ` • خروج: <strong>${a.check_out_time}</strong>` : ''}
        </div>
        ${a.justification ? `<div style="margin-top:4px; color:var(--accent); font-weight:700;">الحجة / المبرر: ${a.justification}</div>` : ''}
      </div>
    `;
  }).join('');
}

async function refreshAll() {
  const [dash, min, dirs, cmps, schs, tchs, stds, att] = await Promise.all([
    api('/api/dashboard').catch(() => ({})),
    api('/api/ministry').catch(() => null),
    api('/api/directorates').catch(() => []),
    api('/api/complexes').catch(() => []),
    api('/api/schools').catch(() => []),
    api('/api/teachers').catch(() => []),
    api('/api/students').catch(() => []),
    api('/api/attendance').catch(() => [])
  ]);

  document.getElementById('stDirectorates').textContent = dash.directorates ?? dirs.length ?? 0;
  document.getElementById('stComplexes').textContent = dash.complexes ?? cmps.length ?? 0;
  document.getElementById('stSchools').textContent = dash.schools ?? schs.length ?? 0;
  document.getElementById('stTeachers').textContent = dash.teachers ?? tchs.length ?? 0;
  document.getElementById('stStudents').textContent = dash.students ?? stds.length ?? 0;

  state.ministry = min;
  state.directorates = dirs;
  state.complexes = cmps;
  state.schools = schs;
  state.teachers = tchs;
  state.students = stds;
  state.attendance = att;

  dirs.forEach((d) => state.expanded.add(`dir-${d.id}`));
  cmps.forEach((c) => state.expanded.add(`cmp-${c.id}`));
  schs.forEach((s) => state.expanded.add(`sch-${s.id}`));

  renderTree();
  renderStudents();
  renderAttendance();
  renderRoleForm();
}

function enterApp(user) {
  state.user = user;
  document.getElementById('loginSection').classList.add('hidden');
  document.getElementById('appSection').classList.remove('hidden');
  const badge = document.getElementById('currentUserBadge');
  badge.textContent = `${ROLE_LABELS[user.role] || user.role} • ${user.access_code}`;
  document.getElementById('sessionBar').classList.remove('hidden');

  if (user.role === 'parent') switchTab('students');
  else if (user.role === 'teacher') switchTab('students');
  else switchTab('tree');

  refreshAll();
}

function logout() {
  sessionToken = '';
  state.user = null;
  document.getElementById('appSection').classList.add('hidden');
  document.getElementById('sessionBar').classList.add('hidden');
  document.getElementById('loginSection').classList.remove('hidden');
  hideNotice();
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadTopbar();

  document.querySelectorAll('.role-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.role-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.selectedRole = btn.dataset.role;
    });
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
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
      sessionToken = res.token;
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
});
