// איזה טעם נשמע: רשת קטנה שלמדה מכמה קוראים. קלט: קו הגובה של המילה, ההברה המוטעמת, משכים והשקט שאחריה.
import { trope } from './hebrew.js';

const med = a => { a = Float64Array.from(a).sort(); return a.length ? a[a.length >> 1] : 0; };
const pct = (a, q) => { a = Float64Array.from(a).sort(); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0; };
/** n נקודות על קו הגובה בין a ל-b, יחסית ל-base; אפסים אם אין שם קול. */
function line(p, a, b, n, base) {
  const x = [], y = []; a = Math.max(0, Math.round(a)); b = Math.min(p.length, Math.round(b));
  for (let i = a; i < b; i++) if (p[i] > 0) { x.push(i); y.push(p[i]); }
  if (x.length < 3) return [new Array(n).fill(0), 0];
  const out = []; let k = 0;
  for (let i = 0; i < n; i++) {
    const t = x[0] + (x.at(-1) - x[0]) * i / (n - 1); while (k < x.length - 2 && x[k + 1] < t) k++;
    out.push(Math.max(-14, Math.min(14, y[k] + (y[k + 1] - y[k]) * Math.max(0, Math.min(1, (t - x[k]) / (x[k + 1] - x[k]))) - base)));
  }
  return [out, 1];
}
/**
 * וקטור התיאור של מילה. p, db: גובה (חצאי טונים, 0 = אין קול) ועוצמה, 50 בשנייה. a, b: גבולות המילה; s0, s1: ההברה המוטעמת; f: כמה הברות אחריה; ns: כמה הברות במילה.
 */
export function tropeVec(p, db, a, b, s0, s1, f, ns, haf) {
  a = Math.max(0, Math.round(a)); b = Math.min(p.length, Math.round(b)); if (b - a < 4) return null;
  const near = p.slice(Math.max(0, a - 250), b + 250).filter(v => v > 0), own = p.slice(a, b).filter(v => v > 0); if (own.length < 4) return null;
  const base = med(near); s0 = Math.min(Math.max(s0, a), b - 1); s1 = Math.min(Math.max(s1, s0 + 1), b);
  const [aw] = line(p, a, b, 16, base), [pre, hp] = line(p, a, s0, 6, base), [on, ho] = line(p, s0, s1, 14, base), [af, ha] = line(p, s1, b, 8, base);
  const [pv, hv] = line(p, a - 40, a, 4, base), [nx, hn] = line(p, b, b + 40, 4, base), top = pct(db.slice(Math.max(0, a - 250), b + 250), 0.95);
  let gap = 0; for (let j = b; j < db.length - 1 && db[j] < top - 28 && gap < 60; j++) gap++;
  for (let j = b - 1; j > a && !(p[j] > 0) && gap < 60; j--) gap++;
  const L = x => 3 * Math.log(1 + Math.max(0, x));
  return [...aw, ...pre, ...on, ...af, ...pv, ...nx, hp * 3, ho * 3, ha * 3, hv * 3, hn * 3, L(b - a), L(s1 - s0), L(b - s1), L(s0 - a), 1.5 * Math.log(1 + gap), ns, f * 3, pct(own, 0.95) - pct(own, 0.05), haf ? 3 : 0];
}
/** net: {cls, mu, sd, nets: [{w1,b1,w2,b2}]}. מחזיר log-prob לכל טעם, אחרי ניכוי חלק מהשכיחות: ממוצע של כמה רשתות. */
export function tropeLogits(net, v, own) {
  const D = v.length, C = net.cls.length, out = new Array(C).fill(0);
  const x = v.map((q, i) => (Math.max(-60, Math.min(60, q)) - net.mu[i]) / net.sd[i]);
  for (const { w1, b1, w2, b2 } of net.nets) {
    const H = b1.length, h = new Float64Array(H), z = new Float64Array(C);
    for (let j = 0; j < H; j++) { let s = b1[j]; for (let i = 0; i < D; i++) s += w1[j * D + i] * x[i]; h[j] = Math.max(0, s); }
    let m = -Infinity, q = 0; for (let c = 0; c < C; c++) { let s = b2[c]; for (let j = 0; j < H; j++) s += w2[c * H + j] * h[j]; z[c] = s; m = Math.max(m, s); }
    for (let c = 0; c < C; c++) q += Math.exp(z[c] - m); for (let c = 0; c < C; c++) out[c] += (z[c] - m - Math.log(q)) / net.nets.length;
  }
  if (net.head && own) headLogits(net.head, own, C).forEach((x, c) => { out[c] += net.head.w * x; });
  return out;
}
/**
 * אותה שאלה, לפי מה שמודל הדיבור עצמו שמע. f: P ערכים לכל מסגרת, a, b: גבולות המילה במסגרות.
 * קוראים אותם ב-12 נקודות לאורך המילה וב-3 נקודות לפניה ואחריה.
 */
function headLogits({ P, a: A, ab, b: B, bb }, { f, a, b, haf }, C) {
  const T = f.length / P, x = [], H = ab.length, h = new Float64Array(H), z = new Float64Array(C), G = [-30, -18, -7], at = [...G.map(g => a + g), ...Array.from({ length: 12 }, (_, i) => a + (b - a) * (i + 0.5) / 12), ...G.map(g => b - g).reverse()];
  for (const t of at) { const u = Math.max(0, Math.min(T - 1, t - 0.6)), i = Math.min(T - 2, Math.floor(u)), r = u - i; for (let p = 0; p < P; p++) x.push(f[i * P + p] * (1 - r) + f[(i + 1) * P + p] * r); }
  x.push(Math.log((b - a) / 50), haf ? 1 : 0); const D = x.length;
  for (let j = 0; j < H; j++) { let s = ab[j]; for (let i = 0; i < D; i++) s += A[j * D + i] * x[i]; h[j] = Math.max(0, s); }
  let m = -Infinity, q = 0; for (let c = 0; c < C; c++) { let s = bb[c]; for (let j = 0; j < H; j++) s += B[c * H + j] * h[j]; z[c] = s; m = Math.max(m, s); }
  for (let c = 0; c < C; c++) q += Math.exp(z[c] - m);
  return z.map(v => v - m - Math.log(q));
}
export const tropeIndex = (net, u) => net.cls.indexOf(trope(u).name);
