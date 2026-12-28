// ניתוח קול, נכתב מאפס וללא ספריות: גובה צליל, מאפייני הגייה, יישור בזמן והשוואת מנגינה.
// הקלט תמיד Float32Array מונו ב-16kHz. יחידת הזמן הפנימית: מסגרת של 20 אלפיות שנייה.
export const RATE = 16000, HOP = 320, FPS = RATE / HOP;

// ---------- FFT ----------
const N = 512, cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2), rev = new Uint16Array(N);
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N); }
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 9; b++) if (i & (1 << b)) r |= 256 >> b; rev[i] = r; }
function fft(re, im) {
  for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { const a = re[i], b = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b; } }
  for (let s = 2; s <= N; s <<= 1) for (let i = 0, h = s >> 1, q = N / s; i < N; i += s) for (let k = 0; k < h; k++) {
    const c = cosT[k * q], d = sinT[k * q], a = i + k, b = a + h;
    const x = re[b] * c + im[b] * d, y = im[b] * c - re[b] * d;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}
const NM = 26, NC = 12, WIN = 400, hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
const mel = f => 2595 * Math.log10(1 + f / 700), imel = m => 700 * (10 ** (m / 2595) - 1);
const edges = Array.from({ length: NM + 2 }, (_, i) => imel(mel(100) + (mel(7000) - mel(100)) * i / (NM + 1)) * N / RATE);

// ---------- גובה צליל (YIN) ----------
function pitchTrack(x, frames) {
  // סינון ודילול ל-8kHz: מספיק לקול אדם ומהיר פי ארבעה
  const y = new Float32Array(x.length >> 1);
  for (let i = 1; i < y.length - 1; i++) y[i] = 0.25 * x[2 * i - 1] + 0.5 * x[2 * i] + 0.25 * x[2 * i + 1];
  // החלון הוא שני חצאים, והחצי השני של מסגרת אחת הוא הראשון של הבאה: מחשבים כל חצי פעם אחת
  const H = 160, W = 2 * H, tMin = 11, tMax = 115, f0 = new Float32Array(frames), d = new Float32Array(tMax + 2);
  let A = new Float32Array(tMax + 2), B = new Float32Array(tMax + 2), have = -1;
  const half = (s, o) => { for (let t = 1; t <= tMax + 1; t++) { let e = 0; for (let i = s; i < s + H; i += 2) { const q = y[i] - y[i + t], r = y[i + 1] - y[i + 1 + t]; e += q * q + r * r; } o[t] = e; } };
  for (let f = 0; f < frames; f++) {
    const s = Math.max(0, f * HOP / 2 + HOP / 4 - (W + tMax) / 2 | 0);
    if (s + W + tMax + 1 >= y.length) continue;
    if (have === s) [A, B] = [B, A]; else half(s, A);
    half(s + H, B); have = s + H;
    let run = 0, best = -1;
    for (let t = 1; t <= tMax + 1; t++) { const e = A[t] + B[t]; run += e; d[t] = run > 0 ? e * t / run : 1; }
    for (let t = tMin; t <= tMax; t++) if (d[t] < 0.15) { while (t < tMax && d[t + 1] < d[t]) t++; best = t; break; }
    if (best < 0) { let m = 0.3; for (let t = tMin; t <= tMax; t++) if (d[t] < m) { m = d[t]; best = t; } }
    if (best < 0) continue;
    const a = d[best - 1], b = d[best], c = d[best + 1], den = a - 2 * b + c;
    f0[f] = 12 * Math.log2(8000 / (best + (den ? 0.5 * (a - c) / den : 0)) / 55); // חצאי טונים מעל 55Hz
  }
  return f0;
}
function cleanPitch(p, loud) {
  const n = p.length, q = new Float32Array(n);
  for (let i = 0; i < n; i++) if (!loud[i]) p[i] = 0;
  for (let i = 0; i < n; i++) {
    if (!p[i]) continue;
    const w = [];
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) if (p[j]) w.push(p[j]);
    if (w.length < 3) continue;                      // צליל בודד בין רעשים
    w.sort((a, b) => a - b); q[i] = w[w.length >> 1];
  }
  // קפיצת אוקטבה קצרה היא כמעט תמיד טעות מדידה
  for (let i = 1; i < n; i++) {
    if (!q[i] || !q[i - 1]) continue;
    const j = q[i] - q[i - 1];
    if (Math.abs(Math.abs(j) - 12) < 1.5) {
      let e = i; while (e < n && q[e] && Math.abs(q[e] - q[i]) < 4) e++;
      if (e - i < 10) for (let k = i; k < e; k++) q[k] -= 12 * Math.sign(j);
    }
  }
  return q;
}

