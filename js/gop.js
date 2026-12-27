// השוואה בין מה שכתוב למה שנשמע, לפי פלט מודל ההגייה (CTC על צלילים, ראו phones.js).
// לכל צליל שואלים: כמה סביר יותר הרצף הכתוב מרצף שבו הצליל הזה הוחלף, נשמט, או שההטעמה זזה.
import { phones, PH } from './phones.js';

const K = PH.length, NEG = -1e30, IX = Object.fromEntries(PH.map((p, i) => [p, i]));
const add = (a, b) => (a < b ? (b - a > 30 ? b : b + Math.log1p(Math.exp(a - b))) : a - b > 30 ? a : a + Math.log1p(Math.exp(b - a)));
const LOW = 20, UP = 25, SHVA = 30, isV = p => p >= LOW && p < SHVA, base = p => (p >= UP && p < SHVA ? p - 5 : p);
export const CONS = [...'bvgdhzxtyklmnspfcrS'].map(c => IX[c]);

/** seq: מערך סימנים. מחזיר טבלאות קדימה ואחורה: N = מסתיים/מתחיל בסימן, B = ברווח שאחריו/לפניו. */
function tables(e, T, seq) {
  const n = seq.length, W = T + 2, AN = new Float64Array((n + 2) * W).fill(NEG), AB = AN.slice(), BN = AN.slice(), BB = AN.slice();
  // AN[i][t]: הסימנים 1..i נאמרו, והאחרון מסתיים במסגרת t (1..T). i=0: עוד לא נאמר דבר
  AB[0] = 0; for (let t = 1; t <= T; t++) AB[t] = AB[t - 1] + e[(t - 1) * K];
  for (let i = 1; i <= n; i++) {
    const p = seq[i - 1], same = i > 1 && seq[i - 2] === p, a = i * W, b = a - W;
    for (let t = 1; t <= T; t++) {
      const q = (t - 1) * K; let s = add(AN[a + t - 1], AB[b + t - 1]); if (!same && i > 1) s = add(s, AN[b + t - 1]);
      AN[a + t] = s + e[q + p]; AB[a + t] = add(AB[a + t - 1], AN[a + t - 1]) + e[q];
    }
  }
  // BN[i][t]: מהסימן i עד הסוף, כשהוא מתחיל ב-t. BB: אותו דבר אחרי רווח אחד לפחות. i=n+1: נגמר
  const z = (n + 1) * W; BN[z + T + 1] = 0; for (let t = T; t >= 1; t--) BB[z + t] = (t === T ? 0 : BB[z + t + 1]) + e[(t - 1) * K];
  for (let i = n; i >= 1; i--) {
    const p = seq[i - 1], a = i * W, b = a + W, same = i < n && seq[i] === p; let run = NEG; // run: p נמשך מ-t והלאה
    for (let t = T; t >= 1; t--) {
      const q = (t - 1) * K, next = add(BB[b + t + 1], same ? NEG : BN[b + t + 1]);
      run = add(run, next) + e[q + p]; BN[a + t] = run;
      if (t < T) BB[a + t] = add(BB[a + t + 1], BN[a + t + 1]) + e[q];
    }
  }
  return { AN, AB, BN, BB, W, n, ll: add(BN[W + 1], BB[W + 1]) };
}
/** log-סבירות של הרצף כשבמקום הסימן i (מ-1) נאמר c. c<0: הסימן נשמט. */
function replaced(e, T, seq, tb, i, c, lo, hi) {
  const { AN, AB, BN, BB, W } = tb, a = (i - 1) * W, b = (i + 1) * W, prev = seq[i - 2], next = seq[i]; let s = NEG;
  if (c < 0) {
    for (let t = lo; t <= hi; t++) {
      if (i > 1) s = add(s, AN[a + t] + add(prev === next ? NEG : BN[b + t + 1], BB[b + t + 1]));
      else if (t === lo) s = add(BN[b + 1], BB[b + 1]);
    }
    return s;
  }
  let r = NEG;
  for (let t = lo; t <= hi; t++) {
    let x = add(r, AB[a + t - 1]); if (i > 1 && prev !== c) x = add(x, AN[a + t - 1]);
    r = x + e[(t - 1) * K + c]; s = add(s, r + add(next === c ? NEG : BN[b + t + 1], BB[b + t + 1]));
  }
  return s;
}
/** מסלול מיטבי: לכל סימן [תחילה, סוף) במסגרות. */
export function align(e, T, seq) {
  const n = seq.length, S = 2 * n + 1; if (T < n) return null;
  let pv = new Float64Array(S).fill(NEG), cu = new Float64Array(S); const bp = new Uint8Array(T * S), em = (j, t) => e[t * K + (j & 1 ? seq[j >> 1] : 0)];
  pv[0] = em(0, 0); if (n) pv[1] = em(1, 0);
  for (let t = 1; t < T; t++) {
    for (let j = 0; j < S; j++) {
      let b = pv[j], k = 0; if (j && pv[j - 1] > b) { b = pv[j - 1]; k = 1; }
      if (j & 1 && j > 1 && seq[j >> 1] !== seq[(j >> 1) - 1] && pv[j - 2] > b) { b = pv[j - 2]; k = 2; }
      cu[j] = b + em(j, t); bp[t * S + j] = k;
    }
    [pv, cu] = [cu, pv];
  }
  const out = seq.map(() => null); let j = pv[S - 1] >= pv[S - 2] ? S - 1 : S - 2; if (pv[j] < NEG / 2) return null;
  for (let t = T - 1; t >= 0; t--) { if (j & 1) { const o = out[j >> 1] ||= { t0: t, t1: t + 1, s: 0 }; o.t0 = t; o.s = Math.max(o.s || -99, e[t * K + seq[j >> 1]]); } j -= bp[t * S + j]; }
  return out;
}
/**
 * בדיקה של קטע. units: המילים. e: log-prob, T*K.
 * לכל מילה: ph = הצלילים עם זמנים; c, v = {s, j/k, got} לעיצור ולתנועה הכי פחות מתאימים; st = {s, want, got} להטעמה; lp = כמה המילה נשמעה.
 * s = יחס הסבירות בין הכתוב לחלופה הטובה ביותר: חיובי גדול = בטוח שנכון, שלילי = נשמע משהו אחר.
 */
