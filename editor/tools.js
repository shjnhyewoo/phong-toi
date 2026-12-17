'use strict';
/* Phong Toi - cong cu AI trong giao dien: tach chu the/hau canh, xoa vat the, khu nhieu.
   Phu thuoc engine.js, app.js, ai.js (nap sau app.js). */

let aiMasks = {};            // id -> {w,h,data}  (mat na AI, toa do theo anh nguon)
let maskVis = true;          // to mau do len vung chon khi dang o tab Mat na
let healPatches = [], healApplied = 0;     // cac mieng vá (xoa vat the / khu nhieu) da ap vao anh goc
const heal = { strokes: [], redoS: [], cur: null, brush: 22, method: 'ai' };
const dn = { size: 640, strength: 0.85 };

const aiRev = {};
const bumpAi = (id) => { aiRev[id] = (aiRev[id] || 0) + 1; };
function syncAi(e) {
  const ms = params.masks.slice(0, 4);
  e.setAiMasks(ms.map((m) => (m.type === 'ai' ? aiMasks[m.id] || null : null)), ms.map((m) => (m.type === 'ai' ? m.id + ':' + (aiRev[m.id] || 0) : '-')).join('|'));
}
function resetTools() { aiMasks = {}; healPatches = []; healApplied = 0; heal.strokes = []; heal.redoS = []; heal.cur = null; for (const k in brushHistory) delete brushHistory[k]; brushCur = null; }

/* ------------------------------ hop thoai tien trinh ------------------------------ */
function aiProgress(title) {
  const m = $('#modal'); m.hidden = false; m.innerHTML = ''; m.onclick = null;
  const box = h('div', 'box'); m.appendChild(box);
  box.appendChild(h('h3', '', '<span class="spin"></span>' + title));
  const msg = h('p', 'note', 'Đang chuẩn bị…'), bar = h('div', 'pbar ind', '<i></i>');
  const acts = h('div', 'acts'), no = h('button', 'btn', 'Huỷ'); acts.appendChild(no); acts.hidden = true;
  box.append(msg, bar, acts);
  const st = {
    cancelled: false,
    update(o) {
      if (o.msg) msg.textContent = o.msg;
      const i = bar.firstChild;
      if (o.pct != null && o.pct >= 0) { bar.classList.remove('ind'); i.style.width = Math.min(100, o.pct) + '%'; } else { bar.classList.add('ind'); i.style.width = ''; }
      if (o.cancel) acts.hidden = false;
    },
    close() { m.hidden = true; m.innerHTML = ''; }
  };
  no.onclick = () => { st.cancelled = true; no.disabled = true; no.textContent = 'Đang huỷ…'; };
  return st;
}
const aiErr = (e) => { if (e && e.message === 'cancel') { toast('Đã huỷ'); return; } toast('Lỗi AI: ' + (e && e.message ? e.message : e)); console.error(e); };

/* ------------------------------ hinh hoc: toa do dau ra -> toa do anh nguon (giong shader) ------------------------------ */
function outToSrc(geo, ou, ov, fw, fh) {
  const c = geo.crop;
  const ox = (ou - 0.5) * c.w * fw, oy = (ov - 0.5) * c.h * fh;
  const dx = c.cx * fw + ox - 0.5 * fw, dy = c.cy * fh + oy - 0.5 * fh;
  const a = geo.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const rx = ca * dx + sa * dy, ry = -sa * dx + ca * dy;
  let bx = (0.5 * fw + rx) / fw, by = (0.5 * fh + ry) / fh;
  if (geo.flipX) bx = 1 - bx;
  if (geo.flipY) by = 1 - by;
  switch (geo.rot % 4) { case 1: return [by, 1 - bx]; case 2: return [1 - bx, 1 - by]; case 3: return [1 - by, bx]; default: return [bx, by]; }
}
const healGeo = () => Object.assign({}, params.geo, { crop: { cx: 0.5, cy: 0.5, w: 1, h: 1 } });

function ensureMasterCanvas() {
  if (master instanceof HTMLCanvasElement) return master;
  const c = document.createElement('canvas'); c.width = master.width; c.height = master.height;
  c.getContext('2d').drawImage(master, 0, 0);
  master = c; thumbSrcKey = '';
  return c;
}
function reuploadSource() {
  if (!eng || !master) return;
  eng.setSource(master, Math.max(eng.sw, eng.sh));
  thumbSrcKey = ''; requestRender(); scheduleHisto();
}
/* ap / go cac mieng va de khop voi params.heal (hoan tac / lam lai) */
function syncHeal() {
  if (!master) return;
  params.heal = Math.max(0, Math.min(params.heal | 0, healPatches.length));
  if (healApplied === params.heal) return;
  const mc = ensureMasterCanvas(), g = mc.getContext('2d');
  while (healApplied > params.heal) { const p = healPatches[--healApplied]; g.putImageData(p.prev, p.x, p.y); }
  while (healApplied < params.heal) { const p = healPatches[healApplied++]; g.putImageData(p.next, p.x, p.y); }
  reuploadSource();
}
function pushPatch(x, y, w, h2, prev, nextRGBA) {
  const mc = ensureMasterCanvas(), g = mc.getContext('2d');
  const next = new ImageData(nextRGBA, w, h2);
  healPatches = healPatches.slice(0, healApplied);
  healPatches.push({ x, y, w, h: h2, prev, next });
  g.putImageData(next, x, y);
  healApplied = healPatches.length; params.heal = healApplied;
  commit(); reuploadSource(); renderPanel();
  markBlobs();
}

