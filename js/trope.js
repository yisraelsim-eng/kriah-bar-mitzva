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
/** רשת הגובה. מחזיר log-prob לכל טעם, אחרי ניכוי חלק מהשכיחות: ממוצע של כמה רשתות. */
function pitchLogits(net, v) {
  const D = v.length, C = net.cls.length, out = new Array(C).fill(0);
  const x = v.map((q, i) => (Math.max(-60, Math.min(60, q)) - net.mu[i]) / net.sd[i]);
  for (const { w1, b1, w2, b2 } of net.nets) {
    const h = dense(w1, b1, x).map(q => Math.max(0, q)); logSoft(dense(w2, b2, h)).forEach((q, c) => { out[c] += q / net.nets.length; });
  }
  return out;
}
// ארבע צבירות במקביל: פי כמה מהר יותר מאחת, וזה כמעט כל זמן החישוב
const dense = (w, b, x) => {
  const D = x.length, E = D & ~3, o = new Float64Array(b.length);
  for (let j = 0, r = 0; j < o.length; j++, r += D) {
    let p = 0, q = 0, s = 0, t = 0, i = 0;
    for (; i < E; i += 4) { p += w[r + i] * x[i]; q += w[r + i + 1] * x[i + 1]; s += w[r + i + 2] * x[i + 2]; t += w[r + i + 3] * x[i + 3]; }
    for (; i < D; i++) p += w[r + i] * x[i];
    o[j] = b[j] + p + q + s + t;
  }
  return o;
};
const logSoft = z => { const m = Math.max(...z); let q = 0; for (const x of z) q += Math.exp(x - m); q = m + Math.log(q); return z.map(x => x - q); };
const norm = (w, b, x) => { const n = x.length; let m = 0, v = 0; for (const q of x) m += q; m /= n; for (const q of x) v += (q - m) ** 2; v = Math.sqrt(v / n + 1e-5); return x.map((q, i) => (q - m) / v * w[i] + b[i]); };
/** שכבת קשב: כל נקודה במילה מסתכלת על כל השאר. X: רשימת וקטורים. */
function attend(l, X) {
  const D = X[0].length, H = 4, d = D / H, Q = X.map(x => dense(l.qw, l.qb, norm(l.n1w, l.n1b, x)));
  const Y = X.map((x, t) => {
    const o = new Float64Array(D);
    for (let h = 0; h < H; h++) {
      const a = Q.map(k => { let s = 0; for (let i = h * d; i < (h + 1) * d; i++) s += Q[t][i] * k[D + i]; return s / Math.sqrt(d); }), m = Math.max(...a), e = a.map(v => Math.exp(v - m)), z = e.reduce((p, q) => p + q, 0);
      Q.forEach((k, r) => { const g = e[r] / z; for (let i = h * d; i < (h + 1) * d; i++) o[i] += g * k[2 * D + i]; });
    }
    return dense(l.ow, l.ob, o).map((v, i) => v + x[i]);
  });
  return Y.map(x => dense(l.pw, l.pb, dense(l.iw, l.ib, norm(l.n2w, l.n2b, x)).map(q => Math.max(0, q))).map((v, i) => v + x[i]));
}
/**
 * מה ששכבות מודל הדיבור שמעו. own: {f, P, a, b, haf}: P ערכים לכל מסגרת, a, b: גבולות המילה במסגרות.
 * קוראים אותם ב-12 נקודות לאורך המילה וב-3 נקודות לפניה ואחריה. מחזיר תיאור של הניגון, ואחריו log-prob לכל טעם.
 */
function layerVec(n, { f, P, a, b, haf }) {
  const T = f.length / P, G = [-30, -18, -7], at = [...G.map(g => a + g), ...Array.from({ length: 12 }, (_, i) => a + (b - a) * (i + 0.5) / 12), ...G.map(g => b - g).reverse()], D = n.hb.length;
  const X = at.map((t, k) => {
    const u = Math.max(0, Math.min(T - 1, t - 0.6)), i = Math.min(T - 2, Math.floor(u)), r = u - i, x = new Float64Array(128); for (let p = 0; p < 128; p++) x[p] = f[i * P + n.off + p] * (1 - r) + f[(i + 1) * P + n.off + p] * r;
    return dense(n.pw, n.pb, x).map((v, j) => v + n.pe[k * D + j]);
  });
  X.push(Float64Array.from(n.hb, (v, j) => v + (haf ? n.hw[j] : 0)));
  const Y = n.lay.reduce((x, l) => attend(l, x), X), v = new Float64Array(2 * D);
  for (let j = 0; j < D; j++) { for (let k = 0; k < 18; k++) v[j] += Y[k][j] / 18; v[D + j] = Y[18][j]; }
  return [...dense(n.ew, n.eb, v), ...logSoft(dense(n.uw, n.ub, v))];
}
/** תיאור הניגון של מילה: רשת הגובה, ואחריה הרשתות שמעל מודל הדיבור (own), אם יש. החלקים מתוארים ב-net.parts. */
export const tropeLogits = (net, v, own) => [...pitchLogits(net, v), ...(net.layers && own ? net.layers.flatMap(n => layerVec(n, own)) : [])];
export const tropeIndex = (net, u) => net.cls.indexOf(trope(u).name);
