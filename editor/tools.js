'use strict';
/* Phong Toi - cong cu AI trong giao dien: tach chu the/hau canh, xoa vat the, khu nhieu.
   Phu thuoc engine.js, app.js, ai.js (nap sau app.js). */

let aiMasks = {};            // id -> {w,h,data}  (mat na AI, toa do theo anh nguon)
let maskVis = true;          // to mau do len vung chon khi dang o tab Mat na
let healPatches = [], healApplied = 0;     // cac mieng vá (xoa vat the / khu nhieu) da ap vao anh goc
const heal = { strokes: [], cur: null, brush: 22 };
const dn = { size: 640, strength: 0.85 };

function syncAi(e) {
  const ms = params.masks.slice(0, 4);
  e.setAiMasks(ms.map((m) => (m.type === 'ai' ? aiMasks[m.id] || null : null)), ms.map((m) => (m.type === 'ai' ? m.id : '-')).join('|'));
}
function resetTools() { aiMasks = {}; healPatches = []; healApplied = 0; heal.strokes = []; heal.cur = null; }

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
    commit(); renderPanel(); requestRender();
    toast('Đã chọn xong. Vùng đỏ là phần sẽ được chỉnh');
  } catch (e) { aiErr(e); } finally { P.close(); }
}
function aiMaskPanel(f, m, i) {
  f.appendChild(S('Độ mềm viền', 'masks.' + i + '.soft', 0, 1, 0.01, { def: 0.3, fmt: (v) => Math.round(v * 100) + '' }));
  f.appendChild(toggle('Hiện vùng chọn (màu đỏ)', maskVis, (v) => { maskVis = v; renderPanel(); requestRender(); }));
}

/* ------------------------------ xoa vat the / khuyet diem ------------------------------ */
function panelHeal(f) {
  f.appendChild(sec('Xoá vật thể / khuyết điểm (AI)'));
  f.appendChild(h('div', 'note', 'Tô lên thứ cần xoá (mụn, dây điện, người đi ngang…) rồi bấm "Xoá". Chụm 2 ngón để phóng to / di chuyển ảnh. AI sẽ vẽ lại vùng đó cho liền với xung quanh.'));
  f.appendChild(sec('Cỡ cọ'));
  f.appendChild(chips([[8, 'Nhỏ'], [22, 'Vừa'], [42, 'Lớn'], [70, 'Rất lớn']], heal.brush, (v) => { heal.brush = v; renderPanel(); }));
  const r = h('div', 'row'); r.style.marginTop = '10px';
  const go = h('button', 'chip on', 'Xoá (AI)'), un = h('button', 'chip', 'Bỏ nét cuối'), cl = h('button', 'chip', 'Xoá hết nét');
  go.onclick = runHeal;
  un.onclick = () => { heal.strokes.pop(); drawOverlay(); };
  cl.onclick = () => { heal.strokes = []; drawOverlay(); };
  r.append(go, un, cl); f.appendChild(r);
  f.appendChild(h('div', 'note', 'Đã xử lý bằng AI: ' + healApplied + ' lần (có thể hoàn tác bằng nút ↶ phía trên).'));
  f.appendChild(h('div', 'note', 'Lần đầu dùng cần tải mô hình AI (28 MB) về máy, sau đó chạy ngay trên máy, không gửi ảnh đi đâu. Mỗi lần xoá mất vài giây. Hợp nhất với vật nhỏ trên nền đơn giản; vật lớn/nền phức tạp có thể bị nhoè.'));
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
function healEnd() { if (heal.cur) { heal.strokes.push(heal.cur); heal.cur = null; drawOverlay(); } }
function healCancel() { if (heal.cur) { heal.cur = null; drawOverlay(); } }

async function runHeal() {
  if (!heal.strokes.length) { toast('Hãy tô lên vật cần xoá trước'); return; }
  const P = aiProgress('Xoá vật thể (AI)');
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
    const res = await AI.inpaint(prev.data, cw, ch, hole, P.update);
    const out = new Uint8ClampedArray(prev.data);
    for (let i = 0; i < cw * ch; i++) {
      const a = hole[i] ? 1 : Math.min(1, sd[i * 4 + 3] / 255 * 1.2);
      if (a > 0) for (let c = 0; c < 3; c++) out[i * 4 + c] = prev.data[i * 4 + c] * (1 - a) + res[i * 4 + c] * a;
    }
    heal.strokes = [];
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
