'use strict';

const $ = (id) => document.getElementById(id);

let token = localStorage.getItem('midad_token') || '';
let currentUser = null;
let dialogMode = null;
let selectedLoginRole = 'ministry';

const ROLE_LABELS = {
  ministry: 'وزارة التربية',
  directorate: 'مديرية التربية',
  complex: 'المجمع التربوي',
  principal: 'المدرسة',
  teacher: 'الصف',
  parent: 'ولي الأمر',
  guidance: 'مسؤول التوجيه',
  student: 'طالب'
};

const HIERARCHY_ROLES = ['ministry', 'directorate', 'complex'];
const SCHOOL_MANAGERS = ['ministry', 'directorate', 'complex', 'principal'];
const CLASS_MANAGERS = ['ministry', 'directorate', 'complex', 'principal', 'teacher'];

const SPECIALTY_META = {
  ministry: {
    eyebrow: 'قيادة وزارة التربية',
    desc: 'إدارة المنظومة التعليمية وإضافة المديريات والمجمعات والمدارس والصفوف والرموز.',
    focus: 'أنت تمثل وزارة التربية: يمكنك إدارة المدارس، وإضافة المسؤولين وتوليد رموزهم، وإضافة الطلاب ورموز أولياء الأمور، وتعديل إعدادات العرض.'
  },
  directorate: {
    eyebrow: 'قيادة مديرية التربية',
    desc: 'إدارة نطاق المديرية وإضافة المجمعات والمدارس والصفوف وتوليد الرموز.',
    focus: 'أنت تمثل مديرية التربية: يمكنك متابعة المدارس، وإضافة المسؤولين والصفوف والطلاب ضمن نطاق المديرية.'
  },
  complex: {
    eyebrow: 'قيادة المجمع التربوي',
    desc: 'متابعة المدارس التابعة وإضافة المدارس والصفوف والشعب والطلاب.',
    focus: 'أنت تمثل المجمع التربوي: يمكنك إضافة المدارس والصفوف والطلاب وتوليد رموزهم.'
  },
  principal: {
    eyebrow: 'قيادة المدرسة',
    desc: 'إدارة شؤون المدرسة والصفوف والطلاب ورموز أولياء الأمور.',
    focus: 'أنت تمثل المدرسة: يمكنك إضافة المدارس أو الصفوف والطلاب وتوليد رمز ولي الأمر لكل طالب.'
  },
  teacher: {
    eyebrow: 'مسؤول الصف والشعبة',
    desc: 'متابعة طلاب الصف والشعبة وإضافة الطلاب وتوليد رموز أولياء الأمور.',
    focus: 'أنت تمثل الصف: يمكنك إضافة الطلاب للصف أو الشعبة وتوليد رمز دخول لكل ولي أمر.'
  },
  parent: {
    eyebrow: 'بوابة ولي الأمر',
    desc: 'متابعة بيانات الطالب وحالته الدراسية عبر الرمز الخاص بولي الأمر.',
    focus: 'أنت داخل بوابة ولي الأمر: يعرض النظام بيانات الطالب المرتبط برمزك فقط.'
  }
};

