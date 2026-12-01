'use strict';

const $ = (id) => document.getElementById(id);

let token = localStorage.getItem('midad_token') || '';
let currentUser = null;
let dialogMode = null;

const ROLE_LABELS = {
  ministry: 'الوزارة',
  directorate: 'مديرية',
  complex: 'مجمع تربوي',
  principal: 'مدير مدرسة',
  guidance: 'إرشاد',
  teacher: 'معلم',
  parent: 'ولي أمر',
  student: 'طالب'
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

function applyRolePermissions(user) {
  const isMinistry = user.role === 'ministry';
  document.querySelectorAll('.admin-only').forEach((el) => {
    el.classList.toggle('hidden', !isMinistry);
  });

  const activeTab = document.querySelector('.tab.active');
  if (!isMinistry && activeTab && (activeTab.dataset.page === 'users' || activeTab.dataset.page === 'settings')) {
    switchPage('dashboard');
  }
}

function setLoggedIn(user) {
  currentUser = user;
  $('loginView').classList.add('hidden');
  $('appView').classList.remove('hidden');
  $('logoutBtn').classList.remove('hidden');
  $('userName').textContent = user.full_name;
  $('userRole').textContent = ROLE_LABELS[user.role] || user.role;
  applyRolePermissions(user);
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
    [school.name, school.directorate, school.complex_name, school.address].forEach((val) => {
      const td = document.createElement('td');
      td.textContent = val || '—';
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

async function loadStudents() {
  renderEmptyRow('studentsRows', 4, 'لا توجد بيانات طلاب مسجلة حالياً.');
}

async function loadUsers() {
  if (!currentUser || currentUser.role !== 'ministry') return;
  const rows = await api('/users');
  const tbody = $('usersRows');
  tbody.replaceChildren();

  if (!Array.isArray(rows) || rows.length === 0) {
    renderEmptyRow('usersRows', 4, 'لا يوجد مستخدمون.');
    return;
  }

  rows.forEach((u) => {
    const tr = document.createElement('tr');
    const cells = [
      u.full_name,
      u.username,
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
  if (!currentUser || currentUser.role !== 'ministry') return;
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
    $('dialogTitle').textContent = 'إضافة مدرسة جديدة';

    const nameInput = document.createElement('input');
    nameInput.name = 'name';
    nameInput.required = true;
    nameInput.placeholder = 'مثال: مدرسة البطمة الأساسية';

    const codeInput = document.createElement('input');
    codeInput.name = 'code';
    codeInput.placeholder = 'مثال: SCH-101';

    const dirInput = document.createElement('input');
    dirInput.name = 'directorate';
    dirInput.placeholder = 'مثال: مديرية تربية حمص';

    const complexInput = document.createElement('input');
    complexInput.name = 'complex_name';
    complexInput.placeholder = 'مثال: مجمع المخرم';

    const addrInput = document.createElement('input');
    addrInput.name = 'address';
    addrInput.placeholder = 'العنوان';

    const phoneInput = document.createElement('input');
    phoneInput.name = 'phone';
    phoneInput.placeholder = 'رقم الهاتف';

    fieldsBox.append(
      buildField('اسم المدرسة', nameInput),
      buildField('رمز المدرسة', codeInput),
      buildField('المديرية', dirInput),
      buildField('المجمع التربوي', complexInput),
      buildField('العنوان', addrInput),
      buildField('رقم الهاتف', phoneInput)
    );
  } else if (mode === 'user') {
    $('dialogTitle').textContent = 'إضافة مستخدم جديد';

    const fullNameInput = document.createElement('input');
    fullNameInput.name = 'full_name';
    fullNameInput.required = true;
    fullNameInput.placeholder = 'الاسم الثلاثي أو الكامل';

    const usernameInput = document.createElement('input');
    usernameInput.name = 'username';
    usernameInput.required = true;
    usernameInput.placeholder = 'اسم المستخدم للدخول';

    const passwordInput = document.createElement('input');
    passwordInput.name = 'password';
    passwordInput.type = 'password';
    passwordInput.required = true;
    passwordInput.minLength = 12;
    passwordInput.placeholder = '12 محرفاً على الأقل';

    const roleSelect = document.createElement('select');
    roleSelect.name = 'role';
    roleSelect.required = true;
    [
      ['directorate', 'مديرية'],
      ['complex', 'مجمع تربوي'],
      ['principal', 'مدير مدرسة'],
      ['guidance', 'إرشاد'],
      ['teacher', 'معلم'],
      ['parent', 'ولي أمر'],
      ['student', 'طالب']
    ].forEach(([val, text]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = text;
      roleSelect.appendChild(opt);
    });

    const schoolIdInput = document.createElement('input');
    schoolIdInput.name = 'school_id';
    schoolIdInput.type = 'number';
    schoolIdInput.min = '1';
    schoolIdInput.placeholder = 'رقم المدرسة (اختياري)';

    fieldsBox.append(
      buildField('الاسم الكامل', fullNameInput),
      buildField('اسم المستخدم', usernameInput),
      buildField('كلمة المرور', passwordInput),
      buildField('الدور الوظيفي', roleSelect),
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

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginMessage').textContent = '';

  const username = $('username').value.trim();
  const password = $('password').value;

  try {
    const res = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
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

$('addSchoolBtn').addEventListener('click', () => openDataDialog('school'));
$('addUserBtn').addEventListener('click', () => openDataDialog('user'));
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
      await api('/schools', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      closeDataDialog();
      await refreshAllData();
      showAppMessage('تمت إضافة المدرسة بنجاح.');
    } else if (dialogMode === 'user') {
      if (payload.school_id === '') delete payload.school_id;
      await api('/users', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      closeDataDialog();
      await refreshAllData();
      showAppMessage('تم إنشاء المستخدم بنجاح.');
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