/** החלק הכבד, שתלוי רק בסביבה הקרובה של כל מסגרת: אפשר לחשב אותו במנות ולחבר (ראו rawStream, gatherRaw). */
export function raw(x) {
  const frames = Math.max(1, Math.floor(x.length / HOP)), db = new Float32Array(frames), mf = new Float32Array(frames * NC);
  const re = new Float32Array(N), im = new Float32Array(N), lm = new Float32Array(NM);
  for (let f = 0; f < frames; f++) {
    const s = f * HOP + HOP / 2 - WIN / 2;
    re.fill(0); im.fill(0);
    let e = 0;
    for (let i = 0; i < WIN; i++) { const a = x[s + i] || 0, b = x[s + i - 1] || 0; e += a * a; re[i] = (a - 0.95 * b) * hann[i]; }
    db[f] = 10 * Math.log10(e / WIN + 1e-10);
    fft(re, im);
    for (let m = 0; m < NM; m++) {
      let p = 0; const [l, c, h] = [edges[m], edges[m + 1], edges[m + 2]];
      for (let k = Math.ceil(l); k < h; k++) p += (re[k] * re[k] + im[k] * im[k]) * (k < c ? (k - l) / (c - l) : (h - k) / (h - c));
      lm[m] = Math.log(p + 1e-7);
    }
    for (let c = 0; c < NC; c++) { let v = 0; for (let m = 0; m < NM; m++) v += lm[m] * Math.cos(Math.PI * (c + 1) * (m + 0.5) / NM); mf[f * NC + c] = v; }
  }
  return { frames, db, mf, p: pitchTrack(x, frames) };
}
/** raw של קול שמגיע במנות. add(x, n): כל הקול עד עכשיו, n דגימות ממנו תקפות. last: אין המשך. */
export function rawStream() {
  const R = { frames: 0, db: new Float32Array(3000), mf: new Float32Array(3000 * NC), p: new Float32Array(3000) }, M = 3;
  return {
    R,
    add(x, n, last) {
      const to = last ? Math.max(1, Math.floor(n / HOP)) : Math.floor(n / HOP) - M, a = R.frames; if (to <= a) return;
      if (to > R.db.length) for (const k of ['db', 'mf', 'p']) { const z = new Float32Array(to * 2 * (k === 'mf' ? NC : 1)); z.set(R[k]); R[k] = z; }
      const s = Math.max(0, a - M), q = raw(x.subarray(s * HOP, Math.min(n, (to + M) * HOP)));
      R.db.set(q.db.subarray(a - s, to - s), a); R.p.set(q.p.subarray(a - s, to - s), a); R.mf.set(q.mf.subarray((a - s) * NC, (to - s) * NC), a * NC); R.frames = to;
    },
  };
}
/** מחבר קטעים [מ, עד) של מסגרות. */
export function gatherRaw(R, parts) {
  const ps = parts.map(([a, b]) => [a, Math.min(b, R.frames)]).filter(([a, b]) => b > a), n = ps.reduce((s, [a, b]) => s + b - a, 0), o = { frames: Math.max(1, n), db: new Float32Array(Math.max(1, n)), mf: new Float32Array(Math.max(1, n) * NC), p: new Float32Array(Math.max(1, n)) }; let q = 0;
  for (const [a, b] of ps) { o.db.set(R.db.subarray(a, b), q); o.p.set(R.p.subarray(a, b), q); o.mf.set(R.mf.subarray(a * NC, b * NC), q * NC); q += b - a; }
  return o;
}
/** מאפיינים לכל מסגרת: גובה, עוצמה, דיבור/שקט, ומקדמי הגייה מנורמלים לדובר. */
export const features = x => assemble(raw(x));
/** משנה את r.mf במקום. */
export function assemble({ frames, db, mf, p }) {
  const sorted = Float32Array.from(db).sort(), noise = sorted[Math.floor(frames * 0.1)], peak = sorted[Math.floor(frames * 0.95)];
  // הסף נשאר לפחות 12dB מתחת לשיא, כדי שגם הקלטה בלי שקט כלל תעבוד
  const thr = Math.min(peak - 12, Math.max(noise + 8, peak - 38));
  const loud = new Uint8Array(frames);
  for (let i = 0; i < frames; i++) loud[i] = peak > -65 && db[i] > thr ? 1 : 0;
  // פעיל = קול, או הפסקה קצרה בתוך הדיבור
  const active = new Uint8Array(frames);
  let last = -1e9;
  for (let i = 0; i < frames; i++) if (loud[i]) { if (i - last < 9) for (let k = Math.max(0, last); k < i; k++) active[k] = 1; active[i] = 1; last = i; }
  let cnt = 0; const mu = new Float64Array(NC), sd = new Float64Array(NC);
  for (let i = 0; i < frames; i++) if (loud[i]) { cnt++; for (let c = 0; c < NC; c++) mu[c] += mf[i * NC + c]; }
  for (let c = 0; c < NC; c++) mu[c] /= cnt || 1;
  for (let i = 0; i < frames; i++) if (loud[i]) for (let c = 0; c < NC; c++) sd[c] += (mf[i * NC + c] - mu[c]) ** 2;
  for (let c = 0; c < NC; c++) sd[c] = Math.sqrt(sd[c] / (cnt || 1)) || 1;
  for (let i = 0; i < frames; i++) for (let c = 0; c < NC; c++) mf[i * NC + c] = (mf[i * NC + c] - mu[c]) / sd[c];
  return { frames, db, loud, active, mf, pitch: cleanPitch(p, loud), voiced: cnt / FPS, thr, peak };
}

