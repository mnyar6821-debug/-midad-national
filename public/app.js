

'use strict';

const API = '/api';
const TOKEN_KEY = 'midad_token';

let token = localStorage.getItem(TOKEN_KEY);
let currentUser = null;
let currentType = '';

const $ = (id) => document.getElementById(id);

const roleNames = {
  ministry: 'وزارة التربية',
  directorate: 'مديرية التربية',
  complex: 'المجمع التربوي',
  principal: 'مدير مدرسة',
  guidance: 'الإرشاد',
  teacher: 'معلم',
  parent: 'ولي أمر',
  student: 'طالب'
};

async function api(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };

  const response = await fetch(API + url, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) logout();
    throw new Error(data.error || 'حدث خطأ أثناء تنفيذ الطلب.');
  }

  return data;
}

function showMessage(id, message, error = true) {
  const element = $(id);
  if (!element) return;
  element.textContent = message;
  element.style.color = error ? '#a33' : '#18794e';
}

function showLogin() {
  $('loginView').classList.remove('hidden');
  $('appView').classList.add('hidden');
  $('logoutBtn').classList.add('hidden');
}

function showApp() {
  $('loginView').classList.add('hidden');
  $('appView').classList.remove('hidden');
  $('logoutBtn').classList.remove('hidden');

  $('userName').textContent = currentUser.full_name;
  $('userRole').textContent =
    roleNames[currentUser.role] || currentUser.role;

  document.querySelectorAll('.admin-only').forEach(element => {
    element.classList.toggle(
      'hidden',
      currentUser.role !== 'ministry'
    );
  });
}

async function checkConnection() {
  try {
    const result = await fetch(API + '/status');
    if (!result.ok) throw new Error();
    $('connection').textContent = 'النظام متصل';
  } catch {
    $('connection').textContent = 'الخادم غير متصل';
  }
}

async function login(event) {
  event.preventDefault();

  showMessage('loginMessage', 'جارٍ التحقق من البيانات...', false);

  try {
    const result = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: $('username').value.trim(),
        password: $('password').value
      })
    });

    token = result.token;
    localStorage.setItem(TOKEN_KEY, token);
    currentUser = result.user;

    showApp();
    await loadDashboard();
    await loadSchools();

    showMessage('appMessage', 'تم تسجيل الدخول بنجاح.', false);
    $('password').value = '';
  } catch (error) {
    showMessage('loginMessage', error.message);
  }
}

function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem(TOKEN_KEY);
  showLogin();
}

async function loadDashboard() {
  try {
    const data = await api('/dashboard');

    $('schoolCount').textContent = data.schools ?? 0;
    $('studentCount').textContent = data.students ?? 0;
    $('userCount').textContent = data.users ?? 0;
  } catch (error) {
    showMessage('appMessage', error.message);
  }
}

function addCell(row, value) {
  const cell = document.createElement('td');
  cell.textContent = value ?? '—';
  row.appendChild(cell);
}

async function loadSchools() {
  try {
    const schools = await api('/schools');
    const body = $('schoolsRows');
    body.replaceChildren();

    if (!schools.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 4;
      cell.className = 'empty';
      cell.textContent = 'لا توجد مدارس مسجلة حتى الآن.';
      row.appendChild(cell);
      body.appendChild(row);
      return;
    }

    schools.forEach(school => {
      const row = document.createElement('tr');
      addCell(row, school.name);
      addCell(row, school.directorate);
      addCell(row, school.complex_name);
      addCell(row, school.address);
      body.appendChild(row);
    });
  } catch (error) {
    showMessage('appMessage', error.message);
  }
}

async function loadUsers() {
  try {
    const users = await api('/users');
    const body = $('usersRows');
    body.replaceChildren();

    users.forEach(user => {
      const row = document.createElement('tr');
      addCell(row, user.full_name);
      addCell(row, user.username);
      addCell(row, roleNames[user.role] || user.role);
      addCell(row, user.active ? 'نشط' : 'غير نشط');
      body.appendChild(row);
    });
  } catch (error) {
    showMessage('appMessage', error.message);
  }
}

