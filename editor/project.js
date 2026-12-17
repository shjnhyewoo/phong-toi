'use strict';
/* Camera Raw Mobile - luu chinh sua theo tung anh (IndexedDB), ban chup trang thai, lich su, trang chu.
   Nap sau tools.js. */

/* ------------------------------ kho luu tru ------------------------------ */
const Store = (function () {
  let dbp = null;
  function open() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        if (!window.indexedDB) { rej(new Error('Không có IndexedDB')); return; }
        const r = indexedDB.open('crm', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('projects', { keyPath: 'id' }); d.createObjectStore('blobs', { keyPath: 'id' }); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return dbp;
  }
  const req = (store, mode, fn) => open().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode); const r = fn(t.objectStore(store));
    t.oncomplete = () => res(r ? r.result : undefined);
    t.onerror = t.onabort = () => rej(t.error || new Error('Lỗi lưu trữ'));
  }));
  return {
    get: (s, id) => req(s, 'readonly', (o) => o.get(id)),
    put: (s, v) => req(s, 'readwrite', (o) => o.put(v)),
    all: (s) => req(s, 'readonly', (o) => o.getAll()),
    del: (s, id) => req(s, 'readwrite', (o) => o.delete(id))
  };
})();

const MAX_PROJECTS = 40;
let proj = null;               // du an dang mo: {id, name, created, snaps:[]}
let projDirty = false, blobsDirty = false, saveTimer = 0, saving = false;
const markBlobs = () => { blobsDirty = true; markDirty(); };
function markDirty() {
  if (!proj || !master) return;
  projDirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveProject(); }, 1500);
}
const toBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));

let saveChain = Promise.resolve();
function saveProject() { saveChain = saveChain.then(doSave, doSave); return saveChain; }
async function doSave() {
  if (!proj || !master || !eng) return;
  if (!projDirty && !blobsDirty) return;
  saving = true;
  const id = proj.id;
  try {
    let thumb = null;
    try { syncAi(eng); const c = eng.readImage(params, 300); thumb = c.toDataURL('image/jpeg', 0.72); } catch (e) { }
    if (thumb && session && session.items[session.cur] && proj && proj.id === id) { session.items[session.cur].thumb = thumb; renderFilm(); }
    await Store.put('projects', {
      id, name: proj.name, full: proj.full, created: proj.created, updated: Date.now(),
      w: master.width, h: master.height, params: JSON.stringify(params), thumb, snaps: proj.snaps || [], edits: countEdits(), exif: curExif
    });
    if (blobsDirty) {
      blobsDirty = false;
      const rec = (await Store.get('blobs', id)) || { id };
      const patches = [];
      for (let i = 0; i < healApplied; i++) {
        const p = healPatches[i], c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
        c.getContext('2d').putImageData(p.next, 0, 0);
        patches.push({ x: p.x, y: p.y, w: p.w, h: p.h, blob: await toBlob(c, 'image/png') });
      }
      rec.patches = patches;
      rec.masks = {};
      params.masks.forEach((m) => { const d = m.id && aiMasks[m.id]; if (d) rec.masks[m.id] = { w: d.w, h: d.h, data: d.data.slice().buffer }; });
      await Store.put('blobs', rec);
    }
    projDirty = false;
    // gioi han so du an luu
    const all = await Store.all('projects');
    if (all.length > MAX_PROJECTS) {
      all.sort((a, b) => a.updated - b.updated);
      for (const r of all.slice(0, all.length - MAX_PROJECTS)) { await Store.del('projects', r.id); await Store.del('blobs', r.id); }
    }
  } catch (e) { console.error(e); }
  saving = false;
}
function countEdits() {
  const d = defaultParams(); let n = 0;
  for (const k in d) { if (k === 'geo' || k === 'masks' || k === 'heal') continue; if (JSON.stringify(params[k]) !== JSON.stringify(d[k])) n++; }
  return n + (params.masks || []).length + (params.heal ? 1 : 0) + (JSON.stringify(params.geo) !== JSON.stringify(d.geo) ? 1 : 0);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(saveTimer); saveProject(); } });
window.addEventListener('pagehide', () => { clearTimeout(saveTimer); saveProject(); });