// ---------- ניחוש ראשוני של גבולות המילים בהקלטת המורה ----------
/** weights: משך יחסי צפוי לכל יחידה. מחזיר n+1 זמנים בשניות. */
export function guessMarks(ft, weights) {
  const idx = []; for (let i = 0; i < ft.frames; i++) if (ft.active[i]) idx.push(i);
  const F = idx.length, n = weights.length;
  if (F < n * 2) return null;
  const W = weights.reduce((a, b) => a + b, 0), exp = weights.map(w => w / W * F);
  // מחיר גבול: זול במקום שקט, יקר באמצע צליל חזק
  const cut = new Float32Array(F + 1);
  for (let k = 1; k < F; k++) {
    if (idx[k] - idx[k - 1] > 1) { cut[k] = -0.6; continue; }
    const v = (Math.min(ft.db[idx[k]], ft.db[idx[k - 1]]) - ft.thr) / (ft.peak - ft.thr + 1);
    cut[k] = Math.max(0, Math.min(1, v)) * 0.8;
  }
  let prev = new Float64Array(F + 1).fill(Infinity); prev[0] = 0;
  const back = [];
  for (let i = 0; i < n; i++) {
    const cur = new Float64Array(F + 1).fill(Infinity), bk = new Int32Array(F + 1), lo = Math.max(3, exp[i] * 0.3 | 0), hi = Math.ceil(exp[i] * 3) + 5;
    for (let s = 0; s <= F; s++) {
      if (prev[s] === Infinity) continue;
      for (let e = s + lo; e <= Math.min(F, s + hi); e++) {
        const r = Math.log((e - s) / exp[i]), c = prev[s] + r * r * 1.2 + cut[e];
        if (c < cur[e]) { cur[e] = c; bk[e] = s; }
      }
    }
    back.push(bk); prev = cur;
  }
  if (prev[F] === Infinity) return weights.reduce((a, w) => [...a, a.at(-1) + w / W * F], [0]).map(k => idx[Math.min(F - 1, k | 0)] / FPS);
  const m = [F]; for (let i = n - 1, e = F; i >= 0; i--) { e = back[i][e]; m.unshift(e); }
  return m.map((k, i) => (i === n ? idx[F - 1] + 1 : idx[k]) / FPS);
}

