// קריאת הכתיב המנוקד: אותיות, הברות, מקום ההטעמה והצליל של כל אות. וגבולות המילים בהקלטה.
export const FR = 50;
const FINAL = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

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
      const furtive = last && i && 'חעה'.includes(c.l) && c.m.includes('\u05b7'); // פתח גנובה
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
  // הצליל של האות כשהכתיב לבדו לא קובע אותו: דגש, שׁ/שׂ, ואותיות חלשות שיש להן תנועה משלהן
  const own = new Set(syl.map(s => s.at)), on = new Set(syl.map(s => s.on)), ph = cl.map((c, i) => {
    const d = /\u05bc/.test(c.m), l = FINAL[c.l] || c.l, v = own.has(i) || /\u05b0/.test(c.m), w = v || on.has(i);
    return l === 'ב' ? (d ? 'b' : 'v') : l === 'כ' ? (d ? 'k' : 'x') : l === 'פ' ? (d ? 'p' : 'f') : l === 'ש' ? (/\u05c2/.test(c.m) ? 's' : 'S')
      : l === 'ו' ? (v && !(d && syl.some(s => s.at === i && s.v === 'u')) && !(/[\u05b9\u05ba]/.test(c.m) && syl.some(s => s.at === i && s.on !== i)) ? 'v' : null)
      : l === 'ה' ? (w || (d && i === cl.length - 1) ? 'h' : null) : l === 'י' ? (w ? 'y' : null) : l === 'א' || l === 'ע' ? (w ? '0' : null) : null;
  });
  return { letters, syl, stress, from, ph, marks: cl };
}

let havara = 'israeli', memo = new WeakMap();
export function setHavara(h) { if (h && h !== havara) { havara = h; memo = new WeakMap(); } }
export const readingOf = u => { let r = memo.get(u); if (!r) memo.set(u, r = reading(u)); return r; };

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