function switchPage(page) {
  document.querySelectorAll('.page').forEach(element => {
    element.classList.add('hidden');
  });

  document.querySelectorAll('.tab').forEach(element => {
    element.classList.remove('active');
  });

  const target = $(page + 'Page');
  if (target) target.classList.remove('hidden');

  const button = document.querySelector(
    `.tab[data-page="${page}"]`
  );
  if (button) button.classList.add('active');

  if (page === 'users') loadUsers();

  if (page === 'students') {
    const body = $('studentsRows');
    body.replaceChildren();
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 4;
    cell.className = 'empty';
    cell.textContent = 'إدارة الطلاب قيد التجهيز.';
    row.appendChild(cell);
    body.appendChild(row);
  }
}

function openDialog(type) {
  currentType = type;

  const fields = $('dialogFields');
  fields.replaceChildren();

  $('dialogMessage').textContent = '';

  const definitions = {
    school: {
      title: 'إضافة مدرسة',
      fields: [
        ['name', 'اسم المدرسة', 'text', true],
        ['code', 'رمز المدرسة', 'text', false],
        ['directorate', 'المديرية', 'text', false],
        ['complex_name', 'المجمع التربوي', 'text', false],
        ['address', 'العنوان', 'text', false],
        ['phone', 'رقم الهاتف', 'tel', false]
      ]
    },
    user: {
      title: 'إضافة مستخدم',
      fields: [
        ['full_name', 'الاسم الكامل', 'text', true],
        ['username', 'اسم المستخدم', 'text', true],
        ['password', 'كلمة المرور (12 محرفاً على الأقل)', 'password', true]
      ]
    }
  };

  const definition = definitions[type];
  if (!definition) return;

  $('dialogTitle').textContent = definition.title;

  definition.fields.forEach(([name, labelText, type, required]) => {
    const label = document.createElement('label');
    label.textContent = labelText;

    const input = document.createElement('input');
    input.name = name;
    input.type = type;
    input.required = required;

    label.appendChild(input);
    fields.appendChild(label);
  });

  if (type === 'user') {
    const label = document.createElement('label');
    label.textContent = 'الدور الوظيفي';

    const select = document.createElement('select');
    select.name = 'role';
    select.required = true;

    Object.entries(roleNames).forEach(([value, name]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = name;
      select.appendChild(option);
    });

    label.appendChild(select);
    fields.appendChild(label);
  }

  $('dataDialog').showModal();
}

async function saveData(event) {
  event.preventDefault();

  const formData = new FormData($('dataForm'));
  const data = Object.fromEntries(formData.entries());

  try {
    const endpoint = currentType === 'school'
      ? '/schools'
      : '/users';

    await api(endpoint, {
      method: 'POST',
      body: JSON.stringify(data)
    });

    $('dataDialog').close();
    $('dataForm').reset();

    showMessage('appMessage', 'تم الحفظ بنجاح.', false);

    await loadDashboard();

    if (currentType === 'school') {
      await loadSchools();
    } else {
      await loadUsers();
    }
  } catch (error) {
    showMessage('dialogMessage', error.message);
  }
}

async function start() {
  $('loginForm').addEventListener('submit', login);
  $('logoutBtn').addEventListener('click', logout);
  $('dataForm').addEventListener('submit', saveData);

  $('addSchoolBtn').addEventListener('click', () => {
    openDialog('school');
  });

  $('addUserBtn').addEventListener('click', () => {
    openDialog('user');
  });

  $('closeDialog').addEventListener('click', () => {
    $('dataDialog').close();
  });

  $('cancelDialog').addEventListener('click', () => {
    $('dataDialog').close();
  });

  document.querySelectorAll('.tab').forEach(button => {
    button.addEventListener('click', () => {
      switchPage(button.dataset.page);
    });
  });

  await checkConnection();

  if (token) {
    try {
      const result = await api('/auth/me');
      currentUser = result.user;
      showApp();
      await loadDashboard();
      await loadSchools();
    } catch {
      logout();
    }
  } else {
    showLogin();
  }
}

document.addEventListener('DOMContentLoaded', start);