/* ------------------------------ mat na AI: chu the / hau canh ------------------------------ */
async function addAiMask(kind) {
  if (params.masks.length >= 4) { toast('Tối đa 4 mặt nạ'); return; }
  const P = aiProgress(kind === 'bg' ? 'Tách hậu cảnh bằng AI' : 'Tách chủ thể bằng AI');
  try {
    const seg = await AI.segment(master, P.update);
    const id = 'ai' + Date.now().toString(36);
    aiMasks[id] = seg;
    const adj = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, temp: 0, saturation: 0, clarity: 0 };
    if (kind === 'bg') Object.assign(adj, { exposure: -0.5, saturation: -20 }); else Object.assign(adj, { exposure: 0.35, clarity: 15 });
    params.masks.push({ type: 'ai', id, kind, soft: 0.3, invert: kind === 'bg', adj });
    sub.mask = params.masks.length - 1; maskVis = true;
    commit(); markBlobs(); renderPanel(); requestRender();
    toast('Đã chọn xong. Vùng đỏ là phần sẽ được chỉnh');
  } catch (e) { aiErr(e); } finally { P.close(); }
}
function aiMaskPanel(f, m, i) {
  if (m.kind === 'brush') return;
  f.appendChild(S('Độ mềm viền', 'masks.' + i + '.soft', 0, 1, 0.01, { def: 0.3, fmt: (v) => Math.round(v * 100) + '' }));
  f.appendChild(toggle('Hiện vùng chọn (màu đỏ)', maskVis, (v) => { maskVis = v; renderPanel(); requestRender(); }));
}

