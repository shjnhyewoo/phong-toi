'use strict';
/* Phong Toi - giao dien. Phu thuoc engine.js */

const DEF = defaultParams();
const AND = window.PhongToi || null;          // cau noi Android (neu chay trong app)
const EXPORT_CAP = 5120;                       // canh dai toi da khi xuat (tranh het bo nho GPU tren may yeu)

const ICON = {
  lens: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/><circle cx="12" cy="12" r="7"/>',
  open: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7L21 13"/>',
  before: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/><path d="M6.5 9h2.5M6.5 13h2.5"/>',
  histo: '<path d="M3 20h18"/><path d="M5 20v-7l3-5 3 9 3-11 3 8v6"/>',
  more: '<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M2 6h14a2 2 0 0 1 2 2v14"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  color: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  grade: '<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>',
  curve: '<path d="M3 3v18h18"/><path d="M5 19C10 19 12 6 20 5"/>',
  detail: '<path d="M12 3l9 17H3z"/><path d="M12 11l3.5 6h-7z"/>',
  fx: '<path d="M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  mask: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="2"/>',
  heal: '<path d="M4 20l9-9"/><path d="M13 5l6 6-5 5-6-6z"/><path d="M17 3v3M15.5 4.5h3"/><path d="M5 9v2M4 10h2"/>',
  snap: '<rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="3.2"/><path d="M8 6l1.5-2h5L16 6"/>',
  preset: '<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'
};
const svgI = (n) => '<svg viewBox="0 0 24 24">' + ICON[n] + '</svg>';

const TABS = [
  { id: 'light', name: 'Ánh sáng', icon: 'light' },
  { id: 'color', name: 'Màu sắc', icon: 'color' },
  { id: 'grade', name: 'Phối màu', icon: 'grade' },
  { id: 'curve', name: 'Đường cong', icon: 'curve' },
  { id: 'detail', name: 'Chi tiết', icon: 'detail' },
  { id: 'lens', name: 'Ống kính', icon: 'lens' },
  { id: 'fx', name: 'Hiệu ứng', icon: 'fx' },
  { id: 'mask', name: 'Mặt nạ', icon: 'mask' },
  { id: 'heal', name: 'Xoá vật thể', icon: 'heal' },
  { id: 'crop', name: 'Cắt xoay', icon: 'crop' },
  { id: 'preset', name: 'Cài sẵn', icon: 'preset' },
  { id: 'snap', name: 'Bản chụp', icon: 'snap' }
];

const $ = (s, r) => (r || document).querySelector(s);
function h(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ------------------------------ trang thai ------------------------------ */
let eng = null, master = null, fileName = 'anh';
let params = defaultParams();
let tab = 'light';
let hist = [], hi = -1;
let showBefore = false, showHisto = false, sliderOn = false;
/* khi dang keo thanh truot: tam an lop to do cua mat na de nhin ro anh that */
function sliderHold(v) { if (sliderOn === v) return; sliderOn = v; if (tab === 'mask' && master) requestRender(); }
let zoom = { s: 1, x: 0, y: 0 };
let sub = { hsl: 'h', zone: 'sh', curve: 'rgb', mask: -1 };
let lastHist = null, clipboard = null;
let userPresets = [];
try { userPresets = JSON.parse(localStorage.getItem('phongtoi_presets') || '[]'); } catch (e) { userPresets = []; }

const stage = $('#stage'), view = $('#view'), cv = $('#cv'), panel = $('#panel'), overlay = $('#overlay');

/* ------------------------------ tien ich ------------------------------ */
const rootOf = (path) => (path[0] === '@' ? [UI, path.slice(1)] : [params, path]);
function getP(path) { const [r, p] = rootOf(path); return p.split('.').reduce((o, k) => o[k], r); }
function setP(path, v) { const [r, p] = rootOf(path); const ks = p.split('.'); let o = r; for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]]; o[ks[ks.length - 1]] = v; }
function getD(path) { if (path[0] === '@') return 0; try { return path.split('.').reduce((o, k) => o[k], DEF); } catch (e) { return 0; } }

let toastTimer = 0;
function toast(msg, actionText, action) {
  const t = $('#toast'); t.hidden = false; t.innerHTML = '';
  t.appendChild(h('span', '', msg));
  if (actionText) { const b = h('b', '', actionText); b.onclick = () => { t.hidden = true; action && action(); }; t.appendChild(b); }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, actionText ? 6000 : 2600);
}

function modal(build) {
  return new Promise((res) => {
    const m = $('#modal'); m.hidden = false; m.innerHTML = '';
    const box = h('div', 'box'); m.appendChild(box);
    const close = (v) => { m.hidden = true; m.innerHTML = ''; m.onclick = null; res(v); };
    m.onclick = (e) => { if (e.target === m) close(null); };
    build(box, close);
  });
}
function askText(title, def) {
  return modal((box, close) => {
    box.appendChild(h('h3', '', title));
    const inp = h('input'); inp.type = 'text'; inp.value = def || ''; box.appendChild(inp);
    const acts = h('div', 'acts');
    const no = h('button', 'btn', 'Huỷ'), ok = h('button', 'btn acc', 'Lưu');
    no.onclick = () => close(null); ok.onclick = () => close(inp.value.trim() || null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') ok.click(); };
    acts.append(no, ok); box.appendChild(acts);
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}
function askConfirm(title, text, okText) {
  return modal((box, close) => {
    box.appendChild(h('h3', '', title));
    if (text) box.appendChild(h('p', 'note', text));
    const acts = h('div', 'acts');
    const no = h('button', 'btn', 'Huỷ'), ok = h('button', 'btn acc', okText || 'Đồng ý');
    no.onclick = () => close(false); ok.onclick = () => close(true);
    acts.append(no, ok); box.appendChild(acts);
  });
}

/* ------------------------------ lich su ------------------------------ */
const snap = () => JSON.stringify(params);
function commit() {
  if (!master) return;
  const s = snap();
  if (hist[hi] === s) return;
  hist = hist.slice(0, hi + 1); hist.push(s);
  if (hist.length > 100) hist.shift();
  hi = hist.length - 1; updUndo();
  if (typeof markDirty === 'function') markDirty();
}
const healStrokeMode = () => { try { return tab === 'heal' && !!heal; } catch (e) { return false; } };
function updUndo() {
  const hs = healStrokeMode();
  $('#btnUndo').disabled = !(hi > 0 || (hs && heal.strokes.length));
  $('#btnRedo').disabled = !(hi < hist.length - 1 || (hs && heal.redoS && heal.redoS.length));
}
function restore() {
  params = mergeParams(JSON.parse(hist[hi]));
  syncHeal(); if (typeof syncBrush === 'function') syncBrush();
  updUndo(); renderPanel(); requestRender();
}
/* o tab "Xoa vat the": hoan tac / lam lai tung net to truoc, het net to moi den cac buoc da luu */
function undo() {
  if (healStrokeMode() && heal.strokes.length) { (heal.redoS = heal.redoS || []).push(heal.strokes.pop()); drawOverlay(); updUndo(); return; }
  if (hi > 0) { hi--; restore(); }
}
function redo() {
  if (healStrokeMode() && heal.redoS && heal.redoS.length) { heal.strokes.push(heal.redoS.pop()); drawOverlay(); updUndo(); return; }
  if (hi < hist.length - 1) { hi++; restore(); }
}

/* ------------------------------ ve anh ------------------------------ */
let raf = 0;
function requestRender() { if (!raf) raf = requestAnimationFrame(doRender); }
function renderParams() {
  if (!showBefore) return params;
  const b = defaultParams(); b.geo = params.geo; return b;
}
function renderGeo() {
  if (tab === 'crop' || tab === 'heal') return Object.assign({}, params.geo, { crop: { cx: 0.5, cy: 0.5, w: 1, h: 1 } });
  return params.geo;
}
function cvDpr() { return Math.min(window.devicePixelRatio || 1, 3); }
/* ve thang vao khung nhin (kich thuoc that cua man hinh) -> luon sac net, phong/keo bang shader */
function doRender() {
  raf = 0;
  if (!eng || !master) return;
  const sr = stage.getBoundingClientRect();
  if (!sr.width || !sr.height) return;
  let k = cvDpr();
  while (sr.width * k * sr.height * k > 5.5e6 && k > 1) k -= 0.25;
  const W = Math.max(2, Math.min(eng.maxTex, Math.round(sr.width * k))), H = Math.max(2, Math.min(eng.maxTex, Math.round(sr.height * k)));
  const R = uvRect();
  syncAi(eng);
  eng.render(renderParams(), {
    geo: renderGeo(), showOutside: tab === 'crop', width: W, height: H,
    clip: vt.clip,
    showMask: (tab === 'mask' && maskVis && !showBefore && !sliderOn && sub.mask >= 0 && sub.mask < params.masks.length) ? sub.mask : null,
    view: [-R.x / R.w, -R.y / R.h, sr.width / R.w, sr.height / R.h], bg: [8 / 255, 8 / 255, 10 / 255]
  });
  drawOverlay();
  scheduleHisto();
  updateProbe();
}
/* do phan giai nguon (texture) theo kich thuoc dang hien thi: phong to thi nap ban lon hon */
let resTimer = 0;
const RES_STEPS = [1024, 1536, 2048, 3072, 4096, 5120];
function scheduleRes() { clearTimeout(resTimer); resTimer = setTimeout(checkRes, 180); }
function checkRes() {
  if (!eng || !master) return;
  const R = uvRect(), [ow] = eng.outputSize(renderGeo());
  const cur = Math.max(eng.sw, eng.sh), mlong = Math.max(master.width, master.height);
  const cap = Math.min(AND ? 4096 : 5120, mlong, eng.maxTex);
  const need = cur * (R.w * cvDpr() / ow);
  const pick = (x) => { for (const s of RES_STEPS) if (s >= x) return Math.min(s, cap); return cap; };
  let want = cur;
  if (need > cur * 1.08 && cur < cap) want = pick(need);
  else if (need < cur * 0.55) want = pick(Math.max(need, previewSide()));
  if (want !== cur && Math.abs(want - cur) > 8) {
    try { eng.setSource(master, want); } catch (e) { try { eng.setSource(master, 2048); } catch (e2) { } }
    requestRender();
  }
}
let histTimer = 0;
function scheduleHisto() {
  clearTimeout(histTimer);
  if (!showHisto && tab !== 'curve') return;
  histTimer = setTimeout(() => {
    if (!eng || !master) return;
    lastHist = eng.histogram(params, 192);
    if (showHisto) drawHisto();
    if (tab === 'curve') drawCurve();
  }, 90);
}
function drawHisto() {
  const c = $('#histo'), g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (!lastHist) return;
  let mx = 0;
  for (const a of lastHist) for (let i = 1; i < 255; i++) mx = Math.max(mx, a[i]);
  mx = mx || 1;
  g.globalCompositeOperation = 'lighter';
  const cols = ['rgba(255,70,70,.75)', 'rgba(60,220,90,.75)', 'rgba(70,120,255,.75)'];
  lastHist.forEach((a, k) => {
    g.fillStyle = cols[k]; g.beginPath(); g.moveTo(0, c.height);
    for (let i = 0; i < 256; i++) g.lineTo(i / 255 * c.width, c.height - Math.min(1, a[i] / mx) * (c.height - 6));
    g.lineTo(c.width, c.height); g.fill();
  });
  g.globalCompositeOperation = 'source-over';
}

/* ------------------------------ bo cuc / thu phong ------------------------------ */
/* kich thuoc anh vua khung (px CSS) khi chua phong to */
function fitSize() {
  const sr = stage.getBoundingClientRect();
  const [ow, oh] = eng.outputSize(renderGeo());
  const pad = tab === 'crop' ? 22 : 10;
  const sc = Math.min((sr.width - pad * 2) / ow, (sr.height - pad * 2) / oh);
  return { w: Math.max(1, ow * sc), h: Math.max(1, oh * sc), sw: sr.width, sh: sr.height };
}
function layout() {
  if (!master || !eng) return;
  applyView();
}
function applyView() {
  if (!master || !eng) return;
  const F = fitSize();
  const mx = Math.max(0, (F.w * zoom.s - F.sw) / 2 + 30), my = Math.max(0, (F.h * zoom.s - F.sh) / 2 + 30);
  zoom.x = clamp(zoom.x, -mx, mx); zoom.y = clamp(zoom.y, -my, my);
  requestRender(); scheduleRes();
}
function resetZoom() { zoom = { s: 1, x: 0, y: 0 }; applyView(); }
new ResizeObserver(() => { layout(); }).observe(stage);

/* xem anh goc (giu nut "so sanh" hoac giu ngon tay len anh) */
function setCompare(v) {
  if (v && !master) return;
  if (!!v === showBefore) return;
  showBefore = !!v; $('#badge').style.display = v ? 'block' : 'none'; $('#btnBefore').classList.toggle('on', !!v); requestRender(); drawOverlay();
}
stage.addEventListener('contextmenu', (e) => e.preventDefault());
/* cử chỉ: kéo, chụm, nhấn đúp, lăn chuột */
(function gestures() {
  const ptrs = new Map(); let g = null, lastTap = 0, lastTapPos = null;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  stage.addEventListener('pointerdown', (e) => {
    if (!master || tab === 'crop' || e.target.closest('.hit') || e.target.closest('#vtools')) return;
    stage.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start();
  });
  function start() {
    const p = [...ptrs.values()];
    if (p.length === 1 && tab === 'heal') { g = { type: 'paint' }; healBegin({ clientX: p[0].x, clientY: p[0].y }); }
    else if (p.length === 1 && vt.rgb && !vt.wb) { g = { type: 'probe', moved: true }; probeAt(p[0].x, p[0].y); }
    else if (p.length === 1 && brushActive()) { g = { type: 'bpaint' }; brushBegin({ clientX: p[0].x, clientY: p[0].y }); }
    else if (p.length === 1) {
      g = { type: 'pan', x0: p[0].x, y0: p[0].y, px: zoom.x, py: zoom.y, t: performance.now(), moved: false };
      // giu yen ngon tay ~0,4 giay -> xem anh goc, tha ra -> tro ve anh da chinh
      const gg = g; gg.hold = setTimeout(() => { if (g === gg && gg.type === 'pan' && !gg.moved && ptrs.size === 1) { gg.type = 'hold'; setCompare(true); if (navigator.vibrate) navigator.vibrate(12); } }, 380);
    }
    else if (p.length >= 2) { healCancel(); brushEnd(); setCompare(false); g = { type: 'pinch', d0: dist(p[0], p[1]), s0: zoom.s, mid: { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }, px: zoom.x, py: zoom.y, moved: true }; }
  }
  stage.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId) || !g) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...ptrs.values()], sr = stage.getBoundingClientRect();
    if (g.type === 'paint' && p.length === 1) healMove({ clientX: p[0].x, clientY: p[0].y });
    else if (g.type === 'probe' && p.length === 1) probeAt(p[0].x, p[0].y);
    else if (g.type === 'bpaint' && p.length === 1) brushMove({ clientX: p[0].x, clientY: p[0].y });
    else if (g.type === 'pan' && p.length === 1) {
      const dx = p[0].x - g.x0, dy = p[0].y - g.y0;
      if (Math.hypot(dx, dy) > 10) { g.moved = true; clearTimeout(g.hold); }
      if (zoom.s > 1) { zoom.x = g.px + dx; zoom.y = g.py + dy; applyView(); }
    } else if (g.type === 'pinch' && p.length >= 2) {
      const d = dist(p[0], p[1]), ns = clamp(g.s0 * d / Math.max(g.d0, 1), 1, 14);
      const mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
      const cx = sr.left + sr.width / 2, cy = sr.top + sr.height / 2;
      // giu diem giua co dinh tren anh
      zoom.x = (mid.x - cx) - ((g.mid.x - cx) - g.px) * (ns / g.s0);
      zoom.y = (mid.y - cy) - ((g.mid.y - cy) - g.py) * (ns / g.s0);
      zoom.s = ns; if (ns === 1) { zoom.x = 0; zoom.y = 0; }
      applyView();
    }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const wasPan = g && g.type === 'pan' && ptrs.size === 1;
    if (g) clearTimeout(g.hold);
    if (g && g.type === 'hold') setCompare(false);
    if (g && g.type === 'paint') healEnd();
    if (g && g.type === 'bpaint') brushEnd();
    ptrs.delete(e.pointerId);
    if (wasPan && !g.moved && performance.now() - g.t < 300) {
      const now = performance.now();
      if (vt.wb) { pickWB(e.clientX, e.clientY); lastTap = 0; }
      else if (now - lastTap < 320 && lastTapPos && Math.hypot(e.clientX - lastTapPos.x, e.clientY - lastTapPos.y) < 30) {
        const sr = stage.getBoundingClientRect(), cx = sr.left + sr.width / 2, cy = sr.top + sr.height / 2;
        if (zoom.s > 1.05) zoom = { s: 1, x: 0, y: 0 };
        else { const ns = 2.5; zoom = { s: ns, x: -(e.clientX - cx) * (ns - 1), y: -(e.clientY - cy) * (ns - 1) }; }
        applyView(); lastTap = 0;
      } else { lastTap = now; lastTapPos = { x: e.clientX, y: e.clientY }; }
    }
    const wasPinch = g && g.type === 'pinch';
    g = null; if (ptrs.size) { start(); if (wasPinch && g && (g.type === 'paint' || g.type === 'bpaint')) { healCancel(); brushEnd(); g = { type: 'none' }; } }
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    if (!master || tab === 'crop') return;
    e.preventDefault();
    const sr = stage.getBoundingClientRect(), cx = sr.left + sr.width / 2, cy = sr.top + sr.height / 2;
    const ns = clamp(zoom.s * Math.exp(-e.deltaY * 0.0015), 1, 14), k = ns / zoom.s;
    zoom.x = (e.clientX - cx) - ((e.clientX - cx) - zoom.x) * k; zoom.y = (e.clientY - cy) - ((e.clientY - cy) - zoom.y) * k;
    zoom.s = ns; if (ns === 1) { zoom.x = 0; zoom.y = 0; }
    applyView();
  }, { passive: false });
})();

