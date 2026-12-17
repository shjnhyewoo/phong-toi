'use strict';
/* Phong Toi - cac cong cu AI chay ngay tren may bang ONNX Runtime Web (wasm).
   Mo hinh tai ve mot lan (luu tren may), khong gui anh di dau ca. */
const AI = (function () {
  const AND = window.PhongToi || null;
  const WEB_BASE = location.pathname.indexOf('/editor/') >= 0 ? '../models/' : 'models/';
  const MODELS = {
    seg: { file: 'u2netp.onnx', bytes: 4574861, label: 'mô hình tách chủ thể (4,6 MB)' },
    inp: { file: 'migan_pipeline_v2.onnx', bytes: 28079181, label: 'mô hình xoá vật thể (28 MB)', heavy: true },
    dn: { file: 'scunet_color_15.onnx', ext: 'scunet_color_15.onnx.data', bytes: 76933814, label: 'mô hình khử nhiễu (77 MB)', heavy: true }
  };
  const mUrl = (f) => new URL((AND ? '/_model/' : WEB_BASE) + f, location.href).href;

  /* ---- tai mo hinh (Android: cau noi tai ve bo nho may; web: lay thang) ---- */
  const pending = {};
  window.onMoHinh = (j) => {
    const o = typeof j === 'string' ? JSON.parse(j) : j;
    const p = pending[o.file]; if (!p) return;
    if (o.state === 'progress') { p.prog && p.prog(o.done, o.total); }
    else if (o.state === 'done') { delete pending[o.file]; p.res(); }
    else if (o.state === 'error') { delete pending[o.file]; p.rej(new Error(o.error || 'Không tải được mô hình')); }
  };
  function download(file, prog) {
    return new Promise((res, rej) => { pending[file] = { res, rej, prog }; AND.taiMoHinh(file); });
  }
  async function ensureFiles(m, prog) {
    if (!AND || !AND.taiMoHinh) return;
    const files = [m.file].concat(m.ext ? [m.ext] : []);
    for (const f of files) {
      if (AND.moHinhCo(f)) continue;
      if (prog) prog({ msg: 'Đang tải ' + m.label + '… chỉ cần tải một lần', pct: 0 });
      await download(f, (d, t) => prog && prog({ msg: 'Đang tải ' + m.label + '… ' + Math.round(d / 1048576) + '/' + Math.round(t / 1048576) + ' MB', pct: t ? d / t * 100 : -1 }));
    }
  }

  /* ---- ONNX Runtime ---- */
  let ortP = null;
  function loadOrt() {
    if (ortP) return ortP;
    ortP = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'ort.wasm.min.js';
      s.onload = () => {
        try {
          ort.env.wasm.wasmPaths = new URL('./', location.href).href;
          ort.env.wasm.numThreads = Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2));
          res(ort);
        } catch (e) { ortP = null; rej(e); }
      };
      s.onerror = () => { ortP = null; rej(new Error('Không nạp được bộ chạy AI')); };
      document.head.appendChild(s);
    });
    return ortP;
  }
  const sess = {};
  async function session(key, prog) {
    if (sess[key]) return sess[key];
    const m = MODELS[key];
    for (const k in sess) if (MODELS[k].heavy && k !== key) { try { await sess[k].release(); } catch (e) { } delete sess[k]; }
    await loadOrt();
    await ensureFiles(m, prog);
    if (prog) prog({ msg: 'Đang nạp ' + m.label + '…', pct: -1 });
    await new Promise((r) => setTimeout(r, 30));
    const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    if (m.ext) opts.externalData = [{ path: m.ext, data: mUrl(m.ext) }];
    try { sess[key] = await ort.InferenceSession.create(mUrl(m.file), opts); }
    catch (e) { throw new Error('Chưa có ' + m.label + ' hoặc không nạp được: ' + (e && e.message ? e.message : e)); }
    return sess[key];
  }
  async function free(key) { if (sess[key]) { try { await sess[key].release(); } catch (e) { } delete sess[key]; } }
  const yieldUI = () => new Promise((r) => setTimeout(r, 0));
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  /* ---- loc dan huong (guided filter) de mat na bam sat cac canh ---- */
  function box(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const o = y * w; let s = 0;
      for (let x = 0; x <= Math.min(r, w - 1); x++) s += src[o + x];
      for (let x = 0; x < w; x++) {
        const lo = Math.max(0, x - r), hi = Math.min(w - 1, x + r);
        tmp[o + x] = s / (hi - lo + 1);
        if (x - r >= 0) s -= src[o + x - r];
        if (x + r + 1 <= w - 1) s += src[o + x + r + 1];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = 0; y <= Math.min(r, h - 1); y++) s += tmp[y * w + x];
      for (let y = 0; y < h; y++) {
        const lo = Math.max(0, y - r), hi = Math.min(h - 1, y + r);
        out[y * w + x] = s / (hi - lo + 1);
        if (y - r >= 0) s -= tmp[(y - r) * w + x];
        if (y + r + 1 <= h - 1) s += tmp[(y + r + 1) * w + x];
      }
    }
    return out;
  }
  function guided(I, p, w, h, r, eps) {
    const n = w * h, II = new Float32Array(n), Ip = new Float32Array(n);
    for (let i = 0; i < n; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
    const mI = box(I, w, h, r), mp = box(p, w, h, r), mII = box(II, w, h, r), mIp = box(Ip, w, h, r);
    const a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = mII[i] - mI[i] * mI[i], c = mIp[i] - mI[i] * mp[i];
      a[i] = c / (v + eps); b[i] = mp[i] - a[i] * mI[i];
    }
    const ma = box(a, w, h, r), mb = box(b, w, h, r), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = ma[i] * I[i] + mb[i];
    return out;
  }

  /* ---- tach chu the (U2-Net nho) -> mat na 0..255 theo toa do anh ---- */
  async function segment(src, prog) {
    const s = await session('seg', prog);
    if (prog) prog({ msg: 'Đang nhận diện chủ thể…', pct: -1 });
    await yieldUI();
    const N = 320;
    const c = mkCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, N, N);
    const d = g.getImageData(0, 0, N, N).data;
    let mx = 1; for (let i = 0; i < N * N; i++) { mx = Math.max(mx, d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); }
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225], t = new Float32Array(3 * N * N);
    for (let i = 0; i < N * N; i++) for (let ch = 0; ch < 3; ch++) t[ch * N * N + i] = (d[i * 4 + ch] / mx - mean[ch]) / std[ch];
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, N, N]) });
    const p = out[s.outputNames[0]].data;
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < N * N; i++) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); }
    const sp = new Float32Array(N * N); const rg = Math.max(hi - lo, 1e-6);
    for (let i = 0; i < N * N; i++) sp[i] = (p[i] - lo) / rg;
    // phong len + lam sac theo anh that
    const sw = src.width || src.naturalWidth, sh = src.height || src.naturalHeight, k = Math.min(1, 1024 / Math.max(sw, sh));
    const W = Math.max(8, Math.round(sw * k)), H = Math.max(8, Math.round(sh * k));
    const up = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const fy = Math.min(N - 1.001, Math.max(0, (y + 0.5) * N / H - 0.5)), y0 = Math.floor(fy), ty = fy - y0;
      for (let x = 0; x < W; x++) {
        const fx = Math.min(N - 1.001, Math.max(0, (x + 0.5) * N / W - 0.5)), x0 = Math.floor(fx), tx = fx - x0;
        const a = sp[y0 * N + x0], b2 = sp[y0 * N + x0 + 1], c2 = sp[(y0 + 1) * N + x0], d2 = sp[(y0 + 1) * N + x0 + 1];
        up[y * W + x] = (a * (1 - tx) + b2 * tx) * (1 - ty) + (c2 * (1 - tx) + d2 * tx) * ty;
      }
    }
    const gc = mkCanvas(W, H), gg = gc.getContext('2d', { willReadFrequently: true });
    gg.imageSmoothingQuality = 'high'; gg.drawImage(src, 0, 0, W, H);
    const gd = gg.getImageData(0, 0, W, H).data, guide = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) guide[i] = (gd[i * 4] * 0.299 + gd[i * 4 + 1] * 0.587 + gd[i * 4 + 2] * 0.114) / 255;
    await yieldUI();
    const r = Math.max(4, Math.round(Math.max(W, H) / 110));
    const ref = guided(guide, up, W, H, r, 2e-3);
    const data = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const v = Math.min(1, Math.max(0, (ref[i] - 0.5) * 1.35 + 0.5));
      data[i] = Math.round(v * 255);
    }
    return { w: W, h: H, data };
  }

  /* ---- xoa vat the (MI-GAN): rgba + mat na lo (255 = vung can xoa) -> RGBA moi ---- */
  async function inpaint(rgba, w, h, hole, prog) {
    const s = await session('inp', prog);
    if (prog) prog({ msg: 'AI đang vẽ lại vùng được chọn…', pct: -1 });
    await yieldUI();
    const n = w * h, chw = new Uint8Array(3 * n), mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) { chw[i] = rgba[i * 4]; chw[n + i] = rgba[i * 4 + 1]; chw[2 * n + i] = rgba[i * 4 + 2]; mask[i] = hole[i] ? 0 : 255; }
    const out = await s.run({ image: new ort.Tensor('uint8', chw, [1, 3, h, w]), mask: new ort.Tensor('uint8', mask, [1, 1, h, w]) });
    const od = out[s.outputNames[0]].data, res = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { res[i * 4] = od[i]; res[i * 4 + 1] = od[n + i]; res[i * 4 + 2] = od[2 * n + i]; res[i * 4 + 3] = 255; }
    return res;
  }

  /* ---- xoa vat the OFFLINE (khong can mo hinh): tong hop hoa tiet theo mau (kieu Criminisi) ----
     Chay hoan toan bang CPU/JS. Vung xoa lon duoc xu ly o do phan giai thap hon roi phong len. */
  async function inpaintClassic(rgba, w, h, hole, prog, cancelled) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hole[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return new Uint8ClampedArray(rgba);
    const WORK = 200, big = Math.max(x1 - x0 + 1, y1 - y0 + 1);
    const sc = big > WORK ? WORK / big : 1;
    const W = Math.max(16, Math.round(w * sc)), H = Math.max(16, Math.round(h * sc));
    // anh lam viec (co the thu nho)
    let src = rgba, hm = hole;
    if (sc < 1) {
      const a = document.createElement('canvas'); a.width = w; a.height = h;
      a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
      const b = document.createElement('canvas'); b.width = W; b.height = H;
      const bg = b.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high'; bg.drawImage(a, 0, 0, W, H);
      src = bg.getImageData(0, 0, W, H).data;
      hm = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        // o thu nho la "lo" neu bat ky diem nao trong khoi tuong ung la lo (mo rong 1px de chac chan)
        const sx = Math.min(w - 1, Math.floor(x / sc)), sy = Math.min(h - 1, Math.floor(y / sc));
        let v = 0; const r = Math.ceil(1 / sc);
        for (let j = 0; j < r && !v; j++) for (let i = 0; i < r; i++) { const yy = Math.min(h - 1, sy + j), xx = Math.min(w - 1, sx + i); if (hole[yy * w + xx]) { v = 1; break; } }
        hm[y * W + x] = v;
      }
    }
    const R = 4, P = 2 * R + 1, N = W * H;
    const px = new Float32Array(N * 3), kn = new Uint8Array(N), conf = new Float32Array(N), orig = new Uint8Array(N);
    for (let i = 0; i < N; i++) { px[i * 3] = src[i * 4]; px[i * 3 + 1] = src[i * 4 + 1]; px[i * 3 + 2] = src[i * 4 + 2]; kn[i] = hm[i] ? 0 : 1; conf[i] = kn[i]; orig[i] = kn[i]; }
    // lam day lo: dam bao khong co diem anh o ria
    const gray = (i) => 0.299 * px[i * 3] + 0.587 * px[i * 3 + 1] + 0.114 * px[i * 3 + 2];
    // danh sach mau nguon: khoi PxP hoan toan nam trong vung ANH THAT, gan vung lo
    let hx0 = W, hy0 = H, hx1 = -1, hy1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!kn[y * W + x]) { if (x < hx0) hx0 = x; if (x > hx1) hx1 = x; if (y < hy0) hy0 = y; if (y > hy1) hy1 = y; }
    const SW = Math.max(60, Math.round(Math.max(hx1 - hx0, hy1 - hy0) * 1.2) + 40);
    const sx0 = Math.max(R, hx0 - SW), sx1 = Math.min(W - 1 - R, hx1 + SW), sy0 = Math.max(R, hy0 - SW), sy1 = Math.min(H - 1 - R, hy1 + SW);
    const cand = [];
    const okBlock = (cx, cy) => { for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (!orig[(cy + j) * W + cx + i]) return false; return true; };
    const stride = 2;
    for (let y = sy0; y <= sy1; y += stride) for (let x = sx0; x <= sx1; x += stride) if (okBlock(x, y)) cand.push(y * W + x);
    if (!cand.length) throw new Error('Không đủ vùng ảnh xung quanh để tham chiếu. Hãy chọn vùng nhỏ hơn.');
    let CAND = cand;
    if (cand.length > 6000) { CAND = []; const stp = cand.length / 6000; for (let i = 0; i < 6000; i++) CAND.push(cand[Math.floor(i * stp)]); }
    let remaining = 0; for (let i = 0; i < N; i++) if (!kn[i]) remaining++;
    const total = remaining; let iter = 0;
    const patchConf = (cx, cy) => { let s = 0, c = 0; for (let j = -R; j <= R; j++) { const yy = cy + j; if (yy < 0 || yy >= H) continue; for (let i = -R; i <= R; i++) { const xx = cx + i; if (xx < 0 || xx >= W) continue; s += conf[yy * W + xx]; c++; } } return s / (P * P); };
    const kv = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 1 : kn[y * W + x];
    while (remaining > 0) {
      // tim diem tren duong bien co uu tien cao nhat
      let best = -1, bp = -1;
      for (let y = hy0; y <= hy1; y++) for (let x = hx0; x <= hx1; x++) {
        const i = y * W + x; if (kn[i]) continue;
        if (!(kv(x - 1, y) || kv(x + 1, y) || kv(x, y - 1) || kv(x, y + 1))) continue;
        // phap tuyen tu mat na
        let nx = kv(x + 1, y) - kv(x - 1, y), ny = kv(x, y + 1) - kv(x, y - 1);
        const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        // do doc anh tai diem da biet lan can (isophote = vuong goc voi gradient)
        let gx = 0, gy = 0, gm = -1;
        for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
          const xx = x + k, yy = y + j; if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue;
          const q = yy * W + xx; if (!kn[q] || !kn[q - 1] || !kn[q + 1] || !kn[q - W] || !kn[q + W]) continue;
          const dx = (gray(q + 1) - gray(q - 1)) / 2, dy = (gray(q + W) - gray(q - W)) / 2, m = dx * dx + dy * dy;
          if (m > gm) { gm = m; gx = dx; gy = dy; }
        }
        const D = gm < 0 ? 0.001 : Math.abs(-gy * nx + gx * ny) / 255 + 0.001;
        const pr = patchConf(x, y) * (D + 0.05);
        if (pr > bp) { bp = pr; best = i; }
      }
      if (best < 0) break;
      const cx = best % W, cy = (best / W) | 0, pc = patchConf(cx, cy);
      // tim mau nguon khop nhat (SSD tren cac diem da biet cua mau dich)
      const tl = [];
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const xx = cx + i, yy = cy + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const q = yy * W + xx; if (kn[q]) tl.push(j * W + i, q); }
      let bc = CAND[0], bs = 1e30;
      for (let c = 0; c < CAND.length; c++) {
        const base = CAND[c]; let s = 0;
        for (let t = 0; t < tl.length; t += 2) {
          const a = (base + tl[t]) * 3, b = tl[t + 1] * 3;
          const d0 = px[a] - px[b], d1 = px[a + 1] - px[b + 1], d2 = px[a + 2] - px[b + 2];
          s += d0 * d0 + d1 * d1 + d2 * d2;
          if (s >= bs) break;
        }
        if (s < bs) { bs = s; bc = base; }
      }
      // chep cac diem chua biet
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const xx = cx + i, yy = cy + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const q = yy * W + xx; if (kn[q]) continue;
        const s2 = (bc + j * W + i) * 3;
        px[q * 3] = px[s2]; px[q * 3 + 1] = px[s2 + 1]; px[q * 3 + 2] = px[s2 + 2];
        kn[q] = 1; conf[q] = pc; remaining--;
      }
      if ((++iter & 15) === 0) { if (prog) prog({ msg: 'Đang tổng hợp lại vùng được chọn (offline)… ' + Math.round((1 - remaining / total) * 100) + '%', pct: (1 - remaining / total) * 100, cancel: true }); await yieldUI(); if (cancelled && cancelled()) throw new Error('cancel'); }
    }
    // ket qua o do phan giai lam viec -> do phan giai that
    const res = new Uint8ClampedArray(rgba);
    if (sc >= 1) {
      for (let i = 0; i < N; i++) if (hole[i]) { res[i * 4] = px[i * 3]; res[i * 4 + 1] = px[i * 3 + 1]; res[i * 4 + 2] = px[i * 3 + 2]; res[i * 4 + 3] = 255; }
    } else {
      const sm = new Uint8ClampedArray(N * 4); for (let i = 0; i < N; i++) { sm[i * 4] = px[i * 3]; sm[i * 4 + 1] = px[i * 3 + 1]; sm[i * 4 + 2] = px[i * 3 + 2]; sm[i * 4 + 3] = 255; }
      const a = document.createElement('canvas'); a.width = W; a.height = H; a.getContext('2d').putImageData(new ImageData(sm, W, H), 0, 0);
      const b = document.createElement('canvas'); b.width = w; b.height = h;
      const bg = b.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high'; bg.drawImage(a, 0, 0, w, h);
      const up = bg.getImageData(0, 0, w, h).data;
      for (let i = 0; i < w * h; i++) if (hole[i]) { res[i * 4] = up[i * 4]; res[i * 4 + 1] = up[i * 4 + 1]; res[i * 4 + 2] = up[i * 4 + 2]; res[i * 4 + 3] = 255; }
    }
    return res;
  }

  /* Them hat/nhieu vao vung vua ve cho khop do chi tiet cua anh xung quanh (tranh vung vá bi "min" hon anh).
     orig: anh goc RGBA; res: ket qua (ham sua truc tiep res). */
  function matchGrain(orig, res, w, h, hole) {
    const lum = (d, i) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    const hp = (d, x, y) => lum(d, y * w + x) - (lum(d, y * w + x - 1) + lum(d, y * w + x + 1) + lum(d, (y - 1) * w + x) + lum(d, (y + 1) * w + x)) / 4;
    // do nhieu vung xung quanh: lay diem anh that trong vanh dai quanh lo
    let rs = 0, rn = 0, fs = 0, fn = 0;
    const near = new Uint8Array(w * h), RAD = 14;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (hole[y * w + x]) {
      for (let j = -RAD; j <= RAD; j += 2) { const yy = y + j; if (yy < 1 || yy >= h - 1) continue; for (let i = -RAD; i <= RAD; i += 2) { const xx = x + i; if (xx < 1 || xx >= w - 1) continue; near[yy * w + xx] = 1; } }
    }
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const q = y * w + x;
      if (near[q] && !hole[q] && !hole[q - 1] && !hole[q + 1] && !hole[q - w] && !hole[q + w]) { const v = hp(orig, x, y); rs += v * v; rn++; }
      else if (hole[q] && hole[q - 1] && hole[q + 1] && hole[q - w] && hole[q + w]) { const v = hp(res, x, y); fs += v * v; fn++; }
    }
    if (rn < 50 || fn < 20) return;
    const rstd = Math.sqrt(rs / rn), fstd = Math.sqrt(fs / fn);
    const add = Math.sqrt(Math.max(0, rstd * rstd - fstd * fstd)) * 0.95;
    if (add < 0.4) return;
    const gauss = () => { let s = 0; for (let k = 0; k < 4; k++) s += Math.random(); return (s - 2) * 1.732; };
    for (let i = 0; i < w * h; i++) if (hole[i]) {
      const n = gauss() * add * 1.35;   // hp cua nhieu trang ~ 0.74 do lech chuan nen nhan he so de bu
      res[i * 4] = Math.max(0, Math.min(255, res[i * 4] + n)); res[i * 4 + 1] = Math.max(0, Math.min(255, res[i * 4 + 1] + n)); res[i * 4 + 2] = Math.max(0, Math.min(255, res[i * 4 + 2] + n));
    }
  }

  /* ---- khu nhieu (SCUNet) theo tung o 256x256 chong lan ---- */
  async function denoise(rgba, w, h, strength, prog, cancelled) {
    const s = await session('dn', prog);
    const T = 256, OV = 32, ST = T - OV;
    const xs = [], ys = [];
    for (let x = 0; ; x += ST) { xs.push(x); if (x + T >= w) break; }
    for (let y = 0; ; y += ST) { ys.push(y); if (y + T >= h) break; }
    const total = xs.length * ys.length, acc = new Float32Array(w * h * 3), ws = new Float32Array(w * h);
    const win = new Float32Array(T); for (let i = 0; i < T; i++) win[i] = Math.min(1, (i + 1) / OV, (T - i) / OV);
    const inp = new Float32Array(3 * T * T), name = s.inputNames[0];
    let done = 0; const t0 = performance.now();
    for (const y0 of ys) for (const x0 of xs) {
      if (cancelled && cancelled()) throw new Error('cancel');
      for (let j = 0; j < T; j++) {
        const sy = Math.min(h - 1, y0 + j);
        for (let i = 0; i < T; i++) {
          const sx = Math.min(w - 1, x0 + i), o = (sy * w + sx) * 4, q = j * T + i;
          inp[q] = rgba[o] / 255; inp[T * T + q] = rgba[o + 1] / 255; inp[2 * T * T + q] = rgba[o + 2] / 255;
        }
      }
      const out = await s.run({ [name]: new ort.Tensor('float32', inp, [1, 3, T, T]) });
      const od = out[s.outputNames[0]].data;
      for (let j = 0; j < T && y0 + j < h; j++) for (let i = 0; i < T && x0 + i < w; i++) {
        const q = j * T + i, o = (y0 + j) * w + x0 + i, wt = win[i] * win[j];
        acc[o * 3] += od[q] * wt; acc[o * 3 + 1] += od[T * T + q] * wt; acc[o * 3 + 2] += od[2 * T * T + q] * wt; ws[o] += wt;
      }
      done++;
      const el = (performance.now() - t0) / 1000, eta = el / done * (total - done);
      if (prog) prog({ msg: 'AI khử nhiễu… ô ' + done + '/' + total + (done < total ? ' · còn khoảng ' + fmtTime(eta) : ''), pct: done / total * 100, cancel: true });
      await yieldUI();
    }
    const res = new Uint8ClampedArray(w * h * 4);
    for (let o = 0; o < w * h; o++) {
      const k = ws[o] || 1;
      for (let c = 0; c < 3; c++) {
        const v = Math.min(1, Math.max(0, acc[o * 3 + c] / k)) * 255;
        res[o * 4 + c] = rgba[o * 4 + c] * (1 - strength) + v * strength;
      }
      res[o * 4 + 3] = 255;
    }
    return res;
  }
  function fmtTime(sec) { sec = Math.max(1, Math.round(sec)); return sec >= 90 ? Math.round(sec / 60) + ' phút' : sec + ' giây'; }

  /* uoc luong toc do 1 o (de bao truoc cho nguoi dung) */
  const threads = () => (typeof ort !== 'undefined' && ort.env && ort.env.wasm ? ort.env.wasm.numThreads : 1);
  /* quan ly mo hinh (man hinh "Mo hinh AI"): trang thai / tai / xoa */
  const has = (key) => { const m = MODELS[key]; if (!AND || !AND.moHinhCo) return true; return [m.file].concat(m.ext ? [m.ext] : []).every((f) => AND.moHinhCo(f)); };
  const remove = async (key) => {
    const m = MODELS[key]; await free(key);
    [m.file].concat(m.ext ? [m.ext] : []).forEach((f) => { try { AND.xoaMoHinh && AND.xoaMoHinh(f); } catch (e) { } });
  };
  /* tai lai (ghi de) cac tep cua mot mo hinh - dung khi cap nhat tai nguyen; tep cu giu nguyen neu tai loi */
  async function refresh(m, prog) {
    if (!AND || !AND.taiMoHinh) return;
    const key = Object.keys(MODELS).find((k) => MODELS[k] === m);
    if (key) await free(key);
    for (const f of [m.file].concat(m.ext ? [m.ext] : [])) {
      await download(f, (d, t) => prog && prog({ msg: 'Đang cập nhật ' + m.label + '… ' + Math.round(d / 1048576) + '/' + Math.round(t / 1048576) + ' MB', pct: t ? d / t * 100 : -1 }));
    }
  }
  return { has, remove, ensureFiles, refresh, segment, inpaint, inpaintClassic, matchGrain, denoise, session, loadOrt, free, MODELS, fmtTime, threads, mUrl };
})();
