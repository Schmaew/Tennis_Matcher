// Sawasdee Today editor (runs inside LINE via LIFF, or in a normal browser).
//
// Flow: LIFF login -> load today's info + my photos + my templates -> auto-compose
//       -> user picks photos per spot / drags / zooms / edits text / picks or makes a template
//       -> 💾 Save (full-screen image to long-press) or 📤 Share (LINE picker / phone share sheet)

const LIFF_ID = document.body.dataset.liffId;
const FONT = '"Mitr", sans-serif';
const SIZE = 1080;
const MAX_SLOTS = 8;
const MIN_SLOT = 80;

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");

const state = {
  token: null,
  today: null,      // {name, color, ink, greeting, blessings, blessing}
  builtins: [],     // templates from templates.json
  custom: [],       // my own templates (saved on the server)
  templates: [],    // builtins + custom (custom ones have custom: true)
  tpl: 0,           // index into templates
  pool: [],         // [{name, url}]
  slots: [],        // one per template slot: {url, zoom, ox, oy}
  selected: null,   // index of the selected slot (normal mode)
  greeting: "",
  blessing: "",
  editing: null,    // the template being edited (edit mode), else null
  editSel: null,    // selected slot in edit mode
};

// ---------- small helpers ----------

const status = (text) => { $("status").textContent = text; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const shuffled = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const copy = (obj) => JSON.parse(JSON.stringify(obj));
const currentTpl = () => state.editing || state.templates[state.tpl];

function setCustom(list) {
  state.custom = list;
  state.templates = [...state.builtins, ...list.map((t) => ({ ...t, custom: true }))];
}

// body: FormData (files) or a plain object (sent as JSON).
async function api(method, path, body) {
  const headers = { Authorization: "Bearer " + state.token };
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const res = await fetch(path, { method, headers, body });
  if (res.status === 401) {          // token expired -> log in again
    liff.logout();
    liff.login({ redirectUri: location.href });
    throw new Error("กำลังเข้าสู่ระบบใหม่");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "HTTP " + res.status);
  return json;
}

// Tell the server what happened on the phone (shows in the server log).
function report(text) {
  api("POST", "/api/log", { text }).catch(() => {});
}

// Loaded <img> elements, by URL. crossOrigin so the canvas can still be exported.
const loaded = new Map();
function loadImage(url) {
  if (loaded.has(url)) return Promise.resolve(loaded.get(url));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { loaded.set(url, img); resolve(img); };
    img.onerror = () => reject(new Error("โหลดรูปไม่ได้"));
    img.src = url;
  });
}

// ---------- choosing photos for slots ----------

// n photo URLs from the pool: keep `prefer` first, then random ones
// (repeats only when the pool is smaller than n).
function pickUrls(n, prefer = []) {
  const urls = state.pool.map((p) => p.url);
  if (!urls.length) return Array(n).fill(null);
  const out = prefer.filter((u) => urls.includes(u)).slice(0, n);
  let bag = shuffled(urls.filter((u) => !out.includes(u)));
  while (out.length < n) {
    if (!bag.length) bag = shuffled(urls);
    out.push(bag.pop());
  }
  return out;
}

function fillSlots(prefer = []) {
  const urls = pickUrls(currentTpl().slots.length, prefer);
  state.slots = urls.map((url) => ({ url, zoom: 1, ox: 0, oy: 0 }));
  state.selected = null;
}

// Replace slots whose photo is gone (deleted) or empty, keep the rest as-is.
function refillMissing() {
  const urls = state.pool.map((p) => p.url);
  state.slots.forEach((s) => {
    if (!urls.includes(s.url)) Object.assign(s, { url: pickUrls(1)[0], zoom: 1, ox: 0, oy: 0 });
  });
}

// Put a photo from the pool into the selected slot.
function putPhoto(url) {
  if (state.selected === null) return status("แตะช่องบนรูปก่อน แล้วค่อยเลือกรูป 👆");
  state.slots[state.selected] = { url, zoom: 1, ox: 0, oy: 0 };
  status("");
  draw();
}

