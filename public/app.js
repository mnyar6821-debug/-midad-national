'use strict';

let sessionToken = '';
let clockTimer = null;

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
  announcements: [],
  donations: [],
  messages: [],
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

const SCOPE_LABELS = {
  ministry: 'الوزارة',
  directorate: 'المديرية',
  complex: 'المجمع',
  school: 'المدرسة',
  class: 'الصف / المعلم'
};

const ATT_STATUS_LABELS = {
  present: 'حاضر ضمن الحرم',
  excused_absent: 'غياب مبرر',
  unexcused_absent: 'غائب / غير مبرر'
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

function startLiveClock() {
  if (clockTimer) clearInterval(clockTimer);
  const tick = () => {
    const el = document.getElementById('topClock');
    if (!el) return;
    el.textContent = new Date().toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Damascus',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  };
  tick();
  clockTimer = setInterval(tick, 1000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showNotice(`تم نسخ النص: ${text}`);
  } catch {
    showNotice(`النص: ${text}`);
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

function buildQrSvg(text, size = 180) {
  const clean = String(text || 'MIDAD-SY');
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const n = 21;
  const cell = Math.floor(size / n);
  const rects = [];

  const drawFinder = (ox, oy) => {
    rects.push(`<rect x="${ox * cell}" y="${oy * cell}" width="${7 * cell}" height="${7 * cell}" fill="#14532d"/>`);
    rects.push(`<rect x="${(ox + 1) * cell}" y="${(oy + 1) * cell}" width="${5 * cell}" height="${5 * cell}" fill="#ffffff"/>`);
    rects.push(`<rect x="${(ox + 2) * cell}" y="${(oy + 2) * cell}" width="${3 * cell}" height="${3 * cell}" fill="#14532d"/>`);
  };

  drawFinder(0, 0);
  drawFinder(n - 7, 0);
  drawFinder(0, n - 7);

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= n - 8;
      const inBottomLeft = r >= n - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      const bit = ((hash >>> ((r * n + c) % 31)) ^ (r * 31 + c * 17 + clean.charCodeAt(c % clean.length))) & 1;
      if (bit === 1) {
        rects.push(`<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="#17241e"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n * cell}" height="${n * cell}" viewBox="0 0 ${n * cell} ${n * cell}" style="background:#fff;padding:8px;border-radius:10px;border:1px solid #d5dfd9;">${rects.join('')}</svg>`;
}

function downloadBarcodeFor(label, payloadText) {
  const svg = buildQrSvg(payloadText, 220);
  const safeName = String(label || 'barcode').replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '-');
  downloadBlob(svg, `${safeName}-qr.svg`, 'image/svg+xml;charset=utf-8');
  showNotice(`تم تنزيل باركود (${label}).`);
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
      attendance: state.attendance,
      announcements: state.announcements,
      donations: state.donations
    }
  };
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(JSON.stringify(payload, null, 2), `midad-abu-mniar-${stamp}.json`, 'application/json;charset=utf-8');
  showNotice('تم حفظ ملف JSON بنجاح.');
}

function escapeCsvCell(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

function exportCsvFile() {
  const rows = [['النوع', 'الاسم', 'الرمز', 'التفاصيل', 'المصمم']];
  state.directorates.forEach((d) => {
    rows.push(['مديرية', d.name, d.code, `العنوان/المحافظة: ${d.governorate || '-'} | الأقسام: ${(d.departments || []).join(' / ')}`, 'أبو منيار']);
  });
  state.complexes.forEach((c) => {
    rows.push(['مجمع تربوي', c.name, c.code, `العنوان/المنطقة: ${c.area || '-'} | الشعب: ${(c.departments || []).join(' / ')}`, 'أبو منيار']);
  });
  state.schools.forEach((s) => {
    rows.push(['مدرسة', s.name, s.code, `العنوان: ${s.address || '-'} | الحرم: ${s.campus_radius_m || 250}م`, 'أبو منيار']);
  });
  state.teachers.forEach((t) => {
    rows.push(['معلم', t.full_name, t.code, `المادة: ${t.subject || '-'} | العنوان: ${t.address || '-'} | الجوال: ${t.phone || '-'}`, 'أبو منيار']);
  });
  state.students.forEach((st) => {
    rows.push([
      'طالب',
      st.full_name,
      st.student_code,
      `ولي الأمر: ${st.parent_name || '-'} (${st.parent_code}) | شفهي:${st.oral_score} كتابي:${st.written_score} نسبة:${st.percentage}% (${st.frame_label})`,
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
  startLiveClock();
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
  document.getElementById('viewServicesPanel').classList.toggle('hidden', tabName !== 'services');
  document.getElementById('viewSettingsPanel').classList.toggle('hidden', tabName !== 'settings');
  renderRoleForm();
}

function checkCampusLocation(school) {
  return new Promise((resolve) => {
    const fallback = { inCampus: true, lat: school?.campus_lat || 34.715, lng: school?.campus_lng || 37.185, note: 'ضمن الحرم المحدد' };
    if (!navigator.geolocation) return resolve(fallback);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        let inCampus = true;
        if (school && school.campus_lat && school.campus_lng && school.campus_radius_m) {
          const R = 6371000;
          const dLat = ((lat - school.campus_lat) * Math.PI) / 180;
          const dLng = ((lng - school.campus_lng) * Math.PI) / 180;
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos((school.campus_lat * Math.PI) / 180) *
              Math.cos((lat * Math.PI) / 180) *
              Math.sin(dLng / 2) ** 2;
          const dist = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          inCampus = dist <= Number(school.campus_radius_m);
        }
        resolve({ inCampus, lat, lng, note: `${lat}, ${lng}` });
      },
      () => resolve(fallback),
      { timeout: 3500 }
    );
  });
}

function renderRoleForm() {
  const role = state.user?.role;
  const titleEl = document.getElementById('formTitle');
  const box = document.getElementById('formContainer');

  if (role === 'ministry') {
    titleEl.textContent = 'إدارة الوزارة والمديريات والإعلانات والتبرعات';
    const dirOpts = state.directorates.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
    box.innerHTML = `
      <form id="addMinDeptForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة قسم داخل ملف الوزارة</label>
          <input name="department" required placeholder="اسم القسم الجديد" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة قسم للوزارة</button>
      </form>

      <form id="addDirForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة مديرية تربية وأقسامها</label>
          <input name="name" required placeholder="اسم المديرية" style="margin-bottom:6px;" />
          <input name="governorate" placeholder="المحافظة / العنوان" style="margin-bottom:6px;" />
          <input name="departments" placeholder="الأقسام (مثال: التعليم العام, التوجيه)" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ المديرية وتوليد رمزها</button>
      </form>

      ${dirOpts ? `
      <form id="addCmpFromMinForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة مجمع تربوي لمديرية</label>
          <select name="directorate_id">${dirOpts}</select>
        </div>
        <div class="field">
          <label>اسم المجمع والعنوان والأقسام</label>
          <input name="name" required placeholder="اسم المجمع" style="margin-bottom:6px;" />
          <input name="area" placeholder="العنوان / المنطقة" style="margin-bottom:6px;" />
          <input name="departments" placeholder="شعب المجمع (مثال: الشؤون التعليمية)" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة المجمع</button>
      </form>` : ''}

      <form id="addAnnForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>نشر إعلان في الشريط الإعلاني</label>
          <input name="title" required placeholder="عنوان الإعلان" style="margin-bottom:6px;" />
          <textarea name="body" rows="2" required placeholder="نص الإعلان..."></textarea>
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">نشر الإعلان</button>
      </form>

      <form id="addDonForm">
        <div class="field">
          <label>اعتماد قسم تبرعات عبر شام كاش (بقرار)</label>
          <input name="decision_ref" required placeholder="رقم / نص القرار الرسمي" style="margin-bottom:6px;" />
          <input name="campaign_title" required placeholder="عنوان حملة التبرع" style="margin-bottom:6px;" />
          <input name="sham_cash_account" required placeholder="حساب / كود شام كاش" style="margin-bottom:6px;" />
          <input name="target_amount" type="number" step="0.01" placeholder="المبلغ المستهدف (اختياري)" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">اعتماد التبرع عبر شام كاش</button>
      </form>
    `;

    document.getElementById('addMinDeptForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/ministry/departments', { method: 'POST', body: JSON.stringify({ department: fd.get('department') }) });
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
          body: JSON.stringify({ name: fd.get('name'), governorate: fd.get('governorate'), departments: fd.get('departments') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    const addCmpMinEl = document.getElementById('addCmpFromMinForm');
    if (addCmpMinEl) {
      addCmpMinEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api('/api/complexes', {
            method: 'POST',
            body: JSON.stringify({
              directorate_id: fd.get('directorate_id'),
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
    }

    bindAnnAndDonationForms();
    return;
  }

  if (role === 'directorate') {
    titleEl.textContent = 'إدارة المديرية والمجمعات والإعلانات والتبرعات';
    box.innerHTML = `
      <form id="addDirDeptForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة قسم في المديرية</label>
          <input name="department" required placeholder="اسم القسم" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة قسم</button>
      </form>

      <form id="addCmpForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة مجمع تربوي جديد</label>
          <input name="name" required placeholder="اسم المجمع" style="margin-bottom:6px;" />
          <input name="area" placeholder="العنوان / المنطقة" style="margin-bottom:6px;" />
          <input name="departments" placeholder="شعب المجمع (افصل بفاصلة)" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ المجمع وتوليد رمزه</button>
      </form>

      <form id="addAnnForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>نشر إعلان للمديرية</label>
          <input name="title" required placeholder="عنوان الإعلان" style="margin-bottom:6px;" />
          <textarea name="body" rows="2" required placeholder="نص الإعلان..."></textarea>
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">نشر إعلان المديرية</button>
      </form>

      <form id="addDonForm">
        <div class="field">
          <label>تبرعات المديرية عبر شام كاش (بقرار)</label>
          <input name="decision_ref" required placeholder="رقم / نص القرار" style="margin-bottom:6px;" />
          <input name="campaign_title" required placeholder="عنوان الحملة" style="margin-bottom:6px;" />
          <input name="sham_cash_account" required placeholder="حساب شام كاش" style="margin-bottom:6px;" />
          <input name="target_amount" type="number" step="0.01" placeholder="المبلغ المستهدف" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إضافة قسم التبرع</button>
      </form>
    `;

    document.getElementById('addDirDeptForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const dirId = state.directorates[0]?.id;
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/directorates/${dirId}/departments`, { method: 'POST', body: JSON.stringify({ department: fd.get('department') }) });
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
          body: JSON.stringify({ name: fd.get('name'), area: fd.get('area'), departments: fd.get('departments') })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    bindAnnAndDonationForms();
    return;
  }

  if (role === 'complex') {
    titleEl.textContent = 'إدارة المجمع والمدارس وتثبيت الخرائط والتبرعات';
    box.innerHTML = `
      <form id="addCmpDeptForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة قسم/شعبة في المجمع</label>
          <input name="department" required placeholder="اسم القسم" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إضافة قسم</button>
      </form>

      <form id="addSchForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة مدرسة وتثبيت موقعها وحرمها</label>
          <input name="name" required placeholder="اسم المدرسة" style="margin-bottom:6px;" />
          <input name="address" placeholder="العنوان" style="margin-bottom:6px;" />
          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px;">
            <input name="campus_lat" type="number" step="0.000001" value="34.7150" placeholder="خط العرض" />
            <input name="campus_lng" type="number" step="0.000001" value="37.1850" placeholder="خط الطول" />
            <input name="campus_radius_m" type="number" value="250" placeholder="الحرم (م)" />
          </div>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">حفظ المدرسة وتوليد رمز المدير</button>
      </form>

      <form id="addAnnForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>نشر إعلان للمجمع</label>
          <input name="title" required placeholder="عنوان الإعلان" style="margin-bottom:6px;" />
          <textarea name="body" rows="2" required placeholder="نص الإعلان..."></textarea>
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">نشر إعلان المجمع</button>
      </form>

      <form id="addDonForm">
        <div class="field">
          <label>تبرعات المجمع عبر شام كاش (بقرار)</label>
          <input name="decision_ref" required placeholder="رقم / نص القرار" style="margin-bottom:6px;" />
          <input name="campaign_title" required placeholder="عنوان الحملة" style="margin-bottom:6px;" />
          <input name="sham_cash_account" required placeholder="حساب شام كاش" style="margin-bottom:6px;" />
          <input name="target_amount" type="number" step="0.01" placeholder="المبلغ المستهدف" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إضافة قسم التبرع</button>
      </form>
    `;

    document.getElementById('addCmpDeptForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const cmpId = state.complexes[0]?.id;
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/complexes/${cmpId}/departments`, { method: 'POST', body: JSON.stringify({ department: fd.get('department') }) });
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
            campus_lat: fd.get('campus_lat'),
            campus_lng: fd.get('campus_lng'),
            campus_radius_m: fd.get('campus_radius_m')
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    bindAnnAndDonationForms();
    return;
  }

  if (role === 'principal') {
    titleEl.textContent = 'إدارة المدرسة والحرم والمعلمين والحضور والتبرعات';
    const sch = state.schools[0] || {};
    const tchOpts = state.teachers.map((t) => `<option value="${t.id}">${t.full_name} (${t.code})</option>`).join('');
    const stdOpts = state.students.map((s) => `<option value="${s.id}">${s.full_name} — ${s.percentage}%</option>`).join('');

    box.innerHTML = `
      <form id="campusMapForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>تثبيت خريطة وحرم المدرسة</label>
          <input name="address" value="${sch.address || ''}" placeholder="عنوان المدرسة" style="margin-bottom:6px;" />
          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; margin-bottom:6px;">
            <input name="campus_lat" id="mapLatInput" type="number" step="0.000001" value="${sch.campus_lat ?? 34.715}" placeholder="خط العرض" />
            <input name="campus_lng" id="mapLngInput" type="number" step="0.000001" value="${sch.campus_lng ?? 37.185}" placeholder="خط الطول" />
            <input name="campus_radius_m" type="number" value="${sch.campus_radius_m ?? 250}" placeholder="نطاق الحرم (م)" />
          </div>
          <button id="detectMyGpsBtn" class="btn btn-copy" type="button">التقاط موقعي الحالي على الخريطة</button>
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">تثبيت إحداثيات وحرم المدرسة</button>
      </form>

      <form id="addTchForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة معلم (الاسم، العنوان، الجوال، الصورة، الصف)</label>
          <input name="full_name" required placeholder="الاسم الكامل" style="margin-bottom:6px;" />
          <input name="address" placeholder="العنوان" style="margin-bottom:6px;" />
          <input name="phone" placeholder="رقم الجوال" style="margin-bottom:6px;" />
          <input name="photo_url" placeholder="رابط الصورة" style="margin-bottom:6px;" />
          <input name="subject" placeholder="المادة" style="margin-bottom:6px;" />
          <input name="class_name" placeholder="الصف / الشعبة المستقلة" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إضافة المعلم وتوليد رمزه</button>
      </form>

      ${tchOpts ? `
      <form id="permsForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>صلاحيات المعلم وصفه الخاص</label>
          <select name="teacher_id">${tchOpts}</select>
        </div>
        <div class="field">
          <label>الصف المسؤول عنه</label>
          <input name="class_name" placeholder="مثال: سابع / أ" />
        </div>
        <label style="display:block; font-size:0.82rem; margin-bottom:3px;"><input type="checkbox" name="can_edit_grades" checked /> تعديل علامات الشفهي والكتابي</label>
        <label style="display:block; font-size:0.82rem; margin-bottom:3px;"><input type="checkbox" name="can_add_stars" checked /> منح النجمات والمسميات</label>
        <label style="display:block; font-size:0.82rem; margin-bottom:7px;"><input type="checkbox" name="can_add_penalties" checked /> تسجيل العقوبات</label>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">حفظ صلاحيات المعلم</button>
      </form>

      <form id="attRecordForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>تأكيد الحضور / الغياب / إذن الخروج</label>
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
          <input name="justification" placeholder="اكتب الحجة أو المبرر" />
        </div>
        <label style="display:block; font-size:0.84rem; margin-bottom:8px;">
          <input type="checkbox" name="exit_authorized" /> تأكيد إذن خروج رسمي (لمن لم يسجل خروجاً أو خرج بإذن)
        </label>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">تأكيد وحفظ سجل الحضور</button>
      </form>` : ''}

      ${stdOpts ? `
      <form id="principalStudentAwardForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>منح نجمة أو مسمى لطالب</label>
          <select name="student_id">${stdOpts}</select>
        </div>
        <div class="field">
          <label>المسمى</label>
          <input name="honor_title" placeholder="مثال: متفوق مثالي" style="margin-bottom:6px;" />
          <label>نجمات إضافية</label>
          <input name="add_star" type="number" value="1" min="0" max="10" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">اعتماد النجمة والمسمى</button>
      </form>` : ''}

      <form id="addAnnForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>نشر إعلان للمدرسة</label>
          <input name="title" required placeholder="عنوان الإعلان" style="margin-bottom:6px;" />
          <textarea name="body" rows="2" required placeholder="نص الإعلان..."></textarea>
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">نشر إعلان المدرسة</button>
      </form>

      <form id="addDonForm">
        <div class="field">
          <label>تبرعات المدرسة عبر شام كاش (بقرار)</label>
          <input name="decision_ref" required placeholder="رقم / نص القرار" style="margin-bottom:6px;" />
          <input name="campaign_title" required placeholder="عنوان حملة التبرع" style="margin-bottom:6px;" />
          <input name="sham_cash_account" required placeholder="حساب شام كاش" style="margin-bottom:6px;" />
          <input name="target_amount" type="number" step="0.01" placeholder="المبلغ المستهدف" />
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">اعتماد التبرع عبر شام كاش</button>
      </form>
    `;

    document.getElementById('detectMyGpsBtn')?.addEventListener('click', async () => {
      const loc = await checkCampusLocation(sch);
      document.getElementById('mapLatInput').value = loc.lat;
      document.getElementById('mapLngInput').value = loc.lng;
      showNotice(`تم التقاط الإحداثيات: ${loc.lat}, ${loc.lng}`);
    });

    document.getElementById('campusMapForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/schools/${sch.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            address: fd.get('address'),
            campus_lat: Number(fd.get('campus_lat')),
            campus_lng: Number(fd.get('campus_lng')),
            campus_radius_m: Number(fd.get('campus_radius_m'))
          })
        });
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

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

    document.getElementById('permsForm')?.addEventListener('submit', async (e) => {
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

    document.getElementById('attRecordForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/attendance/record', {
          method: 'POST',
          body: JSON.stringify({
            teacher_id: fd.get('teacher_id'),
            status: fd.get('status'),
            justification: fd.get('justification'),
            exit_authorized: fd.get('exit_authorized') === 'on',
            principal_confirmed: true
          })
        });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('principalStudentAwardForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/students/${fd.get('student_id')}/record`, {
          method: 'PUT',
          body: JSON.stringify({ honor_title: fd.get('honor_title'), add_star: Number(fd.get('add_star') || 0) })
        });
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    bindAnnAndDonationForms();
    return;
  }

  if (role === 'teacher') {
    titleEl.textContent = 'صف المعلم والحضور والطلاب والإعلانات';
    const meTch = state.teachers[0] || {};
    const meSch = state.schools[0] || {};
    const stdOpts = state.students.map((s) => `<option value="${s.id}">${s.full_name}</option>`).join('');

    box.innerHTML = `
      <div style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div style="font-weight:800; color:var(--primary); margin-bottom:6px;">حضور وانصراف ضمن الحرم (ساعة:دقيقة:ثانية)</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="checkInBtn" class="btn btn-primary" type="button">تسجيل حضور</button>
          <button id="checkOutBtn" class="btn btn-outline" type="button">تسجيل خروج</button>
        </div>
        <p class="muted-note">تنبيه: من يسجّل حضوراً ولا يسجّل خروجاً يُحتسب غائباً ما لم يعتمد المدير إذن خروج.</p>
      </div>

      <form id="teacherProfileForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>ملف المعلم (الاسم، العنوان، الجوال، الصورة، الصف)</label>
          <input name="full_name" value="${meTch.full_name || ''}" placeholder="الاسم" style="margin-bottom:6px;" />
          <input name="address" value="${meTch.address || ''}" placeholder="العنوان" style="margin-bottom:6px;" />
          <input name="phone" value="${meTch.phone || ''}" placeholder="رقم الجوال" style="margin-bottom:6px;" />
          <input name="photo_url" value="${meTch.photo_url || ''}" placeholder="رابط الصورة" style="margin-bottom:6px;" />
          <input name="class_name" value="${meTch.class_name || ''}" placeholder="الصف الخاص بالمعلم" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">حفظ بيانات المعلم</button>
      </form>

      <form id="addStdForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>إضافة طالب وولي أمر إلى صفي</label>
          <input name="full_name" required placeholder="اسم الطالب" style="margin-bottom:6px;" />
          <input name="parent_name" placeholder="اسم ولي الأمر" style="margin-bottom:6px;" />
          <input name="grade" value="${meTch.class_name || ''}" placeholder="الصف" style="margin-bottom:6px;" />
          <input name="photo_url" placeholder="رابط صورة الطالب" />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
          <div class="field" style="margin:0;">
            <label>الشفهي</label>
            <input name="oral_score" type="number" step="0.5" value="40" />
          </div>
          <div class="field" style="margin:0;">
            <label>الكتابي</label>
            <input name="written_score" type="number" step="0.5" value="40" />
          </div>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إضافة الطالب وتوليد الرموز</button>
      </form>

      ${stdOpts ? `
      <form id="updateStdForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div class="field">
          <label>تحديث ملف طالب (علامات، نجمات، مسمى، عقوبة)</label>
          <select name="student_id">${stdOpts}</select>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div class="field"><label>الشفهي</label><input name="oral_score" type="number" step="0.5" /></div>
          <div class="field"><label>الكتابي</label><input name="written_score" type="number" step="0.5" /></div>
        </div>
        <div class="field">
          <label>مسمى الطالب</label>
          <input name="honor_title" placeholder="مثال: متفوق" style="margin-bottom:6px;" />
          <label>نجمات إضافية</label>
          <input name="add_star" type="number" value="0" min="0" max="10" style="margin-bottom:6px;" />
          <label>عقوبة / ملاحظة</label>
          <input name="penalty_note" placeholder="نص العقوبة إن وجدت" />
        </div>
        <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">حفظ ملف الطالب</button>
      </form>` : ''}

      <form id="addAnnForm">
        <div class="field">
          <label>نشر إعلان خاص بصفي</label>
          <input name="title" required placeholder="عنوان إعلان الصف" style="margin-bottom:6px;" />
          <textarea name="body" rows="2" required placeholder="نص إعلان الصف..."></textarea>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">نشر إعلان الصف</button>
      </form>
    `;

    document.getElementById('checkInBtn').addEventListener('click', async () => {
      try {
        const loc = await checkCampusLocation(meSch);
        const res = await api('/api/attendance/check-in', { method: 'POST', body: JSON.stringify({ in_campus: loc.inCampus }) });
        showNotice(`${res.message} (${loc.note})`);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    document.getElementById('checkOutBtn').addEventListener('click', async () => {
      try {
        const loc = await checkCampusLocation(meSch);
        const res = await api('/api/attendance/check-out', { method: 'POST', body: JSON.stringify({ in_campus: loc.inCampus }) });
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
            photo_url: fd.get('photo_url'),
            class_name: fd.get('class_name')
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

    document.getElementById('updateStdForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = {};
      if (fd.get('oral_score') !== '') body.oral_score = Number(fd.get('oral_score'));
      if (fd.get('written_score') !== '') body.written_score = Number(fd.get('written_score'));
      if (fd.get('honor_title') !== '') body.honor_title = fd.get('honor_title');
      if (Number(fd.get('add_star') || 0) > 0) body.add_star = Number(fd.get('add_star'));
      if (String(fd.get('penalty_note') || '').trim()) body.penalty_note = fd.get('penalty_note');
      try {
        const res = await api(`/api/students/${fd.get('student_id')}/record`, { method: 'PUT', body: JSON.stringify(body) });
        e.target.reset();
        showNotice(res.message);
        await refreshAll();
      } catch (err) { showNotice(err.message, true); }
    });

    bindAnnAndDonationForms();
    return;
  }

  // ولي الأمر: إرسال رسالة 60 حرف للمعلم و40 حرف للمدير
  titleEl.textContent = 'مراسلة المعلم (60 حرفاً) والمدير (40 حرفاً)';
  box.innerHTML = `
    <form id="parentMsgTeacherForm" style="margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
      <div class="field">
        <label>رسالة إلى المعلم (حد أقصى 60 حرفاً)</label>
        <textarea name="message_text" id="msgTeacherInput" rows="2" maxlength="60" required placeholder="اكتب رسالتك للمعلم (حتى 60 حرفاً)..."></textarea>
        <div class="muted-note" id="msgTeacherCount">0 / 60 حرف</div>
      </div>
      <button class="btn btn-primary" type="submit" style="width:100%; justify-content:center;">إرسال إلى المعلم</button>
    </form>

    <form id="parentMsgPrincipalForm">
      <div class="field">
        <label>رسالة إلى مدير المدرسة (حد أقصى 40 حرفاً)</label>
        <textarea name="message_text" id="msgPrincipalInput" rows="2" maxlength="40" required placeholder="اكتب رسالتك للمدير (حتى 40 حرفاً)..."></textarea>
        <div class="muted-note" id="msgPrincipalCount">0 / 40 حرف</div>
      </div>
      <button class="btn btn-outline" type="submit" style="width:100%; justify-content:center;">إرسال إلى مدير المدرسة</button>
    </form>
  `;

  const tInp = document.getElementById('msgTeacherInput');
  const tCnt = document.getElementById('msgTeacherCount');
  tInp.addEventListener('input', () => { tCnt.textContent = `${tInp.value.length} / 60 حرف`; });

  const pInp = document.getElementById('msgPrincipalInput');
  const pCnt = document.getElementById('msgPrincipalCount');
  pInp.addEventListener('input', () => { pCnt.textContent = `${pInp.value.length} / 40 حرف`; });

  document.getElementById('parentMsgTeacherForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ target_role: 'teacher', message_text: tInp.value.trim() })
      });
      tInp.value = '';
      tCnt.textContent = '0 / 60 حرف';
      showNotice(res.message);
      await refreshAll();
    } catch (err) { showNotice(err.message, true); }
  });

  document.getElementById('parentMsgPrincipalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ target_role: 'principal', message_text: pInp.value.trim() })
      });
      pInp.value = '';
      pCnt.textContent = '0 / 40 حرف';
      showNotice(res.message);
      await refreshAll();
    } catch (err) { showNotice(err.message, true); }
  });
}

function bindAnnAndDonationForms() {
  document.getElementById('addAnnForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: fd.get('title'), body: fd.get('body') })
      });
      e.target.reset();
      showNotice(res.message);
      await refreshAll();
    } catch (err) { showNotice(err.message, true); }
  });

  document.getElementById('addDonForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/donations', {
        method: 'POST',
        body: JSON.stringify({
          decision_ref: fd.get('decision_ref'),
          campaign_title: fd.get('campaign_title'),
          sham_cash_account: fd.get('sham_cash_account'),
          target_amount: fd.get('target_amount')
        })
      });
      e.target.reset();
      showNotice(res.message);
      await refreshAll();
    } catch (err) { showNotice(err.message, true); }
  });
}

