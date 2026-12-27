// עיבוד טקסט: אותיות, טעמים, חלוקה לקטעים והשוואת מילים שזוהו בדיבור.

export const consonants = s => s.replace(/[^א-ת]/g, '');
export const stripTaamim = s => s.replace(/[\u0591-\u05af\u05bd]/g, '');
export const stripNikud = s => s.replace(/[\u05b0-\u05bc\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/g, '');
/** המילים כפי שהן כתובות בספר התורה (כתיב, בלי מקף). */
export const scrollWords = u => (u.k || u.p).split(/[ \u05be]/).map(consonants).filter(Boolean);
/** חלקי היחידה המנוקדת, המקף נשאר עם החלק הימני. */
export const pointedWords = u => u.p.split(/(?<=\u05be)| /).filter(Boolean);

// ---- טעמים: rank 0 חזק (סוף פסוק, אתנחתא) ... 3 חלש, 9 משרת; w = כמה הטעם מאריך את המילה
const T = {
  0x591: ['אתנחתא', 0, 1.6], 0x592: ['סגול', 1, 1.6], 0x593: ['שלשלת', 1, 4], 0x594: ['זקף קטון', 1, 1.2],
  0x595: ['זקף גדול', 1, 1.6], 0x596: ['טפחא', 1.5, 1], 0x597: ['רביע', 2, 1.6], 0x598: ['זרקא', 2, 1.6], 0x5ae: ['זרקא', 2, 1.6],
  0x599: ['פשטא', 2, 0.8], 0x59a: ['יתיב', 2, 0.8], 0x59b: ['תביר', 2, 1.3], 0x59c: ['אזלא (גרש)', 3, 1.5], 0x59d: ['גרש מוקדם', 3, 1.5],
  0x59e: ['גרשיים', 3, 1.2], 0x59f: ['קרני פרה', 3, 4], 0x5a0: ['תלישא גדולה', 3, 2], 0x5a1: ['פזר', 3, 3],
  0x5a3: ['מונח', 9, 0.3], 0x5a4: ['מהפך', 9, 0.3], 0x5a5: ['מרכא', 9, 0.3], 0x5a6: ['מרכא כפולה', 9, 1], 0x5a7: ['דרגא', 9, 0.8],
  0x5a8: ['קדמא', 9, 0.4], 0x5a9: ['תלישא קטנה', 9, 1.6], 0x5aa: ['ירח בן יומו', 9, 0.8],
};
export function trope(u) {
  if (u.p.includes('\u05c3')) return { name: 'סוף פסוק', rank: 0, w: 1.6 };
  let best = null;
  for (const ch of u.p) {
    const t = T[ch.charCodeAt(0)];
    if (t && (!best || t[1] <= best[1])) best = t;
  }
  if (!best) return { name: 'בלי טעם', rank: 9, w: 0 };
  if (u.paseq && best[0] === 'מונח') return { name: 'מונח לגרמיה', rank: 3, w: 0.8 };
  return { name: best[0], rank: best[1], w: best[2] };
}

export function syllables(p) {
  const cl = clusters(p);
  let n = 0;
  cl.forEach((c, i) => {
    if (/[\u05b1-\u05bb\u05c7]/.test(c.m)) n++;
    else if (c.l === 'ו' && /\u05bc/.test(c.m) && !/\u05b0/.test(c.m)) n++;
    else if (i === 0 && /\u05b0/.test(c.m)) n += 0.4;
  });
  return Math.max(1, n);
}
/** משך משוער של יחידה, ביחס לאחרות. משמש רק לניחוש ראשוני של גבולות המילים. */
export const durationWeight = u => syllables(u.p) + trope(u).w;

const clusters = p => [...p.matchAll(/([א-ת])([\u0591-\u05bd\u05bf-\u05c7]*)/g)].map(m => ({ l: m[1], m: m[2] }));

// ---- חלוקת פסוק לקטעים לפי הטעמים המפסיקים
export function splitVerse(units, max) {
  const out = [];
  const rec = (a, b) => {
    const n = b - a + 1;
    if (n <= max) return out.push([a, b]);
    let best = -1, bs = Infinity;
    for (let i = a; i < b; i++) {
      const L = i - a + 1, R = b - i;
      const s = trope(units[i]).rank + Math.abs(L - R) / n + (Math.min(L, R) === 1 ? 2 : 0);
      if (s < bs) { bs = s; best = i; }
    }
    rec(a, best); rec(best + 1, b);
  };
  rec(0, units.length - 1);
  return out;
}

// ---- השוואת הגייה
// סמלים: A=א/ע  h=ה  x=ח/כ רפה  k=ק/כ  t=ט/ת  s=ס/שׂ  S=שׁ  v=ב רפה/ו ; אות קטנה w = חלשה (אם קריאה)
export function expectedSounds(p, havara = 'israeli') {
  const cl = clusters(p), out = [];
  const isV = m => /[\u05b0-\u05bb\u05c7]/.test(m);
  cl.forEach((c, i) => {
    const { l, m } = c, dag = /\u05bc/.test(m), last = i === cl.length - 1, pm = i ? cl[i - 1].m : '';
    const add = (s, weak) => out.push({ s, weak: !!weak });
    switch (l) {
      case 'א': case 'ע': return add('A');
      case 'ה': return add('h', last && !dag);
      case 'ו':
        if (/\u05b9/.test(m) && !isV(pm)) return add('v', 1);
        if (dag && !isV(m)) return add('v', 1);
        return add('v', !m && !last);
      case 'י': return add('y', !isV(m));
      case 'ב': return add(dag ? 'b' : 'v');
      case 'כ': case 'ך': return add(dag ? 'k' : 'x');
      case 'פ': case 'ף': return add(dag ? 'p' : 'f');
      case 'ח': return add('x');
      case 'ק': return add('k');
      case 'ט': return add('t');
      case 'ת': return add(!dag && havara === 'ashkenazi' ? 's' : 't');
      case 'ס': return add('s');
      case 'ש': return add(/\u05c2/.test(m) ? 's' : 'S');
      default: return add(FINAL[l] || l);
    }
  });
  return out;
}
const FINAL = { ם: 'מ', ן: 'נ', ץ: 'צ' };
const HEARD = {
  א: 'A', ע: 'A', ה: 'h', ו: 'v', י: 'y', ב: 'bv', כ: 'kx', ך: 'kx', פ: 'pf', ף: 'pf', ח: 'x', ק: 'k', ט: 't', ת: 't', ס: 's', ש: 'sS',
};
const PAIR = { Ah: .2, xk: .5, sS: .6, bp: .6, fv: .6, tד: .6, hx: .5, bv: .5, pf: .5, sצ: .6, tצ: .6 };
const pairCost = (a, b) => PAIR[a + b] ?? PAIR[b + a] ?? 1;

/** 0..1: כמה המילה שנשמעה דומה למצופה. */
export function soundSim(exp, heard) {
  const H = [...consonants(heard)].map(l => HEARD[l] || FINAL[l] || l);
  const del = e => (e.weak ? 0.1 : e.s === 'A' || e.s === 'h' ? 0.35 : 1);
  const ins = h => (h === 'v' || h === 'y' ? 0.1 : h === 'A' || h === 'h' ? 0.35 : 1);
  const n = exp.length, m = H.length;
  if (!m) return 0;
  let prev = [0];
  for (let j = 1; j <= m; j++) prev[j] = prev[j - 1] + ins(H[j - 1]);
  const lenH = prev[m];
  let lenE = 0;
  for (let i = 1; i <= n; i++) {
    const e = exp[i - 1], cur = [prev[0] + del(e)];
    lenE += del(e);
    for (let j = 1; j <= m; j++) {
      const h = H[j - 1];
      const sub = h.includes(e.s) ? 0 : Math.min(...[...h].map(c => pairCost(e.s, c)));
      cur[j] = Math.min(prev[j - 1] + sub, prev[j] + del(e), cur[j - 1] + ins(h));
    }
    prev = cur;
  }
  return Math.max(0, 1 - prev[m] / Math.max(lenE, lenH, 0.5));
}

/** צורות נוספות שמותר לשמוע במקום המילה: שם ה' וכינוייו. */
function variants(u) {
  const c = consonants(u.p), out = [];
  if (c.includes('יהוה')) {
    // המילה כולה, כולל תחיליות ומילים מוקפות, עם "אדוני" או "השם" במקום השם
    for (const r of ['אדוני', 'השם', 'ה', 'יהוה']) out.push(c.replace('יהוה', r));
  } else if (/אלה/.test(c)) out.push(c.replace(/אלה/g, 'אלוק'));
  return out;
}

/**
 * מיישר תמלול מול היחידות ומחזיר לכל יחידה ציון 0..1 ואת מה שנשמע.
 * יחידה אחת יכולה להתאים לכמה מילים שזוהו (צירוף מוקף), ולהפך.
 */
export function alignTranscript(units, transcript, havara) {
  const toks = transcript.split(/[\s\u05be.,?!:;"-]+/).map(consonants).filter(Boolean);
  const n = units.length, m = toks.length;
  const E = units.map(u => ({ e: expectedSounds(u.p, havara), v: variants(u) }));
  const simU = (i, text) => {
    let s = soundSim(E[i].e, text);
    for (const v of E[i].v) s = Math.max(s, consonants(v) === text ? 1 : soundSim(expectedSounds(v, 'israeli'), text) * 0.98);
    return s;
  };
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity)), B = {};
  D[0][0] = 0;
  const relax = (i, j, c, b) => { if (c < D[i][j]) { D[i][j] = c; B[i + ',' + j] = b; } };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const d = D[i][j];
    if (d === Infinity) continue;
    if (j < m) relax(i, j + 1, d + 0.35, [i, j, []]);
    if (i < n) {
      relax(i + 1, j, d + 1, [i, j, [0]]);
      for (let k = 1; k <= 5 && j + k <= m; k++) {
        const s = simU(i, toks.slice(j, j + k).join(''));
        if (s > 0.25) relax(i + 1, j + k, d + 1 - s, [i, j, [s]]);
      }
      if (i + 1 < n && j < m) {
        const s = soundSim([...E[i].e, ...E[i + 1].e], toks[j]);
        if (s > 0.8) relax(i + 2, j + 1, d + 2 * (1 - s) + 0.1, [i, j, [s, s]]);
      }
    }
  }
  const res = units.map(() => ({ score: 0, heard: '' }));
  for (let i = n, j = m; i || j;) {
    const [pi, pj, s] = B[i + ',' + j];
    s.forEach((x, k) => { res[pi + k] = { score: x, heard: toks.slice(pj, j).join(' ') }; });
    i = pi; j = pj;
  }
  return res;
}
