// יישור אותיות הטקסט מול פלט מודל הדיבור (CTC), והברות: תנועה, הטעמה וזמנים.
// פלט המודל: לכל מסגרת של 20 אלפיות שנייה, log-prob לכל סימן ב-SYMS (0 = ריק, 1 = רווח).
export const SYMS = ['', ' ', ...'ןעפצגאץךרקדזנחהלוםכשמסטביףת'];
export const FR = 50;
const K = SYMS.length, FINAL = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const CLASS = { ...Object.fromEntries([...'אבגדהוזחטיכלמנסעפצקרשת'].map(l => [l, l])) };
// המודל כותב לפי שמיעה, לכן אותיות שנשמעות דומה מתקבלות בעלות קטנה
const NEAR = { א: 'עה', ע: 'אה', ה: 'אע', ט: 'ת', ת: 'טד', כ: 'חק', ח: 'כ', ק: 'כ', ס: 'ש', ש: 'ס', ו: 'ב', ב: 'וף', פ: 'ב', צ: 'ס', ד: 'ת', ז: 'ס' };
const COLS = Object.fromEntries(Object.keys(CLASS).map(l => {
  const out = [];
  SYMS.forEach((s, i) => { if (i < 2) return; const c = FINAL[s] || s; if (c === l) out.push([i, 0]); else if ((NEAR[l] || '').includes(c)) out.push([i, -0.7]); });
  return [l, out];
}));
const WEAK = new Set('אהעוי');

const V = { '\u05b1': 'e', '\u05b2': 'a', '\u05b3': 'o', '\u05b4': 'i', '\u05b5': 'e', '\u05b6': 'e', '\u05b7': 'a', '\u05b8': 'a', '\u05b9': 'o', '\u05ba': 'o', '\u05bb': 'u', '\u05c7': 'o' };
const PRE = '\u059a\u05a0', POST = '\u0592\u05ae\u0599\u05a9\u05ad';

/** אותיות והברות של יחידה כפי שהיא נקראת. שם ה' נקרא "אדני". */
export function reading(u) {
  let cl = [...u.p.matchAll(/([א-ת])([\u0591-\u05bd\u05bf-\u05c7]*)(\u05be?)/g)].map(m => ({ l: m[1], m: m[2], end: !!m[3] }));
  const at = cl.map(c => c.l).join('').indexOf('יהוה');
  if (at >= 0) {
    // הטעם עובר ל"ני", ההברה המוטעמת
    const acc = cl.slice(at, at + 4).map(c => c.m.replace(/[^\u0591-\u05af\u05bd]/g, '')).join('');
    cl.splice(at, 4, { l: 'א', m: '\u05b2' }, { l: 'ד', m: '\u05b9' }, { l: 'נ', m: '\u05b8' + acc }, { l: 'י', m: '', end: cl[at + 3].end });
  }
  const ashk = havara === 'ashkenazi', letters = cl.map(c => (ashk && c.l === 'ת' && !/\u05bc/.test(c.m) ? 'ס' : FINAL[c.l] || c.l)), syl = [];
  // באשכנזית קמץ, צירה וחולם נשמעים בין שתי תנועות, ומתקבלות שתיהן
  const alt = m => (!ashk ? '' : /\u05b8/.test(m) ? 'ou' : /\u05b5/.test(m) ? 'i' : /[\u05b9\u05ba]/.test(m) ? 'e' : '');
  cl.forEach((c, i) => {
    const vs = [...c.m].filter(x => V[x]), shuruk = c.l === 'ו' && /\u05bc/.test(c.m) && !/[\u05b0-\u05bb\u05c7]/.test(c.m);
    const prev = cl[i - 1], bare = prev && !prev.end && ![...prev.m].some(x => V[x] || x === '\u05b0');
    if (shuruk) syl.push({ v: 'u', on: i && bare ? i - 1 : i, at: i });
    else if (vs.length) {
      const last = i === cl.length - 1 || c.end;
      const furtive = last && i && 'חעה'.includes(c.l) && c.m.includes('\u05b7') && [...prev.m].some(x => 'iueo'.includes(V[x])) ; // פתח גנובה
      if (!furtive) syl.push({ v: V[vs[0]], alt: alt(c.m), on: c.l === 'ו' && V[vs[0]] === 'o' && bare ? i - 1 : i, at: i });
    }
  });
  // ההברה המוטעמת, לפי מקום הטעם (מקרא על פי המסורה מכפיל טעמים שאינם במקום ההטעמה)
  let from = 0; cl.forEach((c, i) => { if (c.end && i < cl.length - 1) from = i + 1; });
  const marks = [];
  for (let i = from; i < cl.length; i++) for (const x of cl[i].m) if (x >= '\u0591' && x <= '\u05af') marks.push([x, i]);
  let pos = null;
  const main = marks.filter(([x]) => !PRE.includes(x) && !POST.includes(x)), pre = marks.filter(([x]) => PRE.includes(x)), post = marks.filter(([x]) => POST.includes(x));
  if (/\u05c3/.test(u.p)) for (let i = from; i < cl.length; i++) if (cl[i].m.includes('\u05bd')) pos = i;
  if (pos === null) pos = post.length ? (post.length > 1 || main.some(([x]) => x === '\u0598') ? (post.length > 1 ? post[0][1] : main.find(([x]) => x === '\u0598')[1]) : cl.length - 1) : main.length ? main.at(-1)[1] : pre.length ? pre.at(-1)[1] : null;
  let stress = -1;
  if (pos !== null) syl.forEach((s, i) => { if (s.on >= from && s.on <= pos) stress = i; });
  return { letters, syl, stress, from };
}