/* ------------------------------ xoa vat the / khuyet diem ------------------------------ */
function panelHeal(f) {
  f.appendChild(sec('Xoá vật thể / khuyết điểm'));
  f.appendChild(h('div', 'note', 'Tô lên thứ cần xoá (mụn, dây điện, người đi ngang…) rồi bấm "Xoá". Chụm 2 ngón để phóng to / di chuyển ảnh.'));
  f.appendChild(sec('Chọn cách xoá'));
  f.appendChild(chips([['ai', 'AI MI-GAN'], ['off', 'Offline (không AI)']], heal.method, (v) => { heal.method = v; renderPanel(); }));
  f.appendChild(h('div', 'note', heal.method === 'ai'
    ? 'AI MI-GAN (mô hình chuyên xoá vật thể, đã tải về máy, chạy ngay trên máy không cần mạng): vẽ lại vùng xoá cho liền mạch, hợp vật lớn hoặc nền có hoa văn. Chỉ vùng được tô bị thay, phần còn lại giữ nguyên từng điểm ảnh.'
    : 'Offline (tổng hợp hoạ tiết từ vùng xung quanh, không dùng AI): rất nhanh và nhẹ, hợp mụn, bụi, dây điện, vật nhỏ trên nền đều. Vật lớn có thể lặp hoạ tiết.'));
  f.appendChild(sec('Cỡ cọ'));
  f.appendChild(chips([[8, 'Nhỏ'], [22, 'Vừa'], [42, 'Lớn'], [70, 'Rất lớn']], heal.brush, (v) => { heal.brush = v; renderPanel(); }));
  const r = h('div', 'row'); r.style.marginTop = '10px';
  const go = h('button', 'chip on', 'Xoá'), un = h('button', 'chip', 'Hoàn tác nét'), cl = h('button', 'chip', 'Xoá hết nét');
  go.onclick = runHeal;
  un.onclick = () => undo();
  cl.onclick = () => { heal.redoS = heal.strokes.slice().reverse(); heal.strokes = []; drawOverlay(); updUndo(); };
  r.append(go, un, cl); f.appendChild(r);
  f.appendChild(h('div', 'note', 'Đã xoá: ' + healApplied + ' lần (hoàn tác bằng nút ↶ phía trên). Xoá xong ảnh KHÔNG bị giảm độ phân giải: chỉ những điểm ảnh trong nét tô bị thay, kích thước ảnh và mọi chỗ khác giữ nguyên.'));
}
function drawHealOverlay() {
  const R = uvRect();
  const all = heal.strokes.concat(heal.cur ? [heal.cur] : []);
  all.forEach((s) => {
    if (!s.pts.length) return;
    const pts = s.pts.map((p) => (R.x + p[0] * R.w).toFixed(1) + ',' + (R.y + p[1] * R.h).toFixed(1));
    if (pts.length === 1) { const q = pts[0].split(','); pts.push((parseFloat(q[0]) + 0.01) + ',' + q[1]); }
    se('polyline', { points: pts.join(' '), fill: 'none', stroke: 'rgba(255,50,70,.5)', 'stroke-width': Math.max(2, 2 * s.r * R.w), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none' }, overlay);
  });
}
function healPoint(e) {
  const sr = stage.getBoundingClientRect(), R = uvRect();
  return [(e.clientX - sr.left - R.x) / R.w, (e.clientY - sr.top - R.y) / R.h];
}
function healBegin(e) { const R = uvRect(); heal.cur = { r: heal.brush / R.w, pts: [healPoint(e)] }; drawOverlay(); }
function healMove(e) { if (!heal.cur) return; const p = healPoint(e), l = heal.cur.pts[heal.cur.pts.length - 1], R = uvRect(); if (Math.hypot((p[0] - l[0]) * R.w, (p[1] - l[1]) * R.h) > 2) { heal.cur.pts.push(p); drawOverlay(); } }
function healEnd() { if (heal.cur) { heal.strokes.push(heal.cur); heal.cur = null; heal.redoS = []; drawOverlay(); updUndo(); } }
function healCancel() { if (heal.cur) { heal.cur = null; drawOverlay(); } }

async function runHeal() {
  if (!heal.strokes.length) { toast('Hãy tô lên vật cần xoá trước'); return; }
  const useAi = heal.method === 'ai';
  const P = aiProgress(useAi ? 'Xoá vật thể (AI MI-GAN)' : 'Xoá vật thể (offline)');
  try {
    const mc = ensureMasterCanvas(), MW = mc.width, MH = mc.height;
    const [fw, fh] = frameSize(MW, MH, params.geo.rot), geoH = healGeo();
    const strokes = heal.strokes.map((s) => ({ r: s.r * fw + 3, pts: s.pts.map((p) => { const q = outToSrc(geoH, p[0], p[1], fw, fh); return [q[0] * MW, q[1] * MH]; }) }));
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    strokes.forEach((s) => s.pts.forEach((p) => { bx0 = Math.min(bx0, p[0] - s.r); by0 = Math.min(by0, p[1] - s.r); bx1 = Math.max(bx1, p[0] + s.r); by1 = Math.max(by1, p[1] + s.r); }));
    bx0 = Math.max(0, bx0); by0 = Math.max(0, by0); bx1 = Math.min(MW, bx1); by1 = Math.min(MH, by1);
    if (bx1 - bx0 < 2 || by1 - by0 < 2) throw new Error('Nét vẽ nằm ngoài ảnh');
    const bw = bx1 - bx0, bh = by1 - by0;
    if (Math.max(bw, bh) > 1000) throw new Error('Vùng chọn quá lớn (tối đa khoảng 1000 px trên ảnh gốc). Hãy xoá từng phần nhỏ hơn hoặc dùng cọ nhỏ hơn.');
    const CMAX = 1280;
    let pad = Math.max(bw, bh) * 0.8 + 48, x0, y0, x1, y1;
    const box = () => { x0 = Math.max(0, Math.floor(bx0 - pad)); y0 = Math.max(0, Math.floor(by0 - pad)); x1 = Math.min(MW, Math.ceil(bx1 + pad)); y1 = Math.min(MH, Math.ceil(by1 + pad)); };
    box();
    while ((x1 - x0 > CMAX || y1 - y0 > CMAX) && pad > 20) { pad *= 0.85; box(); }
    const cw = x1 - x0, ch = y1 - y0;
    const g = mc.getContext('2d', { willReadFrequently: true });
    const prev = g.getImageData(x0, y0, cw, ch);
    const mk = document.createElement('canvas'); mk.width = cw; mk.height = ch;
    const mg = mk.getContext('2d', { willReadFrequently: true });
    mg.strokeStyle = '#fff'; mg.fillStyle = '#fff'; mg.lineCap = 'round'; mg.lineJoin = 'round';
    strokes.forEach((s) => {
      mg.lineWidth = Math.max(2, 2 * s.r); mg.beginPath(); mg.moveTo(s.pts[0][0] - x0, s.pts[0][1] - y0);
      if (s.pts.length === 1) mg.lineTo(s.pts[0][0] - x0 + 0.01, s.pts[0][1] - y0); else for (let i = 1; i < s.pts.length; i++) mg.lineTo(s.pts[i][0] - x0, s.pts[i][1] - y0);
      mg.stroke();
    });
    const md = mg.getImageData(0, 0, cw, ch).data, hole = new Uint8Array(cw * ch);
    for (let i = 0; i < cw * ch; i++) hole[i] = md[i * 4 + 3] > 100 ? 1 : 0;
    // vien mem de dap vao khong lo duong ghep
    const sk = document.createElement('canvas'); sk.width = cw; sk.height = ch;
    const sg = sk.getContext('2d', { willReadFrequently: true }); if ('filter' in sg) sg.filter = 'blur(2px)'; sg.drawImage(mk, 0, 0);
    const sd = sg.getImageData(0, 0, cw, ch).data;
    const res = useAi ? await AI.inpaint(prev.data, cw, ch, hole, P.update) : await AI.inpaintClassic(prev.data, cw, ch, hole, P.update, () => P.cancelled);
    AI.matchGrain(prev.data, res, cw, ch, hole);
    const out = new Uint8ClampedArray(prev.data);
    for (let i = 0; i < cw * ch; i++) {
      const a = hole[i] ? 1 : Math.min(1, sd[i * 4 + 3] / 255 * 1.2);
      if (a > 0) for (let c = 0; c < 3; c++) out[i * 4 + c] = prev.data[i * 4 + c] * (1 - a) + res[i * 4 + c] * a;
    }
    heal.strokes = []; heal.redoS = [];
    pushPatch(x0, y0, cw, ch, prev, out);
    toast('Đã xoá xong');
  } catch (e) { aiErr(e); } finally { P.close(); drawOverlay(); }
}

/* ------------------------------ khu nhieu bang AI ------------------------------ */
function panelAiDenoise(f) {
  f.appendChild(sec('Khử nhiễu bằng AI'));
  f.appendChild(h('div', 'note', 'Mạng AI (SCUNet) khử nhiễu giữ được chi tiết tốt hơn thanh trượt thường, nhưng nặng: máy tính mất vài giây mỗi ô 256 px, điện thoại có thể lâu hơn nhiều. Vì vậy AI chỉ xử lý vùng bạn đang xem (phóng to vào chỗ cần khử nhiễu); có thể huỷ bất cứ lúc nào.'));
  f.appendChild(sec('Kích thước vùng xử lý'));
  f.appendChild(chips([[384, 'Nhỏ (384 px)'], [640, 'Vừa (640 px)'], [1024, 'Lớn (1024 px)']], dn.size, (v) => { dn.size = v; renderPanel(); }));
  f.appendChild(sec('Độ mạnh'));
  f.appendChild(chips([[0.5, 'Nhẹ'], [0.85, 'Vừa'], [1, 'Tối đa']], dn.strength, (v) => { dn.strength = v; renderPanel(); }));
  const r = h('div', 'row'); r.style.marginTop = '10px';
  const go = h('button', 'chip on', 'Khử nhiễu vùng đang xem (AI)'); go.onclick = runDenoise; r.appendChild(go); f.appendChild(r);
  f.appendChild(h('div', 'note', 'Lần đầu cần tải mô hình AI (77 MB) về máy. Kết quả ghi vào ảnh và hoàn tác được bằng nút ↶. Muốn khử nhiễu nhanh cho cả ảnh, dùng thanh "Độ sáng / Màu sắc" bên dưới.'));
}
async function runDenoise() {
  if (!master) return;
  try {
    const mc = ensureMasterCanvas(), MW = mc.width, MH = mc.height;
    const geo = renderGeo(), [fw, fh] = frameSize(MW, MH, geo.rot), sr = stage.getBoundingClientRect(), R = uvRect();
    const u0 = clamp(-R.x / R.w, 0, 1), u1 = clamp((sr.width - R.x) / R.w, 0, 1), v0 = clamp(-R.y / R.h, 0, 1), v1 = clamp((sr.height - R.y) / R.h, 0, 1);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    [[u0, v0], [u1, v0], [u0, v1], [u1, v1]].forEach((p) => { const q = outToSrc(geo, p[0], p[1], fw, fh); x0 = Math.min(x0, q[0] * MW); x1 = Math.max(x1, q[0] * MW); y0 = Math.min(y0, q[1] * MH); y1 = Math.max(y1, q[1] * MH); });
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(32, Math.min(x1 - x0, dn.size, MW)), hh = Math.max(32, Math.min(y1 - y0, dn.size, MH));
    let rx = Math.round(clamp(cx - w / 2, 0, MW - w)), ry = Math.round(clamp(cy - hh / 2, 0, MH - hh));
    const rw = Math.round(Math.min(w, MW - rx)), rh = Math.round(Math.min(hh, MH - ry));
    const tiles = (Math.ceil(Math.max(0, rw - 256) / 224) + 1) * (Math.ceil(Math.max(0, rh - 256) / 224) + 1);
    const ok = await askConfirm('Khử nhiễu bằng AI', 'Vùng xử lý: ' + rw + ' × ' + rh + ' px (' + tiles + ' ô). Thời gian phụ thuộc máy, sẽ hiện thời gian còn lại sau ô đầu tiên và có thể huỷ. Nếu cần vùng khác: huỷ rồi phóng to/kéo ảnh tới chỗ cần.', 'Bắt đầu');
    if (!ok) return;
    const P = aiProgress('Khử nhiễu bằng AI');
    try {
      const g = mc.getContext('2d', { willReadFrequently: true });
      const prev = g.getImageData(rx, ry, rw, rh);
      const res = await AI.denoise(prev.data, rw, rh, dn.strength, P.update, () => P.cancelled);
      pushPatch(rx, ry, rw, rh, prev, res);
      toast('Đã khử nhiễu xong');
    } finally { P.close(); AI.free('dn'); }
  } catch (e) { aiErr(e); }
}

/* ------------------------------ quan ly mo hinh AI (tai mot lan, luu tren may) ------------------------------ */
const AI_INFO = [
  ['seg', 'Tách chủ thể / hậu cảnh', 'Mô hình u2netp · tách người, vật khỏi nền để chỉnh riêng', '4,6 MB'],
  ['inp', 'Xoá vật thể bằng AI', 'Mô hình MI-GAN · vẽ lại vùng bị xoá cho liền mạch', '28 MB'],
  ['dn', 'Khử nhiễu bằng AI', 'Mô hình SCUNet · khử nhiễu giữ chi tiết (vùng đang xem)', '77 MB']
];
function modelManager() {
  const AND2 = window.PhongToi;
  if (!AND2 || !AND2.moHinhCo) { toast('Bản web tự tải mô hình khi dùng, không cần quản lý'); return; }
  modal((box, close) => {
    box.appendChild(h('h3', '', 'Mô hình AI'));
    box.appendChild(h('p', 'note', 'Tải một lần, lưu luôn trong máy: lần sau mở app dùng ngay, không tải lại (kể cả khi app tự cập nhật). Chỉ bị mất nếu bạn gỡ cài đặt app hoặc xoá dữ liệu app. Sau khi tải, mô hình chạy hoàn toàn trên máy, không gửi ảnh đi đâu.'));
    const list = h('div'); box.appendChild(list);
    const busy = {};
    const draw = () => {
      list.innerHTML = '';
      AI_INFO.forEach(([key, name, desc, size]) => {
        const row = h('div'); row.style.cssText = 'padding:10px 0;border-top:1px solid #2a2a30';
        const ok = AI.has(key);
        const t = h('div', '', ''); t.style.cssText = 'display:flex;justify-content:space-between;gap:8px;align-items:center';
        const l = h('div'); l.innerHTML = '<b></b><div class="note" style="margin:2px 0 0"></div>';
        l.firstChild.textContent = name; l.lastChild.textContent = desc + ' · ' + size;
        t.appendChild(l);
        const st = busy[key];
        if (!st) {
          const b = h('button', 'chip' + (ok ? '' : ' on'), ok ? 'Xoá' : 'Tải về');
          b.onclick = async () => {
            if (ok) { if (await askConfirm('Xoá mô hình?', 'Muốn dùng lại sẽ phải tải lại (' + size + ').', 'Xoá')) { await AI.remove(key); } openAgain(); return; }
            busy[key] = { msg: 'Đang chuẩn bị…', pct: 0 }; draw();
            try { await AI.ensureFiles(AI.MODELS[key], (o) => { busy[key] = o; paint(key); }); delete busy[key]; toast('Đã tải xong: ' + name); }
            catch (e) { delete busy[key]; toast('Không tải được: ' + (e && e.message ? e.message : e)); }
            draw();
          };
          t.appendChild(b);
        }
        row.appendChild(t);
        if (st) { const msg = h('div', 'note', st.msg || ''); msg.dataset.m = key; const bar = h('div', 'pbar', '<i></i>'); bar.dataset.b = key; bar.firstChild.style.width = Math.max(0, st.pct || 0) + '%'; row.append(msg, bar); }
        else row.appendChild(h('div', 'note', ok ? '✓ Đã có trên máy' : 'Chưa tải'));
        list.appendChild(row);
      });
    };
    const paint = (key) => {
      const m = list.querySelector('[data-m="' + key + '"]'), b = list.querySelector('[data-b="' + key + '"]'), st = busy[key];
      if (m && st) m.textContent = st.msg || '';
      if (b && st && st.pct >= 0) b.firstChild.style.width = Math.min(100, st.pct) + '%';
    };
    const openAgain = () => { modelManager(); };
    draw();
    const acts = h('div', 'acts');
    const all = h('button', 'btn acc', 'Tải tất cả'), x = h('button', 'btn', 'Đóng');
    all.onclick = async () => {
      all.disabled = true;
      for (const [key, name] of AI_INFO) {
        if (AI.has(key) || busy[key]) continue;
        busy[key] = { msg: 'Đang chuẩn bị…', pct: 0 }; draw();
        try { await AI.ensureFiles(AI.MODELS[key], (o) => { busy[key] = o; paint(key); }); } catch (e) { toast('Không tải được ' + name + ': ' + (e && e.message ? e.message : e)); }
        delete busy[key]; draw();
      }
      all.disabled = false;
    };
    x.onclick = () => close(null);
    acts.append(all, x); box.appendChild(acts);
  });
}
/* Lan dau mo app (ban Android): moi tai san mo hinh AI */
setTimeout(() => {
  try {
    const A = window.PhongToi;
    if (!A || !A.moHinhCo || localStorage.getItem('pt_ai_asked')) return;
    localStorage.setItem('pt_ai_asked', '1');
    if (AI_INFO.every(([k]) => AI.has(k))) return;
    askConfirm('Tải sẵn mô hình AI?', 'Các công cụ AI (tách chủ thể, xoá vật thể, khử nhiễu) cần tải mô hình về máy một lần rồi lưu luôn, lần sau không phải tải lại. Bạn có thể tải ngay hoặc để sau (menu ⋮ → Mô hình AI).', 'Mở trang tải').then((y) => { if (y) modelManager(); });
  } catch (e) { }
}, 1200);

/* ------------------------------ co dieu chinh (Adjustment Brush) ------------------------------ */
const UI = { brush: { size: 28, feather: 0.55, flow: 0.55, density: 1, erase: false, auto: false } };
const brushHistory = {};
let brushCur = null, brushPtr = null;
const isBrushMask = (m) => !!m && m.type === 'ai' && m.kind === 'brush';
function brushActive() { return tab === 'mask' && !showBefore && isBrushMask(params.masks[sub.mask]) && !!aiMasks[params.masks[sub.mask].id]; }
function maskDims() { const k = Math.min(1, 1024 / Math.max(master.width, master.height)); return [Math.max(8, Math.round(master.width * k)), Math.max(8, Math.round(master.height * k))]; }
function brushState(id) {
  if (!brushHistory[id]) {
    const m = params.masks.find((x) => x.id === id), n = (m && m.rev) || 0;
    brushHistory[id] = { n, loaded: n, snaps: {} }; brushHistory[id].snaps[n] = aiMasks[id].data.slice();
  }
  return brushHistory[id];
}
/* dong bo du lieu net co voi buoc lich su (hoan tac / lam lai) */
function syncBrush() {
  params.masks.forEach((m) => {
    if (!isBrushMask(m) || !aiMasks[m.id]) return;
    const st = brushState(m.id);
    if (st.loaded !== m.rev && st.snaps[m.rev]) { aiMasks[m.id].data.set(st.snaps[m.rev]); st.loaded = m.rev; bumpAi(m.id); }
  });
}
function addBrushMask() {
  if (params.masks.length >= 4) { toast('Tối đa 4 mặt nạ'); return; }
  const [w, h2] = maskDims(), id = 'br' + Date.now().toString(36);
  aiMasks[id] = { w, h: h2, data: new Uint8Array(w * h2) };
  const adj = newAdj(); adj.exposure = 0.4;
  params.masks.push({ type: 'ai', kind: 'brush', id, soft: 1, invert: false, rev: 0, adj });
  brushState(id);
  sub.mask = params.masks.length - 1; maskVis = true;
  commit(); markBlobs(); renderPanel(); requestRender();
  toast('Dùng ngón tay tô lên vùng cần chỉnh · chụm 2 ngón để phóng to');
}
function brushPanel(f, m, i) {
  f.appendChild(sec('Cọ'));
  f.appendChild(h('div', 'note', 'Tô trực tiếp lên ảnh để chọn vùng cần chỉnh (hiện màu đỏ). Chụm 2 ngón để phóng to / di chuyển. Rồi dùng các thanh chỉnh bên dưới cho vùng đã tô.'));
  f.appendChild(S('Cỡ cọ', '@brush.size', 8, 120, 1, { def: 28, after: () => drawOverlay() }));
  f.appendChild(S('Độ mềm viền', '@brush.feather', 0, 1, 0.01, { def: 0.55, fmt: (v) => Math.round(v * 100) + '' }));
  f.appendChild(S('Lưu lượng', '@brush.flow', 0.05, 1, 0.01, { def: 0.55, fmt: (v) => Math.round(v * 100) + '' }));
  f.appendChild(S('Mật độ tối đa', '@brush.density', 0.1, 1, 0.01, { def: 1, fmt: (v) => Math.round(v * 100) + '' }));
  f.appendChild(toggle('Tẩy (xoá nét đã tô)', UI.brush.erase, (v) => { UI.brush.erase = v; renderPanel(); }));
  f.appendChild(toggle('Tự động che (bám theo màu, tránh tràn ra ngoài)', UI.brush.auto, (v) => { UI.brush.auto = v; renderPanel(); }));
  const r = h('div', 'row'), a = h('button', 'chip', 'Xoá hết nét'), b = h('button', 'chip', 'Tô cả ảnh');
  const fill = (v) => { aiMasks[m.id].data.fill(v); brushCommit(m); };
  a.onclick = () => fill(0); b.onclick = () => fill(255);
  r.append(a, b); f.appendChild(r);
  f.appendChild(toggle('Hiện vùng chọn (màu đỏ)', maskVis, (v) => { maskVis = v; renderPanel(); requestRender(); }));
}
function brushCommit(m) {
  const st = brushState(m.id); st.n++; st.snaps[st.n] = aiMasks[m.id].data.slice(); delete st.snaps[st.n - 25];
  m.rev = st.n; st.loaded = st.n; bumpAi(m.id);
  commit(); markBlobs(); requestRender(); drawOverlay();
}
function brushGeom() { const geo = renderGeo(), fr = frameSize(master.width, master.height, geo.rot); return { geo, fw: fr[0], fh: fr[1] }; }
function brushDab(md, cx, cy, rad, ref) {
  const d = md.data, w = md.w, h2 = md.h, B = UI.brush, hard = 1 - B.feather * 0.95, cap = B.density * 255, fl = Math.min(1, B.flow * 0.4);
  const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(w - 1, Math.ceil(cx + rad)), y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(h2 - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x - cx, dy = y - cy, t = Math.sqrt(dx * dx + dy * dy) / rad;
    if (t >= 1) continue;
    let wt = t <= hard ? 1 : 1 - (() => { const u = (t - hard) / (1 - hard); return u * u * (3 - 2 * u); })();
    wt *= fl;
    const i = y * w + x;
    if (ref && ref.img) {
      const o = i * 4, dr = ref.img[o] - ref.c[0], dg = ref.img[o + 1] - ref.c[1], db = ref.img[o + 2] - ref.c[2];
      wt *= Math.exp(-(dr * dr + dg * dg + db * db) / (2 * 34 * 34));
    }
    if (B.erase) d[i] = Math.round(d[i] * (1 - wt));
    else if (d[i] < cap) d[i] = Math.min(255, Math.round(d[i] + (cap - d[i]) * wt));
  }
}
function brushPos(e) {
  const R = uvRect(), sr = stage.getBoundingClientRect();
  return [(e.clientX - sr.left - R.x) / R.w, (e.clientY - sr.top - R.y) / R.h];
}
function brushStep(e, first) {
  const m = params.masks[sub.mask], md = aiMasks[m.id], G = brushGeom(), R = uvRect();
  const radMask = (UI.brush.size / R.w) * G.geo.crop.w * G.fw * (md.w / master.width);
  const cur = { x: e.clientX, y: e.clientY }, last = brushCur.last || cur;
  const dist = Math.hypot(cur.x - last.x, cur.y - last.y), step = Math.max(1.5, UI.brush.size * 0.18), n = first ? 1 : Math.max(1, Math.ceil(dist / step));
  for (let k = 1; k <= n; k++) {
    const t = first ? 1 : k / n, p = brushPos({ clientX: last.x + (cur.x - last.x) * t, clientY: last.y + (cur.y - last.y) * t });
    if (p[0] < -0.02 || p[0] > 1.02 || p[1] < -0.02 || p[1] > 1.02) continue;
    const q = outToSrc(G.geo, p[0], p[1], G.fw, G.fh);
    if (UI.brush.auto && brushCur.ref && !brushCur.ref.c) {
      const px = Math.min(md.w - 1, Math.max(0, Math.round(q[0] * md.w))), py = Math.min(md.h - 1, Math.max(0, Math.round(q[1] * md.h)));
      let r = 0, g = 0, b = 0, c = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const xx = Math.min(md.w - 1, Math.max(0, px + i)), yy = Math.min(md.h - 1, Math.max(0, py + j)), o = (yy * md.w + xx) * 4; r += brushCur.ref.img[o]; g += brushCur.ref.img[o + 1]; b += brushCur.ref.img[o + 2]; c++; }
      brushCur.ref.c = [r / c, g / c, b / c];
    }
    brushDab(md, q[0] * md.w, q[1] * md.h, Math.max(1.2, radMask), UI.brush.auto ? brushCur.ref : null);
  }
  brushCur.last = cur; brushPtr = cur;
  bumpAi(m.id); requestRender();
}
function brushBegin(e) {
  const m = params.masks[sub.mask];
  brushCur = { id: m.id, last: null, ref: null }; maskVis = true;
  if (UI.brush.auto && !UI.brush.erase) {
    const md = aiMasks[m.id], c = document.createElement('canvas'); c.width = md.w; c.height = md.h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(master, 0, 0, md.w, md.h);
    brushCur.ref = { img: g.getImageData(0, 0, md.w, md.h).data, c: null };
  }
  brushStep(e, true);
}
function brushMove(e) { if (brushCur) brushStep(e, false); }
function brushEnd() {
  if (!brushCur) return;
  const m = params.masks.find((x) => x.id === brushCur.id); brushCur = null; brushPtr = null;
  if (m) brushCommit(m);
}
function drawBrushRing() {
  if (!brushPtr || !brushActive()) return;
  const sr = stage.getBoundingClientRect();
  se('circle', { cx: brushPtr.x - sr.left, cy: brushPtr.y - sr.top, r: UI.brush.size, fill: 'none', stroke: UI.brush.erase ? '#7cc0ff' : '#fff', 'stroke-width': 1.5, 'stroke-opacity': .85, 'pointer-events': 'none' }, overlay);
}

/* ------------------------------ cong cu xem: 100%, canh bao chay sang, doc RGB, can bang trang ------------------------------ */
const vt = { clip: false, rgb: false, wb: false, pt: null };
function zoom100() {
  if (!master || !eng) return;
  if (zoom.s > 1.05) { resetZoom(); return; }
  const F = fitSize(), ratio = Math.max(master.width, master.height) / Math.max(eng.sw, eng.sh), full = eng.outputSize(renderGeo())[0] * ratio;
  zoom = { s: clamp(full / cvDpr() / F.w, 1, 14), x: 0, y: 0 };
  applyView();
}
function syncVtools() {
  $('#vt100').classList.toggle('on', zoom.s > 1.05); $('#vtClip').classList.toggle('on', vt.clip); $('#vtRgb').classList.toggle('on', vt.rgb);
}
$('#vt100').onclick = () => { zoom100(); setTimeout(syncVtools, 50); };
$('#vtClip').onclick = () => { vt.clip = !vt.clip; syncVtools(); requestRender(); if (vt.clip) toast('Đỏ = cháy sáng · Xanh = mất chi tiết vùng tối'); };
$('#vtRgb').onclick = () => { vt.rgb = !vt.rgb; if (!vt.rgb) { vt.pt = null; $('#probe').hidden = true; drawOverlay(); } else toast('Chạm hoặc kéo trên ảnh để đọc màu'); syncVtools(); };
const _applyView = applyView;
applyView = function () { _applyView(); syncVtools(); };
function probeAt(cx, cy) { vt.pt = { x: cx, y: cy }; requestRender(); }
function updateProbe() {
  const el = $('#probe');
  if (!vt.rgb || !vt.pt || !eng || !master) { el.hidden = true; return; }
  const sr = stage.getBoundingClientRect(), c = eng.canvas;
  const rgb = eng.readPixel((vt.pt.x - sr.left) * c.width / sr.width, (vt.pt.y - sr.top) * c.height / sr.height).map(Math.round);
  el.hidden = false;
  el.innerHTML = '<i style="background:rgb(' + rgb.join(',') + ')"></i><span class="r">R ' + rgb[0] + '</span><span class="g">G ' + rgb[1] + '</span><span class="b">B ' + rgb[2] + '</span><span>' + Math.round(rgb[0] / 2.55) + '/' + Math.round(rgb[1] / 2.55) + '/' + Math.round(rgb[2] / 2.55) + ' %</span>';
}
function drawProbeMark() {
  if (!vt.rgb || !vt.pt) return;
  const sr = stage.getBoundingClientRect(), x = vt.pt.x - sr.left, y = vt.pt.y - sr.top;
  se('circle', { cx: x, cy: y, r: 9, fill: 'none', stroke: '#fff', 'stroke-width': 1.5 }, overlay);
  se('path', { d: 'M' + (x - 15) + ',' + y + 'H' + (x - 4) + 'M' + (x + 4) + ',' + y + 'H' + (x + 15) + 'M' + x + ',' + (y - 15) + 'V' + (y - 4) + 'M' + x + ',' + (y + 4) + 'V' + (y + 15), stroke: '#fff', 'stroke-width': 1.5 }, overlay);
}
/* diem (toa do man hinh) -> toa do anh goc (px tren master) */
function clientToMaster(cx, cy) {
  const R = uvRect(), sr = stage.getBoundingClientRect(), geo = renderGeo(), fr = frameSize(master.width, master.height, geo.rot);
  const u = (cx - sr.left - R.x) / R.w, v = (cy - sr.top - R.y) / R.h;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  const q = outToSrc(geo, u, v, fr[0], fr[1]);
  return [Math.min(master.width - 1, Math.max(0, q[0] * master.width)), Math.min(master.height - 1, Math.max(0, q[1] * master.height))];
}
function pickWB(cx, cy) {
  vt.wb = false;
  const p = clientToMaster(cx, cy);
  if (!p) { renderPanel(); return; }
  const c = document.createElement('canvas'); c.width = 5; c.height = 5;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(master, Math.round(p[0]) - 2, Math.round(p[1]) - 2, 5, 5, 0, 0, 5, 5);
  const d = g.getImageData(0, 0, 5, 5).data; let r = 0, gg = 0, b = 0;
  for (let i = 0; i < 25; i++) { r += d[i * 4]; gg += d[i * 4 + 1]; b += d[i * 4 + 2]; }
  setWBFrom(r / 25, gg / 25, b / 25);
}
function setWBFrom(r, g, b) {
  const lin = (x) => { x = Math.max(x, 1) / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  const lr = Math.log(lin(r)), lg = Math.log(lin(g)), lb = Math.log(lin(b));
  const tt = (lb - lr) / 0.64, ti = (lg - lr - 0.32 * tt) / 0.22;
  params.temp = Math.round(clamp(tt * 100, -100, 100)); params.tint = Math.round(clamp(ti * 100, -100, 100));
  commit(); renderPanel(); requestRender();
  toast(Math.abs(tt * 100) > 100 || Math.abs(ti * 100) > 100 ? 'Điểm này lệch màu quá nhiều, đã chỉnh hết mức có thể' : 'Đã cân bằng trắng');
}
/* can bang trang tu dong (trung binh xam cua anh, bo qua vung qua toi / qua sang) */
function autoWB() {
  const c = document.createElement('canvas'); c.width = 96; c.height = Math.max(8, Math.round(96 * master.height / master.width));
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(master, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > 25 && l < 235) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } }
  if (!n) return;
  setWBFrom(r / n, gg / n, b / n);
}

