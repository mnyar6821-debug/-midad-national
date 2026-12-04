const STORAGE_KEY = "ministry_edu_full_v2";
const GOVS = [
  "دمشق", "ريف دمشق", "حمص", "حماة", "حلب", "اللاذقية",
  "طرطوس", "إدلب", "درعا", "السويداء", "القنيطرة",
  "دير الزور", "الرقة", "الحسكة"
];

const SECTIONS = [
  { id: "ministry", label: "وزارة التربية", code: "OTSM-123", secret: "SEC-7011" },
  { id: "directorates", label: "المديريات", code: "DIR-124", secret: "SEC-7012" },
  { id: "complexes", label: "المجمعات", code: "CMP-125", secret: "SEC-7013" },
  { id: "schools", label: "المدارس", code: "SCH-126", secret: "SEC-7014" },
  { id: "school_staff", label: "المدرسة والهيئة", code: "STF-127", secret: "SEC-7015" },
  { id: "classes_sections", label: "الصفوف والشعب", code: "CLS-128", secret: "SEC-7016" },
  { id: "guardian", label: "ولي الأمر", code: "GRD-129", secret: "SEC-7017" }
];

const initialData = {
  activeSection: "ministry",
  counter: 130,
  muezzinEnabled: true,
  muezzinVoice: "مؤذن دمشق",
  teacherColor: "#ffffff",
  ministryDepartments: [
    { id: "md1", name: "إدارة المناهج والتوجيه", code: "DEP-123", secret: "DEP-8101" }
  ],
  directorates: [
    { id: "dir1", gov: "حمص", name: "مديرية تربية حمص", code: "DIR-124", secret: "DIR-8201" }
  ],
  complexes: [
    { id: "cmp1", dirId: "dir1", name: "مجمع المخرم التربوي", code: "CMP-125", secret: "CMP-8301" }
  ],
  schools: [
    {
      id: "sch1",
      cmpId: "cmp1",
      name: "مدرسة البطمة",
      principal: "مدير المدرسة",
      code: "SCH-126",
      secret: "SCH-8401"
    }
  ],
  teachers: [
    { id: "tch1", schId: "sch1", name: "معلم الصف", code: "TCH-127", secret: "TCH-8501" }
  ],
  friends: [
    { id: "fr1", schId: "sch1", name: "صديق المدرسة", code: "FRD-128", secret: "FRD-8601" }
  ],
  admins: [
    { id: "adm1", schId: "sch1", name: "إداري المدرسة", code: "ADM-129", secret: "ADM-8701" }
  ],
  classes: [
    { id: "cls1", schId: "sch1", grade: "الصف السادس", teacherName: "معلم الصف", code: "CLS-130", secret: "CLS-8801" }
  ],
  sections: [
    { id: "sec1", classId: "cls1", sectionName: "الشعبة الأولى", code: "SEC-131", secret: "SEC-8901" }
  ],
  announcements: [
    {
      id: "ann1",
      category: "إعلان رسمي",
      title: "تعميم وإعلان تربوي للعام الدراسي",
      details: "نشر الإعلانات والتعاميم والقرارات والروابط المعتمدة للكوادر والطلاب وأولياء الأمور.",
      link: "https://moed.gov.sy/",
      date: new Date().toISOString().slice(0, 10),
      code: "ANN-132",
      secret: "ANN-9101"
    }
  ],
  purchases: [
    { id: "p1", title: "مستلزمات صفية", qty: "10", note: "مسجلة", code: "PUR-133", secret: "PUR-9201" }
  ],
  alerts: [
    { id: "a1", student: "طالب", level: "صفراء", approved: true, note: "متابعة السلوك", code: "ALR-134", secret: "ALR-9301" }
  ],
  honors: [
    { id: "h1", person: "معلم الصف", role: "معلم متفوق", note: "تنظيم المتابعة الصفية", code: "HNR-135", secret: "HNR-9401" }
  ],
  mediaItems: [],
  attendance: [],
  guardianNotes: [
    { id: "gn1", student: "طالب", note: "متابعة مع مسؤول الصف", code: "GRD-136", secret: "GRD-9001" }
  ],
  curricula: [
    { id: "cur1", grade: "الصف الأول الأساسي", title: "المنهاج السوري المقرر" },
    { id: "cur2", grade: "الصف السادس الأساسي", title: "المنهاج السوري المقرر" }
  ],
  shamCashCode: "SHAM-OTSM-123"
};

let db = loadData();

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return structuredClone(initialData);
    return { ...structuredClone(initialData), ...JSON.parse(saved) };
  } catch {
    return structuredClone(initialData);
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {}
  fetch("/api/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: db })
  })
    .then((r) => setStatus(r.ok))
    .catch(() => setStatus(false));
}