// ---------- יישור בזמן (DTW) ----------
export function alignFrames(A, B) {
  const ia = [], ib = [];
  for (let i = 0; i < A.frames; i++) if (A.active[i]) ia.push(i);
  for (let i = 0; i < B.frames; i++) if (B.active[i]) ib.push(i);
  const n = ia.length, m = ib.length;
  if (n < 5 || m < 5) return null;
  const pa = relPitch(A), pb = relPitch(B);
  const band = Math.max(75, 0.3 * m), W = 2 * Math.ceil(band) + 1;
  let prev = new Float32Array(m).fill(Infinity), cur = new Float32Array(m);
  const dir = new Uint8Array(n * W), off = i => Math.round(i * (m - 1) / Math.max(1, n - 1)) - Math.ceil(band);
  for (let i = 0; i < n; i++) {
    cur.fill(Infinity);
    const o = off(i), a = ia[i] * NC;
    for (let j = Math.max(0, o); j < Math.min(m, o + W); j++) {
      const b = ib[j] * NC; let d = 0;
      for (let c = 0; c < NC; c++) { const q = A.mf[a + c] - B.mf[b + c]; d += q * q; }
      d = Math.sqrt(d / NC);
      // הגובה תורם מעט ליישור; משקל גדול יותר היה מסתיר בדיוק את הטעויות שאנחנו מחפשים
      const x = pa[ia[i]], y = pb[ib[j]];
      if (!isNaN(x) && !isNaN(y)) d += 0.06 * Math.min(6, Math.abs(x - y)); else if (isNaN(x) !== isNaN(y)) d += 0.3;
      let best = i || j ? Infinity : 0, k = 0;
      if (i && j && prev[j - 1] + d < best) { best = prev[j - 1] + d; k = 1; }
      if (i && prev[j] + d + 0.25 < best) { best = prev[j] + d + 0.25; k = 2; }
      if (j && cur[j - 1] + d + 0.25 < best) { best = cur[j - 1] + d + 0.25; k = 3; }
      cur[j] = k ? best : d; dir[i * W + j - o] = k;
    }
    [prev, cur] = [cur, prev];
  }
  const path = [];
  for (let i = n - 1, j = m - 1; ;) {
    path.push([ia[i], ib[j]]);
    const k = dir[i * W + j - off(i)];
    if (!k) break;
    if (k !== 3) i--;
    if (k !== 2) j--;
  }
  return path.reverse();
}
const median = a => { if (!a.length) return NaN; a = Float32Array.from(a).sort(); return a[a.length >> 1]; };
function relPitch(F) {
  const m = median(F.pitch.filter(v => v > 0));
  return Float32Array.from(F.pitch, v => (v > 0 ? v - m : NaN));
}

// ---------- השוואת מנגינה ----------
export const STRICT = { easy: 3, normal: 2.2, hard: 1.6 }; // סטייה ממוצעת מותרת בחצאי טונים
/**
 * T/S: מאפייני מורה ותלמיד. marks: גבולות המילים אצל המורה (שניות, n+1).
 * לכל מילה: ok = true/false/null, err = סטייה ממוצעת, t0/t1 = זמני המילה אצל התלמיד, skipped = כמעט לא נשמעה.
 */