export function check(e, T, units) {
  const P = units.map(phones), flat = [], seq = []; P.forEach((ps, u) => ps.forEach((p, i) => { flat.push([u, i]); seq.push(IX[p.p]); }));
  const al = align(e, T, seq); if (!al) return null;
  const tb = tables(e, T, seq), ll = tb.ll, R = (i, c) => { const a = al[i - 1], lo = Math.max(1, a.t0 - 40), hi = Math.min(T, a.t1 + 40); return replaced(e, T, seq, tb, i, c, lo, hi); };
  const out = units.map((u, k) => ({ ph: P[k].map(p => ({ ...p })), c: null, v: null, st: null, lp: 0 }));
  flat.forEach(([u, i], z) => {
    const p = seq[z], o = out[u].ph[i], n = z + 1; o.t0 = al[z].t0; o.t1 = al[z].t1; o.e = al[z].s; out[u].lp += al[z].s / P[u].length;
    if (p === SHVA) {
      // שווא נע יכול להישמע כסגול קצר או לא להישמע; תנועה אחרת במקומו היא טעות
      const ok = [p, LOW + 1, -1].reduce((a, c) => add(a, R(n, c)), NEG); let b = NEG, g = 0; for (const c of [20, 22, 23, 24, 25, 27, 28, 29]) { const x = R(n, c); if (x > b) { b = x; g = c; } }
      o.s = ok - b; o.got = PH[base(g)]; o.kind = 'v'; return;
    }
    if (isV(p)) {
      const lo = R(n, base(p)), up = R(n, base(p) + 5), alt = new Set([...(o.alt || '')].map(c => IX[c])); let ok = add(lo, up), b = NEG, g = 0;
      for (let c = LOW; c < UP; c++) { if (c === base(p)) continue; const x = add(R(n, c), R(n, c + 5)); if (alt.has(c)) ok = add(ok, x); else if (x > b) { b = x; g = c; } }
      o.s = ok - b; o.got = PH[g]; o.up = up - lo; o.del = ok - R(n, -1); o.kind = 'v'; return;
    }
    let b = NEG, g = 0; for (const c of CONS) if (c !== p) { const x = R(n, c); if (x > b) { b = x; g = c; } }
    const d = R(n, -1); o.s = R(n, p) - b; o.got = PH[g]; o.del = ll - d; o.kind = 'c';
  });
  // צליל שנבלע בשכנו אינו טעות: "הָאָרץ", "את־תּ", "וְאֶת"
  flat.forEach(([u, i], z) => {
    const o = out[u].ph[i], p = base(seq[z]), a = seq[z - 1], b = seq[z + 1];
    if (isV(seq[z]) ? [a, b].some(q => q >= LOW) && seq[z] < UP : [a, b].some(q => q === p || (PH[p] === 't' && PH[q] === 'd') || (PH[p] === 'd' && PH[q] === 't')) || 'hy'.includes(o.p)) o.del = undefined;
  });
  out.forEach(w => {
    for (const o of w.ph) { const s = Math.min(o.s, o.del ?? 99), x = { s, j: o.j, on: o.on ?? o.j, p: o.p, got: o.del < o.s ? '' : o.got }; const f = o.kind === 'c' ? 'c' : 'v'; if (!w[f] || s < w[f].s) w[f] = x; }
    const vs = w.ph.filter(o => o.k != null), st = vs.find(o => o.p >= 'A' && o.p <= 'Z');
    if (st && vs.length > 1) { let b = null; for (const o of vs) if (o !== st && (!b || o.up > b.up)) b = o; w.st = { s: st.up - b.up, want: st.k, got: b.k, wantOn: st.on, wantV: st.p, gotOn: b.on, gotV: b.p }; }
  });
  return { words: out, ll: ll / T };
}