/* ------------------------------ thanh truot ------------------------------ */
function fmtVal(v, step, signed) {
  const dec = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  let s = v.toFixed(dec);
  if (signed && v > 0) s = '+' + s;
  if (Number(s) === 0) s = (0).toFixed(dec);
  return s;
}
/* S(nhan, duong dan tham so, min, max, buoc, tuy chon) */
function S(label, path, min, max, step, opt) {
  opt = opt || {};
  const def = opt.def !== undefined ? opt.def : getD(path);
  const el = h('div', 'sl' + (opt.grad ? ' grad' : ''));
  el.innerHTML = '<div class="sl-h"><span class="sl-l"></span><span class="sl-v"></span></div><div class="sl-t"><div class="sl-fill"></div><div class="sl-k"></div></div>';
  $('.sl-l', el).textContent = label;
  const track = $('.sl-t', el), fill = $('.sl-fill', el), knob = $('.sl-k', el), val = $('.sl-v', el);
  if (opt.grad) track.style.setProperty('--bgt', opt.grad);
  const signed = min < 0;
  const show = (v) => {
    const f = (v - min) / (max - min);
    knob.style.left = f * 100 + '%';
    if (signed) { const z = (def - min) / (max - min); fill.style.left = Math.min(f, z) * 100 + '%'; fill.style.width = Math.abs(f - z) * 100 + '%'; }
    else { fill.style.left = '0'; fill.style.width = f * 100 + '%'; }
    val.textContent = opt.fmt ? opt.fmt(v) : fmtVal(v, step, signed);
    el.classList.toggle('mod', Math.abs(v - def) > step / 2);
  };
  const apply = (v) => {
    v = clamp(Math.round(v / step) * step, min, max);
    setP(path, Math.abs(v) < 1e-9 ? 0 : v);
    show(v);
    if (opt.after) opt.after(v);
    requestRender();
  };
  show(getP(path));
  let drag = null;
  track.addEventListener('pointerdown', (e) => {
    const w = track.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, v: getP(path), w: w.width, on: false, id: e.pointerId };
    if (e.pointerType === 'mouse') { drag.on = true; sliderHold(true); track.setPointerCapture(e.pointerId); drag.v = min + clamp((e.clientX - w.left) / w.width, 0, 1) * (max - min); drag.x = e.clientX; apply(drag.v); }
  });
  track.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) { drag.on = true; sliderHold(true); drag.x = e.clientX; track.setPointerCapture(e.pointerId); }
      return;
    }
    apply(drag.v + (e.clientX - drag.x) / drag.w * (max - min));
  });
  const end = () => { if (drag && drag.on) commit(); drag = null; sliderHold(false); };
  track.addEventListener('pointerup', end); track.addEventListener('pointercancel', () => { drag = null; sliderHold(false); });
  let lt = 0;
  $('.sl-h', el).addEventListener('pointerdown', () => {   // chạm đúp vào nhãn = về mặc định
    const n = performance.now();
    if (n - lt < 350) { apply(def); commit(); }
    lt = n;
  });
  return el;
}
function sec(text, right) { const e = h('div', 'sec'); e.appendChild(h('span', '', text)); if (right) e.appendChild(right); return e; }
function seg(items, cur, on) {
  const e = h('div', 'seg');
  items.forEach(([k, t]) => { const b = h('button', k === cur ? 'on' : '', t); b.onclick = () => on(k); e.appendChild(b); });
  return e;
}
function chips(items, cur, on) {
  const e = h('div', 'row');
  items.forEach(([k, t]) => { const b = h('button', 'chip' + (k === cur ? ' on' : ''), t); b.onclick = () => on(k); e.appendChild(b); });
  return e;
}
function toggle(label, on, cb) {
  const e = h('div', 'sw' + (on ? ' on' : ''), '<span></span><i></i>');
  e.firstChild.textContent = label;
  e.onclick = () => cb(!on);
  return e;
}
function resetBtn(text, fn) { const b = h('button', 'chip warn', text); b.onclick = fn; return b; }

/* ------------------------------ cac tab ------------------------------ */
const TEMP_GRAD = 'linear-gradient(90deg,#3b82f6,#9db8d8 50%,#e8a82a)';
const TINT_GRAD = 'linear-gradient(90deg,#3fb950,#9a9a9a 50%,#e255c4)';

function panelLight(f) {
  const auto = h('button', 'chip', '✦ Tự động'); auto.onclick = autoAdjust;
  f.appendChild(sec('Ánh sáng', auto));
  f.appendChild(S('Phơi sáng', 'exposure', -5, 5, 0.01));
  f.appendChild(S('Tương phản', 'contrast', -100, 100, 1));
  f.appendChild(S('Vùng sáng', 'highlights', -100, 100, 1));
  f.appendChild(S('Vùng tối', 'shadows', -100, 100, 1));
  f.appendChild(S('Điểm trắng', 'whites', -100, 100, 1));
  f.appendChild(S('Điểm đen', 'blacks', -100, 100, 1));
  f.appendChild(sec('Hiện diện'));
  f.appendChild(S('Kết cấu', 'texture', -100, 100, 1));
  f.appendChild(S('Độ rõ', 'clarity', -100, 100, 1));
  f.appendChild(S('Khử mờ sương', 'dehaze', -100, 100, 1));
}

function panelColor(f) {
  f.appendChild(sec('Cân bằng trắng'));
  { const r = h('div', 'row'), a = h('button', 'chip' + (vt.wb ? ' on' : ''), '◎ Chấm cân bằng trắng'), b = h('button', 'chip', 'Tự động'); a.onclick = () => { vt.wb = !vt.wb; if (vt.wb) toast('Chạm vào chỗ xám / trắng trung tính trong ảnh'); renderPanel(); }; b.onclick = autoWB; r.append(a, b); f.appendChild(r); }
  f.appendChild(S('Nhiệt độ màu', 'temp', -100, 100, 1, { grad: TEMP_GRAD }));
  f.appendChild(S('Sắc thái', 'tint', -100, 100, 1, { grad: TINT_GRAD }));
  f.appendChild(sec('Màu sắc'));
  f.appendChild(S('Sống động', 'vibrance', -100, 100, 1));
  f.appendChild(S('Bão hòa', 'saturation', -100, 100, 1));
  f.appendChild(toggle('Ảnh đen trắng', params.bw, (v) => { params.bw = v; commit(); renderPanel(); requestRender(); }));
  f.appendChild(sec('Trộn màu (HSL)'));
  const names = { h: 'Sắc độ', s: 'Bão hòa', l: 'Độ sáng' };
  f.appendChild(seg([['h', 'Sắc độ'], ['s', 'Bão hòa'], ['l', 'Độ sáng']], sub.hsl, (k) => { sub.hsl = k; renderPanel(); }));
  if (params.bw) f.appendChild(h('div', 'note', 'Đang ở chế độ đen trắng: "Độ sáng" quyết định mỗi màu sáng hay tối khi chuyển sang xám.'));
  for (let i = 0; i < 8; i++) {
    const k = sub.hsl, c = HSL_COLORS[i];
    let grad;
    if (k === 'h') grad = 'linear-gradient(90deg,' + HSL_COLORS[(i + 7) % 8] + ',' + c + ',' + HSL_COLORS[(i + 1) % 8] + ')';
    else if (k === 's') grad = 'linear-gradient(90deg,#808080,' + c + ')';
    else grad = 'linear-gradient(90deg,#000,' + c + ',#fff)';
    f.appendChild(S(HSL_BANDS[i] + ' · ' + names[k], 'hsl.' + k + '.' + i, -100, 100, 1, { grad }));
  }
  f.appendChild(h('div', 'row')).appendChild(resetBtn('Đặt lại phần trộn màu', () => { params.hsl = clone(DEF.hsl); commit(); renderPanel(); requestRender(); }));
}

