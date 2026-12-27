// הבדיקות עצמן: אותיות, תנועות (ניקוד), מקום ההטעמה, והטעם לפי המנגינה.
// בלי DOM ובלי רשת. כל הזמנים במסגרות של 20 אלפיות שנייה.
import { readingOf, sylTimes, greedy, SYMS } from './ctc.js';
import { trope, consonants } from './hebrew.js';

// סף לכל בדיקה. נקבעו במדידה על הקלטות עם שגיאות ידועות (ראו reliability.html).
// tune: סטייה מהמורה (חצאי טונים) ועוד ציון הטעם, לפי מידת ההקפדה.
export const LIM = { letter: -3.5, vowel: -2, stress: 1.05, tune: { easy: 3.7, normal: 3, hard: 2.4 } };
const HD = 1024, WEAK = new Set('אהעוי');
const med = a => { a = Float64Array.from(a).sort(); return a.length ? a[a.length >> 1] : 0; };

// ---------- טעם לפי קו המנגינה ----------
const W = [...Array(16).fill(1 / 4), ...Array(10).fill(1 / 3.16), 0.7, 0.7, 0.25];
function contour(p, a, b, n) {
  const x = [], y = [];
  for (let i = a; i < b; i++) if (p[i] > 0) { x.push(i); y.push(p[i]); }
  if (x.length < 4) return null;
  const out = []; let k = 0;
  for (let i = 0; i < n; i++) {
    const t = x[0] + (x.at(-1) - x[0]) * i / (n - 1);
    while (k < x.length - 2 && x[k + 1] < t) k++;
    out.push(y[k] + (y[k + 1] - y[k]) * Math.max(0, Math.min(1, (t - x[k]) / (x[k + 1] - x[k]))));
  }
  return out;
}
/** תיאור המנגינה של מילה: קו הגובה של כולה, קו הגובה מההברה המוטעמת, משכים והצליל שלפניה. a,b,s = תחילה, סוף, תחילת ההברה המוטעמת. */
export function tropeVec(p, a, b, s) {
  a = Math.max(0, Math.round(a)); b = Math.min(p.length, Math.round(b)); s = Math.max(a, Math.round(s ?? a));
  while (b > a && !(p[b - 1] > 0)) b--; // בלי השתיקה שאחרי המילה
  const c = contour(p, a, b, 16); if (!c) return null;
  const c2 = contour(p, Math.max(a, s - 2), b, 10) || c.slice(-10);
  const base = med(p.slice(Math.max(0, a - 250), b + 250).filter(v => v > 0));
  const before = p.slice(Math.max(0, a - 60), a).filter(v => v > 0).slice(-8);
  return [...c.map(v => v - base), ...c2.map(v => v - base), Math.log(b - a) * 3, Math.log(Math.max(3, b - s)) * 3, (before.length ? med(before) : base) - base];
}
const dist = (x, y) => { let d = 0; for (let i = 0; i < 29; i++) d += ((x[i] - y[i]) * W[i]) ** 2; return Math.sqrt(d); };
const near3 = a => (a.length < 3 ? null : (a.sort((x, y) => x - y), (a[0] + a[1] + a[2]) / 3));
/**
 * bank: [{t: שם הטעם, x: וקטור, f: מספר ההברות אחרי המוטעמת}]. מחזיר {s, best}: s גבוה = רחוק מהטעם הכתוב וקרוב לאחר.
 * null אם אין מספיק דוגמאות של הטעם הזה.
 */
export function tropeScore(x, name, bank) {
  if (!x) return null;
  const by = {}; for (const e of bank) (by[e.t] ||= []).push(dist(x, e.x));
  const own = near3(by[name] || []); if (own === null) return null;
  let best = null, bd = Infinity;
  for (const t in by) { if (t === name) continue; const d = near3(by[t]); if (d !== null && d < bd) { bd = d; best = t; } }
  return best && { s: own - bd, best };
}
/** ההחלטה על המנגינה: סטייה מהמורה יחד עם "איזה טעם זה". */
export const tuneScore = (err, tr) => (err == null ? null : tr ? err + tr.s : err * 1.36);

