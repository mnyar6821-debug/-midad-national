const STORAGE_KEY = "medad_wataniya_state_v2";
const GOVS = ["حمص", "دمشق", "ريف دمشق", "حلب", "حماة", "اللاذقية", "طرطوس", "إدلب", "درعا", "السويداء", "القنيطرة", "دير الزور", "الرقة", "الحسكة"];
const DEPTS = [
  { id: "ministry", name: "وزارة التربية", prefix: "A" },
  { id: "directorate", name: "مديرية التربية", prefix: "B" },
  { id: "complex", name: "المجمع التربوي", prefix: "C" },
  { id: "school", name: "المدرسة", prefix: "S" },
  { id: "teacher", name: "المعلم", prefix: "T" },
  { id: "friends", name: "أصدقاء المدرسة", prefix: "F" },
  { id: "guardian", name: "ولي الأمر", prefix: "G" }
];

const defaultState = {
  activeDept: "school",
  selectedGov: "حمص",
  activeCode: "CVH-123",
  seqCounter: 123,
  muezzinEnabled: true,
  muezzinVoice: "مؤذن دمشق",
  teacherColor: "#ffffff",
  stats: { directorates: 1, complexes: 1, schools: 1, teachers: 1, students: 0 },
  byDept: {
    ministry: [{ id: "m1", name: "وزارة التربية", code: "A-CVH-123", note: "المستوى المركزي" }],
    directorate: [{ id: "d1", name: "مديرية تربية حمص", gov: "حمص", code: "BH-CVH-124", note: "صفحة المحافظة" }],
    complex: [{ id: "c1", name: "مجمع المخرم التربوي", code: "CM-CVH-125", note: "المجمع التربوي" }],
    school: [{ id: "s1", name: "مدرسة البطمة الأساسية", code: "SCH-QTV595", note: "المدرسة" }],
    teacher: [{ id: "t1", name: "رائد الصفوف", code: "T-CVH-126", note: "صفحة المعلم" }],
    friends: [{ id: "f1", name: "أصدقاء المدرسة", code: "F-CVH-127", note: "الملاحظات والإشعارات" }],
    guardian: [{ id: "g1", name: "ولي الأمر", code: "G-CVH-128", note: "حد الرسائل 60 حرفاً يومياً" }]
  },
  purchases: [{ id: "p1", title: "مستلزمات صفية", qty: "10", note: "مسجلة" }],
  alerts: [{ id: "a1", student: "طالب الصف السادس", level: "صفراء", approved: true, note: "متابعة السلوك" }],
  honors: [{ id: "h1", person: "أستاذ رائد الصفوف", role: "معلم متفوق", note: "تنظيم المتابعة الصفية" }],
  mediaItems: [],
  attendance: [],
  guardianMsgs: [],
  curricula: [
    { id: "cur1", grade: "الصف الأول الأساسي", title: "المنهاج السوري المقرر" },
    { id: "cur2", grade: "الصف السادس الأساسي", title: "المنهاج السوري المقرر" }
  ],
  shamCashCode: "SHAM-CVH-123"
};

let state = loadLocal();

function loadLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(defaultState);
    return { ...structuredClone(defaultState), ...JSON.parse(raw) };
  } catch {
    return structuredClone(defaultState);
  }
}

function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function setServerBadge(connected) {
  const el = document.getElementById("serverStatus");
  if (!el) return;
  el.textContent = connected ? "متصل بالخادم" : "وضع محلي";
}

async function fetchInitialServerState() {
  try {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (!res.ok) throw new Error("bad status");
    const data = await res.json();
    if (data && data.state) {
      state = { ...structuredClone(defaultState), ...data.state };
      saveLocal();
    }
    setServerBadge(true);
    render();
  } catch {
    setServerBadge(false);
  }
}

async function syncToServer() {
  saveLocal();
  try {
    const res = await fetch("/api/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state })
    });
    if (!res.ok) throw new Error("sync failed");
    setServerBadge(true);
    showToast("تم الحفظ والمزامنة مع الخادم");
  } catch {
    setServerBadge(false);
    showToast("تم الحفظ محلياً");
  }
}