/* Banh xe mau */
function wheelInit(canvas, zone) {
  const size = 200, dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = size * dpr; canvas.height = size * dpr;
  const g = canvas.getContext('2d'), W = canvas.width, R = W / 2 - 4 * dpr;
  const img = g.createImageData(W, W);
  const hsv = (hh, s, v) => { const i = Math.floor(hh * 6), fr = hh * 6 - i, p = v * (1 - s), q = v * (1 - fr * s), t = v * (1 - (1 - fr) * s); return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6]; };
  function draw() {
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const dx = x - W / 2 + 0.5, dy = y - W / 2 + 0.5, r = Math.hypot(dx, dy), o = (y * W + x) * 4;
      if (r > R) { img.data[o + 3] = 0; continue; }
      let a = Math.atan2(dx, -dy) / (2 * Math.PI); if (a < 0) a += 1;
      const c = hsv(a, r / R, 0.92);
      img.data[o] = c[0] * 255; img.data[o + 1] = c[1] * 255; img.data[o + 2] = c[2] * 255;
      img.data[o + 3] = r > R - 1.2 ? 160 : 255;
    }
    g.putImageData(img, 0, 0);
    const z = params.grade[zone], ang = z.h / 360 * 2 * Math.PI, rr = z.s / 100 * R;
    const px = W / 2 + Math.sin(ang) * rr, py = W / 2 - Math.cos(ang) * rr;
    g.lineWidth = 2.5 * dpr; g.strokeStyle = '#fff'; g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath(); g.arc(px, py, 9 * dpr, 0, 7); g.fill(); g.stroke();
  }
  function setFrom(e) {
    const r = canvas.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    const R2 = r.width / 2 - 2;
    let a = Math.atan2(dx, -dy) / (2 * Math.PI) * 360; if (a < 0) a += 360;
    const z = params.grade[zone];
    z.h = Math.round(a); z.s = Math.round(clamp(Math.hypot(dx, dy) / R2, 0, 1) * 100);
    draw(); requestRender();
    const he = $('#gH'), se = $('#gS');
    if (he) he.dispatchEvent(new CustomEvent('sync')); if (se) se.dispatchEvent(new CustomEvent('sync'));
  }
  let on = false;
  canvas.onpointerdown = (e) => { on = true; canvas.setPointerCapture(e.pointerId); setFrom(e); };
  canvas.onpointermove = (e) => { if (on) setFrom(e); };
  canvas.onpointerup = canvas.onpointercancel = () => { if (on) { on = false; commit(); } };
  draw();
  return draw;
}
function panelGrade(f) {
  f.appendChild(sec('Phối màu theo vùng sáng'));
  f.appendChild(seg([['sh', 'Vùng tối'], ['mid', 'Trung tính'], ['hi', 'Vùng sáng']], sub.zone, (k) => { sub.zone = k; renderPanel(); }));
  const w = h('div', 'cwrap'); const c = h('canvas'); c.id = 'wheelCv'; w.appendChild(c); f.appendChild(w);
  const redraw = wheelInit(c, sub.zone);
  const z = 'grade.' + sub.zone;
  const hue = S('Sắc độ', z + '.h', 0, 360, 1, { grad: 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)', after: redraw });
  const sat = S('Cường độ', z + '.s', 0, 100, 1, { after: redraw });
  hue.id = 'gH'; sat.id = 'gS';
  const syncS = (el, path, min, max, step) => el.addEventListener('sync', () => {
    const v = getP(path); const f2 = (v - min) / (max - min);
    $('.sl-k', el).style.left = f2 * 100 + '%'; $('.sl-fill', el).style.width = f2 * 100 + '%'; $('.sl-v', el).textContent = String(Math.round(v));
  });
  syncS(hue, z + '.h', 0, 360, 1); syncS(sat, z + '.s', 0, 100, 1);
  f.appendChild(hue); f.appendChild(sat);
  f.appendChild(S('Độ sáng', z + '.l', -100, 100, 1));
  f.appendChild(sec('Chung'));
  f.appendChild(S('Cân bằng', 'grade.balance', -100, 100, 1));
  f.appendChild(h('div', 'row')).appendChild(resetBtn('Đặt lại phối màu', () => { params.grade = clone(DEF.grade); commit(); renderPanel(); requestRender(); }));
}

/* Duong cong */
function drawCurve() {
  const c = $('#curveCv'); if (!c) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2), css = c.getBoundingClientRect().width || 260;
  if (c.width !== Math.round(css * dpr)) { c.width = Math.round(css * dpr); c.height = c.width; }
  const g = c.getContext('2d'), W = c.width, P = 10 * dpr, S2 = W - 2 * P;
  g.clearRect(0, 0, W, W);
  g.strokeStyle = '#2d2d33'; g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) { const p = P + S2 * i / 4; g.beginPath(); g.moveTo(p, P); g.lineTo(p, P + S2); g.moveTo(P, p); g.lineTo(P + S2, p); g.stroke(); }
  if (lastHist) {
    const k = { rgb: null, r: 0, g: 1, b: 2 }[sub.curve];
    const arrs = k === null ? lastHist : [lastHist[k]];
    let mx = 0; for (const a of arrs) for (let i = 1; i < 255; i++) mx = Math.max(mx, a[i]);
    mx = mx || 1;
    const col = { rgb: 'rgba(200,200,210,.28)', r: 'rgba(255,70,70,.35)', g: 'rgba(60,220,90,.35)', b: 'rgba(80,130,255,.4)' }[sub.curve];
    g.fillStyle = col;
    for (const a of arrs) {
      g.beginPath(); g.moveTo(P, P + S2);
      for (let i = 0; i < 256; i++) g.lineTo(P + S2 * i / 255, P + S2 - Math.min(1, a[i] / mx) * S2 * 0.9);
      g.lineTo(P + S2, P + S2); g.fill();
    }
  }
  g.strokeStyle = '#4a4a52'; g.beginPath(); g.moveTo(P, P + S2); g.lineTo(P + S2, P); g.stroke();
  const pts = params.curve[sub.curve], lut = curveLUT(pts);
  g.strokeStyle = { rgb: '#fff', r: '#ff5a5a', g: '#4cdc6a', b: '#6f9bff' }[sub.curve]; g.lineWidth = 2.2 * dpr;
  g.beginPath();
  for (let i = 0; i < 256; i++) { const x = P + S2 * i / 255, y = P + S2 - lut[i] * S2; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.2 * dpr;
  pts.forEach((p) => { g.beginPath(); g.arc(P + S2 * p[0], P + S2 - S2 * p[1], 6 * dpr, 0, 7); g.fill(); g.stroke(); });
}
function panelCurve(f) {
  f.appendChild(sec('Đường cong tông màu'));
  f.appendChild(chips([['rgb', 'RGB'], ['r', 'Đỏ'], ['g', 'Lục'], ['b', 'Lam']], sub.curve, (k) => { sub.curve = k; renderPanel(); }));
  const w = h('div', 'cwrap'); const c = h('canvas'); c.id = 'curveCv'; w.appendChild(c); f.appendChild(w);
  let drag = -1, lastDown = 0, lastIdx = -1;
  const pos = (e) => {
    const r = c.getBoundingClientRect(), P = 10 / r.width, s = 1 - 2 * P;
    return [(( e.clientX - r.left) / r.width - P) / s, 1 - ((e.clientY - r.top) / r.height - P) / s, r.width * s];
  };
  c.onpointerdown = (e) => {
    const pts = params.curve[sub.curve]; const [x, y, px] = pos(e);
    let best = -1, bd = 22 / px;
    pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = i; } });
    const now = performance.now();
    if (best >= 0 && best === lastIdx && now - lastDown < 350 && best > 0 && best < pts.length - 1) {
      pts.splice(best, 1); lastIdx = -1; drawCurve(); requestRender(); commit(); return;
    }
    lastDown = now;
    if (best < 0 && pts.length < 14) {
      pts.push([clamp(x, 0.01, 0.99), clamp(y, 0, 1)]); pts.sort((a, b) => a[0] - b[0]);
      best = pts.findIndex((p) => p[0] === clamp(x, 0.01, 0.99));
    }
    lastIdx = best; drag = best;
    if (drag >= 0) c.setPointerCapture(e.pointerId);
    drawCurve();
  };
  c.onpointermove = (e) => {
    if (drag < 0) return;
    const pts = params.curve[sub.curve], [x, y] = pos(e), p = pts[drag];
    if (drag > 0 && drag < pts.length - 1) p[0] = clamp(x, pts[drag - 1][0] + 0.01, pts[drag + 1][0] - 0.01);
    p[1] = clamp(y, 0, 1);
    drawCurve(); requestRender();
  };
  c.onpointerup = c.onpointercancel = () => { if (drag >= 0) { drag = -1; commit(); } };
  f.appendChild(h('div', 'note', 'Chạm để thêm điểm, kéo để uốn đường cong, chạm đúp vào điểm để xoá.'));
  const r = h('div', 'row');
  r.appendChild(resetBtn('Đặt lại kênh này', () => { params.curve[sub.curve] = [[0, 0], [1, 1]]; commit(); drawCurve(); requestRender(); }));
  r.appendChild(resetBtn('Đặt lại tất cả', () => { params.curve = clone(DEF.curve); commit(); drawCurve(); requestRender(); }));
  f.appendChild(r);
  f.appendChild(sec('Đường cong thông số'));
  f.appendChild(S('Vùng sáng nhất', 'pcurve.hl', -100, 100, 1));
  f.appendChild(S('Vùng sáng', 'pcurve.li', -100, 100, 1));
  f.appendChild(S('Vùng tối', 'pcurve.da', -100, 100, 1));
  f.appendChild(S('Vùng tối nhất', 'pcurve.sh', -100, 100, 1));
  f.appendChild(S('Ranh giới tối', 'pcurve.s1', 5, 45, 1, { def: 25 }));
  f.appendChild(S('Ranh giới giữa', 'pcurve.s2', 30, 70, 1, { def: 50 }));
  f.appendChild(S('Ranh giới sáng', 'pcurve.s3', 55, 95, 1, { def: 75 }));
  f.appendChild(h('div', 'note', 'Nâng/hạ riêng từng vùng sáng–tối, mượt hơn thanh Vùng sáng/Vùng tối ở tab Ánh sáng.'));
  setTimeout(() => { drawCurve(); scheduleHisto(); }, 0);
}