function setStatus(ok) {
  const el = document.getElementById("srvStatus");
  if (el) el.textContent = ok ? "متصل بالخادم" : "حفظ محلي";
}

function nextCode(prefix) {
  db.counter += 1;
  return `${prefix}-${db.counter}`;
}

function nextSecret(prefix) {
  db.counter += 1;
  return `${prefix}-${7000 + db.counter}`;
}

function notify(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 1800);
}

function copyVal(text) {
  if (!text) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => notify("تم النسخ")).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
  notify("تم النسخ");
}

function notifyFriends(msg) {
  db.friends.unshift({
    id: "fn_" + Date.now(),
    schId: (db.schools[0] && db.schools[0].id) || "sch1",
    name: `إشعار: ${msg}`,
    code: nextCode("FRD"),
    secret: nextSecret("FRD")
  });
}

function readMediaFile(inputEl, cb) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return notify("اختر ملفاً من الاستديو أو الكاميرا");
  const reader = new FileReader();
  reader.onload = () => cb(reader.result, file.type);
  reader.readAsDataURL(file);
}

function currentSectionObj() {
  return SECTIONS.find((s) => s.id === db.activeSection) || SECTIONS[0];
}

function copyCurrentCode() {
  copyVal(document.getElementById("railCode").textContent);
}

function copyCurrentSecret() {
  copyVal(document.getElementById("railSecret").textContent);
}

function renderRightRail() {
  const stack = document.getElementById("deptStack");
  stack.innerHTML = "";
  SECTIONS.forEach((sec) => {
    const btn = document.createElement("button");
    btn.className = "dept-item-btn" + (db.activeSection === sec.id ? " active" : "");
    btn.textContent = sec.label;
    btn.onclick = () => {
      db.activeSection = sec.id;
      saveData();
      render();
    };
    stack.appendChild(btn);
  });

  const active = currentSectionObj();
  document.getElementById("topCode").textContent = active.code;
  document.getElementById("railCode").textContent = active.code;
  document.getElementById("railSecret").textContent = active.secret;
  const mz = document.getElementById("muezzinToggle");
  if (mz) mz.checked = !!db.muezzinEnabled;
  const hf = document.getElementById("homeFooter");
  if (hf) hf.style.display = db.activeSection === "ministry" ? "block" : "none";
}

function render() {
  renderRightRail();
  const ws = document.getElementById("workspace");
  ws.innerHTML = "";

  if (db.activeSection === "ministry") {
    ws.appendChild(renderMinistryCard());
    ws.appendChild(renderAnnouncementsCard());
    ws.appendChild(renderDirectoratesCard());
  } else if (db.activeSection === "directorates") {
    ws.appendChild(renderDirectoratesCard());
    ws.appendChild(renderComplexesCard());
    ws.appendChild(renderAnnouncementsCard());
  } else if (db.activeSection === "complexes") {
    ws.appendChild(renderComplexesCard());
    ws.appendChild(renderSchoolsCard());
  } else if (db.activeSection === "schools") {
    ws.appendChild(renderSchoolsCard());
    ws.appendChild(renderAnnouncementsCard());
    ws.appendChild(renderHonorsCard());
    ws.appendChild(renderPurchasesCard());
    ws.appendChild(renderShamCashCard());
  } else if (db.activeSection === "school_staff") {
    ws.appendChild(renderSchoolStaffCard());
    ws.appendChild(renderTeacherPrefsCard());
    ws.appendChild(renderMediaCard());
    ws.appendChild(renderAlertsCard());
    ws.appendChild(renderAttendanceCard());
  } else if (db.activeSection === "classes_sections") {
    ws.appendChild(renderClassesAndSectionsCard());
    ws.appendChild(renderAlertsCard());
    ws.appendChild(renderAttendanceCard());
  } else if (db.activeSection === "guardian") {
    ws.appendChild(renderGuardianCard());
  }

  ws.appendChild(renderCurriculumCard());
}

function renderMinistryCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>وزارة التربية — إضافة أقسام الوزارة</h2>
    <div class="row-sub">الرمز الأساسي: OTSM-123</div>
    <label>اسم القسم في الوزارة</label>
    <input type="text" id="minDeptName" placeholder="مثال: قسم التعليم الأساسي" />
    <button class="btn btn-add" id="addMinDept">إضافة قسم للوزارة</button>
    <div id="minDeptList"></div>
  `;
  const listEl = card.querySelector("#minDeptList");
  db.ministryDepartments.forEach((d, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(d.name)}</div>
        <div class="row-sub">الرمز: ${esc(d.code)} | الرمز السري: ${esc(d.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(d.name + " | " + d.code + " | سري: " + d.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('ministryDepartments', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addMinDept").onclick = () => {
    const name = card.querySelector("#minDeptName").value.trim();
    if (!name) return notify("أدخل اسم القسم");
    db.ministryDepartments.unshift({
      id: "md_" + Date.now(),
      name,
      code: nextCode("DEP"),
      secret: nextSecret("DEP")
    });
    saveData();
    render();
    notify("تمت إضافة القسم");
  };
  return card;
}

function renderAnnouncementsCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>الإعلانات والتعاميم</h2>
    <label>تصنيف الإعلان</label>
    <select id="annCat">
      <option value="إعلان رسمي">إعلان رسمي</option>
      <option value="قرار وتعميم">قرار وتعميم</option>
      <option value="مفاضلة وقبول">مفاضلة وقبول</option>
      <option value="توظيف ومسابقة">توظيف ومسابقة</option>
      <option value="فعالية ونشاط">فعالية ونشاط</option>
    </select>
    <label>عنوان الإعلان</label>
    <input type="text" id="annTitle" placeholder="عنوان الإعلان أو التعميم" />
    <label>نص الإعلان والتفاصيل</label>
    <input type="text" id="annDetails" placeholder="اكتب التفاصيل أو الشروط والمواعيد..." />
    <label>رابط مرفق (اختياري)</label>
    <input type="text" id="annLink" placeholder="https://moed.gov.sy/..." />
    <button class="btn btn-add" id="addAnnBtn">نشر الإعلان</button>
    <div id="annList"></div>
  `;

  const listEl = card.querySelector("#annList");
  db.announcements.forEach((a, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <span class="ann-badge">${esc(a.category)}</span>
        <div class="row-title">${esc(a.title)}</div>
        <div class="ann-body">${esc(a.details)}</div>
        ${a.link ? `<div class="row-sub">الرابط: ${esc(a.link)}</div>` : ""}
        <div class="row-sub">التاريخ: ${esc(a.date)} | الرمز: ${esc(a.code)} | الرمز السري: ${esc(a.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(a.title + " - " + a.details + (a.link ? " | " + a.link : ""))}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('announcements', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });

  card.querySelector("#addAnnBtn").onclick = () => {
    const category = card.querySelector("#annCat").value;
    const title = card.querySelector("#annTitle").value.trim();
    const details = card.querySelector("#annDetails").value.trim();
    const link = card.querySelector("#annLink").value.trim();
    if (!title) return notify("أدخل عنوان الإعلان");
    db.announcements.unshift({
      id: "ann_" + Date.now(),
      category,
      title,
      details: details || title,
      link,
      date: new Date().toISOString().slice(0, 10),
      code: nextCode("ANN"),
      secret: nextSecret("ANN")
    });
    saveData();
    render();
    notify("تم نشر الإعلان");
  };

  return card;
}

function renderDirectoratesCard() {
  const card = document.createElement("div");
  card.className = "card";
  const govOpts = GOVS.map((g) => `<option value="${g}">${g}</option>`).join("");
  card.innerHTML = `
    <h2>المديريات حسب المحافظات</h2>
    <label>المحافظة</label>
    <select id="dirGov">${govOpts}</select>
    <label>اسم المديرية</label>
    <input type="text" id="dirName" placeholder="مثال: مديرية تربية حمص" />
    <button class="btn btn-add" id="addDir">إضافة مديرية</button>
    <div id="dirList"></div>
  `;
  const listEl = card.querySelector("#dirList");
  db.directorates.forEach((d, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(d.name)} — محافظة ${esc(d.gov)}</div>
        <div class="row-sub">الرمز: ${esc(d.code)} | الرمز السري: ${esc(d.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(d.name + " (" + d.gov + ") | " + d.code + " | سري: " + d.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('directorates', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addDir").onclick = () => {
    const gov = card.querySelector("#dirGov").value;
    const name = card.querySelector("#dirName").value.trim();
    if (!name) return notify("أدخل اسم المديرية");
    db.directorates.unshift({
      id: "dir_" + Date.now(),
      gov,
      name,
      code: nextCode("DIR"),
      secret: nextSecret("DIR")
    });
    saveData();
    render();
    notify("تمت إضافة المديرية");
  };
  return card;
}

function renderComplexesCard() {
  const card = document.createElement("div");
  card.className = "card";
  const dirOpts = db.directorates.map((d) => `<option value="${d.id}">${esc(d.name)} (${esc(d.gov)})</option>`).join("");
  card.innerHTML = `
    <h2>المجمعات (تابعة للمديريات)</h2>
    <label>المديرية</label>
    <select id="cmpDir">${dirOpts}</select>
    <label>اسم المجمع</label>
    <input type="text" id="cmpName" placeholder="اسم المجمع" />
    <button class="btn btn-add" id="addCmp">إضافة مجمع</button>
    <div id="cmpList"></div>
  `;
  const listEl = card.querySelector("#cmpList");
  db.complexes.forEach((c, idx) => {
    const parentDir = db.directorates.find((d) => d.id === c.dirId);
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(c.name)}</div>
        <div class="row-sub">المديرية: ${esc(parentDir ? parentDir.name : "مديرية")} | الرمز: ${esc(c.code)} | الرمز السري: ${esc(c.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(c.name + " | " + c.code + " | سري: " + c.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('complexes', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addCmp").onclick = () => {
    const dirId = card.querySelector("#cmpDir").value;
    const name = card.querySelector("#cmpName").value.trim();
    if (!name) return notify("أدخل اسم المجمع");
    db.complexes.unshift({
      id: "cmp_" + Date.now(),
      dirId,
      name,
      code: nextCode("CMP"),
      secret: nextSecret("CMP")
    });
    saveData();
    render();
    notify("تمت إضافة المجمع");
  };
  return card;
}

function renderSchoolsCard() {
  const card = document.createElement("div");
  card.className = "card";
  const cmpOpts = db.complexes.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  card.innerHTML = `
    <h2>المدارس (تابعة للمجمعات — المدير مسؤول المدرسة)</h2>
    <label>المجمع</label>
    <select id="schCmp">${cmpOpts}</select>
    <label>اسم المدرسة</label>
    <input type="text" id="schName" placeholder="اسم المدرسة" />
    <label>اسم المدير (مسؤول المدرسة)</label>
    <input type="text" id="schPrincipal" placeholder="اسم المدير" />
    <button class="btn btn-add" id="addSch">إضافة مدرسة</button>
    <div id="schList"></div>
  `;
  const listEl = card.querySelector("#schList");
  db.schools.forEach((s, idx) => {
    const parentCmp = db.complexes.find((c) => c.id === s.cmpId);
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(s.name)} — المدير: ${esc(s.principal)}</div>
        <div class="row-sub">المجمع: ${esc(parentCmp ? parentCmp.name : "مجمع")} | الرمز: ${esc(s.code)} | الرمز السري: ${esc(s.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(s.name + " | المدير: " + s.principal + " | " + s.code + " | سري: " + s.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('schools', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addSch").onclick = () => {
    const cmpId = card.querySelector("#schCmp").value;
    const name = card.querySelector("#schName").value.trim();
    const principal = card.querySelector("#schPrincipal").value.trim() || "مدير المدرسة";
    if (!name) return notify("أدخل اسم المدرسة");
    db.schools.unshift({
      id: "sch_" + Date.now(),
      cmpId,
      name,
      principal,
      code: nextCode("SCH"),
      secret: nextSecret("SCH")
    });
    saveData();
    render();
    notify("تمت إضافة المدرسة");
  };
  return card;
}

function renderSchoolStaffCard() {
  const card = document.createElement("div");
  card.className = "card";
  const schOpts = db.schools.map((s) => `<option value="${s.id}">${esc(s.name)} (المدير: ${esc(s.principal)})</option>`).join("");
  card.innerHTML = `
    <h2>المدرسة تضيف: المعلم، أصدقاء المدرسة، الإداريين</h2>
    <label>المدرسة</label>
    <select id="stfSch">${schOpts}</select>
    <label>الصفة</label>
    <select id="stfRole">
      <option value="teachers">معلم</option>
      <option value="friends">صديق المدرسة</option>
      <option value="admins">إداري</option>
    </select>
    <label>الاسم</label>
    <input type="text" id="stfName" placeholder="الاسم" />
    <button class="btn btn-add" id="addStf">إضافة</button>
    <div id="stfList"></div>
  `;
  const listEl = card.querySelector("#stfList");
  const groups = [
    { key: "teachers", title: "المعلمون", pfx: "TCH" },
    { key: "friends", title: "أصدقاء المدرسة", pfx: "FRD" },
    { key: "admins", title: "الإداريون", pfx: "ADM" }
  ];
  groups.forEach((g) => {
    db[g.key].forEach((person, idx) => {
      const sch = db.schools.find((s) => s.id === person.schId);
      listEl.innerHTML += `
        <div class="row-box">
          <div class="row-title">${esc(g.title)}: ${esc(person.name)}</div>
          <div class="row-sub">المدرسة: ${esc(sch ? sch.name : "مدرسة")} | الرمز: ${esc(person.code)} | الرمز السري: ${esc(person.secret)}</div>
          <div class="row-actions">
            <button class="btn btn-copy" onclick="copyVal('${jsEsc(g.title + ": " + person.name + " | " + person.code + " | سري: " + person.secret)}')">نسخ</button>
            <button class="btn btn-del" onclick="delItem('${g.key}', ${idx})">حذف</button>
          </div>
        </div>
      `;
    });
  });
  card.querySelector("#addStf").onclick = () => {
    const schId = card.querySelector("#stfSch").value;
    const role = card.querySelector("#stfRole").value;
    const name = card.querySelector("#stfName").value.trim();
    if (!name) return notify("أدخل الاسم");
    const prefix = role === "teachers" ? "TCH" : role === "friends" ? "FRD" : "ADM";
    db[role].unshift({
      id: role + "_" + Date.now(),
      schId,
      name,
      code: nextCode(prefix),
      secret: nextSecret(prefix)
    });
    saveData();
    render();
    notify("تمت الإضافة");
  };
  return card;
}

function renderClassesAndSectionsCard() {
  const card = document.createElement("div");
  card.className = "card";
  const schOpts = db.schools.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  const clsOpts = db.classes.map((c) => `<option value="${c.id}">${esc(c.grade)} (مسؤول الصف: ${esc(c.teacherName)})</option>`).join("");

  card.innerHTML = `
    <h2>الصفوف والشعبة (المعلم مسؤول الصف)</h2>
    <label>المدرسة</label>
    <select id="clsSch">${schOpts}</select>
    <label>اسم الصف</label>
    <input type="text" id="clsGrade" placeholder="مثال: الصف الخامس" />
    <label>المعلم مسؤول الصف</label>
    <input type="text" id="clsTeacher" placeholder="اسم المعلم مسؤول الصف" />
    <button class="btn btn-add" id="addCls">إضافة صف</button>

    <hr style="margin:12px 0;border:0;border-top:1px solid var(--border);" />

    <label>الصف لإضافة شعبة إليه</label>
    <select id="secClass">${clsOpts}</select>
    <label>اسم الشعبة</label>
    <input type="text" id="secName" placeholder="مثال: الشعبة الثانية" />
    <button class="btn btn-add" id="addSec">إضافة شعبة</button>

    <div id="clsSecList"></div>
  `;

  const listEl = card.querySelector("#clsSecList");
  db.classes.forEach((c, cIdx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">صف: ${esc(c.grade)} — مسؤول الصف: ${esc(c.teacherName)}</div>
        <div class="row-sub">الرمز: ${esc(c.code)} | الرمز السري: ${esc(c.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(c.grade + " | مسؤول الصف: " + c.teacherName + " | " + c.code + " | سري: " + c.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('classes', ${cIdx})">حذف</button>
        </div>
      </div>
    `;
  });
  db.sections.forEach((sc, sIdx) => {
    const parentCls = db.classes.find((c) => c.id === sc.classId);
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">شعبة: ${esc(sc.sectionName)} (${esc(parentCls ? parentCls.grade : "صف")})</div>
        <div class="row-sub">مسؤول الصف: ${esc(parentCls ? parentCls.teacherName : "المعلم")} | الرمز: ${esc(sc.code)} | الرمز السري: ${esc(sc.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(sc.sectionName + " | " + sc.code + " | سري: " + sc.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('sections', ${sIdx})">حذف</button>
        </div>
      </div>
    `;
  });

  card.querySelector("#addCls").onclick = () => {
    const schId = card.querySelector("#clsSch").value;
    const grade = card.querySelector("#clsGrade").value.trim();
    const teacherName = card.querySelector("#clsTeacher").value.trim() || "معلم الصف";
    if (!grade) return notify("أدخل اسم الصف");
    db.classes.unshift({
      id: "cls_" + Date.now(),
      schId,
      grade,
      teacherName,
      code: nextCode("CLS"),
      secret: nextSecret("CLS")
    });
    saveData();
    render();
    notify("تمت إضافة الصف");
  };

  card.querySelector("#addSec").onclick = () => {
    const classId = card.querySelector("#secClass").value;
    const sectionName = card.querySelector("#secName").value.trim();
    if (!classId || !sectionName) return notify("اختر الصف وأدخل الشعبة");
    db.sections.unshift({
      id: "sec_" + Date.now(),
      classId,
      sectionName,
      code: nextCode("SEC"),
      secret: nextSecret("SEC")
    });
    saveData();
    render();
    notify("تمت إضافة الشعبة");
  };

  return card;
}

function renderTeacherPrefsCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.style.background = db.teacherColor || "#ffffff";
  card.innerHTML = `
    <h2>ضبط المعلم والمؤذن</h2>
    <label>لون خلفية صفحة المعلم</label>
    <input type="color" id="tBg" value="${db.teacherColor || "#ffffff"}" style="height:36px;padding:2px;" />
    <label>المؤذن</label>
    <select id="tVoice">
      <option value="مؤذن دمشق" ${db.muezzinVoice === "مؤذن دمشق" ? "selected" : ""}>مؤذن دمشق</option>
      <option value="مؤذن حمص" ${db.muezzinVoice === "مؤذن حمص" ? "selected" : ""}>مؤذن حمص</option>
      <option value="مؤذن حلب" ${db.muezzinVoice === "مؤذن حلب" ? "selected" : ""}>مؤذن حلب</option>
    </select>
    <button class="btn btn-add" id="saveTPrefs">حفظ</button>
  `;
  card.querySelector("#saveTPrefs").onclick = () => {
    db.teacherColor = card.querySelector("#tBg").value;
    db.muezzinVoice = card.querySelector("#tVoice").value;
    saveData();
    render();
    notify("تم الحفظ");
  };
  return card;
}

function renderMediaCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>صور وفيديوهات الدروس والمتفوقين (استديو أو كاميرا فقط)</h2>
    <label>الاسم أو عنوان الدرس</label>
    <input type="text" id="medPerson" placeholder="اسم الطالب المتفوق أو عنوان الدرس" />
    <label>النوع</label>
    <select id="medKind">
      <option value="درس مصوّر / صورة درس">درس مصوّر / صورة درس</option>
      <option value="صورة طالب متفوق">صورة طالب متفوق</option>
    </select>
    <label>اختر من الاستديو أو التقط بالكاميرا المباشرة</label>
    <input type="file" id="medFile" accept="image/*,video/*" capture="environment" />
    <button class="btn btn-add" id="addMedBtn">حفظ</button>
    <div id="medList"></div>
  `;
  const listEl = card.querySelector("#medList");
  db.mediaItems.forEach((m, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(m.person)} — ${esc(m.kind)}</div>
        <div class="row-sub">الرمز: ${esc(m.code)} | الرمز السري: ${esc(m.secret)}</div>
        ${m.isVideo ? `<video class="media-thumb" controls src="${m.src}"></video>` : `<img class="media-thumb" src="${m.src}" alt="${esc(m.person)}" />`}
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(m.person + " | " + m.code + " | سري: " + m.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('mediaItems', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addMedBtn").onclick = () => {
    const person = card.querySelector("#medPerson").value.trim();
    const kind = card.querySelector("#medKind").value;
    if (!person) return notify("أدخل الاسم أولاً");
    readMediaFile(card.querySelector("#medFile"), (src, mime) => {
      db.mediaItems.unshift({
        id: "md_" + Date.now(),
        person,
        kind,
        src,
        isVideo: !!(mime && mime.startsWith("video/")),
        code: nextCode("MED"),
        secret: nextSecret("MED")
      });
      saveData();
      render();
      notify("تم الحفظ");
    });
  };
  return card;
}

function renderAlertsCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>بطاقات الإنذار (صفراء / برتقالية / حمراء)</h2>
    <label>اسم الطالب</label>
    <input type="text" id="alStudent" placeholder="اسم الطالب" />
    <label>البطاقة</label>
    <select id="alLevel">
      <option value="صفراء">صفراء</option>
      <option value="برتقالية">برتقالية</option>
      <option value="حمراء">حمراء (بانتظار تأكيد المدير)</option>
    </select>
    <label>السبب</label>
    <input type="text" id="alNote" placeholder="السبب" />
    <button class="btn btn-add" id="addAlBtn">إصدار</button>
    <div id="alList"></div>
  `;
  const listEl = card.querySelector("#alList");
  db.alerts.forEach((a, idx) => {
    const cls = a.level === "حمراء" ? "p-red" : (a.level === "برتقالية" ? "p-orange" : "p-yellow");
    const st = a.level === "حمراء" ? (a.approved ? "مؤكدة من المدير" : "بانتظار تأكيد المدير") : "فعّالة";
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(a.student)} <span class="pill ${cls}">بطاقة ${esc(a.level)}</span></div>
        <div class="row-sub">${esc(a.note)} — ${st} | الرمز: ${esc(a.code)} | الرمز السري: ${esc(a.secret)}</div>
        <div class="row-actions">
          ${(a.level === "حمراء" && !a.approved) ? `<button class="btn btn-warn" onclick="confirmRed(${idx})">تأكيد المدير</button>` : ""}
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(a.student + " - " + a.level + " | " + a.code + " | سري: " + a.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('alerts', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addAlBtn").onclick = () => {
    const student = card.querySelector("#alStudent").value.trim();
    const level = card.querySelector("#alLevel").value;
    const note = card.querySelector("#alNote").value.trim() || "ملاحظة";
    if (!student) return notify("أدخل اسم الطالب");
    db.alerts.unshift({
      id: "al_" + Date.now(),
      student,
      level,
      note,
      approved: level !== "حمراء",
      code: nextCode("ALR"),
      secret: nextSecret("ALR")
    });
    notifyFriends(`إنذار (${level}) — ${student}: ${note}`);
    saveData();
    render();
    notify("تم الإصدار");
  };
  return card;
}

function confirmRed(idx) {
  db.alerts[idx].approved = true;
  saveData();
  render();
  notify("تم تأكيد البطاقة الحمراء");
}

function renderPurchasesCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>المشتريات</h2>
    <label>البند</label>
    <input type="text" id="puTitle" placeholder="اسم المادة" />
    <label>الكمية</label>
    <input type="text" id="puQty" placeholder="الكمية" />
    <label>ملاحظة</label>
    <input type="text" id="puNote" placeholder="ملاحظة" />
    <button class="btn btn-add" id="addPuBtn">إضافة</button>
    <div id="puList"></div>
  `;
  const listEl = card.querySelector("#puList");
  db.purchases.forEach((p, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(p.title)} (${esc(p.qty)})</div>
        <div class="row-sub">${esc(p.note)} | الرمز: ${esc(p.code)} | الرمز السري: ${esc(p.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(p.title + " (" + p.qty + ") | " + p.code + " | سري: " + p.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('purchases', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addPuBtn").onclick = () => {
    const title = card.querySelector("#puTitle").value.trim();
    const qty = card.querySelector("#puQty").value.trim() || "1";
    const note = card.querySelector("#puNote").value.trim() || "مسجل";
    if (!title) return notify("أدخل البند أولاً");
    db.purchases.unshift({
      id: "pu_" + Date.now(),
      title,
      qty,
      note,
      code: nextCode("PUR"),
      secret: nextSecret("PUR")
    });
    notifyFriends(`مشتريات: ${title} (${qty})`);
    saveData();
    render();
    notify("تمت الإضافة");
  };
  return card;
}

function renderHonorsCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>التكريم ومعلم متفوق</h2>
    <label>الاسم</label>
    <input type="text" id="hnPerson" placeholder="الاسم" />
    <label>الفئة</label>
    <select id="hnRole">
      <option value="معلم متفوق">معلم متفوق</option>
      <option value="بطاقة تكريم وتميّز">بطاقة تكريم وتميّز</option>
    </select>
    <label>ماذا قدّم</label>
    <input type="text" id="hnNote" placeholder="ما قدّمه" />
    <button class="btn btn-add" id="addHnBtn">نشر</button>
    <div id="hnList"></div>
  `;
  const listEl = card.querySelector("#hnList");
  db.honors.forEach((h, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(h.person)} <span class="pill p-ok">${esc(h.role)}</span></div>
        <div class="row-sub">${esc(h.note)} | الرمز: ${esc(h.code)} | الرمز السري: ${esc(h.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(h.person + " - " + h.note + " | " + h.code + " | سري: " + h.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('honors', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addHnBtn").onclick = () => {
    const person = card.querySelector("#hnPerson").value.trim();
    const role = card.querySelector("#hnRole").value;
    const note = card.querySelector("#hnNote").value.trim() || "تميّز";
    if (!person) return notify("أدخل الاسم أولاً");
    db.honors.unshift({
      id: "ho_" + Date.now(),
      person,
      role,
      note,
      code: nextCode("HNR"),
      secret: nextSecret("HNR")
    });
    saveData();
    render();
    notify("تم النشر");
  };
  return card;
}

function renderAttendanceCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>الحضور والانصراف بالثواني ضمن النطاق المكاني</h2>
    <label>الاسم</label>
    <input type="text" id="attName" placeholder="الاسم" />
    <div class="row-actions">
      <button class="btn btn-add" id="attIn">حضور</button>
      <button class="btn btn-warn" id="attOut">انصراف</button>
      <button class="btn btn-del" id="attAbs">غائب (لم يسجل خروجاً)</button>
    </div>
    <div id="attList"></div>
  `;
  const listEl = card.querySelector("#attList");
  db.attendance.forEach((r, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(r.name)} — ${esc(r.type)}</div>
        <div class="row-sub">الوقت: ${esc(r.time)} | الموقع: ${esc(r.geo)} | الرمز: ${esc(r.code)} | الرمز السري: ${esc(r.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(r.name + " - " + r.type + " - " + r.time)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('attendance', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });

  const mark = (type) => {
    const name = card.querySelector("#attName").value.trim() || "عضو الهيئة";
    const time = new Date().toTimeString().split(" ")[0];
    const pushRec = (geo) => {
      db.attendance.unshift({
        id: "at_" + Date.now(),
        name,
        type,
        time,
        geo,
        code: nextCode("ATT"),
        secret: nextSecret("ATT")
      });
      saveData();
      render();
      notify(`تم تسجيل ${type}`);
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => pushRec(`${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`),
        () => pushRec("نطاق المدرسة")
      );
    } else {
      pushRec("نطاق المدرسة");
    }
  };

  card.querySelector("#attIn").onclick = () => mark("حضور");
  card.querySelector("#attOut").onclick = () => mark("انصراف");
  card.querySelector("#attAbs").onclick = () => mark("غائب (لم يُعتمد إذن خروج)");
  return card;
}

function renderGuardianCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>ولي الأمر (حد الرسائل 60 حرفاً يومياً)</h2>
    <label>اسم الطالب</label>
    <input type="text" id="gnStudent" placeholder="اسم الطالب" />
    <label>ملاحظة أو رسالة (بحد أقصى 60 حرفاً)</label>
    <input type="text" id="gnText" maxlength="60" placeholder="بحد أقصى 60 حرفاً" />
    <button class="btn btn-add" id="addGn">حفظ</button>
    <div id="gnList"></div>
  `;
  const listEl = card.querySelector("#gnList");
  db.guardianNotes.forEach((g, idx) => {
    listEl.innerHTML += `
      <div class="row-box">
        <div class="row-title">${esc(g.student)}: ${esc(g.note)}</div>
        <div class="row-sub">الرمز: ${esc(g.code)} | الرمز السري: ${esc(g.secret)}</div>
        <div class="row-actions">
          <button class="btn btn-copy" onclick="copyVal('${jsEsc(g.student + ": " + g.note + " | " + g.code + " | سري: " + g.secret)}')">نسخ</button>
          <button class="btn btn-del" onclick="delItem('guardianNotes', ${idx})">حذف</button>
        </div>
      </div>
    `;
  });
  card.querySelector("#addGn").onclick = () => {
    const student = card.querySelector("#gnStudent").value.trim();
    const note = card.querySelector("#gnText").value.trim();
    const today = new Date().toISOString().slice(0, 10);
    if (!student || !note) return notify("أدخل الاسم والملاحظة");
    if (note.length > 60) return notify("الحد الأقصى 60 حرفاً");
    if (db.guardianNotes.some((x) => x.date === today)) return notify("تم إرسال رسالة اليوم");
    db.guardianNotes.unshift({
      id: "gn_" + Date.now(),
      student,
      note,
      date: today,
      code: nextCode("GRD"),
      secret: nextSecret("GRD")
    });
    saveData();
    render();
    notify("تم الحفظ");
  };
  return card;
}

function renderCurriculumCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `<h2>كتب المنهاج السوري</h2>` + db.curricula.map((c) => `
    <div class="row-box">
      <div class="row-title">${esc(c.grade)}</div>
      <div class="row-sub">${esc(c.title)}</div>
      <div class="row-actions">
        <button class="btn btn-copy" onclick="copyVal('${jsEsc(c.grade + " - " + c.title)}')">نسخ</button>
      </div>
    </div>
  `).join("");
  return card;
}

function renderShamCashCard() {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = `
    <h2>تبرعات شام كاش</h2>
    <div class="row-sub">${esc(db.shamCashCode)}</div>
    <div style="margin:8px 0;">
      <svg width="92" height="92" viewBox="0 0 92 92" xmlns="http://www.w3.org/2000/svg" style="border:1px solid #d1d5db;border-radius:7px;padding:6px;background:#fff;">
        <rect x="6" y="6" width="22" height="22" fill="#111827"/>
        <rect x="10" y="10" width="14" height="14" fill="#fff"/>
        <rect x="64" y="6" width="22" height="22" fill="#111827"/>
        <rect x="68" y="10" width="14" height="14" fill="#fff"/>
        <rect x="6" y="64" width="22" height="22" fill="#111827"/>
        <rect x="10" y="68" width="14" height="14" fill="#fff"/>
        <rect x="36" y="36" width="20" height="20" fill="#14532d"/>
      </svg>
    </div>
    <button class="btn btn-copy" onclick="copyVal('${jsEsc(db.shamCashCode)}')">نسخ</button>
  `;
  return card;
}

function delItem(key, idx) {
  db[key].splice(idx, 1);
  saveData();
  render();
  notify("تم الحذف");
}

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function jsEsc(s) {
  return String(s || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

const mzEl = document.getElementById("muezzinToggle");
if (mzEl) {
  mzEl.onchange = (e) => {
    db.muezzinEnabled = e.target.checked;
    saveData();
  };
}

fetch("/api/state", { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => {
    if (d && d.state) {
      db = { ...structuredClone(initialData), ...d.state };
      saveData();
    }
    setStatus(true);
    render();
  })
  .catch(() => {
    setStatus(false);
    render();
  });