/* mo du an: khoi phuc chinh sua neu anh nay da duoc chinh truoc do. Goi trong setMaster sau khi master da duoc gan. */
async function projOpen(name, blob) {
  const full = name || 'anh';
  proj = { id: full + '|' + master.width + 'x' + master.height + '|' + (blob ? blob.size : 0), name: fileName, full, created: Date.now(), snaps: [] };
  projDirty = false; blobsDirty = false;
  if (!blob) return false;
  let rec = null;
  try { rec = await Store.get('projects', proj.id); } catch (e) { rec = null; }
  if (rec && rec.params) {
    try {
      const b = await Store.get('blobs', proj.id);
      if (b) {
        for (const id in (b.masks || {})) { const m = b.masks[id]; aiMasks[id] = { w: m.w, h: m.h, data: new Uint8Array(m.data) }; }
        if (b.patches && b.patches.length) {
          const mc = ensureMasterCanvas(), g = mc.getContext('2d');
          for (const p of b.patches) {
            const bmp = await createImageBitmap(p.blob), c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
            const cg = c.getContext('2d'); cg.drawImage(bmp, 0, 0);
            const next = cg.getImageData(0, 0, p.w, p.h), prev = g.getImageData(p.x, p.y, p.w, p.h);
            healPatches.push({ x: p.x, y: p.y, w: p.w, h: p.h, prev, next }); g.putImageData(next, p.x, p.y);
          }
          healApplied = healPatches.length;
        }
      }
      if (!curExif && rec.exif) curExif = rec.exif;
      params = mergeParams(JSON.parse(rec.params));
      params.heal = Math.min(params.heal | 0, healApplied);
      proj.created = rec.created || proj.created; proj.snaps = rec.snaps || [];
      return true;
    } catch (e) { console.error(e); params = defaultParams(); resetTools(); }
  } else {
    try { await Store.put('blobs', { id: proj.id, src: blob, patches: [], masks: {} }); } catch (e) { console.error(e); }
    projDirty = true;
  }
  return false;
}

/* ------------------------------ ban chup trang thai + lich su ------------------------------ */
const HIST_NAMES = {
  exposure: 'Phơi sáng', contrast: 'Tương phản', highlights: 'Vùng sáng', shadows: 'Vùng tối', whites: 'Điểm trắng', blacks: 'Điểm đen',
  texture: 'Kết cấu', clarity: 'Độ rõ', dehaze: 'Khử sương', temp: 'Nhiệt độ màu', tint: 'Sắc thái', vibrance: 'Sống động', saturation: 'Bão hòa',
  bw: 'Đen trắng', hsl: 'Trộn màu', grade: 'Phối màu', curve: 'Đường cong', pcurve: 'Đường cong thông số', sharp: 'Làm nét', sharpMask: 'Làm nét', sharpRadius: 'Làm nét', sharpDetail: 'Làm nét',
  nrL: 'Giảm nhiễu', nrC: 'Giảm nhiễu', nrLD: 'Giảm nhiễu', nrLCo: 'Giảm nhiễu', nrCD: 'Giảm nhiễu', vigAmt: 'Vignette', vigMid: 'Vignette', vigFeather: 'Vignette', vigRound: 'Vignette', vigHl: 'Vignette',
  grain: 'Hạt phim', grainSize: 'Hạt phim', grainRough: 'Hạt phim', masks: 'Mặt nạ', heal: 'Xoá vật thể', geo: 'Cắt xoay', lens: 'Sửa ống kính'
};
function histLabel(i) {
  if (i === 0) return 'Ảnh gốc';
  try {
    const a = JSON.parse(hist[i - 1]), b = JSON.parse(hist[i]);
    for (const k in b) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return HIST_NAMES[k] || k;
  } catch (e) { }
  return 'Chỉnh sửa';
}
function panelSnap(f) {
  f.appendChild(sec('Bản chụp trạng thái'));
  f.appendChild(h('div', 'note', 'Lưu lại cách chỉnh hiện tại để quay lại bất cứ lúc nào (kể cả khi mở lại ảnh sau này).'));
  const r = h('div', 'row'), add = h('button', 'chip on', '+ Chụp trạng thái hiện tại');
  add.onclick = async () => {
    const n = (proj.snaps || []).length + 1;
    const name = await askText('Tên bản chụp', 'Bản chụp ' + n);
    if (!name) return;
    proj.snaps.push({ id: 's' + Date.now().toString(36), name, t: Date.now(), p: JSON.stringify(params) });
    markDirty(); renderPanel(); toast('Đã lưu "' + name + '"');
  };
  r.appendChild(add); f.appendChild(r);
  const list = h('div'); list.style.marginTop = '8px';
  (proj.snaps || []).forEach((s, i) => {
    const row = h('div', 'srow');
    const l = h('div', 'sl2'); l.innerHTML = '<b></b><span></span>'; l.firstChild.textContent = s.name; l.lastChild.textContent = ago(s.t);
    const use = h('button', 'chip', 'Dùng'), del = h('button', 'chip warn', 'Xoá');
    use.onclick = () => { params = mergeParams(JSON.parse(s.p)); syncHeal(); commit(); renderPanel(); layout(); requestRender(); toast('Đã áp dụng "' + s.name + '"'); };
    del.onclick = () => { proj.snaps.splice(i, 1); markDirty(); renderPanel(); };
    row.append(l, use, del); list.appendChild(row);
  });
  if (!(proj.snaps || []).length) list.appendChild(h('div', 'note', 'Chưa có bản chụp nào.'));
  f.appendChild(list);
  f.appendChild(sec('Lịch sử các bước'));
  const hl = h('div');
  const from = Math.max(0, hist.length - 40);
  for (let i = hist.length - 1; i >= from; i--) {
    const row = h('button', 'hrow' + (i === hi ? ' on' : ''));
    row.innerHTML = '<i></i><span></span>'; row.lastChild.textContent = (i + 1) + '. ' + histLabel(i);
    row.onclick = () => { hi = i; restore(); };
    hl.appendChild(row);
  }
  f.appendChild(hl);
}
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'vừa xong'; if (m < 60) return m + ' phút trước';
  const hh = Math.round(m / 60); if (hh < 24) return hh + ' giờ trước';
  const d = Math.round(hh / 24); if (d < 30) return d + ' ngày trước';
  return new Date(t).toLocaleDateString('vi-VN');
}

