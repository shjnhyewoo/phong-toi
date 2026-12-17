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
  return { segment, inpaint, denoise, session, loadOrt, free, MODELS, fmtTime, threads, mUrl };
})();