function nextSeqCode(prefix, gov = "") {
  state.seqCounter += 1;
  const g = gov ? gov.slice(0, 2) : "";
  return `${prefix}${g}-CVH-${state.seqCounter}`;
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 1800);
}

function copyText(txt) {
  if (!txt) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => showToast("تم النسخ")).catch(() => fallbackCopy(txt));
  } else {
    fallbackCopy(txt);
  }
}

function fallbackCopy(txt) {
  const ta = document.createElement("textarea");
  ta.value = txt;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
  showToast("تم النسخ");
}

function notifyFriends(msg) {
  state.byDept.friends.unshift({
    id: "fn_" + Date.now(),
    name: "إشعار أصدقاء المدرسة",
    code: nextSeqCode("F"),
    note: msg
  });
}

function readMediaFile(inputEl, cb) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return showToast("اختر ملفاً من الاستديو أو الكاميرا");
  const reader = new FileReader();
  reader.onload = () => cb(reader.result, file.type);
  reader.readAsDataURL(file);
}

function renderSeqMenu() {
  const menu = document.getElementById("seqMenu");
  menu.innerHTML = "";
  DEPTS.forEach((d) => {
    const btn = document.createElement("button");
    btn.className = "seq-btn" + (state.activeDept === d.id ? " active" : "");
    btn.textContent = d.name;
    btn.onclick = () => {
      state.activeDept = d.id;
      const first = (state.byDept[d.id] && state.byDept[d.id][0]) || null;
      if (first && first.code) state.activeCode = first.code;
      saveLocal();
      render();
    };
    menu.appendChild(btn);
  });
}

function render() {
  renderSeqMenu();
  const dept = DEPTS.find((d) => d.id === state.activeDept) || DEPTS[3];
  document.getElementById("currentDeptTitle").textContent = dept.name;
  document.getElementById("currentDeptSubtitle").textContent = `السلم: ${dept.name} (${dept.prefix})`;
  document.getElementById("activeCodeBadge").textContent = state.activeCode;
  document.getElementById("muezzinToggle").checked = !!state.muezzinEnabled;
  document.getElementById("homeOnlyFooter").style.display = state.activeDept === "school" ? "block" : "none";

  const root = document.getElementById("dynamicSections");
  root.innerHTML = "";

  if (state.activeDept === "school") root.appendChild(buildStatsCard());
  if (state.activeDept === "directorate") root.appendChild(buildGovCard());
  root.appendChild(buildDeptCard(dept));

  if (state.activeDept === "teacher") {
    root.appendChild(buildTeacherCard());
    root.appendChild(buildMediaCard());
  }
  if (state.activeDept === "school" || state.activeDept === "teacher") {
    root.appendChild(buildAlertsCard());
    root.appendChild(buildAttendanceCard());
  }
  if (state.activeDept === "school" || state.activeDept === "friends") {
    root.appendChild(buildFriendsCard());
    root.appendChild(buildPurchasesCard());
  }
  if (state.activeDept === "school") {
    root.appendChild(buildHonorsCard());
    root.appendChild(buildShamCashCard());
  }
  if (state.activeDept === "guardian" || state.activeDept === "teacher") {
    root.appendChild(buildGuardianCard());
  }
  root.appendChild(buildCurriculumCard());
}

function buildStatsCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h3>ملخص السجلات</h3>
    <div class="grid-2">
      <div class="stat-box"><div class="stat-num">${state.stats.directorates}</div><div class="stat-lbl">المديريات</div></div>
      <div class="stat-box"><div class="stat-num">${state.stats.complexes}</div><div class="stat-lbl">المجمعات</div></div>
      <div class="stat-box"><div class="stat-num">${state.stats.schools}</div><div class="stat-lbl">المدارس</div></div>
      <div class="stat-box"><div class="stat-num">${state.stats.teachers}</div><div class="stat-lbl">المعلمون</div></div>
      <div class="stat-box"><div class="stat-num">${state.stats.students}</div><div class="stat-lbl">الطلاب</div></div>
    </div>
  `;
  return card;
}

function buildGovCard() {
  const card = document.createElement("div");
  card.className = "card";
  const opts = GOVS.map((g) => `<option value="${g}" ${state.selectedGov === g ? "selected" : ""}>${g}</option>`).join("");
  const govCode = `B${state.selectedGov.slice(0, 2)}-CVH-${state.seqCounter}`;
  card.innerHTML = `
    <h3>المحافظة وصفحة المديرية</h3>
    <select id="govSelect">${opts}</select>
    <div class="item-row">
      <div class="item-head">
        <div>
          <div class="item-title">مديرية تربية ${escapeHtml(state.selectedGov)}</div>
          <div class="item-meta">الرمز: ${escapeHtml(govCode)}</div>
        </div>
        <button class="btn btn-copy" onclick="copyText('${escapeJs(govCode)}')">نسخ</button>
      </div>
    </div>
  `;
  card.querySelector("#govSelect").onchange = (e) => {
    state.selectedGov = e.target.value;
    saveLocal();
    render();
  };
  return card;
}

function buildDeptCard(dept) {
  const card = document.createElement("div");
  card.className = "card";
  const list = state.byDept[dept.id] || [];
  const rows = list.map((item, idx) => `
    <div class="item-row">
      <div class="item-title">${escapeHtml(item.name)}</div>
      <div class="item-meta">الرمز: ${escapeHtml(item.code)} — ${escapeHtml(item.note || "")}</div>
      <div class="actions">
        <button class="btn btn-copy" onclick="copyText('${escapeJs(item.name + " | " + item.code)}')">نسخ</button>
        <button class="btn btn-del" onclick="deleteDeptItem('${dept.id}', ${idx})">حذف</button>
      </div>
    </div>
  `).join("");

  card.innerHTML = `
    <h3>سجل ${dept.name}</h3>
    <label>الاسم</label>
    <input type="text" id="deptNameInput" placeholder="أدخل الاسم..." />
    <label>ملاحظة</label>
    <input type="text" id="deptNoteInput" placeholder="ملاحظة..." />
    <button class="btn btn-primary" id="addDeptBtn">إضافة</button>
    ${rows}
  `;

  card.querySelector("#addDeptBtn").onclick = () => {
    const name = card.querySelector("#deptNameInput").value.trim();
    const note = card.querySelector("#deptNoteInput").value.trim();
    if (!name) return showToast("أدخل الاسم أولاً");
    const code = nextSeqCode(dept.prefix, dept.id === "directorate" ? state.selectedGov : "");
    state.byDept[dept.id].unshift({ id: "d_" + Date.now(), name, code, note });
    state.activeCode = code;
    if (dept.id === "teacher") state.stats.teachers += 1;
    if (dept.id === "school") state.stats.schools += 1;
    if (dept.id === "complex") state.stats.complexes += 1;
    if (dept.id === "directorate") state.stats.directorates += 1;
    syncToServer();
    render();
  };
  return card;
}

function deleteDeptItem(deptId, idx) {
  state.byDept[deptId].splice(idx, 1);
  syncToServer();
  render();
}

function buildTeacherCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.style.background = state.teacherColor || "#ffffff";
  card.innerHTML = `
    <h3>ضبط صفحة المعلم والمؤذن</h3>
    <label>لون الصفحة</label>
    <input type="color" id="teacherColorInput" value="${state.teacherColor || "#ffffff"}" style="height:38px;padding:2px;" />
    <label>المؤذن</label>
    <select id="muezzinVoiceInput">
      <option value="مؤذن دمشق" ${state.muezzinVoice === "مؤذن دمشق" ? "selected" : ""}>مؤذن دمشق</option>
      <option value="مؤذن حمص" ${state.muezzinVoice === "مؤذن حمص" ? "selected" : ""}>مؤذن حمص</option>
      <option value="مؤذن حلب" ${state.muezzinVoice === "مؤذن حلب" ? "selected" : ""}>مؤذن حلب</option>
    </select>
    <button class="btn btn-primary" id="saveTeacherBtn">حفظ</button>
  `;
  card.querySelector("#saveTeacherBtn").onclick = () => {
    state.teacherColor = card.querySelector("#teacherColorInput").value;
    state.muezzinVoice = card.querySelector("#muezzinVoiceInput").value;
    syncToServer();
    render();
  };
  return card;
}

function buildMediaCard() {
  const card = document.createElement("div");
  card.className = "card";
  const rows = state.mediaItems.map((m, idx) => `
    <div class="item-row">
      <div class="item-title">${escapeHtml(m.person)} — ${escapeHtml(m.title)}</div>
      <div class="item-meta">${escapeHtml(m.kind)}</div>
      ${m.isVideo ? `<video class="media-thumb" controls src="${m.src}"></video>` : `<img class="media-thumb" src="${m.src}" alt="${escapeHtml(m.title)}" />`}
      <div class="actions">
        <button class="btn btn-copy" onclick="copyText('${escapeJs(m.person + " - " + m.title)}')">نسخ</button>
        <button class="btn btn-del" onclick="deleteMedia(${idx})">حذف</button>
      </div>
    </div>
  `).join("");

  card.innerHTML = `
    <h3>صور وفيديوهات الدروس والمتفوقين (استديو أو كاميرا فقط)</h3>
    <label>الاسم</label>
    <input type="text" id="mediaPerson" placeholder="اسم الطالب المتفوق أو الدرس..." />
    <label>العنوان</label>
    <input type="text" id="mediaTitle" placeholder="عنوان..." />
    <label>النوع</label>
    <select id="mediaKind">
      <option value="درس مصوّر / صورة درس">درس مصوّر / صورة درس</option>
      <option value="صورة طالب متفوق">صورة طالب متفوق</option>
    </select>
    <label>من الاستديو أو الكاميرا المباشرة</label>
    <input type="file" id="mediaInput" accept="image/*,video/*" capture="environment" />
    <button class="btn btn-primary" id="addMediaBtn">حفظ</button>
    ${rows}
  `;

  card.querySelector("#addMediaBtn").onclick = () => {
    const person = card.querySelector("#mediaPerson").value.trim();
    const title = card.querySelector("#mediaTitle").value.trim() || "بدون عنوان";
    const kind = card.querySelector("#mediaKind").value;
    if (!person) return showToast("أدخل الاسم أولاً");
    readMediaFile(card.querySelector("#mediaInput"), (src, mime) => {
      state.mediaItems.unshift({ id: "md_" + Date.now(), person, title, kind, src, isVideo: !!(mime && mime.startsWith("video/")) });
      syncToServer();
      render();
    });
  };
  return card;
}

function deleteMedia(idx) {
  state.mediaItems.splice(idx, 1);
  syncToServer();
  render();
}

function buildAlertsCard() {
  const card = document.createElement("div");
  card.className = "card";
  const rows = state.alerts.map((a, idx) => {
    const cls = a.level === "حمراء" ? "p-red" : (a.level === "برتقالية" ? "p-orange" : "p-yellow");
    const st = a.level === "حمراء" ? (a.approved ? "مؤكدة من المدير" : "بانتظار تأكيد المدير") : "فعّالة";
    return `
      <div class="item-row">
        <div class="item-title">${escapeHtml(a.student)} <span class="pill ${cls}">بطاقة ${escapeHtml(a.level)}</span></div>
        <div class="item-meta">${escapeHtml(a.note)} — ${st}</div>
        <div class="actions">
          ${(a.level === "حمراء" && !a.approved) ? `<button class="btn btn-warn" onclick="confirmRed(${idx})">تأكيد المدير</button>` : ""}
          <button class="btn btn-copy" onclick="copyText('${escapeJs(a.student + " - " + a.level + " - " + a.note)}')">نسخ</button>
          <button class="btn btn-del" onclick="deleteAlert(${idx})">حذف</button>
        </div>
      </div>
    `;
  }).join("");

  card.innerHTML = `
    <h3>بطاقات الإنذار</h3>
    <label>اسم الطالب</label>
    <input type="text" id="alertStudent" placeholder="اسم الطالب..." />
    <label>النوع</label>
    <select id="alertLevel">
      <option value="صفراء">صفراء</option>
      <option value="برتقالية">برتقالية</option>
      <option value="حمراء">حمراء (بانتظار تأكيد المدير)</option>
    </select>
    <label>السبب</label>
    <input type="text" id="alertNote" placeholder="السبب..." />
    <button class="btn btn-primary" id="addAlertBtn">إصدار</button>
    ${rows}
  `;

  card.querySelector("#addAlertBtn").onclick = () => {
    const student = card.querySelector("#alertStudent").value.trim();
    const level = card.querySelector("#alertLevel").value;
    const note = card.querySelector("#alertNote").value.trim() || "ملاحظة";
    if (!student) return showToast("أدخل اسم الطالب");
    state.alerts.unshift({ id: "al_" + Date.now(), student, level, note, approved: level !== "حمراء" });
    notifyFriends(`إنذار (${level}) — ${student}: ${note}`);
    syncToServer();
    render();
  };
  return card;
}

function confirmRed(idx) {
  state.alerts[idx].approved = true;
  syncToServer();
  render();
}

function deleteAlert(idx) {
  state.alerts.splice(idx, 1);
  syncToServer();
  render();
}

function buildFriendsCard() {
  const card = document.createElement("div");
  card.className = "card";
  const notes = [
    ...state.alerts.map((a) => `إنذار (${a.level}) — ${a.student}: ${a.note}`),
    ...state.purchases.map((p) => `مشتريات — ${p.title} (${p.qty}): ${p.note}`)
  ];
  card.innerHTML = `
    <h3>أصدقاء المدرسة — الملاحظات والإشعارات</h3>
    ${notes.length ? notes.map((n) => `
      <div class="item-row">
        <div class="item-title">${escapeHtml(n)}</div>
        <div class="actions"><button class="btn btn-copy" onclick="copyText('${escapeJs(n)}')">نسخ</button></div>
      </div>
    `).join("") : `<div class="item-meta">لا توجد إشعارات حالياً</div>`}
  `;
  return card;
}

function buildPurchasesCard() {
  const card = document.createElement("div");
  card.className = "card";
  const rows = state.purchases.map((p, idx) => `
    <div class="item-row">
      <div class="item-title">${escapeHtml(p.title)} (${escapeHtml(p.qty)})</div>
      <div class="item-meta">${escapeHtml(p.note)}</div>
      <div class="actions">
        <button class="btn btn-copy" onclick="copyText('${escapeJs(p.title + " - " + p.qty)}')">نسخ</button>
        <button class="btn btn-del" onclick="deletePurchase(${idx})">حذف</button>
      </div>
    </div>
  `).join("");

  card.innerHTML = `
    <h3>قسم المشتريات</h3>
    <label>البند</label>
    <input type="text" id="purTitle" placeholder="اسم المادة..." />
    <label>الكمية</label>
    <input type="text" id="purQty" placeholder="الكمية..." />
    <label>ملاحظة</label>
    <input type="text" id="purNote" placeholder="ملاحظة..." />
    <button class="btn btn-primary" id="addPurBtn">إضافة</button>
    ${rows}
  `;

  card.querySelector("#addPurBtn").onclick = () => {
    const title = card.querySelector("#purTitle").value.trim();
    const qty = card.querySelector("#purQty").value.trim() || "1";
    const note = card.querySelector("#purNote").value.trim() || "مسجل";
    if (!title) return showToast("أدخل البند أولاً");
    state.purchases.unshift({ id: "pu_" + Date.now(), title, qty, note });
    notifyFriends(`مشتريات: ${title} (${qty})`);
    syncToServer();
    render();
  };
  return card;
}

function deletePurchase(idx) {
  state.purchases.splice(idx, 1);
  syncToServer();
  render();
}

function buildHonorsCard() {
  const card = document.createElement("div");
  card.className = "card";
  const rows = state.honors.map((h, idx) => `
    <div class="item-row">
      <div class="item-title">${escapeHtml(h.person)} <span class="pill p-ok">${escapeHtml(h.role)}</span></div>
      <div class="item-meta">${escapeHtml(h.note)}</div>
      <div class="actions">
        <button class="btn btn-copy" onclick="copyText('${escapeJs(h.person + " - " + h.note)}')">نسخ</button>
        <button class="btn btn-del" onclick="deleteHonor(${idx})">حذف</button>
      </div>
    </div>
  `).join("");

  card.innerHTML = `
    <h3>التكريم والتميز وإعلان معلم متفوق</h3>
    <label>الاسم</label>
    <input type="text" id="honorPerson" placeholder="الاسم..." />
    <label>الفئة</label>
    <select id="honorRole">
      <option value="معلم متفوق">معلم متفوق</option>
      <option value="بطاقة تكريم وتميّز">بطاقة تكريم وتميّز</option>
    </select>
    <label>ماذا قدّم</label>
    <input type="text" id="honorNote" placeholder="ما قدّمه..." />
    <button class="btn btn-primary" id="addHonorBtn">نشر</button>
    ${rows}
  `;

  card.querySelector("#addHonorBtn").onclick = () => {
    const person = card.querySelector("#honorPerson").value.trim();
    const role = card.querySelector("#honorRole").value;
    const note = card.querySelector("#honorNote").value.trim() || "تميّز";
    if (!person) return showToast("أدخل الاسم أولاً");
    state.honors.unshift({ id: "ho_" + Date.now(), person, role, note });
    syncToServer();
    render();
  };
  return card;
}

function deleteHonor(idx) {
  state.honors.splice(idx, 1);
  syncToServer();
  render();
}

function buildAttendanceCard() {
  const card = document.createElement("div");
  card.className = "card";
  const rows = state.attendance.map((r, idx) => `
    <div class="item-row">
      <div class="item-title">${escapeHtml(r.name)} — ${escapeHtml(r.type)}</div>
      <div class="item-meta">الوقت: ${escapeHtml(r.time)} | الموقع: ${escapeHtml(r.geo)}</div>
      <div class="actions">
        <button class="btn btn-copy" onclick="copyText('${escapeJs(r.name + " - " + r.type + " - " + r.time)}')">نسخ</button>
        <button class="btn btn-del" onclick="deleteAtt(${idx})">حذف</button>
      </div>
    </div>
  `).join("");

  card.innerHTML = `
    <h3>الحضور والانصراف بالثواني ضمن النطاق المكاني</h3>
    <label>الاسم</label>
    <input type="text" id="attName" placeholder="الاسم..." />
    <div class="actions">
      <button class="btn btn-primary" id="attIn">حضور</button>
      <button class="btn btn-warn" id="attOut">انصراف</button>
      <button class="btn btn-del" id="attAbs">غائب (لم يسجل خروجاً)</button>
    </div>
    ${rows}
  `;

  const mark = (type) => {
    const name = card.querySelector("#attName").value.trim() || "عضو الهيئة";
    const time = new Date().toTimeString().split(" ")[0];
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          state.attendance.unshift({ id: "at_" + Date.now(), name, type, time, geo: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}` });
          syncToServer();
          render();
        },
        () => {
          state.attendance.unshift({ id: "at_" + Date.now(), name, type, time, geo: "نطاق المدرسة" });
          syncToServer();
          render();
        }
      );
    } else {
      state.attendance.unshift({ id: "at_" + Date.now(), name, type, time, geo: "نطاق المدرسة" });
      syncToServer();
      render();
    }
  };

  card.querySelector("#attIn").onclick = () => mark("حضور");
  card.querySelector("#attOut").onclick = () => mark("انصراف");
  card.querySelector("#attAbs").onclick = () => mark("غائب (لم يُعتمد إذن خروج)");
  return card;
}