function panelDetail(f) {
  f.appendChild(sec('Làm nét'));
  f.appendChild(S('Số lượng', 'sharp', 0, 150, 1));
  f.appendChild(S('Bán kính', 'sharpRadius', 0, 100, 1));
  f.appendChild(S('Chi tiết mịn', 'sharpDetail', 0, 100, 1, { def: 50 }));
  f.appendChild(S('Mặt nạ cạnh', 'sharpMask', 0, 100, 1));
  f.appendChild(h('div', 'note', 'Bán kính: lớn hơn = làm nét các chi tiết to. Chi tiết mịn: thấp = bớt viền sáng quanh cạnh. Mặt nạ cạnh: chỉ làm nét đường viền, tránh làm nổi nhiễu vùng phẳng.'));
  f.appendChild(sec('Giảm nhiễu'));
  f.appendChild(S('Độ sáng', 'nrL', 0, 100, 1));
  f.appendChild(S('Giữ chi tiết (sáng)', 'nrLD', 0, 100, 1, { def: 50 }));
  f.appendChild(S('Giữ tương phản (sáng)', 'nrLCo', 0, 100, 1));
  f.appendChild(S('Màu sắc', 'nrC', 0, 100, 1));
  f.appendChild(S('Giữ chi tiết (màu)', 'nrCD', 0, 100, 1, { def: 50 }));
  panelAiDenoise(f);
}
function panelFx(f) {
  f.appendChild(sec('Làm tối góc (vignette)'));
  f.appendChild(S('Lượng', 'vigAmt', -100, 100, 1));
  f.appendChild(S('Điểm giữa', 'vigMid', 0, 100, 1));
  f.appendChild(S('Độ mờ viền', 'vigFeather', 0, 100, 1));
  f.appendChild(S('Độ tròn', 'vigRound', 0, 100, 1));
  f.appendChild(S('Bảo vệ vùng sáng', 'vigHl', 0, 100, 1));
  f.appendChild(sec('Hạt phim'));
  f.appendChild(S('Lượng', 'grain', 0, 100, 1));
  f.appendChild(S('Cỡ hạt', 'grainSize', 0, 100, 1));
  f.appendChild(S('Độ nhám', 'grainRough', 0, 100, 1, { def: 50 }));
}
function panelLens(f) {
  f.appendChild(sec('Méo hình'));
  f.appendChild(S('Sửa méo', 'lens.dist', -100, 100, 1));
  f.appendChild(h('div', 'note', 'Kéo sang phải để sửa méo ống kính góc rộng (hình phồng), sang trái để sửa méo ngược. Nếu viền ảnh bị hở, tăng Phóng to bên dưới.'));
  f.appendChild(S('Phóng to', 'lens.scale', 50, 150, 1, { def: 100 }));
  f.appendChild(sec('Phối cảnh (giữ thẳng đứng)'));
  f.appendChild(S('Dọc', 'lens.vert', -100, 100, 1));
  f.appendChild(S('Ngang', 'lens.horiz', -100, 100, 1));
  f.appendChild(h('div', 'note', 'Dọc: chỉnh tòa nhà bị đổ khi chụp ngước lên. Ngang: chỉnh khi chụp chéo.'));
  f.appendChild(sec('Viền màu'));
  f.appendChild(S('Đỏ / Lục lam', 'lens.caRC', -100, 100, 1));
  f.appendChild(S('Lam / Vàng', 'lens.caBY', -100, 100, 1));
  f.appendChild(S('Khử viền tím / xanh', 'lens.defringe', 0, 100, 1));
  f.appendChild(h('div', 'note', 'Dùng khi thấy viền đỏ/xanh quanh các cạnh tương phản cao, nhất là ở góc ảnh (phóng to xem rõ hơn).'));
  const r = h('div', 'row'); r.appendChild(resetBtn('Đặt lại ống kính', () => { params.lens = clone(DEF.lens); commit(); renderPanel(); requestRender(); })); f.appendChild(r);
}

/* ------------------------------ cat / xoay ------------------------------ */
const ASPECTS = [['free', 'Tự do'], ['orig', 'Gốc'], ['1:1', '1:1'], ['4:5', '4:5'], ['5:4', '5:4'], ['3:4', '3:4'], ['4:3', '4:3'], ['2:3', '2:3'], ['3:2', '3:2'], ['9:16', '9:16'], ['16:9', '16:9']];
/* Khung mau dang mang xa hoi: [id, ten, rong, cao] (kich thuoc de nghi, px) */
const SOCIAL = [
  ['Facebook', [['fb-sq', 'Bài đăng vuông', 1080, 1080], ['fb-pt', 'Bài đăng dọc', 1080, 1350], ['fb-ls', 'Ảnh/link ngang', 1200, 630], ['fb-st', 'Story / Reels', 1080, 1920], ['fb-cv', 'Ảnh bìa', 820, 312], ['fb-ev', 'Ảnh sự kiện', 1920, 1005], ['fb-av', 'Ảnh đại diện', 720, 720]]],
  ['Instagram', [['ig-sq', 'Bài vuông', 1080, 1080], ['ig-pt', 'Bài dọc 4:5', 1080, 1350], ['ig-gr', 'Lưới 3:4', 1080, 1440], ['ig-ls', 'Bài ngang', 1080, 566], ['ig-st', 'Story / Reels', 1080, 1920]]],
  ['TikTok', [['tt-vd', 'Toàn màn hình 9:16', 1080, 1920], ['tt-34', 'Ảnh 3:4', 1080, 1440], ['tt-sq', 'Ảnh vuông', 1080, 1080], ['tt-av', 'Ảnh đại diện', 720, 720]]],
  ['YouTube', [['yt-th', 'Thumbnail', 1280, 720], ['yt-bn', 'Ảnh bìa kênh', 2560, 1440], ['yt-sh', 'Shorts', 1080, 1920], ['yt-av', 'Ảnh đại diện', 800, 800]]],
  ['X · LinkedIn · Pinterest', [['x-po', 'X: ảnh bài', 1600, 900], ['x-cv', 'X: ảnh bìa', 1500, 500], ['li-po', 'LinkedIn: bài', 1200, 627], ['li-cv', 'LinkedIn: ảnh bìa', 1584, 396], ['pi-pn', 'Pinterest: Pin', 1000, 1500]]],
  ['Ảnh in / thẻ', [['pr-34', 'Ảnh thẻ 3×4', 600, 800], ['pr-46', 'Ảnh 4×6 cm', 800, 1200], ['pr-1015', '10×15 cm', 1200, 1800], ['pr-1318', '13×18 cm', 1300, 1800], ['pr-2030', '20×30 cm', 2000, 3000]]]
];
const SOC = {}; SOCIAL.forEach(([g, l]) => l.forEach(([id, n, w, h2]) => { SOC[id] = { id, name: n, w, h: h2, group: g }; }));
function frame() { return frameSize(eng.sw, eng.sh, params.geo.rot); }
function aspectValue(key) {
  if (key === 'free') return null;
  const [fw, fh] = frame();
  if (key === 'orig') return fw / fh;
  if (key.indexOf('s:') === 0) { const p = SOC[key.slice(2)]; return p ? p.w / p.h : null; }
  const [a, b] = key.split(':').map(Number); return a / b;
}
function applyAspect(key) {
  const g = params.geo; g.aspect = key;
  const ar = aspectValue(key);
  if (ar) { const [fw, fh] = frame(); g.crop = maxCropForAspect(g, fw, fh, ar); }
  commit(); renderPanel(); requestRender();
}
function swapAspect() {
  const g = params.geo, ar = aspectValue(g.aspect);
  if (!ar) { const [fw, fh] = frame(); const c = g.crop; g.crop = fitCrop(g, fw, fh); const r2 = (c.h * fh) / (c.w * fw); g.crop = maxCropForAspect(g, fw, fh, r2); g.aspect = 'free'; }
  else {
    // doi ty le: dung so thap phan dang a:b (nhan 1000 de giu do chinh xac)
    const inv = 1 / ar; g.aspect = Math.round(inv * 1000) + ':1000';
    const [fw, fh] = frame(); g.crop = maxCropForAspect(g, fw, fh, inv);
  }
  commit(); renderPanel(); layout(); requestRender();
}
function rotate(dir) {
  const g = params.geo; g.rot = (g.rot + dir + 4) % 4; g.crop = { cx: 0.5, cy: 0.5, w: 1, h: 1 };
  const [fw, fh] = frame(); g.crop = fitCrop(g, fw, fh);
  if (g.aspect !== 'free') { const ar = aspectValue(g.aspect); if (ar) g.crop = maxCropForAspect(g, fw, fh, ar); }
  commit(); layout(); renderPanel(); requestRender();
}
function flip(axis) {
  const g = params.geo;
  if (axis === 'x') { g.flipX = !g.flipX; g.crop.cx = 1 - g.crop.cx; } else { g.flipY = !g.flipY; g.crop.cy = 1 - g.crop.cy; }
  commit(); requestRender();
}
function panelCrop(f) {
  f.appendChild(sec('Tỉ lệ khung'));
  f.appendChild(chips(ASPECTS, params.geo.aspect, applyAspect));
  const sw = h('div', 'row'); sw.style.marginTop = '8px';
  const swb = h('button', 'chip', '⟳ Đổi ngang ⇄ dọc'); swb.onclick = () => swapAspect(); sw.appendChild(swb); f.appendChild(sw);
  f.appendChild(sec('Khung mẫu mạng xã hội'));
  const cur = params.geo.aspect.indexOf('s:') === 0 ? SOC[params.geo.aspect.slice(2)] : null;
  SOCIAL.forEach(([g, l]) => {
    f.appendChild(h('div', 'note', g)).style.margin = '10px 0 4px';
    f.appendChild(chips(l.map(([id, n, w, h2]) => ['s:' + id, n]), params.geo.aspect, applyAspect));
  });
  if (cur) f.appendChild(h('div', 'note', 'Đang chọn: ' + cur.group + ' – ' + cur.name + ' (' + cur.w + '×' + cur.h + ' px). Khi lưu ảnh sẽ có sẵn tuỳ chọn xuất đúng cỡ này.'));
  f.appendChild(sec('Xoay & lật'));
  const r = h('div', 'row');
  [['↺ Xoay trái', () => rotate(-1)], ['↻ Xoay phải', () => rotate(1)], ['⇋ Lật ngang', () => flip('x')], ['⇵ Lật dọc', () => flip('y')]].forEach(([t, fn]) => { const b = h('button', 'chip', t); b.onclick = fn; r.appendChild(b); });
  f.appendChild(r);
  f.appendChild(S('Căn thẳng', 'geo.angle', -30, 30, 0.1, {
    fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '°',
    after: () => {
      const g = params.geo, [fw, fh] = frame();
      const ar = aspectValue(g.aspect) || (g.crop.w * fw) / (g.crop.h * fh);
      g.crop = maxCropForAspect(g, fw, fh, ar); layout();
    }
  }));
  const rr = h('div', 'row'); rr.style.marginTop = '8px';
  rr.appendChild(resetBtn('Đặt lại khung cắt', () => { params.geo = clone(DEF.geo); commit(); renderPanel(); layout(); requestRender(); }));
  f.appendChild(rr);
  f.appendChild(h('div', 'note', 'Kéo các góc/cạnh của khung trên ảnh để cắt. Chạm giữ khung để di chuyển.'));
}