const lastTwo = (u, syl) => {
  const r = readingOf(u), n = r.syl.length;
  return r.syl.filter(s => s.on >= r.from).length < 2 || r.stress < n - 2 || !syl[n - 1] || !syl[n - 2] ? null : [syl[n - 2], syl[n - 1]];
};
/** תיאור מילים מיושרות: וקטור הטעם (x), איפה במילה מתחילה ההברה המוטעמת (q), כמה הברות אחריה (f), והמרווח (i) בין שתי ההברות האחרונות. נשמר לכל הקלטה של המורה. */
export function describe(units, al, marks, ft) {
  return units.map((u, i) => {
    const r = readingOf(u), syl = sylTimes(u, al[i], Math.round(marks[i + 1] * 50)), two = lastTwo(u, syl), p = two?.map(s => acoustics(ft, s)[3]);
    const a = marks[i] * 50, b = marks[i + 1] * 50, st = syl[r.stress]?.[0] ?? a;
    return { x: tropeVec(ft.pitch, a, b, st), q: Math.max(0, Math.min(0.95, (st - a) / (b - a))), f: r.stress < 0 ? null : r.syl.length - 1 - r.stress, i: p && !isNaN(p[0] + p[1]) ? p[1] - p[0] : null };
  });
}
/** האם הניגון של המילה מתאים להטעמה בהברה האחרת. מחזיר מספר: גבוה = חשד שההטעמה זזה. */
function stressMelody(u, syl, [m0, m1], ft, teacher, bank) {
  const two = lastTwo(u, syl); if (!two || teacher?.i == null) return null;
  const last = readingOf(u).stress === readingOf(u).syl.length - 1, name = trope(u).name;
  const h = two.map((s, z) => {
    const x = tropeVec(ft.pitch, m0 * 50, m1 * 50, s[0]);
    return x && near3(bank.filter(e => e.t === name && e.f !== null && (e.f === 0) === (z === 1)).map(e => dist(x, e.x)));
  });
  const A = two.map(s => acoustics(ft, s)), sg = last ? 1 : -1, iv = A[1][3] - A[0][3];
  if (isNaN(iv)) return null;
  return { h: h[0] === null || h[1] === null ? 0 : -sg * (h[0] - h[1]), mv: -sg * (A[1][4] - A[0][4]), d: Math.min(8, Math.abs(iv - teacher.i)) };
}

// ---------- תנועות והטעמה ----------
/** ממוצע הייצוג הפנימי של המודל על פני התנועה. */
function pool(h, a, b) {
  const v = new Float32Array(HD);
  for (let t = a; t < b; t++) for (let i = 0; i < HD; i++) v[i] += h[t * HD + i];
  for (let i = 0; i < HD; i++) v[i] /= b - a;
  return v;
}
const dot = (w, o, v) => { let s = 0; for (let i = 0; i < v.length; i++) s += w[o + i] * v[i]; return s; };
export const VOW = 'aeiou';
export function acoustics(ft, [a, b]) {
  const p = []; let s = 0, m = -200; a = Math.max(0, a); b = Math.max(a + 1, b);
  for (let t = a; t < b; t++) { const d = ft.db[t] ?? -80; s += d; m = Math.max(m, d); if (ft.pitch[t] > 1) p.push(ft.pitch[t]); }
  return [Math.log(b - a), s / (b - a), m, p.length ? p.reduce((x, y) => x + y) / p.length : NaN, p.length ? Math.max(...p) - Math.min(...p) : 0, p.length ? p.at(-1) - p[0] : 0];
}
/** מאפייני הטעמה: שתי ההברות האחרונות זו מול זו. null כשאין מה להשוות. */
export function stressFeat(u, syl, h, ft) {
  const r = readingOf(u), n = r.syl.length, k = r.syl.filter(s => s.on >= r.from).length;
  if (k < 2 || r.stress < n - 2 || syl.some(s => !s)) return null;
  const A = syl.map(s => acoustics(ft, s)), mu = A[0].map((_, j) => { const v = A.map(x => x[j]).filter(x => !isNaN(x)); return v.length ? v.reduce((a, b) => a + b) / v.length : 0; });
  const X = A.map(x => x.map((v, j) => (isNaN(v) ? 0 : v - mu[j]))), l = X[n - 1], q = X[n - 2];
  const hl = pool(h, ...syl[n - 1]), hq = pool(h, ...syl[n - 2]);
  return { h: hl.map((v, i) => v - hq[i]), x: [...l.map((v, i) => v - q[i]), ...l, ...q], last: r.stress === n - 1 };
}