function deleteAtt(idx) {
  state.attendance.splice(idx, 1);
  syncToServer();
  render();
}

function buildGuardianCard() {
  const card = document.createElement("div");
  card.className = "card";
  const rows = state.guardianMsgs.map((m, idx) => `
    <div class="item-row">
      <div class="item-title">${escapeHtml(m.text)}</div>
      <div class="item-meta">${escapeHtml(m.date)} (${m.text.length}/60)</div>
      <div class="actions">
        <button class="btn btn-copy" onclick="copyText('${escapeJs(m.text)}')">نسخ</button>
        <button class="btn btn-del" onclick="deleteGMsg(${idx})">حذف</button>
      </div>
    </div>
  `).join("");

  card.innerHTML = `
    <h3>رسالة ولي الأمر للمعلم (حد أقصى 60 حرفاً يومياً)</h3>
    <input type="text" id="gMsgInput" maxlength="60" placeholder="رسالة بحد أقصى 60 حرفاً..." />
    <button class="btn btn-primary" id="sendGMsg">إرسال</button>
    ${rows}
  `;

  card.querySelector("#sendGMsg").onclick = () => {
    const text = card.querySelector("#gMsgInput").value.trim();
    const today = new Date().toISOString().slice(0, 10);
    if (!text) return showToast("اكتب رسالة أولاً");
    if (text.length > 60) return showToast("الحد الأقصى 60 حرفاً");
    if (state.guardianMsgs.some((m) => m.date === today)) return showToast("تم إرسال رسالة اليوم");
    state.guardianMsgs.unshift({ id: "gm_" + Date.now(), text, date: today });
    syncToServer();
    render();
  };
  return card;
}