/* ------------------------------ lop phu (khung cat, mat na) ------------------------------ */
const NS = 'http://www.w3.org/2000/svg';
function se(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function uvRect() {
  const F = fitSize(), w = F.w * zoom.s, h = F.h * zoom.s;
  return { x: F.sw / 2 + zoom.x - w / 2, y: F.sh / 2 + zoom.y - h / 2, w, h };
}
let odrag = null;
function drawOverlay() {
  overlay.innerHTML = '';
  if (!master || showBefore) return;
  drawProbeMark();
  if (tab === 'crop') drawCropOverlay();
  else if (tab === 'mask') { drawMaskOverlay(); drawBrushRing(); }
  else if (tab === 'heal') drawHealOverlay();
}
function handle(parent, cx, cy, key, r) {
  const g = se('g', {}, parent);
  se('circle', { cx, cy, r: 22, fill: 'transparent', class: 'hit', 'data-h': key }, g);
  se('circle', { cx, cy, r: r || 8, fill: '#fff', stroke: 'rgba(0,0,0,.6)', 'stroke-width': 1.5, 'pointer-events': 'none' }, g);
}
function drawCropOverlay() {
  const R = uvRect(), c = params.geo.crop;
  const x = R.x + (c.cx - c.w / 2) * R.w, y = R.y + (c.cy - c.h / 2) * R.h, w = c.w * R.w, hh = c.h * R.h;
  se('path', { d: 'M' + R.x + ' ' + R.y + 'h' + R.w + 'v' + R.h + 'h' + (-R.w) + 'z M' + x + ' ' + y + 'v' + hh + 'h' + w + 'v' + (-hh) + 'h' + (-w) + 'z', fill: 'rgba(0,0,0,.62)', 'fill-rule': 'evenodd', 'pointer-events': 'none' }, overlay);
  for (let i = 1; i < 3; i++) {
    se('line', { x1: x + w * i / 3, y1: y, x2: x + w * i / 3, y2: y + hh, stroke: 'rgba(255,255,255,.35)', 'stroke-width': 1 }, overlay);
    se('line', { x1: x, y1: y + hh * i / 3, x2: x + w, y2: y + hh * i / 3, stroke: 'rgba(255,255,255,.35)', 'stroke-width': 1 }, overlay);
  }
  se('rect', { x, y, width: w, height: hh, fill: 'transparent', stroke: '#fff', 'stroke-width': 1.5, class: 'hit', 'data-h': 'move', style: 'cursor:move' }, overlay);
  const L = 22;
  const corner = (cx, cy, dx, dy, key) => {
    se('path', { d: 'M' + (cx + dx * L) + ' ' + cy + 'L' + cx + ' ' + cy + 'L' + cx + ' ' + (cy + dy * L), fill: 'none', stroke: '#fff', 'stroke-width': 4, 'stroke-linecap': 'square', 'pointer-events': 'none' }, overlay);
    se('circle', { cx: cx + dx * 4, cy: cy + dy * 4, r: 26, fill: 'transparent', class: 'hit', 'data-h': key }, overlay);
  };
  corner(x, y, 1, 1, 'tl'); corner(x + w, y, -1, 1, 'tr'); corner(x, y + hh, 1, -1, 'bl'); corner(x + w, y + hh, -1, -1, 'br');
  const edge = (cx, cy, vertical, key) => {
    se('rect', { x: vertical ? cx - 3 : cx - 14, y: vertical ? cy - 14 : cy - 3, width: vertical ? 6 : 28, height: vertical ? 28 : 6, rx: 3, fill: '#fff', 'pointer-events': 'none' }, overlay);
    se('circle', { cx, cy, r: 20, fill: 'transparent', class: 'hit', 'data-h': key }, overlay);
  };
  edge(x + w / 2, y, false, 't'); edge(x + w / 2, y + hh, false, 'b'); edge(x, y + hh / 2, true, 'l'); edge(x + w, y + hh / 2, true, 'r');
}
function cropDrag(e, key) {
  const R = uvRect(), g = params.geo, [fw, fh] = frame();
  const start = clone(g.crop), u0 = (e.clientX - stage.getBoundingClientRect().left - R.x) / R.w, v0 = (e.clientY - stage.getBoundingClientRect().top - R.y) / R.h;
  const lockAr = aspectValue(g.aspect);
  odrag = {
    move(ev) {
      const sr = stage.getBoundingClientRect();
      const u = (ev.clientX - sr.left - R.x) / R.w, v = (ev.clientY - sr.top - R.y) / R.h;
      let next;
      if (key === 'move') {
        const dx = u - u0, dy = v - v0;
        let lo = 0, hi = 1, best = null;
        const tryT = (t) => ({ cx: start.cx + dx * t, cy: start.cy + dy * t, w: start.w, h: start.h });
        const gg = clone(g); gg.crop = tryT(1);
        if (cropInside(gg, fw, fh)) best = gg.crop;
        else { for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; gg.crop = tryT(m); if (cropInside(gg, fw, fh)) lo = m; else hi = m; } best = tryT(lo); }
        next = best;
      } else {
        let l = start.cx - start.w / 2, r = start.cx + start.w / 2, t = start.cy - start.h / 2, b = start.cy + start.h / 2;
        const uc = clamp(u, 0, 1), vc = clamp(v, 0, 1), minS = 0.04;
        if (key.includes('l')) l = Math.min(uc, r - minS);
        if (key.includes('r')) r = Math.max(uc, l + minS);
        if (key.includes('t')) t = Math.min(vc, b - minS);
        if (key.includes('b')) b = Math.max(vc, t + minS);
        if (lockAr) {
          const horiz = key.includes('l') || key.includes('r'), vert = key.includes('t') || key.includes('b');
          if (horiz) {
            const nw = r - l, nh = nw * fw / (lockAr * fh);
            if (vert) { if (key.includes('t')) t = b - nh; else b = t + nh; }
            else { const cyy = (t + b) / 2; t = cyy - nh / 2; b = cyy + nh / 2; }
          } else {
            const nh = b - t, nw = nh * lockAr * fh / fw, cxx = (l + r) / 2;
            l = cxx - nw / 2; r = cxx + nw / 2;
          }
        }
        next = { cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
        if (next.w > 1.0001 || next.h > 1.0001 || l < -1e-4 || t < -1e-4 || r > 1.0001 || b > 1.0001) next = null;
        else { const gg = clone(g); gg.crop = next; if (!cropInside(gg, fw, fh)) next = null; }
      }
      if (next) { g.crop = next; if (!lockAr) g.aspect = 'free'; drawOverlay(); requestRender(); }
    },
    end() { commit(); renderPanel(); }
  };
}

/* mat na cuc bo */
const MASK_ADJ = [['Phơi sáng', 'exposure', -3, 3, 0.01], ['Tương phản', 'contrast', -100, 100, 1], ['Vùng sáng', 'highlights', -100, 100, 1], ['Vùng tối', 'shadows', -100, 100, 1], ['Nhiệt độ màu', 'temp', -100, 100, 1], ['Bão hòa', 'saturation', -100, 100, 1], ['Độ rõ', 'clarity', -100, 100, 1]];
/* day du cac thanh chinh cho moi mat na (giong thanh chinh toan anh) */
const ADJ_KEYS = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'vibrance', 'saturation', 'texture', 'clarity', 'dehaze', 'sharp', 'nrL', 'nrC'];
function newAdj() { const a = {}; ADJ_KEYS.forEach((k) => { a[k] = 0; }); a.hsl = clone(DEF.hsl); return a; }
function ensureAdj(m) { if (!m.adj) m.adj = {}; ADJ_KEYS.forEach((k) => { if (m.adj[k] == null) m.adj[k] = 0; }); if (!m.adj.hsl) m.adj.hsl = clone(DEF.hsl); }
function skinFix(m, kind) {
  const a = m.adj, add = (arr, i, v) => { arr[i] = clamp(arr[i] + v, -100, 100); };
  if (kind === 'bright') { a.exposure = clamp(a.exposure + 0.15, -3, 3); add(a.hsl.l, 0, 12); add(a.hsl.l, 1, 18); }
  else if (kind === 'smooth') { a.texture = clamp(a.texture - 35, -100, 100); a.clarity = clamp(a.clarity - 20, -100, 100); a.nrL = clamp(a.nrL + 35, 0, 100); }
  else if (kind === 'warm') { add(a.hsl.h, 1, -6); add(a.hsl.s, 0, 8); add(a.hsl.s, 1, 6); }
  else if (kind === 'calm') { add(a.hsl.s, 0, -18); add(a.hsl.h, 0, 5); add(a.hsl.l, 0, 6); }
  commit(); renderPanel(); requestRender();
}
function maskAdjPanel(f, i, m) {
  ensureAdj(m);
  const P = (k) => 'masks.' + i + '.adj.' + k;
  f.appendChild(seg([['light', 'Ánh sáng'], ['color', 'Màu & da'], ['detail', 'Chi tiết & nhiễu']], sub.mgrp || 'light', (k) => { sub.mgrp = k; renderPanel(); }));
  const g = sub.mgrp || 'light', D = { def: 0 };
  if (g === 'light') {
    f.appendChild(S('Phơi sáng', P('exposure'), -3, 3, 0.01, D));
    [['Tương phản', 'contrast'], ['Vùng sáng', 'highlights'], ['Vùng tối', 'shadows'], ['Điểm trắng', 'whites'], ['Điểm đen', 'blacks']].forEach(([t, k]) => f.appendChild(S(t, P(k), -100, 100, 1, D)));
  } else if (g === 'color') {
    f.appendChild(sec('Màu da nhanh'));
    const r = h('div', 'row');
    [['Sáng da', 'bright'], ['Mịn da', 'smooth'], ['Hồng hào', 'warm'], ['Bớt đỏ', 'calm']].forEach(([t, k]) => { const b = h('button', 'chip', t); b.onclick = () => skinFix(m, k); r.appendChild(b); });
    f.appendChild(r);
    f.appendChild(sec('Màu sắc'));
    [['Nhiệt độ màu', 'temp', TEMP_GRAD], ['Sắc thái', 'tint', TINT_GRAD]].forEach(([t, k, gr]) => f.appendChild(S(t, P(k), -100, 100, 1, { def: 0, grad: gr })));
    f.appendChild(S('Sống động', P('vibrance'), -100, 100, 1, D));
    f.appendChild(S('Bão hòa', P('saturation'), -100, 100, 1, D));
    f.appendChild(sec('Trộn màu (HSL) — chỉnh riêng màu da, tóc, quần áo…'));
    const names = { h: 'Sắc độ', s: 'Bão hòa', l: 'Độ sáng' };
    f.appendChild(seg([['h', 'Sắc độ'], ['s', 'Bão hòa'], ['l', 'Độ sáng']], sub.hsl, (k) => { sub.hsl = k; renderPanel(); }));
    for (let j = 0; j < 8; j++) {
      const k = sub.hsl, c = HSL_COLORS[j];
      let grad;
      if (k === 'h') grad = 'linear-gradient(90deg,' + HSL_COLORS[(j + 7) % 8] + ',' + c + ',' + HSL_COLORS[(j + 1) % 8] + ')';
      else if (k === 's') grad = 'linear-gradient(90deg,#808080,' + c + ')';
      else grad = 'linear-gradient(90deg,#000,' + c + ',#fff)';
      f.appendChild(S(HSL_BANDS[j] + ' · ' + names[k], P('hsl.' + k + '.' + j), -100, 100, 1, { def: 0, grad }));
    }
  } else {
    f.appendChild(sec('Chi tiết'));
    f.appendChild(S('Kết cấu', P('texture'), -100, 100, 1, D));
    f.appendChild(S('Độ rõ', P('clarity'), -100, 100, 1, D));
    f.appendChild(S('Khử sương', P('dehaze'), -100, 100, 1, D));
    f.appendChild(S('Làm nét', P('sharp'), 0, 100, 1, D));
    f.appendChild(sec('Giảm nhiễu (offline, ngay trên máy)'));
    f.appendChild(S('Nhiễu độ sáng', P('nrL'), 0, 100, 1, D));
    f.appendChild(S('Nhiễu màu', P('nrC'), 0, 100, 1, D));
  }
}
function newMask(type) {
  const adj = newAdj();
  if (type === 'lin') return { type, x0: 0.5, y0: 0.15, x1: 0.5, y1: 0.55, invert: false, adj: Object.assign(adj, { exposure: -0.6 }) };
  return { type: 'rad', cx: 0.5, cy: 0.5, rx: 0.28, ry: 0.28, feather: 0.55, invert: false, adj: Object.assign(adj, { exposure: 0.6 }) };
}
function panelMask(f) {
  f.appendChild(sec('Chỉnh sửa cục bộ'));
  const r = h('div', 'row');
  const a1 = h('button', 'chip', '+ Dải chuyển'), a2 = h('button', 'chip', '+ Hình tròn');
  const add = (t) => { if (params.masks.length >= 4) { toast('Tối đa 4 mặt nạ'); return; } params.masks.push(newMask(t)); sub.mask = params.masks.length - 1; commit(); renderPanel(); requestRender(); };
  a1.onclick = () => add('lin'); a2.onclick = () => add('rad');
  r.append(a1, a2); f.appendChild(r);
  const r2 = h('div', 'row'); r2.style.marginTop = '6px';
  const a3 = h('button', 'chip', '+ Chủ thể (AI)'), a4 = h('button', 'chip', '+ Hậu cảnh (AI)'), a5 = h('button', 'chip on', '+ Cọ tô');
  a3.onclick = () => addAiMask('subject'); a4.onclick = () => addAiMask('bg'); a5.onclick = () => addBrushMask();
  r2.append(a5, a3, a4); f.appendChild(r2);
  if (!params.masks.length) { f.appendChild(h('div', 'note', 'AI tự tách chủ thể hoặc hậu cảnh để chỉnh riêng. Hoặc thêm "Dải chuyển" (làm tối/sáng bầu trời, nền…) hoặc "Hình tròn" (làm sáng chủ thể, tối viền…), rồi kéo các chấm trên ảnh để đặt vị trí.')); return; }
  if (sub.mask >= params.masks.length || sub.mask < 0) sub.mask = 0;
  const items = params.masks.map((m, i) => [i, (m.type === 'ai' ? (m.kind === 'brush' ? 'Cọ ' : m.kind === 'bg' ? 'Hậu cảnh ' : 'Chủ thể ') : m.type === 'lin' ? 'Dải ' : 'Tròn ') + (i + 1)]);
  f.appendChild(h('div', '', '')).style.height = '8px';
  f.appendChild(chips(items, sub.mask, (i) => { sub.mask = i; renderPanel(); drawOverlay(); }));
  const i = sub.mask, m = params.masks[i];
  if (isBrushMask(m)) brushPanel(f, m, i);
  f.appendChild(sec('Điều chỉnh trong vùng chọn'));
  maskAdjPanel(f, i, m);
  if (m.type === 'ai') aiMaskPanel(f, m, i);
  if (m.type === 'rad') f.appendChild(S('Độ mờ viền', 'masks.' + i + '.feather', 0, 1, 0.01, { def: 0.55, fmt: (v) => Math.round(v * 100) + '', after: () => drawOverlay() }));
  f.appendChild(toggle('Đảo vùng chọn', m.invert, (v) => { m.invert = v; commit(); renderPanel(); requestRender(); }));
  const rr = h('div', 'row');
  rr.appendChild(resetBtn('Xoá mặt nạ này', () => { params.masks.splice(i, 1); sub.mask = Math.min(sub.mask, params.masks.length - 1); commit(); renderPanel(); requestRender(); }));
  f.appendChild(rr);
}
function drawMaskOverlay() {
  const m = params.masks[sub.mask]; if (!m || m.type === 'ai') return;
  const R = uvRect();
  const X = (u) => R.x + u * R.w, Y = (v) => R.y + v * R.h;
  if (m.type === 'lin') {
    const x0 = X(m.x0), y0 = Y(m.y0), x1 = X(m.x1), y1 = Y(m.y1);
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, E = Math.max(R.w, R.h) * 2;
    const ln = (x, y, col, dash) => se('line', { x1: x - nx * E, y1: y - ny * E, x2: x + nx * E, y2: y + ny * E, stroke: col, 'stroke-width': 2, 'stroke-dasharray': dash || '', 'pointer-events': 'none' }, overlay);
    ln(x0, y0, '#fff'); ln(x1, y1, 'rgba(255,255,255,.7)', '6 5');
    se('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: 'rgba(255,255,255,.6)', 'stroke-width': 1.5, 'pointer-events': 'none' }, overlay);
    handle(overlay, x0, y0, 'p0', 9); handle(overlay, x1, y1, 'p1', 7);
  } else {
    const cx = X(m.cx), cy = Y(m.cy), rx = m.rx * R.w, ry = m.ry * R.h;
    se('ellipse', { cx, cy, rx, ry, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'pointer-events': 'none' }, overlay);
    se('ellipse', { cx, cy, rx: rx * (1 - m.feather), ry: ry * (1 - m.feather), fill: 'none', stroke: 'rgba(255,255,255,.6)', 'stroke-width': 1.5, 'stroke-dasharray': '5 5', 'pointer-events': 'none' }, overlay);
    handle(overlay, cx, cy, 'c', 9); handle(overlay, cx + rx, cy, 'rx', 7); handle(overlay, cx, cy + ry, 'ry', 7);
  }
}
function maskDrag(e, key) {
  const m = params.masks[sub.mask]; if (!m) return;
  odrag = {
    move(ev) {
      const sr = stage.getBoundingClientRect(), R = uvRect();
      const u = clamp((ev.clientX - sr.left - R.x) / R.w, 0, 1), v = clamp((ev.clientY - sr.top - R.y) / R.h, 0, 1);
      if (key === 'p0') { m.x0 = u; m.y0 = v; } else if (key === 'p1') { m.x1 = u; m.y1 = v; }
      else if (key === 'c') { m.cx = u; m.cy = v; }
      else if (key === 'rx') m.rx = Math.max(0.02, Math.abs(u - m.cx));
      else if (key === 'ry') m.ry = Math.max(0.02, Math.abs(v - m.cy));
      drawOverlay(); requestRender();
    },
    end() { commit(); }
  };
}
overlay.addEventListener('pointerdown', (e) => {
  const t = e.target.closest('.hit'); if (!t) return;
  e.preventDefault(); e.stopPropagation();
  const key = t.getAttribute('data-h');
  if (tab === 'crop') cropDrag(e, key); else if (tab === 'mask') maskDrag(e, key);
  if (!odrag) return;
  const mv = (ev) => odrag && odrag.move(ev);
  const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); const d = odrag; odrag = null; d && d.end(); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
});