/** probe.json -> מערכים */
export function readProbe(j) {
  const un = ({ s, d }) => { const b = atob(d), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return Float32Array.from(new Int16Array(u.buffer), v => v * s); };
  return { ...j, vw: un(j.vw), sw: un(j.sw) };
}
const vowelSign = { a: '\u05b7', e: '\u05b6', i: '\u05b4', o: '\u05b9', u: '\u05bb' };
/** "רֶ": האות שפותחת את ההברה עם התנועה v. */
export const showSyl = (u, k, v) => { const r = readingOf(u); return r.letters[r.syl[k].on] + vowelSign[v]; };
/** תשובה סופית להגייה: {ok, why}. המורה קובע את רף הסבירות: מה שלא זוהה גם אצלו לא נחשב טעות. */
export function pronounce(c, teacher, u, sure = true) {
  const no = why => (sure ? { ok: false, why } : { ok: null, why: 'warmup' }); // לפני שהבדיקה מכירה את הקול היא טועה הרבה, ולכן לא פוסלת
  if (/יהוה/.test(consonants(u.p)) && /השם/.test(c.heard)) return { ok: true, why: null }; // בתרגול נהוג לומר "השם"
  if (c.letters && c.letters.s < LIM.letter) return teacher?.l != null && c.letters.s > teacher.l - 1.5 ? { ok: null, why: 'teacher' } : no('letter');
  if (c.vowels && c.vowels.s < LIM.vowel) return teacher?.v != null && teacher.v < 0.5 ? { ok: null, why: 'teacher' } : no('vowel');
  return { ok: true, why: null };
}
/**
 * בדיקת מילה מיושרת. al = יישור האותיות; e,h = פלט המודל; teacher = describe() של אותה מילה אצל המורה, או null.
 * letters.s, vowels.s: נמוך = טעות. stress.s: גבוה = חשד.
 */
export function checkUnit(u, al, [m0, m1], e, h, ft, probe, teacher, bank) {
  const r = readingOf(u), end = Math.round(m1 * 50), T = ft.pitch.length;
  const syl = sylTimes(u, al, end).map(t => t && t[0] < T - 1 ? [t[0], Math.min(T, t[1])] : null);
  const out = { letters: null, vowels: null, stress: null, heard: greedy(e, Math.round(m0 * 50) - 1, end - 1) };
  al.forEach((o, j) => { if (WEAK.has(r.letters[j])) return; const v = o ? o.lp : -9; if (!out.letters || v < out.letters.s) out.letters = { s: v, l: r.letters[j], j }; });
  syl.forEach((t, k) => {
    if (!t) return;
    const v = pool(h, t[0], t[1]), z = [...VOW].map((_, c) => dot(probe.vw, c * HD, v) + probe.vb[c]), may = r.syl[k].v + (r.syl[k].alt || '');
    let want = -1, o = -1; z.forEach((x, c) => { if (may.includes(VOW[c])) { if (want < 0 || x > z[want]) want = c; } else if (o < 0 || x > z[o]) o = c; });
    const s = z[want] - z[o]; if (!out.vowels || s < out.vowels.s) out.vowels = { s, k, want: r.syl[k].v, got: VOW[o] };
  });
  const f = stressFeat(u, syl, h, ft), q = stressMelody(u, syl, [m0, m1], ft, teacher, bank);
  if (f && q) {
    const z = dot(probe.sw, 0, f.h) + f.x.reduce((a, v, i) => a + v * probe.sx[i], 0) + probe.sb;
    out.stress = { s: 0.505 * (f.last ? -z : z) + 1.482 * q.h + 0.079 * q.mv + 0.409 * q.d - 0.432, last: f.last };
  }
  return out;
}