function deleteGMsg(idx) {
  state.guardianMsgs.splice(idx, 1);
  syncToServer();
  render();
}

function buildCurriculumCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `<h3>كتب المنهاج السوري الكاملة</h3>` + state.curricula.map((c) => `
    <div class="item-row">
      <div class="item-title">${escapeHtml(c.grade)}</div>
      <div class="item-meta">${escapeHtml(c.title)}</div>
      <div class="actions"><button class="btn btn-copy" onclick="copyText('${escapeJs(c.grade + " - " + c.title)}')">نسخ</button></div>
    </div>
  `).join("");
  return card;
}

function buildShamCashCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h3>تبرعات شام كاش (QR / SVG)</h3>
    <div class="item-meta">${escapeHtml(state.shamCashCode)}</div>
    <div style="margin:8px 0;">
      <svg width="92" height="92" viewBox="0 0 92 92" xmlns="http://www.w3.org/2000/svg" style="border:1px solid #dce3ea;border-radius:8px;padding:6px;background:#fff;">
        <rect x="6" y="6" width="22" height="22" fill="#1c242b"/>
        <rect x="10" y="10" width="14" height="14" fill="#fff"/>
        <rect x="64" y="6" width="22" height="22" fill="#1c242b"/>
        <rect x="68" y="10" width="14" height="14" fill="#fff"/>
        <rect x="6" y="64" width="22" height="22" fill="#1c242b"/>
        <rect x="10" y="68" width="14" height="14" fill="#fff"/>
        <rect x="36" y="36" width="20" height="20" fill="#0f5132"/>
      </svg>
    </div>
    <button class="btn btn-copy" onclick="copyText('${escapeJs(state.shamCashCode)}')">نسخ الرمز</button>
  `;
  return card;
}

function escapeHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function escapeJs(s) {
  return String(s || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

document.getElementById("muezzinToggle").onchange = (e) => {
  state.muezzinEnabled = e.target.checked;
  syncToServer();
};

render();
fetchInitialServerState();