/* ------------------------------ cai san ------------------------------ */
function sparse(o) { const a = [0, 0, 0, 0, 0, 0, 0, 0]; for (const k in o) a[k] = o[k]; return a; }
const HI = (h2, s2, l2) => ({ h: sparse(h2 || {}), s: sparse(s2 || {}), l: sparse(l2 || {}) });
const PRESETS = [
  { name: 'Gốc', p: {} },
  { name: 'Tươi sáng', p: { exposure: 0.25, contrast: 12, highlights: -20, shadows: 25, vibrance: 25, saturation: 4, clarity: 10 } },
  { name: 'Rực rỡ', p: { contrast: 20, vibrance: 40, saturation: 14, clarity: 15, whites: 10, blacks: -10 } },
  { name: 'Điện ảnh', p: { contrast: 16, highlights: -25, shadows: 10, saturation: -6, blacks: 6, vigAmt: -16, grain: 12, grade: { sh: { h: 195, s: 38, l: 0 }, mid: { h: 30, s: 8, l: 0 }, hi: { h: 38, s: 34, l: 0 }, balance: 0 }, curve: { rgb: [[0, 0.04], [0.5, 0.5], [1, 0.97]] } } },
  { name: 'Phim mờ', p: { contrast: -12, blacks: 30, shadows: 15, saturation: -10, vibrance: 10, curve: { rgb: [[0, 0.1], [0.25, 0.27], [0.75, 0.78], [1, 0.95]] } } },
  { name: 'Vintage', p: { temp: 18, tint: 6, contrast: -8, saturation: -22, highlights: -15, blacks: 22, grain: 28, vigAmt: -24, curve: { rgb: [[0, 0.08], [1, 0.94]] } } },
  { name: 'Hoàng hôn', p: { temp: 34, tint: 6, exposure: 0.1, highlights: -25, vibrance: 30, saturation: 5, hsl: HI({}, { 1: 20, 2: 15 }, {}), grade: { sh: { h: 260, s: 10, l: 0 }, mid: { h: 30, s: 0, l: 0 }, hi: { h: 30, s: 28, l: 0 }, balance: 0 } } },
  { name: 'Lạnh xanh', p: { temp: -30, tint: -4, contrast: 10, saturation: -5, clarity: 10, grade: { sh: { h: 215, s: 24, l: 0 }, mid: { h: 200, s: 0, l: 0 }, hi: { h: 200, s: 0, l: 0 }, balance: 0 } } },
  { name: 'Chân dung', p: { exposure: 0.15, contrast: -8, highlights: -10, shadows: 12, clarity: -15, texture: -20, vibrance: 10, hsl: HI({}, { 0: -5, 1: -8 }, { 1: 15 }) } },
  { name: 'Phong cảnh', p: { contrast: 14, highlights: -35, shadows: 30, whites: 12, blacks: -12, clarity: 25, dehaze: 18, vibrance: 30, saturation: 8, hsl: HI({}, { 3: 10, 4: 10, 5: 15 }, {}) } },
  { name: 'Mờ sương', p: { exposure: 0.2, contrast: -15, highlights: -10, clarity: -25, dehaze: -12, saturation: -8, vibrance: 12 } },
  { name: 'Đen trắng', p: { bw: true, contrast: 15, clarity: 15, highlights: -10, hsl: HI({}, {}, { 0: 10, 1: 20, 2: 15, 5: -25 }) } },
  { name: 'Đen trắng mềm', p: { bw: true, contrast: -5, blacks: 15, shadows: 15, grain: 20, vigAmt: -20 } }
];
function fromPreset(p) {
  const full = defaultParams();
  (function ap(dst, src) { for (const k in src) { if (!(k in dst)) continue; if (Array.isArray(src[k])) dst[k] = clone(src[k]); else if (src[k] && typeof src[k] === 'object') ap(dst[k], src[k]); else dst[k] = src[k]; } })(full, p);
  return full;
}
function applyPreset(pr) {
  const full = fromPreset(pr.p);
  full.geo = params.geo; full.masks = params.masks; full.heal = params.heal;
  params = full; commit(); renderPanel(); requestRender();
}
let thumbEng = null, thumbSrcKey = '';
function drawThumbs(grid, list) {
  if (!master) return;
  try {
    if (!thumbEng) thumbEng = new Engine(document.createElement('canvas'));
    if (thumbSrcKey !== fileName + master.width) { thumbEng.setSource(master, 192); thumbSrcKey = fileName + master.width; }
    const fw = thumbEng.sw, fh = thumbEng.sh;
    const geo = clone(DEF.geo); geo.crop = { cx: 0.5, cy: 0.5, w: Math.min(1, fh / fw), h: Math.min(1, fw / fh) };
    list.forEach((pr, i) => {
      const full = fromPreset(pr.p);
      full.geo = geo;
      thumbEng.render(full, { width: 120, height: 120, geo });
      const c = grid.children[i] && grid.children[i].querySelector('canvas');
      if (c) { c.width = 120; c.height = 120; c.getContext('2d').drawImage(thumbEng.canvas, 0, 0); }
    });
  } catch (e) { /* khong ve duoc thumbnail thi bo qua */ }
}
function panelPreset(f) {
  f.appendChild(sec('Cài sẵn'));
  const list = PRESETS.concat(userPresets.map((u) => ({ name: u.name, p: u.p, user: true })));
  const grid = h('div', 'pgrid');
  list.forEach((pr, i) => {
    const c = h('div', 'pc'); c.appendChild(h('canvas')); const sp = h('span'); sp.textContent = pr.name; c.appendChild(sp);
    c.onclick = () => applyPreset(pr);
    if (pr.user) {
      const x = h('button', 'x', '×');
      x.onclick = async (ev) => { ev.stopPropagation(); if (await askConfirm('Xoá cài sẵn "' + pr.name + '"?', '', 'Xoá')) { userPresets.splice(i - PRESETS.length, 1); saveUserPresets(); renderPanel(); } };
      c.appendChild(x);
    }
    grid.appendChild(c);
  });
  f.appendChild(grid);
  const r = h('div', 'row'); r.style.marginTop = '12px';
  const sv = h('button', 'chip', '+ Lưu chỉnh sửa hiện tại thành cài sẵn'); sv.onclick = saveAsPreset; r.appendChild(sv);
  f.appendChild(r);
  setTimeout(() => drawThumbs(grid, list), 30);
}
function saveUserPresets() { try { localStorage.setItem('phongtoi_presets', JSON.stringify(userPresets)); } catch (e) { } }
async function saveAsPreset() {
  const name = await askText('Tên cài sẵn', 'Của tôi ' + (userPresets.length + 1));
  if (!name) return;
  const p = clone(params); delete p.geo; delete p.masks;
  userPresets.push({ name, p }); saveUserPresets(); toast('Đã lưu cài sẵn "' + name + '"');
  if (tab === 'preset') renderPanel();
}

/* ------------------------------ tu dong ------------------------------ */
function autoAdjust() {
  if (!eng) return;
  const base = defaultParams();
  const hs = eng.histogram(base, 192);
  const L = new Float32Array(256); let tot = 0;
  for (let i = 0; i < 256; i++) { L[i] = 0.2126 * hs[0][i] + 0.7152 * hs[1][i] + 0.0722 * hs[2][i]; tot += L[i]; }
  const q = (f) => { let a = 0; for (let i = 0; i < 256; i++) { a += L[i]; if (a >= f * tot) return i / 255; } return 1; };
  const p1 = q(0.01), med = q(0.5), p99 = q(0.99);
  let dark = 0, bright = 0; for (let i = 0; i < 256; i++) { if (i < 26) dark += L[i]; if (i > 230) bright += L[i]; }
  dark /= tot; bright /= tot;
  const lin = (x) => Math.pow(Math.max(x, 0.01), 2.2);
  const ev = clamp(Math.log2(lin(0.46) / lin(med)), -1.6, 2.2) * 0.7;
  params.exposure = Math.round(ev * 20) / 20;
  params.contrast = 8;
  params.shadows = Math.round(clamp(dark * 140, 0, 55));
  params.highlights = -Math.round(clamp(bright * 170 + (ev > 0.3 ? 10 : 0), 0, 60));
  params.whites = Math.round(clamp((0.97 - p99 * Math.pow(2, ev * 0.45)) * 220, -30, 40));
  params.blacks = Math.round(clamp(-(p1 - 0.02) * 260, -40, 8));
  params.vibrance = Math.max(params.vibrance, 12);
  commit(); renderPanel(); requestRender();
}