function toggleExpand(key) {
  if (state.expanded.has(key)) state.expanded.delete(key);
  else state.expanded.add(key);
  renderTree();
}

function makeBadge(code) {
  return `<span class="code-badge">${code}</span> <button type="button" class="btn btn-copy" onclick="event.stopPropagation(); copyText('${code}')">نسخ</button>`;
}

function renderDeptPills(scopeType, scopeId, depts) {
  if (!depts || !depts.length) return '';
  const canManage = ['ministry', 'directorate', 'complex'].includes(state.user?.role);
  return `<div class="dept-pills">${depts.map((d) => {
    const safe = String(d).replace(/'/g, "\\'");
    const actions = canManage
      ? ` <button type="button" class="btn-copy" style="padding:1px 6px;" onclick="event.stopPropagation(); editDeptPrompt('${scopeType}', ${scopeId || 1}, '${safe}')">تعديل</button>
          <button type="button" class="btn-copy" style="background:#fee2e2;color:#b91c1c;padding:1px 6px;" onclick="event.stopPropagation(); deleteDeptConfirm('${scopeType}', ${scopeId || 1}, '${safe}')">حذف</button>`
      : '';
    return `<span class="dept-pill">${d}${actions}</span>`;
  }).join('')}</div>`;
}

async function editDeptPrompt(scopeType, scopeId, oldDept) {
  const newDept = prompt('تعديل اسم القسم:', oldDept);
  if (!newDept || !newDept.trim() || newDept.trim() === oldDept) return;
  try {
    const url = scopeType === 'ministry' ? '/api/ministry/departments' : `/api/${scopeType}s/${scopeId}/departments`;
    const res = await api(url, { method: 'PUT', body: JSON.stringify({ old_department: oldDept, new_department: newDept.trim() }) });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

async function deleteDeptConfirm(scopeType, scopeId, dept) {
  if (!confirm(`حذف القسم (${dept})؟`)) return;
  try {
    const url = scopeType === 'ministry' ? '/api/ministry/departments' : `/api/${scopeType}s/${scopeId}/departments`;
    const res = await api(url, { method: 'DELETE', body: JSON.stringify({ department: dept }) });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

async function editEntityPrompt(kind, id, currentName, currentExtra) {
  const name = prompt('تعديل الاسم:', currentName);
  if (!name || !name.trim()) return;
  const extra = prompt('تعديل العنوان / التفاصيل:', currentExtra || '');
  try {
    const body = kind === 'directorate'
      ? { name: name.trim(), governorate: extra ?? '' }
      : kind === 'complex'
        ? { name: name.trim(), area: extra ?? '' }
        : { name: name.trim(), address: extra ?? '' };
    const res = await api(`/api/${kind}s/${id}`, { method: 'PUT', body: JSON.stringify(body) });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

async function deleteEntityConfirm(kind, id, label) {
  if (!confirm(`تأكيد حذف (${label})؟`)) return;
  try {
    const res = await api(`/api/${kind}s/${id}`, { method: 'DELETE' });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

async function deleteTeacherConfirm(id, name) {
  if (!confirm(`حذف المعلم (${name})؟`)) return;
  try {
    const res = await api(`/api/teachers/${id}`, { method: 'DELETE' });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

async function deleteStudentConfirm(id, name) {
  if (!confirm(`حذف الطالب (${name}) وولي أمره؟`)) return;
  try {
    const res = await api(`/api/students/${id}`, { method: 'DELETE' });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

function renderTree() {
  const minBox = document.getElementById('ministryCard');
  if (minBox && state.ministry) {
    minBox.innerHTML = `
      <div class="node-header" style="cursor:default; background:#f0fdf4;">
        <div>
          <strong>${state.ministry.name}</strong>
          ${renderDeptPills('ministry', 1, state.ministry.departments)}
        </div>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          ${state.user?.role === 'ministry' ? makeBadge(state.user.access_code) : ''}
          <button type="button" class="btn btn-copy" onclick="downloadBarcodeFor('ministry', '${state.ministry.name}')">باركود</button>
        </div>
      </div>
    `;
  }

  const container = document.getElementById('treeContainer');
  if (!container) return;

  const renderTeachers = (schoolId) => {
    const list = state.teachers.filter((t) => Number(t.school_id) === Number(schoolId));
    if (!list.length) return `<div class="muted-note">لا يوجد معلمون مسجلون في هذه المدرسة بعد.</div>`;
    return list.map((t) => {
      const avatar = t.photo_url
        ? `<img src="${t.photo_url}" alt="${t.full_name}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;border:2px solid var(--primary);" />`
        : `<div style="width:44px;height:44px;border-radius:50%;background:#e6f4ea;color:var(--primary);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:0.74rem;">صورة</div>`;
      const canDel = state.user?.role === 'principal' || state.user?.role === 'ministry';
      return `
        <div class="tree-node">
          <div class="node-header" style="cursor:default;">
            <div style="display:flex; align-items:center; gap:10px;">
              ${avatar}
              <div>
                <strong>معلم: ${t.full_name}</strong> ${t.class_name ? `<span class="dept-pill">صف: ${t.class_name}</span>` : ''}
                <div class="muted-note" style="margin:2px 0 0;">
                  ${t.subject ? `المادة: ${t.subject} • ` : ''}${t.address ? `العنوان: ${t.address} • ` : ''}${t.phone ? `الجوال: ${t.phone}` : ''}
                </div>
              </div>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              ${makeBadge(t.code)}
              <button type="button" class="btn btn-copy" onclick="downloadBarcodeFor('teacher-${t.id}', '${t.full_name}|${t.code}')">باركود</button>
              ${canDel ? `<button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:0.76rem;" onclick="deleteTeacherConfirm(${t.id}, '${t.full_name.replace(/'/g, "\\'")}')">حذف</button>` : ''}
            </div>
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
      const canEdit = ['ministry', 'directorate', 'complex', 'principal'].includes(state.user?.role);
      const canDel = ['ministry', 'directorate', 'complex'].includes(state.user?.role);
      return `
        <div class="tree-node">
          <div class="node-header" onclick="toggleExpand('${key}')">
            <div>
              <strong>${open ? '▼' : '◀'} مدرسة: ${s.name}</strong>
              <span class="muted-note">(${s.address ? `${s.address} • ` : ''}حرم: ${s.campus_radius_m || 250}م • ${s.campus_lat}, ${s.campus_lng})</span>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;" onclick="event.stopPropagation();">
              ${makeBadge(s.code)}
              <button type="button" class="btn btn-copy" onclick="downloadBarcodeFor('school-${s.id}', '${s.name}|${s.code}')">باركود</button>
              ${canEdit ? `<button type="button" class="btn btn-copy" onclick="editEntityPrompt('school', ${s.id}, '${s.name.replace(/'/g, "\\'")}', '${(s.address || '').replace(/'/g, "\\'")}')">تعديل</button>` : ''}
              ${canDel ? `<button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:0.76rem;" onclick="deleteEntityConfirm('school', ${s.id}, '${s.name.replace(/'/g, "\\'")}')">حذف</button>` : ''}
            </div>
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
      const canEdit = ['ministry', 'directorate', 'complex'].includes(state.user?.role);
      const canDel = ['ministry', 'directorate'].includes(state.user?.role);
      return `
        <div class="tree-node">
          <div class="node-header" onclick="toggleExpand('${key}')">
            <div>
              <strong>${open ? '▼' : '◀'} مجمع: ${c.name}</strong> ${c.area ? `<span class="muted-note">(${c.area})</span>` : ''}
              ${renderDeptPills('complex', c.id, c.departments)}
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;" onclick="event.stopPropagation();">
              ${makeBadge(c.code)}
              <button type="button" class="btn btn-copy" onclick="downloadBarcodeFor('complex-${c.id}', '${c.name}|${c.code}')">باركود</button>
              ${canEdit ? `<button type="button" class="btn btn-copy" onclick="editEntityPrompt('complex', ${c.id}, '${c.name.replace(/'/g, "\\'")}', '${(c.area || '').replace(/'/g, "\\'")}')">تعديل</button>` : ''}
              ${canDel ? `<button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:0.76rem;" onclick="deleteEntityConfirm('complex', ${c.id}, '${c.name.replace(/'/g, "\\'")}')">حذف</button>` : ''}
            </div>
          </div>
          ${open ? `<div class="node-children">${renderSchools(c.id)}</div>` : ''}
        </div>
      `;
    }).join('');
  };

  if (!state.directorates.length) {
    container.innerHTML = `<div class="muted-note">استخدم التبويبات العلوية للانتقال إلى الطلاب والرسائل أو الحضور والخرائط أو الإعلانات والتبرعات.</div>`;
    return;
  }

  container.innerHTML = state.directorates.map((d) => {
    const key = `dir-${d.id}`;
    const open = state.expanded.has(key);
    const canEdit = ['ministry', 'directorate'].includes(state.user?.role);
    const canDel = state.user?.role === 'ministry';
    return `
      <div class="tree-node">
        <div class="node-header" onclick="toggleExpand('${key}')">
          <div>
            <strong>${open ? '▼' : '◀'} ${d.name}</strong> ${d.governorate ? `<span class="muted-note">(${d.governorate})</span>` : ''}
            ${renderDeptPills('directorate', d.id, d.departments)}
          </div>
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;" onclick="event.stopPropagation();">
            ${makeBadge(d.code)}
            <button type="button" class="btn btn-copy" onclick="downloadBarcodeFor('directorate-${d.id}', '${d.name}|${d.code}')">باركود</button>
            ${canEdit ? `<button type="button" class="btn btn-copy" onclick="editEntityPrompt('directorate', ${d.id}, '${d.name.replace(/'/g, "\\'")}', '${(d.governorate || '').replace(/'/g, "\\'")}')">تعديل</button>` : ''}
            ${canDel ? `<button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:0.76rem;" onclick="deleteEntityConfirm('directorate', ${d.id}, '${d.name.replace(/'/g, "\\'")}')">حذف</button>` : ''}
          </div>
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
    box.innerHTML = `<div class="muted-note">لا توجد بيانات طلاب معروضة لهذا الحساب.</div>`;
    return;
  }

  const canManageStudents = ['teacher', 'principal'].includes(state.user?.role);

  box.innerHTML = state.students.map((st) => {
    const frameClass = `frame-${st.frame_tier || 'normal'}`;
    const starsStr = st.stars_count > 0 ? '★'.repeat(Math.min(st.stars_count, 10)) + ` (${st.stars_count})` : 'لا توجد نجمات بعد';
    const penaltiesHtml = (st.penalties && st.penalties.length)
      ? `<div class="penalty-box"><strong>العقوبات:</strong><ul style="margin-right:16px; margin-top:4px;">${st.penalties.map((p) => `<li>${p.note} <span class="muted-note">(${p.date})</span></li>`).join('')}</ul></div>`
      : '';
    const imgEl = st.photo_url ? `<img src="${st.photo_url}" alt="${st.full_name}" />` : `<span>صورة الطالب</span>`;

    return `
      <div class="card-box">
        <div class="student-top">
          <div class="avatar-box ${frameClass}">${imgEl}</div>
          <div style="flex:1; min-width:220px;">
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
              <strong style="font-size:1.05rem;">${st.full_name}</strong>
              ${st.honor_title ? `<span class="badge-honor">مسمى: ${st.honor_title}</span>` : ''}
              <span class="dept-pill">برواز: ${st.frame_label}</span>
            </div>
            <div class="muted-note">
              الصف: ${st.grade || '-'} • ولي الأمر: ${st.parent_name || '-'} • رمز ولي الأمر: ${makeBadge(st.parent_code)}
            </div>
            <div style="margin-top:6px; font-size:0.9rem; font-weight:700;">
              الشفهي: ${st.oral_score} | الكتابي: ${st.written_score} | المجموع: ${st.total_score} / ${st.max_score} | النسبة: ${st.percentage}%
            </div>
            <div class="badge-star" style="margin-top:3px;">النجمات: ${starsStr}</div>
            ${canManageStudents ? `
            <div style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-copy" onclick="downloadBarcodeFor('student-${st.id}', '${st.full_name}|${st.parent_code}')">باركود</button>
              <button type="button" class="btn btn-danger" style="padding:3px 9px;font-size:0.76rem;" onclick="deleteStudentConfirm(${st.id}, '${st.full_name.replace(/'/g, "\\'")}')">حذف الطالب وولي الأمر</button>
            </div>` : ''}
          </div>
        </div>
        ${penaltiesHtml}
      </div>
    `;
  }).join('');
}

function renderMessages() {
  const box = document.getElementById('messagesContainer');
  if (!box) return;
  if (!state.messages.length) {
    box.innerHTML = '';
    return;
  }

  box.innerHTML = `<div style="font-weight:800; color:var(--primary); margin-bottom:8px;">سجل الرسائل</div>` +
    state.messages.map((m) => `
      <div class="card-box">
        <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <strong>${m.student_name ? `طالب: ${m.student_name} • ` : ''}إلى: ${m.target_role === 'teacher' ? 'المعلم (60 حرف)' : 'المدير (40 حرف)'}</strong>
          <button type="button" class="btn btn-danger" style="padding:2px 8px;font-size:0.74rem;" onclick="deleteMessageConfirm(${m.id})">حذف</button>
        </div>
        <div style="margin-top:4px;">${m.message_text}</div>
        ${m.reply_text ? `<div class="muted-note" style="color:var(--success); font-weight:700;">الرد: ${m.reply_text}</div>` : ''}
      </div>
    `).join('');
}

async function deleteMessageConfirm(id) {
  try {
    const res = await api(`/api/messages/${id}`, { method: 'DELETE' });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

function renderMapAndAttendance() {
  const mapBox = document.getElementById('mapBoxContainer');
  const sch = state.schools[0];
  if (mapBox) {
    if (sch) {
      const lat = sch.campus_lat ?? 34.715;
      const lng = sch.campus_lng ?? 37.185;
      const mapUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
      mapBox.innerHTML = `
        <div class="card-box" style="background:#f0fdf4;">
          <strong>خريطة وحرم ${sch.name}</strong>
          <div class="muted-note">العنوان: ${sch.address || '-'} • الإحداثيات: ${lat}, ${lng} • نصف قطر الحرم: ${sch.campus_radius_m || 250} متر</div>
          <div style="margin-top:8px;">
            <a href="${mapUrl}" target="_blank" rel="noopener" class="btn btn-outline" style="text-decoration:none; padding:5px 12px; font-size:0.8rem;">فتح الخريطة التفاعلية</a>
          </div>
        </div>
      `;
    } else {
      mapBox.innerHTML = '';
    }
  }

  const attBox = document.getElementById('attendanceContainer');
  if (!attBox) return;
  if (!state.attendance.length) {
    attBox.innerHTML = `<div class="muted-note">لا توجد سجلات حضور أو انصراف بعد.</div>`;
    return;
  }

  const isPrincipal = state.user?.role === 'principal';
  attBox.innerHTML = state.attendance.map((a) => {
    const statusLabel = ATT_STATUS_LABELS[a.effective_status] || a.effective_status;
    return `
      <div class="card-box">
        <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; align-items:center;">
          <div>
            <strong>${a.teacher_name}</strong> <span class="muted-note">(${a.school_name || ''})</span>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="dept-pill">${a.principal_confirmed ? 'مؤكد من المدير' : 'بانتظار التأكيد'}</span>
            ${a.exit_authorized ? `<span class="dept-pill" style="background:#fef3c7;color:#92400e;">إذن خروج معتمد</span>` : ''}
            ${isPrincipal ? `<button type="button" class="btn btn-danger" style="padding:2px 8px;font-size:0.74rem;" onclick="deleteAttendanceConfirm(${a.id})">حذف</button>` : ''}
          </div>
        </div>
        <div style="margin-top:5px; font-size:0.86rem;">
          التاريخ: <strong>${a.att_date}</strong> • الحالة: <strong>${statusLabel}</strong>
          ${a.check_in_time ? ` • حضور: <strong>${a.check_in_time}</strong>` : ''}
          ${a.check_out_time ? ` • خروج: <strong>${a.check_out_time}</strong>` : ''}
        </div>
        ${a.auto_flag ? `<div style="margin-top:4px; color:var(--danger); font-weight:700; font-size:0.82rem;">${a.auto_flag}</div>` : ''}
        ${a.justification ? `<div style="margin-top:4px; color:var(--accent); font-weight:700; font-size:0.82rem;">المبرر/الحجة: ${a.justification}</div>` : ''}
      </div>
    `;
  }).join('');
}

async function deleteAttendanceConfirm(id) {
  if (!confirm('حذف سجل الحضور؟')) return;
  try {
    const res = await api(`/api/attendance/${id}`, { method: 'DELETE' });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

function renderServices() {
  const tickerBar = document.getElementById('tickerBar');
  const tickerText = document.getElementById('tickerText');
  if (tickerBar && tickerText) {
    if (state.announcements.length) {
      tickerBar.classList.remove('hidden');
      tickerText.textContent = state.announcements
        .map((a) => `[${SCOPE_LABELS[a.scope_type] || a.scope_type}] ${a.title}: ${a.body}`)
        .join('   ✦   ');
    } else {
      tickerBar.classList.add('hidden');
    }
  }

  const annBox = document.getElementById('announcementsContainer');
  if (annBox) {
    annBox.innerHTML = `<div style="font-weight:800;color:var(--primary);margin-bottom:8px;">الإعلانات حسب الجهة والصف</div>` +
      (state.announcements.length ? state.announcements.map((a) => `
        <div class="card-box">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div><span class="dept-pill">${SCOPE_LABELS[a.scope_type] || a.scope_type}</span> <strong>${a.title}</strong></div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-copy" onclick="editAnnPrompt(${a.id}, '${a.title.replace(/'/g, "\\'")}', '${a.body.replace(/'/g, "\\'")}')">تعديل</button>
              <button type="button" class="btn btn-danger" style="padding:2px 8px;font-size:0.74rem;" onclick="deleteAnnConfirm(${a.id})">حذف</button>
            </div>
          </div>
          <div style="margin-top:4px;font-size:0.88rem;">${a.body}</div>
          <div class="muted-note">بواسطة: ${a.author_name}</div>
        </div>
      `).join('') : `<div class="muted-note">لا توجد إعلانات منشورة بعد.</div>`);
  }

  const donBox = document.getElementById('donationsContainer');
  if (donBox) {
    donBox.innerHTML = `<div style="font-weight:800;color:var(--primary);margin-bottom:8px;">التبرعات عبر شام كاش (بقرار)</div>` +
      (state.donations.length ? state.donations.map((d) => `
        <div class="card-box" style="background:#fffbeb;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div><strong>${d.campaign_title}</strong> <span class="dept-pill">${SCOPE_LABELS[d.scope_type] || d.scope_type}</span></div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-copy" onclick="downloadBarcodeFor('shamcash-${d.id}', 'SHAM-CASH:${d.sham_cash_account}|DEC:${d.decision_ref}')">باركود</button>
              <button type="button" class="btn btn-danger" style="padding:2px 8px;font-size:0.74rem;" onclick="deleteDonationConfirm(${d.id})">حذف</button>
            </div>
          </div>
          <div style="margin-top:4px;font-size:0.86rem;">
            القرار: <strong>${d.decision_ref}</strong> • حساب شام كاش: <strong>${d.sham_cash_account}</strong>
            ${d.target_amount ? ` • المستهدف: <strong>${d.target_amount}</strong>` : ''}
          </div>
          <div class="muted-note">المسؤول: ${d.created_by}</div>
        </div>
      `).join('') : `<div class="muted-note">لا توجد حملات تبرع معتمدة حالياً.</div>`);
  }

  const qrBox = document.getElementById('barcodeContainer');
  if (qrBox && state.user) {
    const label = ROLE_LABELS[state.user.role] || state.user.role;
    const payload = `${label}|${state.user.full_name}|${state.user.access_code}`;
    qrBox.innerHTML = `
      <div class="card-box" style="text-align:center;">
        <div style="font-weight:800;color:var(--primary);margin-bottom:8px;">باركود المسؤول / القسم (${label})</div>
        ${buildQrSvg(payload, 160)}
        <div style="margin-top:8px;">
          <button type="button" class="btn btn-primary" onclick="downloadBarcodeFor('scope-${state.user.role}', '${payload.replace(/'/g, "\\'")}')">تنزيل الباركود</button>
        </div>
      </div>
    `;
  }
}

async function editAnnPrompt(id, oldTitle, oldBody) {
  const title = prompt('تعديل عنوان الإعلان:', oldTitle);
  if (!title || !title.trim()) return;
  const body = prompt('تعديل نص الإعلان:', oldBody);
  if (!body || !body.trim()) return;
  try {
    const res = await api(`/api/announcements/${id}`, { method: 'PUT', body: JSON.stringify({ title: title.trim(), body: body.trim() }) });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

async function deleteAnnConfirm(id) {
  try {
    const res = await api(`/api/announcements/${id}`, { method: 'DELETE' });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

async function deleteDonationConfirm(id) {
  try {
    const res = await api(`/api/donations/${id}`, { method: 'DELETE' });
    showNotice(res.message);
    await refreshAll();
  } catch (err) { showNotice(err.message, true); }
}

function renderSettings() {
  const box = document.getElementById('settingsViewContainer');
  if (!box || !state.user) return;
  box.innerHTML = `
    <div class="card-box">
      <div><strong>الاختصاص:</strong> ${ROLE_LABELS[state.user.role] || state.user.role}</div>
      <div><strong>الاسم:</strong> ${state.user.full_name}</div>
      <div style="margin-top:6px;"><strong>الرمز:</strong> ${makeBadge(state.user.access_code)}</div>
      <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-outline" onclick="exportCsvFile()">تصدير CSV</button>
        <button type="button" class="btn btn-primary" onclick="exportSystemFile()">تصدير نسخة JSON</button>
        <button type="button" class="btn btn-outline" onclick="window.print()">طباعة</button>
      </div>
    </div>
  `;
}

async function refreshAll() {
  const [dash, min, dirs, cmps, schs, tchs, stds, att, anns, dons, msgs] = await Promise.all([
    api('/api/dashboard').catch(() => ({})),
    api('/api/ministry').catch(() => null),
    api('/api/directorates').catch(() => []),
    api('/api/complexes').catch(() => []),
    api('/api/schools').catch(() => []),
    api('/api/teachers').catch(() => []),
    api('/api/students').catch(() => []),
    api('/api/attendance').catch(() => []),
    api('/api/announcements').catch(() => []),
    api('/api/donations').catch(() => []),
    api('/api/messages').catch(() => [])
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
  state.announcements = anns;
  state.donations = dons;
  state.messages = msgs;

  dirs.forEach((d) => state.expanded.add(`dir-${d.id}`));
  cmps.forEach((c) => state.expanded.add(`cmp-${c.id}`));
  schs.forEach((s) => state.expanded.add(`sch-${s.id}`));

  renderTree();
  renderStudents();
  renderMessages();
  renderMapAndAttendance();
  renderServices();
  renderSettings();
  renderRoleForm();
}

function enterApp(user) {
  state.user = user;
  document.getElementById('loginSection').classList.add('hidden');
  document.getElementById('appSection').classList.remove('hidden');
  const badge = document.getElementById('currentUserBadge');
  badge.textContent = `${ROLE_LABELS[user.role] || user.role} • ${user.access_code}`;
  document.getElementById('sessionBar').classList.remove('hidden');

  if (user.role === 'parent' || user.role === 'teacher') switchTab('students');
  else switchTab('tree');

  refreshAll();
}

function logout() {
  sessionToken = '';
  state.user = null;
  document.getElementById('appSection').classList.add('hidden');
  document.getElementById('sessionBar').classList.add('hidden');
  document.getElementById('tickerBar').classList.add('hidden');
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