/* ------------------------------ cai dat + cap nhat tai nguyen ------------------------------ */
function settingsDialog() {
  modal((box, close) => {
    box.appendChild(h('h3', '', 'Cài đặt'));
    if (AND && AND.phienBan) { try { box.appendChild(h('p', 'note', 'Camera Raw Mobile · phiên bản ' + JSON.parse(AND.phienBan()).name)); } catch (e) { } }
    const row = (title, desc, fn, cls) => { const b = h('button', 'srow2' + (cls ? ' ' + cls : ''), '<b></b><span></span>'); $('b', b).textContent = title; $('span', b).textContent = desc; b.onclick = () => { close(); fn(); }; box.appendChild(b); };
    row('Cập nhật ứng dụng', 'Kiểm tra và cài bản Camera Raw Mobile mới nhất', () => updateDialog(), 'pri2');
    row('Cập nhật mô hình AI', 'Tải lại các mô hình AI đã có trên máy, rồi kiểm tra bản ứng dụng mới', () => updateResources());
    row('Mô hình AI', 'Xem, tải thêm hoặc xoá các mô hình tách chủ thể / xoá vật thể / khử nhiễu', () => modelManager());
    row('Xoá chỉnh sửa đã lưu', 'Xoá danh sách "Ảnh gần đây" và chỉnh sửa lưu theo từng ảnh (ảnh gốc trong máy không bị ảnh hưởng)', async () => {
      if (!(await askConfirm('Xoá tất cả chỉnh sửa đã lưu?', 'Việc này không thể hoàn tác.', 'Xoá'))) return;
      try { for (const r of await Store.all('projects')) { await Store.del('projects', r.id); await Store.del('blobs', r.id); } } catch (e) { }
      if (typeof renderHome === 'function') renderHome();
      toast('Đã xoá');
    });
    row('Giới thiệu', 'Thông tin ứng dụng và mẹo sử dụng', () => about());
    const acts = h('div', 'acts'), x = h('button', 'btn', 'Đóng'); x.onclick = () => close(); acts.appendChild(x); box.appendChild(acts);
  });
}
async function updateResources() {
  const A = window.PhongToi;
  if (!A || !A.kiemTraCapNhat) { toast('Bản chạy trên trình duyệt luôn là mới nhất'); return; }
  const have = AI_INFO.filter(([k]) => AI.has(k));
  if (have.length) {
    const mb = have.reduce((s, x) => s + (parseFloat(String(x[3]).replace(',', '.')) || 0), 0);
    const yes = await askConfirm('Cập nhật mô hình AI?', 'Tải lại ' + have.length + ' mô hình đã có (' + have.map((x) => x[1]).join(', ') + '), khoảng ' + Math.round(mb) + ' MB. Nên bật Wi-Fi. Nếu bỏ qua, app vẫn kiểm tra bản ứng dụng mới.', 'Cập nhật');
    if (yes) {
      const m = $('#modal'); m.hidden = false;
      let fail = 0;
      for (let i = 0; i < have.length; i++) {
        const [key, name] = have[i];
        m.innerHTML = '<div class="box"><h3><span class="spin"></span>Cập nhật tài nguyên (' + (i + 1) + '/' + have.length + ')</h3><p class="note" id="updMsg"></p><div class="pbar"><i style="width:0"></i></div></div>';
        const msg = $('#updMsg', m), bar = $('.pbar i', m);
        msg.textContent = 'Đang chuẩn bị ' + name + '…';
        try { await AI.refresh(AI.MODELS[key], (o) => { msg.textContent = o.msg || ''; bar.style.width = Math.max(0, Math.min(100, o.pct || 0)) + '%'; }); }
        catch (e) { fail++; toast('Không cập nhật được ' + name + ': ' + (e && e.message ? e.message : e)); await new Promise((r) => setTimeout(r, 1500)); }
      }
      m.hidden = true; m.innerHTML = '';
      toast(fail ? 'Có ' + fail + ' mô hình chưa cập nhật được (bản cũ vẫn dùng được)' : 'Đã cập nhật mô hình AI');
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  checkUpdate(false);
}
$('#btnSet').innerHTML = svgI('gear');
$('#btnSet').onclick = settingsDialog;
(function () {
  const b = $('#btnUpd'); if (!b) return;
  const v = appVersion();
  if (!AND) { b.hidden = true; return; }
  if (v) $('#updTxt').textContent = 'Cập nhật ứng dụng · v' + v;
  b.onclick = () => updateDialog();
})();