async function api(endpoint, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`/api${endpoint}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'حدث خطأ أثناء الاتصال بالخادم.');
  }
  return data;
}

function setConnectionStatus(ok) {
  const el = $('connection');
  if (!el) return;
  el.textContent = ok ? 'متصل بالخادم' : 'غير متصل';
}

function showAppMessage(message, isError = false) {
  const el = $('appMessage');
  if (!el) return;
  el.textContent = message || '';
  el.style.color = isError ? '#b42318' : '#1f6f43';
}

function showSettingsMessage(message, isError = false) {
  const el = $('settingsMessage');
  if (!el) return;
  el.textContent = message || '';
  el.style.color = isError ? '#b42318' : '#1f6f43';
}

function renderTopbar(data) {
  if (!data) return;

  if (data.date) {
    if ($('stripDayName')) $('stripDayName').textContent = data.date.day_name || 'اليوم';
    if ($('stripGregorianDate')) $('stripGregorianDate').textContent = data.date.gregorian_date || '';
    if ($('stripHijriDate')) $('stripHijriDate').textContent = data.date.hijri_date || '';
  }

  if (data.weather) {
    if ($('stripWeatherLoc')) $('stripWeatherLoc').textContent = data.weather.location || 'حمص';
    if ($('stripWeatherVal')) {
      const desc = data.weather.description ? ` — ${data.weather.description}` : '';
      $('stripWeatherVal').textContent = `${data.weather.temp || '--'}${desc}`;
    }
  }

  const prayerBox = $('prayerStripBox');
  const prayerTimesEl = $('stripPrayerTimes');
  if (prayerBox && prayerTimesEl && data.prayer) {
    prayerBox.classList.toggle('hidden', !data.prayer.visible);
    if ($('stripPrayerCity')) {
      $('stripPrayerCity').textContent = data.prayer.city || '';
    }
    if (data.prayer.visible && data.prayer.times) {
      const t = data.prayer.times;
      const items = [
        `الفجر: ${t.fajr || '--:--'}`,
        `الظهر: ${t.dhuhr || '--:--'}`,
        `العصر: ${t.asr || '--:--'}`,
        `المغرب: ${t.maghrib || '--:--'}`,
        `العشاء: ${t.isha || '--:--'}`
      ];
      prayerTimesEl.replaceChildren();
      items.forEach((txt) => {
        const span = document.createElement('span');
        span.textContent = txt;
        prayerTimesEl.appendChild(span);
      });
    }
  }
}

async function loadTopbarInfo() {
  try {
    const data = await api('/public/topbar');
    renderTopbar(data);
  } catch {
    if ($('stripWeatherVal')) $('stripWeatherVal').textContent = 'غير متاح حالياً';
  }
}

function applySpecialtyView(user) {
  const canHierarchy = HIERARCHY_ROLES.includes(user.role);
  const canSchool = SCHOOL_MANAGERS.includes(user.role);
  const canClass = CLASS_MANAGERS.includes(user.role);

  document.querySelectorAll('.hierarchy-only').forEach((el) => {
    el.classList.toggle('hidden', !canHierarchy);
  });

  document.querySelectorAll('.school-manager-only').forEach((el) => {
    el.classList.toggle('hidden', !canSchool);
  });

  document.querySelectorAll('.class-manager-only').forEach((el) => {
    el.classList.toggle('hidden', !canClass);
  });

  const activeTab = document.querySelector('.tab.active');
  if (!canHierarchy && activeTab && (activeTab.dataset.page === 'users' || activeTab.dataset.page === 'settings')) {
    switchPage('dashboard');
  }

  const meta = SPECIALTY_META[user.role] || {
    eyebrow: 'بوابة الاختصاص',
    desc: 'أهلاً بك في نظام مداد الوطني.',
    focus: 'اختر القسم المناسب لمتابعة اختصاصك.'
  };

  if ($('specialtyEyebrow')) $('specialtyEyebrow').textContent = meta.eyebrow;
  if ($('specialtyDesc')) $('specialtyDesc').textContent = meta.desc;
  if ($('specialtyFocusBox')) {
    $('specialtyFocusBox').replaceChildren();
    const p = document.createElement('p');
    p.textContent = meta.focus;
    $('specialtyFocusBox').appendChild(p);
  }

  const codeBadge = $('userCodeBadge');
  if (codeBadge) {
    const codeVal = user.access_code || user.username || '';
    if (codeVal) {
      codeBadge.textContent = `الرمز: ${codeVal}`;
      codeBadge.classList.remove('hidden');
    } else {
      codeBadge.classList.add('hidden');
    }
  }

  const scopeEl = $('userScopeBadge');
  if (scopeEl) {
    if (user.school_id) {
      scopeEl.textContent = `مدرسة #${user.school_id}`;
      scopeEl.classList.remove('hidden');
    } else {
      scopeEl.classList.add('hidden');
    }
  }
}

function setLoggedIn(user) {
  currentUser = user;
  $('loginView').classList.add('hidden');
  $('appView').classList.remove('hidden');
  $('logoutBtn').classList.remove('hidden');
  $('userName').textContent = user.full_name;
  $('userRole').textContent = ROLE_LABELS[user.role] || user.role;
  applySpecialtyView(user);
  showAppMessage('');
}

function showLogin() {
  token = '';
  currentUser = null;
  localStorage.removeItem('midad_token');
  $('appView').classList.add('hidden');
  $('loginView').classList.remove('hidden');
  $('logoutBtn').classList.add('hidden');
  $('userName').textContent = '';
  $('userRole').textContent = '';
  if ($('accessCode')) $('accessCode').value = '';
  showAppMessage('');
  switchPage('dashboard');
}