let havara = 'israeli', memo = new WeakMap();
export function setHavara(h) { if (h && h !== havara) { havara = h; memo = new WeakMap(); } }
export const readingOf = u => { let r = memo.get(u); if (!r) memo.set(u, r = reading(u)); return r; };

/**
 * יישור כפוי. e: Float32Array באורך T*K. מחזיר לכל יחידה מערך אותיות: {t0,t1,lp} או null אם דולגה.
 */
export function forceAlign(e, T, units) {
  const seq = [];
  units.forEach((u, ui) => readingOf(u).letters.forEach((l, li) => seq.push([l, ui, li])));
  const n = seq.length, S = 2 * n + 1;
  if (T < 4) return null;
  const let2 = {};
  for (const l of new Set(seq.map(s => s[0]))) {
    const g = let2[l] = new Float32Array(T), cols = COLS[l];
    for (let t = 0; t < T; t++) { let b = -1e9; for (const [c, p] of cols) b = Math.max(b, e[t * K + c] + p); g[t] = b; }
  }
  const blank = new Float32Array(T); for (let t = 0; t < T; t++) blank[t] = Math.log(Math.exp(e[t * K]) + Math.exp(e[t * K + 1]));
  let prev = new Float32Array(S).fill(-1e9), cur = new Float32Array(S);
  const bp = new Uint8Array(T * S), em = (j, t) => (j & 1 ? let2[seq[j >> 1][0]][t] : blank[t]);
  prev[0] = em(0, 0); prev[1] = em(1, 0);
  for (let t = 1; t < T; t++) {
    for (let j = 0; j < S; j++) {
      let b = prev[j], k = 0;
      if (j && prev[j - 1] > b) { b = prev[j - 1]; k = 1; }
      if (j > 1) { const x = prev[j - 2] + (j & 1 ? 0 : WEAK.has(seq[(j >> 1) - 1][0]) ? -1.2 : -6); if (x > b) { b = x; k = 2; } }
      cur[j] = b + em(j, t); bp[t * S + j] = k;
    }
    [prev, cur] = [cur, prev];
  }
  const out = units.map(u => readingOf(u).letters.map(() => null));
  for (let t = T - 1, j = prev[S - 1] >= prev[S - 2] ? S - 1 : S - 2; t >= 0; t--) {
    if (j & 1) { const [, ui, li] = seq[j >> 1], o = out[ui][li] ||= { t1: t + 1, s: 0, n: 0 }; o.t0 = t; o.s += em(j, t); o.n++; }
    j -= bp[t * S + j];
  }
  return out.map(u => u.map(o => o && { t0: o.t0, t1: o.t1, lp: o.s / o.n }));
}

/** מה המודל שמע בפועל בין שתי מסגרות. */
export function greedy(e, a, b) {
  let s = '', p = 0;
  for (let t = Math.max(0, a); t < b; t++) { let m = 0; for (let c = 1; c < K; c++) if (e[t * K + c] > e[t * K + m]) m = c; if (m && m !== p) s += SYMS[m]; p = m; }
  return s.trim();
}

/** גבולות מילים (n+1, בשניות) מתוך היישור ועוצמת הקול. db: עוצמה לכל מסגרת. */
export function wordMarks(al, db, T) {
  const n = al.length, first = al.map(u => u.find(Boolean)?.t0 ?? null), last = al.map(u => u.findLast(Boolean)?.t1 ?? null);
  for (let i = 0; i < n; i++) if (first[i] === null) { first[i] = last[i] = i ? last[i - 1] : 0; }
  const m = [Math.max(0, first[0] - 6)];
  for (let i = 1; i < n; i++) {
    const a = last[i - 1], b = Math.max(a, first[i]); let best = Math.max(a, b - 2), bs = Infinity;
    // המקום השקט ביותר בין המילים, בעדיפות לסמוך לתחילת המילה הבאה
    for (let t = a; t <= b; t++) { const s = (db[Math.min(db.length - 1, t)] ?? 0) + 0.15 * Math.abs(b - 2 - t); if (s < bs) { bs = s; best = t; } }
    m.push(Math.max(m[i - 1], best));
  }
  let e = last[n - 1], quiet = 0; const top = Math.max(...db.slice(Math.max(0, e - 50), e + 1));
  while (e < T - 1 && quiet < 4) { quiet = db[e] < top - 25 ? quiet + 1 : 0; e++; }
  m.push(Math.max(e, m[n - 1] + 1));
  return m.map(t => t / FR);
}

/** זמני ההברות של יחידה: מסוף העיצור הפותח עד העיצור הבא. */
export function sylTimes(u, al, end) {
  const { syl } = readingOf(u);
  return syl.map(s => {
    let a = null, b = null;
    for (let i = s.on; i >= 0 && a === null; i--) if (al[i]) a = al[i].t1;
    for (let i = s.at + 1; i < al.length && b === null; i++) if (al[i] && !(WEAK.has(readingOf(u).letters[i]) && i < al.length - 1 && al[i].t0 - (a ?? 0) < 3)) b = al[i].t0;
    b ??= end;
    return a === null || b - a < 1 ? null : [a, b];
  });
}