/* ------------------------------ panel ------------------------------ */
function renderPanel() {
  if (!master) return;
  const top = panel.scrollTop;
  panel.innerHTML = '';
  const f = document.createDocumentFragment();
  ({ light: panelLight, color: panelColor, grade: panelGrade, curve: panelCurve, detail: panelDetail, lens: panelLens, fx: panelFx, mask: panelMask, heal: panelHeal, crop: panelCrop, preset: panelPreset, snap: panelSnap })[tab](f);
  panel.appendChild(f);
  panel.scrollTop = top;
  $('#tabs').querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.id === tab));
}
function setTab(id) {
  const was = tab; tab = id;
  if (was === 'crop' || id === 'crop') resetZoom();
  if (id === 'crop' && params.geo.crop.w >= 0.999 && params.geo.crop.h >= 0.999 && params.geo.aspect !== 'free') { /* giu nguyen */ }
  renderPanel(); updUndo();
  panel.scrollTop = 0;
  requestAnimationFrame(() => { requestRender(); layout(); });
  scheduleHisto();
}
(function buildTabs() {
  const t = $('#tabs');
  TABS.forEach((x) => { const b = h('button', 'tab', svgI(x.icon) + '<span>' + x.name + '</span>'); b.dataset.id = x.id; b.onclick = () => setTab(x.id); t.appendChild(b); });
  $('#btnOpen').innerHTML = svgI('open'); $('#btnUndo').innerHTML = svgI('undo'); $('#btnRedo').innerHTML = svgI('redo');
  $('#btnBefore').innerHTML = svgI('before'); $('#btnHisto').innerHTML = svgI('histo'); $('#btnMenu').innerHTML = svgI('more');
  $('#logo').innerHTML = '<img src="logo.png" alt="Camera Raw Mobile">';
})();