/* ------------------------------ trang chu ------------------------------ */
const HOME_TILES = [
  ['light', 'Ánh sáng & màu', 'Phơi sáng, vùng sáng/tối, trộn màu HSL, đường cong', 'light'],
  ['mask', 'Cọ & mặt nạ AI', 'Tô vùng cần chỉnh, tách chủ thể / hậu cảnh bằng AI', 'mask'],
  ['heal', 'Xoá vật thể', 'Xoá mụn, dây điện, người đi ngang — AI hoặc offline', 'heal'],
  ['crop', 'Khung mạng xã hội', 'Facebook, TikTok, Instagram, YouTube… đúng cỡ', 'crop'],
  ['detail', 'Chi tiết & khử nhiễu', 'Làm nét, giảm nhiễu offline hoặc bằng AI', 'detail'],
  ['preset', 'Cài sẵn & bản chụp', '12 phong cách chỉnh nhanh, lưu trạng thái để quay lại', 'preset']
];
let startTab = null;
async function renderHome() {
  const tiles = $('#tiles'); tiles.innerHTML = '';
  HOME_TILES.forEach(([tabId, name, desc, ic]) => {
    const t = h('button', 'tile', '<div class="ic">' + svgI(ic) + '</div><b></b><span></span>');
    $('b', t).textContent = name; $('span', t).textContent = desc;
    t.onclick = () => { startTab = tabId; pickImage(); };
    tiles.appendChild(t);
  });
  if (AND && AND.moHinhCo) {
    const t = h('button', 'tile', '<div class="ic">' + svgI('fx') + '</div><b>Mô hình AI</b><span>Tải một lần, lưu luôn trong máy</span>');
    t.onclick = () => modelManager(); tiles.appendChild(t);
  }
  let list = [];
  try { list = await Store.all('projects'); } catch (e) { list = []; }
  list.sort((a, b) => b.updated - a.updated);
  const box = $('#recent'); box.innerHTML = '';
  $('#recentSec').hidden = !list.length;
  list.slice(0, 20).forEach((r) => {
    const c = h('div', 'rc', '<div class="im"></div><b></b><span></span><div class="x">×</div>');
    if (r.thumb) $('.im', c).style.backgroundImage = 'url(' + r.thumb + ')';
    $('b', c).textContent = r.name; $('span', c).textContent = (r.edits ? r.edits + ' chỉnh sửa · ' : '') + ago(r.updated);
    if (r.edits) c.appendChild(h('div', 'tag', 'Đã chỉnh'));
    $('.im', c).onclick = () => openProject(r.id);
    $('.x', c).onclick = async (e) => {
      e.stopPropagation();
      if (await askConfirm('Xoá khỏi danh sách?', 'Chỉnh sửa đã lưu của ảnh "' + r.name + '" sẽ bị xoá (ảnh gốc trong máy không bị ảnh hưởng).', 'Xoá')) { await Store.del('projects', r.id); await Store.del('blobs', r.id); renderHome(); }
    };
    box.appendChild(c);
  });
}
async function openProject(id) {
  try {
    const b = await Store.get('blobs', id), r = await Store.get('projects', id);
    if (!b || !b.src) { toast('Không tìm thấy ảnh gốc đã lưu'); return; }
    await loadBlob(b.src, r.full || r.name);
  } catch (e) { toast('Không mở được ảnh đã lưu'); }
}
async function goHome() {
  if (master) { clearTimeout(saveTimer); await saveProject(); }
  endSession();
  master = null; proj = null; params = defaultParams(); hist = []; hi = -1; resetTools();
  overlay.innerHTML = '';
  document.body.classList.add('noimg'); $('#empty').hidden = false; $('#empty').scrollTop = 0;
  renderHome();
}
renderHome();