export function compareMelody(T, S, marks, strict = 'normal') {
  const n = marks.length - 1, none = { ok: null, err: null, t0: null, t1: null, skipped: false };
  const path = S.voiced < 0.3 ? null : alignFrames(T, S);
  if (!path) return { words: Array.from({ length: n }, () => ({ ...none })), shift: null, line: null };
  // לכל מסגרת של המורה: גובה התלמיד במסגרות שיושרו אליה
  const sum = new Float32Array(T.frames), cnt = new Uint16Array(T.frames), first = new Int32Array(T.frames).fill(-1), lastS = new Int32Array(T.frames).fill(-1);
  for (const [a, b] of path) {
    if (first[a] < 0) first[a] = b; lastS[a] = b;
    if (S.pitch[b]) { sum[a] += S.pitch[b]; cnt[a]++; }
  }
  const diff = new Float32Array(T.frames).fill(NaN), all = [];
  for (let i = 0; i < T.frames; i++) if (T.pitch[i] && cnt[i]) all.push(diff[i] = sum[i] / cnt[i] - T.pitch[i]);
  const shift = median(all);
  const ratio = countActive(S) / Math.max(1, countActive(T));
  const words = [];
  for (let w = 0; w < n; w++) {
    const a = Math.round(marks[w] * FPS), b = Math.min(T.frames, Math.round(marks[w + 1] * FPS));
    let s0 = -1, s1 = -1, act = 0; const d = [], tp = [], sp = [];
    // מרכז מקומי: מותר "לברוח" לאט בגובה לאורך הקטע, אבל לא בתוך מילה אחת
    const near = []; for (let i = Math.max(0, a - 6 * FPS); i < Math.min(T.frames, b + 6 * FPS); i++) if (!isNaN(diff[i])) near.push(diff[i]);
    const local = near.length > 4 * FPS ? median(near) : shift, base = Math.abs(local - shift) < 3 ? local : shift;
    for (let i = a; i < b; i++) {
      if (T.active[i]) act++;
      if (first[i] >= 0) { if (s0 < 0) s0 = first[i]; s1 = lastS[i] + 1; }
      if (T.pitch[i]) tp.push(T.pitch[i]);
      if (!isNaN(diff[i])) { d.push(Math.min(6, Math.abs(diff[i] - base))); sp.push(sum[i] / cnt[i]); }
    }
    const r = { ...none, t0: s0 < 0 ? null : s0 / FPS, t1: s0 < 0 ? null : s1 / FPS };
    // כשהתלמיד דילג על מילה, היישור דוחס אותה לכמעט כלום
    let sAct = 0; for (let i = s0; i >= 0 && i < s1; i++) sAct += S.active[i];
    r.skipped = act >= 10 && sAct < act * Math.min(1, ratio) * 0.4;
    if (d.length >= 8 && d.length >= tp.length * 0.35) {
      r.err = d.reduce((x, y) => x + y, 0) / d.length;
      r.flat = range(tp) > 4 && range(sp) < 0.3 * range(tp);  // המורה מסלסל והתלמיד קורא ישר
      r.ok = r.err <= STRICT[strict] && !r.flat;
    }
    if (r.skipped) r.ok = false;
    words.push(r);
  }
  // קווי הגובה לתצוגה: שניהם על ציר הזמן של המורה, והתלמיד מוזז לסולם של המורה
  const line = { t: Array.from(T.pitch, v => v || null), s: Array.from(diff, (v, i) => (isNaN(v) ? null : T.pitch[i] + v - shift)) };
  return { words, shift, line };
}
const countActive = F => F.active.reduce((a, b) => a + b, 0);
function range(a) { a = Float32Array.from(a).sort(); return a[Math.floor(a.length * 0.9)] - a[Math.floor(a.length * 0.1)]; }