/* ------------------------------ nap anh ------------------------------ */
function previewSide() {
  const r = stage.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2.5);
  return clamp(Math.ceil(Math.max(r.width, r.height) * d), 1024, 2048);
}
async function setMaster(bmp, name, blob, exif) {
  resetTools();
  curExif = exif || null;
  master = bmp; fileName = (name || 'anh').replace(/\.[^.]+$/, '');
  params = defaultParams(); hist = []; hi = -1; zoom = { s: 1, x: 0, y: 0 };
  const restored = await projOpen(name, blob);
  sub = { hsl: 'h', zone: 'sh', curve: 'rgb', mask: -1 };
  document.body.classList.remove('noimg'); $('#empty').hidden = true;
  if (!eng) {
    eng = new Engine(cv);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
    cv.addEventListener('webglcontextrestored', () => { try { eng = new Engine(cv); eng.setSource(master, previewSide()); requestRender(); } catch (e) { } });
  }
  eng.setSource(master, previewSide());
  thumbSrcKey = '';
  commit();
  tab = startTab || 'light'; startTab = null; renderPanel();
  layout(); requestRender();
  if (restored) toast('Đã khôi phục chỉnh sửa trước đó', 'Bắt đầu lại', () => { params = defaultParams(); resetTools(); reuploadSource(); commit(); renderPanel(); requestRender(); });
}
/* File RAW (CR2/NEF/ARW...): trinh duyet khong doc duoc -> lay ban JPEG xem truoc lon nhat nhung trong file */
async function rawPreview(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let best = null, area = 0, tried = 0;
  for (let i = 0; i + 3 < buf.length && tried < 80; i++) {
    if (buf[i] === 0xFF && buf[i + 1] === 0xD8 && buf[i + 2] === 0xFF) {
      tried++;
      try {
        const b = await createImageBitmap(new Blob([buf.subarray(i)], { type: 'image/jpeg' }));
        const a = b.width * b.height;
        if (a > area) { if (best) best.close(); best = b; area = a; } else b.close();
      } catch (e) { /* khong phai JPEG day du */ }
    }
  }
  return best;
}
async function loadBlob(blob, name, exif, keep) {
  try {
    if (!keep) endSession();
    toast('Đang mở ảnh…');
    let bmp;
    try { bmp = await createImageBitmap(blob); }
    catch (err) { bmp = await rawPreview(blob); if (!bmp) throw err; }
    await setMaster(bmp, name, blob, exif);
    $('#toast').hidden = true;
    return true;
  } catch (e) { toast('Không đọc được ảnh này (' + (e && e.message ? e.message : 'lỗi') + ')'); return false; }
}
async function loadUrl(url, name, exif) {
  try { const r = await fetch(url); await loadBlob(await r.blob(), name, exif); } catch (e) { toast('Không mở được ảnh'); }
}
window.onAnhTien = (i, n) => toast('Đang đọc ảnh ' + i + '/' + n + '…');
window.onAnhChon = (j) => {
  const o = typeof j === 'string' ? JSON.parse(j) : j;
  if (!o || o.error) { toast((o && o.error) || 'Không mở được ảnh'); return; }
  if (o.cancel) return;
  if (o.multi) { startSession(o.multi.map((x) => ({ url: x.url, name: x.name, exif: x.exif }))); if (o.skipped) toast('Có ' + o.skipped + ' ảnh không đọc được, đã bỏ qua'); return; }
  loadUrl(o.url, o.name, o.exif);
};
function pickImage() {
  if (AND && AND.chonAnh) AND.chonAnh();
  else $('#file').click();
}
$('#file').multiple = true;
$('#file').onchange = (e) => {
  const fs = Array.from(e.target.files || []);
  if (fs.length > 1) startSession(fs.slice(0, 40).map((f) => ({ file: f, name: f.name })));
  else if (fs[0]) loadBlob(fs[0], fs[0].name);
  e.target.value = '';
};
$('#btnPick').onclick = pickImage; $('#btnOpen').onclick = () => goHome();
['dragover', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' && e.dataTransfer.files[0]) loadBlob(e.dataTransfer.files[0], e.dataTransfer.files[0].name); }));
if (AND) $('#webHint').style.display = 'none';

/* ------------------------------ xuat anh ------------------------------ */
async function exportDialog(batch) {
  if (!master) return;
  if (!Array.isArray(batch)) batch = null;
  const o = await modal((box, close) => {
    box.appendChild(h('h3', '', batch ? 'Xuất ' + batch.length + ' ảnh' : 'Lưu ảnh'));
    if (batch) box.appendChild(h('p', 'note', 'Mỗi ảnh được xuất theo chỉnh sửa riêng của nó (kể cả khung cắt). Ảnh chưa chỉnh sẽ xuất như bản gốc.'));
    let q = 92, side = 0;
    try { const sv = JSON.parse(localStorage.getItem('pt_export') || 'null'); if (sv) { q = clamp(+sv.q || 92, 50, 100); side = [0, 3000, 2048, 1080].includes(sv.side) ? sv.side : 0; } } catch (e) { }
    const [fw, fh] = frameSize(master.width, master.height, params.geo.rot);
    const full = Math.max(fw * params.geo.crop.w, fh * params.geo.crop.h);
    const soc = params.geo.aspect.indexOf('s:') === 0 ? SOC[params.geo.aspect.slice(2)] : null;
    const opts = [[0, 'Gốc'], [3000, '3000 px'], [2048, '2048 px'], [1080, '1080 px']];
    if (soc) { opts.unshift([Math.max(soc.w, soc.h), 'Đúng cỡ ' + soc.w + '×' + soc.h]); side = Math.max(soc.w, soc.h); }
    const sizeRow = h('div'); const info = h('div', 'note');
    const upd = () => {
      const s = side || Math.min(full, EXPORT_CAP);
      const k = Math.min(1, s / full);
      info.textContent = 'Kích thước: ' + Math.round(fw * params.geo.crop.w * k) + ' × ' + Math.round(fh * params.geo.crop.h * k) + ' px' + (!side && full > EXPORT_CAP ? ' (đã giới hạn ' + EXPORT_CAP + ' px để tiết kiệm bộ nhớ)' : '');
    };
    const drawSize = () => { sizeRow.innerHTML = ''; sizeRow.appendChild(chips(opts, side, (k) => { side = k; drawSize(); upd(); })); };
    box.appendChild(sec('Cạnh dài tối đa')); drawSize(); box.appendChild(sizeRow); box.appendChild(info); upd();
    const fake = { v: 92 };
    const qs = h('div', 'sl'); qs.innerHTML = '<div class="sl-h"><span class="sl-l">Chất lượng JPEG</span><span class="sl-v">92</span></div><div class="sl-t"><div class="sl-fill"></div><div class="sl-k"></div></div>';
    const qt = $('.sl-t', qs), qf = $('.sl-fill', qs), qk = $('.sl-k', qs), qv = $('.sl-v', qs);
    const showQ = () => { const f2 = (q - 50) / 50; qk.style.left = f2 * 100 + '%'; qf.style.width = f2 * 100 + '%'; qv.textContent = q; };
    showQ();
    const setQ = (e) => { const r = qt.getBoundingClientRect(); q = clamp(Math.round(50 + (e.clientX - r.left) / r.width * 50), 50, 100); showQ(); };
    let dr = false;
    qt.onpointerdown = (e) => { dr = true; qt.setPointerCapture(e.pointerId); setQ(e); }; qt.onpointermove = (e) => { if (dr) setQ(e); }; qt.onpointerup = () => { dr = false; };
    box.appendChild(qs);
    const cutIdx = batch ? -1 : params.masks.findIndex((m) => m.type === 'ai'); let cut = false;
    if (cutIdx >= 0) { const tg = toggle('Nền trong suốt (PNG, giữ chủ thể)', false, () => { }); tg.onclick = () => { cut = !cut; tg.classList.toggle('on', cut); }; box.appendChild(tg); }
    const acts = h('div', 'acts');
    const no = h('button', 'btn', 'Huỷ'), ok = h('button', 'btn acc', 'Lưu ảnh');
    no.onclick = () => close(null);
    ok.onclick = () => {
      try { if ([0, 3000, 2048, 1080].includes(side)) localStorage.setItem('pt_export', JSON.stringify({ q, side })); } catch (e) { }   // nho cai dat xuat lan sau
      close({ q: q / 100, side, cut: cut ? cutIdx : -1 });
    };
    acts.append(no, ok); box.appendChild(acts);
  });
  if (!o) return;
  if (batch) runBatch(batch, o); else runExport(o);
}
/* Ve anh da chinh o do phan giai xuat -> Blob (JPEG, hoac PNG neu cat nen) */
async function renderExport(o) {
  let e2 = null, blob = null;
  try {
    const c = document.createElement('canvas');
    e2 = new Engine(c);
    const side = Math.min(o.side || 99999, EXPORT_CAP, e2.maxTex);
    // can tinh kich thuoc nguon sao cho CANH DAI CUA ANH SAU CAT <= side
    const [fw0, fh0] = frameSize(master.width, master.height, params.geo.rot);
    const cropLong = Math.max(fw0 * params.geo.crop.w, fh0 * params.geo.crop.h);
    const k = Math.min(1, side / cropLong);
    e2.setSource(master, Math.max(64, Math.round(Math.max(master.width, master.height) * k)));
    syncAi(e2);
    e2.render(params, {});
    if (o.cut >= 0) {
      const A = document.createElement('canvas'); A.width = c.width; A.height = c.height;
      const ag = A.getContext('2d', { willReadFrequently: true }); ag.drawImage(c, 0, 0);
      e2.render(params, { maskOut: o.cut });
      const M = document.createElement('canvas'); M.width = c.width; M.height = c.height;
      const mg = M.getContext('2d', { willReadFrequently: true }); mg.drawImage(c, 0, 0);
      const ad = ag.getImageData(0, 0, A.width, A.height), md = mg.getImageData(0, 0, M.width, M.height).data, mk = params.masks[o.cut];
      const subjectIsMask = !mk.invert;
      for (let i = 0; i < ad.data.length; i += 4) { const v = md[i] / 255; ad.data[i + 3] = Math.round((subjectIsMask ? v : 1 - v) * 255); }
      ag.putImageData(ad, 0, 0);
      blob = await new Promise((res) => A.toBlob(res, 'image/png'));
    } else blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', o.q));
  } catch (err) { if (e2) e2.destroy(); throw err; }
  e2.destroy();
  if (!blob) throw new Error('Không tạo được ảnh');
  return blob;
}
const exportFileName = (o, tag) => fileName + '_phongtoi_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12) + (tag || '') + (o.cut >= 0 ? '.png' : '.jpg');
let saveWait = null;
/* Luu mot Blob: tren Android vao thu vien anh (kem EXIF goc), tren web thi tai xuong. Tra ve {ok,error?} */
async function saveOut(blob, name) {
  if (AND && AND.luuMoi) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const done = new Promise((res) => { saveWait = res; setTimeout(() => { if (saveWait === res) { saveWait = null; res({ ok: false, error: 'hết thời gian chờ lưu ảnh, hãy thử lại' }); } }, 90000); });
    if (AND.datExif) AND.datExif(curExif ? JSON.stringify(curExif) : '');
    AND.luuMoi(name);
    const CH = 3 * 65536;
    for (let i = 0; i < buf.length; i += CH) {
      let s = ''; const end = Math.min(buf.length, i + CH);
      for (let j = i; j < end; j += 24576) s += String.fromCharCode.apply(null, buf.subarray(j, Math.min(end, j + 24576)));
      AND.luuPhan(btoa(s));
    }
    AND.luuXong();                          // ket qua tra ve qua window.onLuuXong
    return done;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return { ok: true, kb: Math.round(blob.size / 1024) };
}
async function runExport(o) {
  const m = $('#modal'); m.hidden = false; m.innerHTML = '<div class="box"><h3><span class="spin"></span>Đang xử lý ảnh…</h3><p class="note">Việc này mất vài giây với ảnh lớn.</p></div>';
  await new Promise((r) => setTimeout(r, 60));
  let blob;
  try { blob = await renderExport(o); }
  catch (err) { m.hidden = true; m.innerHTML = ''; toast('Không xuất được ảnh: ' + (err && err.message ? err.message : 'lỗi bộ nhớ')); return; }
  try {
    const r = await saveOut(blob, exportFileName(o));
    m.hidden = true; m.innerHTML = '';
    if (r.ok) toast(AND && AND.luuMoi ? 'Đã lưu vào thư viện ảnh' : 'Đã xuất ảnh (' + r.kb + ' KB)', AND && AND.chiaSe ? 'Chia sẻ' : null, AND && AND.chiaSe ? () => AND.chiaSe() : null);
    else toast('Không lưu được: ' + (r.error || 'lỗi'));
  } catch (err) { m.hidden = true; m.innerHTML = ''; toast('Lỗi khi lưu ảnh'); }
}
window.onLuuXong = (j) => {
  const o = typeof j === 'string' ? JSON.parse(j) : j;
  if (saveWait) { const r = saveWait; saveWait = null; r(o || { ok: false }); return; }
  if (o && o.ok) toast('Đã lưu vào thư viện ảnh', 'Chia sẻ', () => AND && AND.chiaSe && AND.chiaSe());
  else toast('Không lưu được: ' + ((o && o.error) || 'lỗi'));
};

/* ------------------------------ nut tren thanh tren ------------------------------ */
$('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo; $('#btnSave').onclick = () => exportDialog();
(function compare() {
  const b = $('#btnBefore');
  const on = (e) => { e.preventDefault(); setCompare(true); };
  const off = () => setCompare(false);
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
})();
$('#btnHisto').onclick = () => {
  showHisto = !showHisto; $('#histo').style.display = showHisto ? 'block' : 'none'; $('#btnHisto').classList.toggle('on', showHisto);
  if (showHisto) { lastHist = eng ? eng.histogram(params, 192) : null; drawHisto(); }
};
$('#btnMenu').onclick = () => {
  const mn = $('#menu'); mn.hidden = false; mn.innerHTML = '<div class="m"></div>';
  const m = $('.m', mn);
  const items = [
    ['Về trang chủ', () => goHome()],
    ...(session ? [['Chỉnh nhiều ảnh…', () => sessionMenu()]] : []),
    ['Chọn ảnh khác', pickImage],
    ['Sao chép chỉnh sửa', () => { clipboard = clone(params); delete clipboard.geo; delete clipboard.masks; delete clipboard.heal; toast('Đã sao chép chỉnh sửa'); }],
    ['Dán chỉnh sửa', () => { if (!clipboard) { toast('Chưa sao chép gì'); return; } const g = params.geo, ms = params.masks, hl = params.heal; params = mergeParams(clipboard); params.geo = g; params.masks = ms; params.heal = hl; commit(); renderPanel(); requestRender(); }],
    ['Lưu thành cài sẵn…', saveAsPreset],
    ['Đặt lại tất cả', async () => { if (await askConfirm('Đặt lại tất cả chỉnh sửa?', 'Ảnh sẽ trở về trạng thái ban đầu (có thể hoàn tác).', 'Đặt lại')) { params = defaultParams(); syncHeal(); commit(); renderPanel(); layout(); requestRender(); } }],
    ...(AND && AND.moHinhCo ? [['Mô hình AI (tải về máy)', () => modelManager()]] : []),
    ['Cài đặt / cập nhật tài nguyên', () => settingsDialog()],
    ['Kiểm tra cập nhật', () => checkUpdate(false)],
    ['Giới thiệu', about]
  ];
  items.forEach(([t, fn]) => { const b = h('button', '', t); b.onclick = () => { mn.hidden = true; fn(); }; m.appendChild(b); });
  mn.onclick = (e) => { if (e.target === mn) mn.hidden = true; };
};
function about() {
  modal((box, close) => {
    box.appendChild(h('h3', '', 'Camera Raw Mobile'));
    box.appendChild(h('p', 'note', 'Chỉnh ảnh kiểu Camera Raw: phơi sáng, vùng sáng/tối, trộn màu HSL, phối màu, đường cong, làm nét, giảm nhiễu, vignette, hạt phim, mặt nạ cục bộ và cắt xoay. Ảnh được xử lý hoàn toàn trên máy, không gửi đi đâu; app chỉ dùng mạng để kiểm tra bản cập nhật.'));
    if (AND && AND.phienBan) { try { box.appendChild(h('p', 'note', 'Phiên bản ' + JSON.parse(AND.phienBan()).name)); } catch (e) { } }
    box.appendChild(h('p', 'note', 'Mẹo: giữ nút "so sánh" để xem ảnh gốc • chạm đúp nhãn thanh trượt để về 0 • chụm 2 ngón để phóng to.'));
    const acts = h('div', 'acts'); const ok = h('button', 'btn acc', 'Đóng'); ok.onclick = () => close(); acts.appendChild(ok); box.appendChild(acts);
  });
}

/* ------------------------------ cap nhat ung dung ------------------------------ */
let updUrl = '', updView = null, updTimer = 0;
const appVersion = () => { try { return AND && AND.phienBan ? JSON.parse(AND.phienBan()).name : ''; } catch (e) { return ''; } };
/* Hop thoai "Cap nhat ung dung": hien ro tung buoc (dang kiem tra / moi nhat / co ban moi / dang tai / loi) */
function updateDialog(first) {
  if (!AND || !AND.kiemTraCapNhat) { toast('Bản chạy trên trình duyệt luôn là mới nhất'); return; }
  const m = $('#modal'); m.hidden = false; m.innerHTML = '';
  const box = h('div', 'box'); box.id = 'updBox'; m.appendChild(box);
  m.onclick = (e) => { if (e.target === m) { m.hidden = true; m.innerHTML = ''; m.onclick = null; updView = null; clearTimeout(updTimer); } };
  const closeIt = () => { m.hidden = true; m.innerHTML = ''; m.onclick = null; updView = null; clearTimeout(updTimer); };
  const ver = appVersion();
  const draw = (title, body, spin, btns, pct) => {
    box.innerHTML = '';
    box.appendChild(h('h3', '', (spin ? '<span class="spin"></span>' : '') + title));
    if (ver) box.appendChild(h('p', 'note', 'Phiên bản đang dùng: ' + ver));
    if (body) { const p = h('p', 'note'); p.style.whiteSpace = 'pre-line'; p.textContent = body; box.appendChild(p); }
    if (pct != null) { const bar = h('div', 'pbar', '<i></i>'); bar.firstChild.style.width = Math.max(0, Math.min(100, pct)) + '%'; box.appendChild(bar); }
    const acts = h('div', 'acts');
    btns.forEach(([t, fn, acc]) => { const b = h('button', 'btn' + (acc ? ' acc' : ''), t); b.onclick = fn; acts.appendChild(b); });
    box.appendChild(acts);
  };
  const check = () => {
    draw('Đang kiểm tra bản mới…', 'Cần có mạng. Việc này chỉ mất vài giây.', true, [['Đóng', closeIt]]);
    clearTimeout(updTimer);
    updTimer = setTimeout(() => { if (updView) draw('Không nhận được phản hồi', 'Máy chủ không trả lời. Hãy kiểm tra Wi-Fi / 4G rồi thử lại.', false, [['Đóng', closeIt], ['Thử lại', check, true]]); }, 30000);
    AND.kiemTraCapNhat(false);
  };
  updView = (o) => {
    if (o.state === 'info') {
      clearTimeout(updTimer);
      if (!o.ok) { draw('Không kiểm tra được', (o.error || 'Không có mạng') + '\nHãy kiểm tra Wi-Fi / 4G rồi thử lại.', false, [['Đóng', closeIt], ['Thử lại', check, true]]); return; }
      if (!o.coMoi) { draw('Bạn đang dùng bản mới nhất ✓', 'Phiên bản ' + (o.versionName || ver) + ' là bản mới nhất hiện có.', false, [['Kiểm tra lại', check], ['Đóng', closeIt, true]]); return; }
      updUrl = o.url;
      draw('Có bản mới ' + o.versionName, (o.notes ? o.notes + '\n\n' : '') + 'Chỉnh sửa của bạn được lưu tự động nên không bị mất khi cài. Tải khoảng 4 MB.', false, [['Để sau', closeIt], ['Tải và cài', () => { draw('Đang tải bản mới…', '', true, [], 0); AND.taiVaCai(updUrl); }, true]]);
    } else if (o.state === 'progress') {
      draw('Đang tải bản mới… ' + o.pct + '%', '', true, [], o.pct);
    } else if (o.state === 'permission') {
      draw('Cần cho phép cài ứng dụng', 'Android vừa mở màn hình cài đặt: hãy bật "Cho phép từ nguồn này" cho Camera Raw Mobile, rồi quay lại app và bấm "Tải và cài" lần nữa.', false, [['Đóng', closeIt], ['Thử lại', () => { draw('Đang tải bản mới…', '', true, [], 0); AND.taiVaCai(updUrl); }, true]]);
    } else if (o.state === 'installing') {
      draw('Sắp xong', 'Android sẽ hỏi xác nhận cài đặt: bấm "Cập nhật" / "Cài đặt". App sẽ tự mở lại sau khi cài.', false, [['Đóng', closeIt]]);
    } else if (o.state === 'error') {
      draw('Cập nhật lỗi', o.error || 'Không rõ nguyên nhân', false, [['Đóng', closeIt], ['Thử lại', check, true]]);
    }
  };
  if (first && first.coMoi) updView(first); else check();
}
function checkUpdate(silent) {
  if (!AND || !AND.kiemTraCapNhat) { if (!silent) toast('Bản chạy trên trình duyệt luôn là mới nhất'); return; }
  if (silent) AND.kiemTraCapNhat(true); else updateDialog();
}
window.onCapNhat = (o) => {
  if (!o) return;
  if (updView && $('#updBox')) { updView(o); return; }
  // kiem tra am tham luc khoi dong: chi bao khi co ban moi
  if (o.state === 'info' && o.silent && o.ok && o.coMoi && $('#modal').hidden) updateDialog(o);
};
if (AND) setTimeout(() => checkUpdate(true), 5000);

/* Nut Back cua Android */
window.phongToiBack = () => {
  if (!$('#modal').hidden) { $('#modal').click(); $('#modal').hidden = true; $('#modal').innerHTML = ''; return true; }
  if (!$('#menu').hidden) { $('#menu').hidden = true; return true; }
  return false;
};
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); redo(); }
});

document.body.classList.add('noimg');
window.__pt = { get params() { return params; }, setParams(p) { params = mergeParams(p); renderPanel(); requestRender(); }, loadBlob, get eng() { return eng; }, exportDialog };