/* ------------------------------ nhieu anh: phim cuon, dong bo chinh sua, xuat hang loat ------------------------------ */
let session = null;            // {items:[{url|file,name,exif,thumb,pending}], cur, sel:Set}
let curExif = null;            // EXIF goc cua anh dang mo (Android) - de ghi lai khi xuat
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SYNC_GROUPS = [
  ['Ánh sáng (phơi sáng, vùng sáng/tối, kết cấu…)', ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'texture', 'clarity', 'dehaze']],
  ['Cân bằng trắng & màu sắc', ['temp', 'tint', 'vibrance', 'saturation', 'bw']],
  ['Trộn màu (HSL)', ['hsl']],
  ['Phối màu', ['grade']],
  ['Đường cong', ['curve', 'pcurve']],
  ['Làm nét & khử nhiễu', ['sharp', 'sharpMask', 'sharpRadius', 'sharpDetail', 'nrL', 'nrC', 'nrLD', 'nrLCo', 'nrCD']],
  ['Sửa ống kính', ['lens']],
  ['Vignette & hạt phim', ['vigAmt', 'vigMid', 'vigFeather', 'vigRound', 'vigHl', 'grain', 'grainSize', 'grainRough']]
];
function endSession() { if (session) { session = null; renderFilm(); } }
async function itemBlob(it) { if (it.file) return it.file; const r = await fetch(it.url); return r.blob(); }
async function startSession(items) {
  if (master) { clearTimeout(saveTimer); await saveProject(); }
  session = { items: items.map((it) => ({ url: it.url, file: it.file, name: it.name || 'anh', exif: it.exif || null, thumb: null, pending: null })), cur: -1, sel: new Set() };
  renderFilm();
  const s = session;
  const ok = await switchTo(0, true);
  if (!ok && session === s) { toast('Không mở được ảnh đầu tiên'); }
  makeThumbs(s);
}
async function makeThumbs(s) {
  for (let i = 0; i < s.items.length; i++) {
    const it = s.items[i];
    if (session !== s) return;
    if (it.thumb) continue;
    try {
      const bm = await createImageBitmap(await itemBlob(it), { resizeHeight: 110, resizeQuality: 'low' });
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); bm.close();
      it.thumb = c.toDataURL('image/jpeg', 0.6);
      if (session === s) renderFilm();
    } catch (e) { /* RAW khong lam thumb nho duoc: de trong */ }
  }
}
async function switchTo(i, first) {
  if (!session) return false;
  if (i === session.cur && !first) return true;
  const it = session.items[i], s = session;
  if (master) { clearTimeout(saveTimer); await saveProject(); }
  s.cur = i; renderFilm();
  let blob;
  try { blob = await itemBlob(it); } catch (e) { toast('Không mở được ảnh'); return false; }
  const ok = await loadBlob(blob, it.name, it.exif, true);
  if (session !== s) return false;
  if (ok && it.pending) {
    const p = it.pending; it.pending = null;
    for (const k in p) params[k] = clone(p[k]);
    commit(); requestRender(); renderPanel();
  }
  renderFilm();
  return ok;
}
function renderFilm() {
  const f = $('#film');
  if (!session) { f.hidden = true; f.innerHTML = ''; document.body.classList.remove('hasfilm'); return; }
  const old = $('.strip', f), sl = old ? old.scrollLeft : 0;
  f.hidden = false; f.innerHTML = ''; document.body.classList.add('hasfilm');
  const strip = h('div', 'strip');
  session.items.forEach((it, i) => {
    const d = h('div', 'ft' + (i === session.cur ? ' on' : '') + (session.sel.has(i) ? ' sel' : ''), '<div class="fi"></div><div class="ck"></div>');
    if (it.thumb) $('.fi', d).style.backgroundImage = 'url(' + it.thumb + ')';
    if (it.pending) d.appendChild(h('div', 'fp'));
    $('.fi', d).onclick = () => { switchTo(i); };
    $('.ck', d).onclick = (e) => { e.stopPropagation(); if (session.sel.has(i)) session.sel.delete(i); else session.sel.add(i); renderFilm(); };
    strip.appendChild(d);
  });
  const more = h('button', 'fmore', '<span>' + (session.sel.size ? session.sel.size : session.items.length) + '</span>⋯');
  more.onclick = sessionMenu;
  f.append(strip, more);
  strip.scrollLeft = sl;
  if (!old) { const cur = strip.children[session.cur]; if (cur) strip.scrollLeft = Math.max(0, cur.offsetLeft - 60); }
}
function sessionMenu() {
  if (!session) return;
  modal((box, close) => {
    const n = session.items.length, sel = session.sel.size;
    box.appendChild(h('h3', '', 'Chỉnh nhiều ảnh'));
    box.appendChild(h('p', 'note', 'Chạm vòng tròn ở góc mỗi ảnh để chọn. ' + (sel ? 'Đang chọn ' + sel + '/' + n + ' ảnh.' : 'Chưa chọn ảnh nào (các lệnh dưới sẽ áp dụng cho tất cả ' + n + ' ảnh).')));
    const rows = [
      [sel === n ? 'Bỏ chọn tất cả' : 'Chọn tất cả', () => { if (sel === n) session.sel.clear(); else session.items.forEach((_, i) => session.sel.add(i)); renderFilm(); }],
      ['Áp dụng chỉnh sửa của ảnh này cho ảnh khác…', () => syncDialog()],
      ['Xuất ' + (sel ? sel + ' ảnh đã chọn' : 'tất cả ' + n + ' ảnh') + '…', () => { const idx = sel ? [...session.sel].sort((a, b) => a - b) : session.items.map((_, i) => i); exportDialog(idx); }],
      ['Thoát chế độ nhiều ảnh', () => endSession()]
    ];
    rows.forEach(([t, fn]) => { const b = h('button', 'btn wide', t); b.onclick = () => { close(); fn(); }; box.appendChild(b); });
  });
}
function syncDialog() {
  if (!session) return;
  const targets = (session.sel.size ? [...session.sel] : session.items.map((_, i) => i)).filter((i) => i !== session.cur);
  if (!targets.length) { toast('Chọn thêm ảnh khác để áp dụng'); return; }
  modal((box, close) => {
    box.appendChild(h('h3', '', 'Áp dụng cho ' + targets.length + ' ảnh'));
    box.appendChild(h('p', 'note', 'Chọn nhóm chỉnh sửa muốn chép từ ảnh này. Khung cắt, mặt nạ và xoá vật thể của từng ảnh được giữ nguyên.'));
    const on = SYNC_GROUPS.map(() => true);
    SYNC_GROUPS.forEach(([name], gi) => { const t = toggle(name, true, () => { }); t.onclick = () => { on[gi] = !on[gi]; t.classList.toggle('on', on[gi]); }; box.appendChild(t); });
    const acts = h('div', 'acts'), no = h('button', 'btn', 'Huỷ'), ok = h('button', 'btn acc', 'Áp dụng');
    no.onclick = () => close(); ok.onclick = () => {
      const patch = {}; SYNC_GROUPS.forEach(([, keys], gi) => { if (on[gi]) keys.forEach((k) => { patch[k] = clone(params[k]); }); });
      if (!Object.keys(patch).length) { close(); return; }
      targets.forEach((i) => { const it = session.items[i]; it.pending = Object.assign(it.pending || {}, clone(patch)); });
      close(); renderFilm(); toast('Đã áp dụng cho ' + targets.length + ' ảnh — chỉnh sửa sẽ hiện khi mở từng ảnh hoặc khi xuất');
    };
    acts.append(no, ok); box.appendChild(acts);
  });
}
async function runBatch(idxs, o) {
  if (!session) return;
  const s = session, m = $('#modal'), start = s.cur; let ok = 0, fail = 0;
  m.hidden = false;
  for (let n = 0; n < idxs.length; n++) {
    if (session !== s) break;
    m.innerHTML = '<div class="box"><h3><span class="spin"></span>Đang xuất ảnh ' + (n + 1) + '/' + idxs.length + '…</h3><p class="note"></p></div>';
    $('.note', m).textContent = s.items[idxs[n]].name;
    await sleep(40);
    if (!(await switchTo(idxs[n]))) { fail++; continue; }
    try {
      const blob = await renderExport(o);
      const r = await saveOut(blob, exportFileName(o));
      if (r && r.ok) ok++; else fail++;
    } catch (e) { fail++; }
    await sleep(120);
  }
  m.hidden = true; m.innerHTML = '';
  if (session === s && start >= 0 && s.cur !== start) await switchTo(start);
  toast('Đã xuất ' + ok + ' ảnh' + (fail ? ', ' + fail + ' ảnh lỗi' : '') + (AND ? ' vào thư viện ảnh' : ''));
}