// ---------- drawing ----------

let drawId = 0;
// Load the slot images, then paint (ignores stale draws when clicking fast).
async function draw() {
  const id = ++drawId;
  await Promise.all(state.slots.filter((s) => s.url).map((s) => loadImage(s.url).catch(() => null)));
  if (id === drawId) paint();
}

function shapePath(s, pad = 0) {
  ctx.beginPath();
  if (s.shape === "circle") {
    ctx.arc(s.x + s.w / 2, s.y + s.h / 2, Math.min(s.w, s.h) / 2 + pad, 0, Math.PI * 2);
  } else {
    ctx.roundRect(s.x - pad, s.y - pad, s.w + pad * 2, s.h + pad * 2, 28 + pad);
  }
}

function paintBackground(size) {
  const { color } = state.today;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);

  // soft light from the top
  const g = ctx.createRadialGradient(size / 2, 0, 0, size / 2, 0, size);
  g.addColorStop(0, "rgba(255,255,255,.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // little flowers in the corners
  const flowers = [[70, 70, 40], [1010, 80, 34], [60, 1010, 34], [1020, 1000, 44], [180, 40, 18], [900, 30, 20]];
  ctx.fillStyle = "rgba(255,255,255,.7)";
  flowers.forEach(([x, y, r]) => {
    const k = size / 1080;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc((x + Math.cos(a) * r * 0.7) * k, (y + Math.sin(a) * r * 0.7) * k, r * 0.45 * k, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function paintFrame(s) {
  // white frame with a shadow
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.25)";
  ctx.shadowBlur = 24;
  ctx.fillStyle = "#fff";
  shapePath(s, 12);
  ctx.fill();
  ctx.restore();
}

function paintLabel(text, s) {
  ctx.fillStyle = "#888";
  ctx.font = `400 40px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, s.x + s.w / 2, s.y + s.h / 2);
}

// Draw the image so it covers the slot, then apply zoom + offset (clamped so
// the slot is never left with an empty edge).
function paintPhoto(s, st) {
  const img = st.url && loaded.get(st.url);
  if (!img) {
    ctx.fillStyle = "rgba(255,255,255,.6)";
    ctx.fill();
    paintLabel("+ เพิ่มรูป", s);
    return;
  }
  const scale = Math.max(s.w / img.width, s.h / img.height) * st.zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  const mx = (dw - s.w) / 2;
  const my = (dh - s.h) / 2;
  st.ox = clamp(st.ox, -mx, mx);
  st.oy = clamp(st.oy, -my, my);
  ctx.drawImage(img, s.x - mx + st.ox, s.y - my + st.oy, dw, dh);
}

function textFor(key) {
  return key === "title" ? state.greeting : state.blessing;
}

// Set the font for a text and return its size: shrunk if needed so the whole
// text (centered at pos.x) stays inside the image instead of being cut off.
function setTextFont(key, pos) {
  const weight = key === "title" ? 600 : 400;
  ctx.font = `${weight} ${pos.size}px ${FONT}`;
  const room = 2 * Math.min(pos.x, SIZE - pos.x) - 60;   // 30px margin each side
  const width = ctx.measureText(textFor(key)).width;
  const size = width > room ? Math.max(20, pos.size * Math.max(room, 0) / width) : pos.size;
  ctx.font = `${weight} ${size}px ${FONT}`;
  return size;
}

function paintText(key, pos) {
  const size = setTextFont(key, pos);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.18;
  ctx.strokeStyle = state.today.ink;
  ctx.strokeText(textFor(key), pos.x, pos.y);
  ctx.fillStyle = "#fff";
  ctx.fillText(textFor(key), pos.x, pos.y);
}

// Box around a text (used to drag texts in edit mode).
function textBox(key) {
  const pos = currentTpl()[key];
  const size = setTextFont(key, pos);
  const w = Math.max(ctx.measureText(textFor(key)).width, 200) + 20;
  return { x: pos.x - w / 2, y: pos.y - size * 0.7, w, h: size * 1.4 };
}

function outline(s, color) {
  ctx.save();
  ctx.lineWidth = 10;
  ctx.strokeStyle = color;
  ctx.setLineDash([24, 14]);
  shapePath(s, 6);
  ctx.stroke();
  ctx.restore();
}

// forExport = true -> no selection outline (the saved image stays clean).
function paint(forExport = false) {
  if (state.editing) return paintEditor();
  const tpl = currentTpl();
  if (canvas.width !== tpl.size) canvas.width = canvas.height = tpl.size;
  paintBackground(tpl.size);

  tpl.slots.forEach((s, i) => {
    paintFrame(s);
    ctx.save();
    shapePath(s);
    ctx.clip();
    paintPhoto(s, state.slots[i]);
    ctx.restore();
  });

  paintText("title", tpl.title);
  paintText("blessing", tpl.blessing);

  if (!forExport && state.selected !== null) outline(tpl.slots[state.selected], "#2F80ED");
}

// Edit mode: empty numbered spots, dashed boxes round the texts, a resize handle.
function paintEditor() {
  const t = state.editing;
  if (canvas.width !== SIZE) canvas.width = canvas.height = SIZE;
  paintBackground(SIZE);

  t.slots.forEach((s, i) => {
    paintFrame(s);
    ctx.save();
    shapePath(s);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    ctx.fill();
    paintLabel(`ช่อง ${i + 1}`, s);
    ctx.restore();
  });

  paintText("title", t.title);
  paintText("blessing", t.blessing);

  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(0,0,0,.4)";
  ["title", "blessing"].forEach((key) => {
    const b = textBox(key);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
  });
  ctx.restore();

  const sel = t.slots[state.editSel];
  if (sel) {
    outline(sel, "#2F80ED");
    ctx.beginPath();
    ctx.arc(sel.x + sel.w, sel.y + sel.h, 26, 0, Math.PI * 2);
    ctx.fillStyle = "#2F80ED";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  }
}

// ---------- touch / mouse on the canvas ----------

const pointers = new Map();   // pointerId -> {x, y} in canvas units
let active = null;            // index of the slot being dragged (normal mode)
let moved = false;
let startPt = null;           // where the first finger went down
let pinch = null;             // {dist, zoom} at the start of a pinch
let drag = null;              // edit mode: {kind: "move" | "resize" | "text", key?, last}

function toCanvas(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height };
}

function hitSlot(p, slots = currentTpl().slots) {
  for (let i = slots.length - 1; i >= 0; i--) {     // last drawn = on top
    const s = slots[i];
    if (s.shape === "circle") {
      if (Math.hypot(p.x - (s.x + s.w / 2), p.y - (s.y + s.h / 2)) <= Math.min(s.w, s.h) / 2) return i;
    } else if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) {
      return i;
    }
  }
  return null;
}

const inBox = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

const distance = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

// --- edit mode: one finger moves / resizes spots and moves texts ---

function editDown(p) {
  const t = state.editing;
  const sel = t.slots[state.editSel];
  if (sel && Math.hypot(p.x - (sel.x + sel.w), p.y - (sel.y + sel.h)) < 60) {
    drag = { kind: "resize", last: p };
    return;
  }
  const key = ["title", "blessing"].find((k) => inBox(p, textBox(k)));
  if (key) {
    drag = { kind: "text", key, last: p };
    return;
  }
  state.editSel = hitSlot(p, t.slots);
  drag = state.editSel === null ? null : { kind: "move", last: p };
  paint();
}

function editMove(p) {
  if (!drag) return;
  const dx = p.x - drag.last.x;
  const dy = p.y - drag.last.y;
  drag.last = p;
  const t = state.editing;
  if (drag.kind === "text") {
    const pos = t[drag.key];
    pos.x = clamp(pos.x + dx, 0, SIZE);
    pos.y = clamp(pos.y + dy, 0, SIZE);
  } else {
    const s = t.slots[state.editSel];
    if (drag.kind === "move") {
      s.x = clamp(s.x + dx, 0, SIZE - s.w);
      s.y = clamp(s.y + dy, 0, SIZE - s.h);
    } else if (s.shape === "circle") {
      s.w = s.h = clamp(s.w + (dx + dy) / 2, MIN_SLOT, Math.min(SIZE - s.x, SIZE - s.y));
    } else {
      s.w = clamp(s.w + dx, MIN_SLOT, SIZE - s.x);
      s.h = clamp(s.h + dy, MIN_SLOT, SIZE - s.y);
    }
  }
  paint();
}

// --- pointer events (normal mode: select / drag / pinch; edit mode: above) ---

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  const p = toCanvas(e);
  if (state.editing) {
    if (pointers.size === 0) {
      pointers.set(e.pointerId, p);
      editDown(p);
    }
    return;
  }
  pointers.set(e.pointerId, p);
  if (pointers.size === 1) {
    startPt = p;
    active = hitSlot(p);
    moved = false;
  } else if (pointers.size === 2 && active !== null) {
    pinch = { dist: distance(), zoom: state.slots[active].zoom };
    moved = true;
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (!pointers.has(e.pointerId)) return;
  const p = toCanvas(e);
  if (state.editing) return editMove(p);
  if (active === null) return;
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, p);
  const st = state.slots[active];

  if (pointers.size === 2 && pinch) {
    st.zoom = clamp(pinch.zoom * distance() / pinch.dist, 1, 4);
  } else if (pointers.size === 1) {
    st.ox += p.x - prev.x;
    st.oy += p.y - prev.y;
    if (Math.hypot(p.x - startPt.x, p.y - startPt.y) > 10) moved = true;
  }
  paint();
});

function endPointer(e) {
  if (!pointers.delete(e.pointerId)) return;
  if (state.editing) {
    drag = null;
    return;
  }
  if (pointers.size < 2) pinch = null;
  if (pointers.size > 0) return;
  if (!moved) {                       // a tap: select that spot (or clear the selection)
    state.selected = active === state.selected ? null : active;
    if (state.selected !== null) status("แตะรูปในรายการ \"รูปของฉัน\" เพื่อใส่ในช่องนี้");
    else status("");
    paint();
  }
  active = null;
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);

// Mouse wheel zoom (for a normal browser)
canvas.addEventListener("wheel", (e) => {
  if (state.editing) return;
  const i = hitSlot(toCanvas(e));
  if (i === null) return;
  e.preventDefault();
  const st = state.slots[i];
  st.zoom = clamp(st.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 1, 4);
  paint();
}, { passive: false });

// ---------- text ----------

$("greetingInput").oninput = (e) => { state.greeting = e.target.value; paint(); };
$("blessingInput").oninput = (e) => { state.blessing = e.target.value; paint(); };

function newBlessing() {
  state.blessing = pick(state.today.blessings);
  $("blessingInput").value = state.blessing;
}
$("blessingShuffle").onclick = () => { newBlessing(); paint(); };

$("shuffle").onclick = () => {
  fillSlots();
  newBlessing();
  draw();
};

// ---------- templates (pick / make / edit / delete) ----------

function selectTemplate(i) {
  state.tpl = i;
  fillSlots(state.slots.map((s) => s.url));   // keep the photos already chosen
  renderTemplateButtons();
  draw();
}

function renderTemplateButtons() {
  const box = $("templates");
  box.innerHTML = "";
  state.templates.forEach((t, i) => {
    const b = document.createElement("button");
    b.textContent = (t.custom ? "★ " : "") + t.name;
    b.className = i === state.tpl ? "active" : "";
    b.onclick = () => selectTemplate(i);
    box.appendChild(b);
  });
  const add = document.createElement("button");
  add.textContent = "➕ สร้างแม่แบบ";
  add.onclick = () => startEdit(false);
  box.appendChild(add);

  const actions = $("tplActions");
  actions.innerHTML = "";
  if (currentTpl().custom) {
    const edit = document.createElement("button");
    edit.textContent = "✏️ แก้ไขแม่แบบนี้";
    edit.onclick = () => startEdit(true);
    const del = document.createElement("button");
    del.textContent = "🗑 ลบแม่แบบนี้";
    del.onclick = deleteTemplate;
    actions.append(edit, del);
  }
}

// existing = true: edit the current (custom) template; false: a new one copied from the current.
function startEdit(existing) {
  const base = copy(currentTpl());
  delete base.custom;
  if (!existing) base.id = null;
  state.editing = base;
  state.editSel = null;
  $("tplName").value = existing ? base.name : "";
  document.body.classList.add("editing");
  status("");
  paint();
}

function stopEdit() {
  state.editing = null;
  state.editSel = null;
  drag = null;
  document.body.classList.remove("editing");
}

function addSlot(shape) {
  const t = state.editing;
  if (t.slots.length >= MAX_SLOTS) return status(`ใส่ได้สูงสุด ${MAX_SLOTS} ช่อง`);
  t.slots.push({ x: 390, y: 390, w: 300, h: 300, shape });
  state.editSel = t.slots.length - 1;
  status("");
  paint();
}
$("addRect").onclick = () => addSlot("rect");
$("addCircle").onclick = () => addSlot("circle");

$("delSlot").onclick = () => {
  const t = state.editing;
  if (state.editSel === null) return status("แตะช่องที่จะลบก่อน");
  if (t.slots.length === 1) return status("ต้องมีอย่างน้อย 1 ช่อง");
  t.slots.splice(state.editSel, 1);
  state.editSel = null;
  status("");
  paint();
};

$("cancelEdit").onclick = () => {
  stopEdit();
  status("");
  draw();
};

async function saveTemplates(list) {
  const res = await api("PUT", "/api/templates", { templates: list });
  setCustom(res.templates);
}

$("saveTpl").onclick = async () => {
  const t = state.editing;
  const r = Math.round;
  const tpl = {
    id: t.id || "c" + Date.now().toString(36),
    name: $("tplName").value.trim() || "แม่แบบของฉัน",
    size: SIZE,
    slots: t.slots.map((s) => ({ x: r(s.x), y: r(s.y), w: r(s.w), h: r(s.h), shape: s.shape })),
    title: { x: r(t.title.x), y: r(t.title.y), size: t.title.size },
    blessing: { x: r(t.blessing.x), y: r(t.blessing.y), size: t.blessing.size },
  };
  const exists = state.custom.some((c) => c.id === tpl.id);
  const list = exists ? state.custom.map((c) => (c.id === tpl.id ? tpl : c)) : [...state.custom, tpl];

  const btn = $("saveTpl");
  btn.disabled = true;
  try {
    status("กำลังบันทึกแม่แบบ…");
    const keep = state.slots.map((s) => s.url);
    await saveTemplates(list);
    stopEdit();
    state.tpl = state.templates.findIndex((x) => x.id === tpl.id);
    fillSlots(keep);
    renderTemplateButtons();
    await draw();
    status("บันทึกแม่แบบแล้ว ✨");
  } catch (err) {
    status("ผิดพลาด: " + err.message);
  } finally {
    btn.disabled = false;
  }
};

async function deleteTemplate() {
  const t = currentTpl();
  if (!confirm(`ลบแม่แบบ "${t.name}"?`)) return;
  try {
    const keep = state.slots.map((s) => s.url);
    await saveTemplates(state.custom.filter((c) => c.id !== t.id));
    state.tpl = 0;
    fillSlots(keep);
    renderTemplateButtons();
    draw();
    status("ลบแม่แบบแล้ว");
  } catch (err) {
    status("ผิดพลาด: " + err.message);
  }
}

// ---------- 💾 Save / 📤 Share ----------

// The finished image as a JPEG Blob. Synchronous on purpose: the phone's share
// sheet only opens if it is called straight from the tap.
function exportBlob() {
  paint(true);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  paint();
  const bin = atob(dataUrl.split(",")[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}

async function uploadImage(blob) {
  const form = new FormData();
  form.append("file", blob, "sawasdee.jpg");
  return (await api("POST", "/api/render", form)).url;
}

function showOverlay(src, text) {
  $("overlayImg").src = src;
  $("overlayText").textContent = text;
  $("overlay").hidden = false;
}
$("overlayClose").onclick = () => { $("overlay").hidden = true; };

function readyToExport() {
  if (state.slots.some((s) => !s.url)) {
    status("เพิ่มรูปของคุณก่อนนะ 🙂");
    return false;
  }
  return true;
}

async function busy(fn) {
  $("save").disabled = $("share").disabled = true;
  try {
    await fn();
  } catch (err) {
    status("ผิดพลาด: " + err.message);
    report(`error: ${err.name}: ${err.message}`);
  } finally {
    $("save").disabled = $("share").disabled = false;
  }
}

$("save").onclick = () => {
  if (!readyToExport()) return;
  const blob = exportBlob();
  busy(async () => {
    if (liff.getOS() === "web") {               // computer: download the file
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "sawasdee.jpg";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      status("ดาวน์โหลดรูปแล้ว ✅");
      return;
    }
    // phone: show the image; long-press saves it to the gallery
    status("กำลังเตรียมรูป…");
    showOverlay(await uploadImage(blob), "กดค้างที่รูป แล้วเลือก \"บันทึกรูปภาพ\"");
    status("");
  });
};

$("share").onclick = () => {
  if (!readyToExport()) return;
  const blob = exportBlob();
  const file = new File([blob], "sawasdee.jpg", { type: "image/jpeg" });
  const canPick = liff.isApiAvailable("shareTargetPicker");
  const canShareFile = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  report(`share tapped: picker=${canPick} shareSheet=${canShareFile} os=${liff.getOS()} inLine=${liff.isInClient()} line=${liff.getLineVersion()}`);

  // 1. In LINE: friend/group picker, sends an image message (the picture itself).
  if (canPick) {
    return busy(async () => {
      status("กำลังเตรียมรูป…");
      const url = await uploadImage(blob);
      const res = await liff.shareTargetPicker([
        { type: "image", originalContentUrl: url, previewImageUrl: url },
      ]);
      status(res ? "ส่งแล้ว 🎉" : "ยกเลิกการส่ง");
      report(`picker result: ${JSON.stringify(res)}`);
    });
  }

  // 2. The phone's own share sheet, with the image file.
  if (canShareFile) {
    return busy(async () => {
      try {
        await navigator.share({ files: [file] });
        status("แชร์แล้ว 🎉");
      } catch (err) {
        if (err.name !== "AbortError") throw err;
        status("ยกเลิกการแชร์");
      }
    });
  }

  // 3. Otherwise: the image full screen, to long-press and share / save.
  report("share: no picker and no share sheet -> full-screen image");
  busy(async () => {
    status("กำลังเตรียมรูป…");
    showOverlay(await uploadImage(blob), "กดค้างที่รูป แล้วเลือก \"แชร์\" หรือ \"บันทึกรูปภาพ\"");
    status("");
  });
};

// ---------- photo pool ----------

function renderPool() {
  $("count").textContent = `(${state.pool.length})`;
  const grid = $("grid");
  grid.innerHTML = "";
  if (!state.pool.length) {
    grid.innerHTML = '<p class="empty">ยังไม่มีรูป — กด "+ เพิ่มรูป" เพื่อเริ่ม</p>';
    return;
  }
  state.pool.forEach((p) => {
    const div = document.createElement("div");
    div.className = "thumb";
    const img = document.createElement("img");
    img.crossOrigin = "anonymous";   // same cache entry as the canvas uses
    img.src = p.url;
    img.onclick = () => putPhoto(p.url);
    const del = document.createElement("button");
    del.textContent = "✕";
    del.onclick = () => deletePhoto(p);
    div.append(img, del);
    grid.appendChild(div);
  });
}

// Shrink a picked file to a JPEG (max 1280px) before uploading.
async function toJpeg(file, max = 1280) {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("ไฟล์นี้ไม่ใช่รูป"));
      i.src = src;
    });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
  } finally {
    URL.revokeObjectURL(src);
  }
}

$("file").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  try {
    for (let i = 0; i < files.length; i++) {
      status(`กำลังอัปโหลด ${i + 1}/${files.length}…`);
      const form = new FormData();
      form.append("file", await toJpeg(files[i]), "photo.jpg");
      const added = await api("POST", "/api/pool", form);
      state.pool.unshift(added);
    }
    status("");
  } catch (err) {
    status("ผิดพลาด: " + err.message);
  }
  renderPool();
  refillMissing();
  draw();
};

async function deletePhoto(p) {
  try {
    await api("DELETE", "/api/pool/" + p.name);
    state.pool = state.pool.filter((x) => x.name !== p.name);
    renderPool();
    refillMissing();
    draw();
  } catch (err) {
    status("ผิดพลาด: " + err.message);
  }
}

// Diagnostic: how this phone measures/aligns canvas text (iPhone text was not centered).
function reportTextMetrics() {
  const c = document.createElement("canvas").getContext("2d");
  const t = state.greeting;
  const out = [];
  for (const f of [`600 110px ${FONT}`, "600 110px sans-serif"]) {
    c.font = f;
    c.textAlign = "center";
    const m = c.measureText(t);
    out.push(`[${c.font}] align=${c.textAlign} width=${m.width.toFixed(1)} left=${(m.actualBoundingBoxLeft ?? NaN).toFixed(1)} right=${(m.actualBoundingBoxRight ?? NaN).toFixed(1)}`);
  }
  out.push(`mitrLoaded=${document.fonts.check(`600 110px ${FONT}`, t)} ua=${navigator.userAgent.slice(0, 60)}`);
  report("text metrics: " + out.join(" | "));
}

// ---------- start ----------

async function main() {
  try {
    status("กำลังโหลด…");
    await liff.init({ liffId: LIFF_ID });
    if (!liff.isLoggedIn()) {
      liff.login({ redirectUri: location.href });
      return;
    }
    state.token = liff.getAccessToken();

    const [info, pool, mine] = await Promise.all([
      fetch("/api/today").then((r) => r.json()),
      api("GET", "/api/pool"),
      api("GET", "/api/templates"),
    ]);
    state.today = info.today;
    state.builtins = info.templates;
    setCustom(mine.templates);
    state.pool = pool.pool;
    state.tpl = Math.floor(Math.random() * state.builtins.length);
    state.greeting = state.today.greeting;
    state.blessing = state.today.blessing;
    $("greetingInput").value = state.greeting;
    $("blessingInput").value = state.blessing;

    document.documentElement.style.setProperty("--day", state.today.color);
    document.documentElement.style.setProperty("--ink", state.today.ink);
    $("title").textContent = "🌼 " + state.today.greeting + " 🌼";

    // The Thai font must be ready before drawing text on the canvas.
    await document.fonts.load(`600 100px ${FONT}`, "สวัสดี");
    await document.fonts.load(`400 60px ${FONT}`, "สวัสดี");

    renderTemplateButtons();
    renderPool();
    fillSlots();
    await draw();
    status("");
    reportTextMetrics();
  } catch (err) {
    status("ผิดพลาด: " + err.message);
  }
}

main();