function switchPage(pageName) {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.page === pageName);
  });

  const pageMap = {
    dashboard: 'dashboardPage',
    schools: 'schoolsPage',
    students: 'studentsPage',
    users: 'usersPage',
    settings: 'settingsPage'
  };

  Object.entries(pageMap).forEach(([key, id]) => {
    const section = $(id);
    if (section) section.classList.toggle('hidden', key !== pageName);
  });
}

function renderEmptyRow(tbodyId, colSpan, text) {
  const tbody = $(tbodyId);
  tbody.replaceChildren();
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = colSpan;
  td.className = 'empty';
  td.textContent = text;
  tr.appendChild(td);
  tbody.appendChild(tr);
}

async function loadDashboardStats() {
  const stats = await api('/dashboard');
  $('schoolCount').textContent = stats.schools ?? 0;
  $('studentCount').textContent = stats.students ?? 0;
  $('userCount').textContent = stats.users ?? 0;
}

async function loadSchools() {
  const rows = await api('/schools');
  const tbody = $('schoolsRows');
  tbody.replaceChildren();

  if (!Array.isArray(rows) || rows.length === 0) {
    renderEmptyRow('schoolsRows', 4, 'لا توجد مدارس مسجلة حتى الآن.');
    return;
  }

  rows.forEach((school) => {
    const tr = document.createElement('tr');
    const scopeText = [school.directorate, school.complex_name].filter(Boolean).join(' — ');
    [school.name, school.code, scopeText, school.address].forEach((val) => {
      const td = document.createElement('td');
      td.textContent = val || '—';
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

async function loadStudents() {
  const rows = await api('/students');
  const tbody = $('studentsRows');
  tbody.replaceChildren();

  if (!Array.isArray(rows) || rows.length === 0) {
    renderEmptyRow('studentsRows', 4, 'لا توجد بيانات طلاب مسجلة حالياً.');
    return;
  }

  rows.forEach((st) => {
    const tr = document.createElement('tr');
    const gradeSection = [st.grade, st.section].filter(Boolean).join(' - ');
    [st.full_name, st.school_name, gradeSection, st.parent_code].forEach((val) => {
      const td = document.createElement('td');
      td.textContent = val || '—';
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

async function loadUsers() {
  if (!currentUser || !HIERARCHY_ROLES.includes(currentUser.role)) return;
  const rows = await api('/users');
  const tbody = $('usersRows');
  tbody.replaceChildren();

  if (!Array.isArray(rows) || rows.length === 0) {
    renderEmptyRow('usersRows', 4, 'لا يوجد مسؤولون أو رموز مسجلة.');
    return;
  }

  rows.forEach((u) => {
    const tr = document.createElement('tr');
    const cells = [
      u.full_name,
      u.access_code || u.username,
      ROLE_LABELS[u.role] || u.role,
      u.active ? 'نشط' : 'موقوف'
    ];
    cells.forEach((val) => {
      const td = document.createElement('td');
      td.textContent = val || '—';
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

async function loadDisplaySettings() {
  if (!currentUser || !HIERARCHY_ROLES.includes(currentUser.role)) return;
  const s = await api('/settings');
  if ($('showPrayerTimesInput')) $('showPrayerTimesInput').checked = Boolean(s.show_prayer_times);
  if ($('prayerCityInput')) $('prayerCityInput').value = s.prayer_city || '';
  if (s.prayer_times) {
    if ($('fajrInput')) $('fajrInput').value = s.prayer_times.fajr || '';
    if ($('dhuhrInput')) $('dhuhrInput').value = s.prayer_times.dhuhr || '';
    if ($('asrInput')) $('asrInput').value = s.prayer_times.asr || '';
    if ($('maghribInput')) $('maghribInput').value = s.prayer_times.maghrib || '';
    if ($('ishaInput')) $('ishaInput').value = s.prayer_times.isha || '';
  }
  if ($('weatherModeInput')) $('weatherModeInput').value = s.weather_mode || 'auto';
  if ($('weatherLocationInput')) $('weatherLocationInput').value = s.weather_location || '';
  if ($('manualWeatherTempInput')) $('manualWeatherTempInput').value = s.manual_weather_temp || '';
  if ($('manualWeatherDescInput')) $('manualWeatherDescInput').value = s.manual_weather_desc || '';
}

async function refreshAllData() {
  await loadTopbarInfo();
  await loadDashboardStats();
  await loadSchools();
  await loadStudents();
  await loadUsers();
  await loadDisplaySettings();
}

function buildField(labelText, inputEl) {
  const label = document.createElement('label');
  label.textContent = labelText;
  label.appendChild(inputEl);
  return label;
}

function openDataDialog(mode) {
  dialogMode = mode;
  const fieldsBox = $('dialogFields');
  fieldsBox.replaceChildren();
  $('dialogMessage').textContent = '';

  if (mode === 'school') {
    $('dialogTitle').textContent = 'إضافة مدرسة وتوليد رمز';

    const nameInput = document.createElement('input');
    nameInput.name = 'name';
    nameInput.required = true;
    nameInput.placeholder = 'مثال: مدرسة البطمة الأساسية';

    const codeInput = document.createElement('input');
    codeInput.name = 'code';
    codeInput.placeholder = 'يُولد تلقائياً إذا تُرك فارغاً (مثال: SCH-502)';

    const dirInput = document.createElement('input');
    dirInput.name = 'directorate';
    dirInput.placeholder = 'مثال: مديرية تربية حمص';

    const complexInput = document.createElement('input');
    complexInput.name = 'complex_name';
    complexInput.placeholder = 'مثال: مجمع المخرم';

    const addrInput = document.createElement('input');
    addrInput.name = 'address';
    addrInput.placeholder = 'العنوان';

    fieldsBox.append(
      buildField('اسم المدرسة', nameInput),
      buildField('رمز المدرسة (اختياري)', codeInput),
      buildField('المديرية', dirInput),
      buildField('المجمع التربوي', complexInput),
      buildField('العنوان', addrInput)
    );
  } else if (mode === 'student') {
    $('dialogTitle').textContent = 'إضافة طالب وتوليد رمز ولي الأمر';

    const fullNameInput = document.createElement('input');
    fullNameInput.name = 'full_name';
    fullNameInput.required = true;
    fullNameInput.placeholder = 'الاسم الثلاثي للطالب';

    const gradeInput = document.createElement('input');
    gradeInput.name = 'grade';
    gradeInput.placeholder = 'مثال: الصف السابع';

    const sectionInput = document.createElement('input');
    sectionInput.name = 'section';
    sectionInput.placeholder = 'مثال: الشعبة أ';

    const schoolIdInput = document.createElement('input');
    schoolIdInput.name = 'school_id';
    schoolIdInput.type = 'number';
    schoolIdInput.min = '1';
    schoolIdInput.placeholder = currentUser?.school_id ? `افتراضي: ${currentUser.school_id}` : 'رقم المدرسة (اختياري)';

    fieldsBox.append(
      buildField('اسم الطالب', fullNameInput),
      buildField('الصف', gradeInput),
      buildField('الشعبة', sectionInput),
      buildField('رقم المدرسة', schoolIdInput)
    );
  } else if (mode === 'user') {
    $('dialogTitle').textContent = 'إضافة مسؤول وتوليد رمز';

    const fullNameInput = document.createElement('input');
    fullNameInput.name = 'full_name';
    fullNameInput.required = true;
    fullNameInput.placeholder = 'الاسم الكامل أو اسم الجهة / الصف';

    const roleSelect = document.createElement('select');
    roleSelect.name = 'role';
    roleSelect.required = true;
    [
      ['directorate', 'مديرية التربية'],
      ['complex', 'المجمع التربوي'],
      ['principal', 'المدرسة'],
      ['teacher', 'الصف'],
      ['parent', 'ولي الأمر']
    ].forEach(([val, text]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = text;
      roleSelect.appendChild(opt);
    });

    const codeInput = document.createElement('input');
    codeInput.name = 'code';
    codeInput.placeholder = 'يُولد تلقائياً إذا تُرك فارغاً (مثال: KOL-358)';

    const schoolIdInput = document.createElement('input');
    schoolIdInput.name = 'school_id';
    schoolIdInput.type = 'number';
    schoolIdInput.min = '1';
    schoolIdInput.placeholder = 'رقم المدرسة (اختياري)';

    fieldsBox.append(
      buildField('الاسم الكامل', fullNameInput),
      buildField('الاختصاص / المرتبة', roleSelect),
      buildField('رمز مخصص (اختياري)', codeInput),
      buildField('رقم المدرسة', schoolIdInput)
    );
  }

  const dlg = $('dataDialog');
  if (typeof dlg.showModal === 'function') {
    dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }
}

function closeDataDialog() {
  dialogMode = null;
  const dlg = $('dataDialog');
  if (!dlg) return;
  if (typeof dlg.close === 'function' && dlg.open) {
    dlg.close();
  } else {
    dlg.removeAttribute('open');
  }
}

document.querySelectorAll('.role-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.role-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedLoginRole = btn.dataset.role || 'ministry';
    if ($('loginMessage')) $('loginMessage').textContent = '';
  });
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginMessage').textContent = '';

  const code = $('accessCode')?.value.trim() || '';

  try {
    const res = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ code, role: selectedLoginRole })
    });
    token = res.token;
    localStorage.setItem('midad_token', token);
    setLoggedIn(res.user);
    await refreshAllData();
  } catch (err) {
    $('loginMessage').textContent = err.message;
  }
});

$('logoutBtn').addEventListener('click', showLogin);

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchPage(btn.dataset.page);
  });
});

$('addSchoolBtn')?.addEventListener('click', () => openDataDialog('school'));
$('addStudentBtn')?.addEventListener('click', () => openDataDialog('student'));
$('addUserBtn')?.addEventListener('click', () => openDataDialog('user'));
$('closeDialog').addEventListener('click', closeDataDialog);
$('cancelDialog').addEventListener('click', closeDataDialog);

$('displaySettingsForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  showSettingsMessage('');

  const payload = {
    show_prayer_times: Boolean($('showPrayerTimesInput')?.checked),
    prayer_city: $('prayerCityInput')?.value.trim() || '',
    prayer_times: {
      fajr: $('fajrInput')?.value.trim() || '',
      dhuhr: $('dhuhrInput')?.value.trim() || '',
      asr: $('asrInput')?.value.trim() || '',
      maghrib: $('maghribInput')?.value.trim() || '',
      isha: $('ishaInput')?.value.trim() || ''
    },
    weather_mode: $('weatherModeInput')?.value || 'auto',
    weather_location: $('weatherLocationInput')?.value.trim() || '',
    manual_weather_temp: $('manualWeatherTempInput')?.value.trim() || '',
    manual_weather_desc: $('manualWeatherDescInput')?.value.trim() || ''
  };

  try {
    await api('/settings/prayer-weather', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    await loadTopbarInfo();
    showSettingsMessage('تم حفظ الإعدادات وتحديث الشريط بنجاح.');
  } catch (err) {
    showSettingsMessage(err.message, true);
  }
});

$('dataForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('dialogMessage').textContent = '';
  const formData = new FormData(e.currentTarget);
  const payload = Object.fromEntries(formData.entries());

  try {
    if (dialogMode === 'school') {
      const res = await api('/schools', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      closeDataDialog();
      await refreshAllData();
      showAppMessage(res.message || 'تمت إضافة المدرسة وتوليد الرمز.');
    } else if (dialogMode === 'student') {
      if (payload.school_id === '') {
        if (currentUser?.school_id) payload.school_id = currentUser.school_id;
        else delete payload.school_id;
      }
      const res = await api('/students', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      closeDataDialog();
      await refreshAllData();
      showAppMessage(res.message || 'تمت إضافة الطالب وتوليد رمز ولي الأمر.');
    } else if (dialogMode === 'user') {
      if (payload.school_id === '') delete payload.school_id;
      const res = await api('/users', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      closeDataDialog();
      await refreshAllData();
      showAppMessage(res.message || 'تم إنشاء المسؤول وتوليد الرمز.');
    }
  } catch (err) {
    $('dialogMessage').textContent = err.message;
  }
});

async function init() {
  loadTopbarInfo();

  try {
    await api('/status');
    setConnectionStatus(true);
  } catch {
    setConnectionStatus(false);
  }

  if (!token) return;

  try {
    const me = await api('/auth/me');
    setLoggedIn(me.user);
    await refreshAllData();
  } catch {
    showLogin();
  }
}

init();
