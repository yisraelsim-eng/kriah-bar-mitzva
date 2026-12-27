// ההחלטות: מה נחשב טעות בהגייה, בהטעמה ובניגון. בלי DOM ובלי רשת.
import { readingOf, wordMarks } from './ctc.js';
import * as G from './gop.js';
import { trope, consonants } from './hebrew.js';
import { tropeVec, tropeMatch } from './trope.js';

// ספי ההחלטה נקבעו במדידה על קורא שהמודל לא שמע באימון (ראו reliability.html).
// soft: מתחת לזה זה רק חשד, קו כתום.
export const LIM = { c: -4, v: -4, st: 0, soft: { c: -1.5, v: -1.5, st: 3 }, heard: -3, tune: { easy: 6, normal: 4.9, hard: 4.1 } };

const un = ({ s, d }) => { const b = atob(d), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return Float32Array.from(new Int16Array(u.buffer), v => v * s); };
/** data/trope.json -> מערכים */
export const tropeNet = j => ({ ...j, nets: j.nets.map(n => ({ w1: un(n.w1), b1: un(n.b1), w2: un(n.w2), b2: un(n.b2) })) });
const VOWEL = { a: '\u05b7', e: '\u05b6', i: '\u05b4', o: '\u05b9', u: '\u05bb', '@': '\u05b0' };
/** "רֶ": האות j עם התנועה v. */
export const showSyl = (u, j, v) => readingOf(u).letters[j] + (VOWEL[v.toLowerCase()] || '');
/** שם העיצור כפי שמציגים אותו: "ב" לעומת "בּ". */
export const CONS_NAME = { b: 'בּ', v: 'ב רפה / ו', g: 'ג', d: 'ד', h: 'ה', z: 'ז', x: 'ח / כ רפה', t: 'ת', y: 'י', k: 'כּ / ק', l: 'ל', m: 'מ', n: 'נ', s: 'ס / שׂ', p: 'פּ', f: 'פ רפה', c: 'צ', r: 'ר', S: 'שׁ' };

/** זמני ההברה המוטעמת (במסגרות), וכמה הברות אחריה ובכלל. ph = צלילים עם זמנים, מתוך gop.check. */
export function stressSpan(ph, end) {
  const z = ph.findIndex(o => o.k != null && o.p >= 'A' && o.p <= 'Z'); if (z < 0) return null;
  const s0 = z && ph[z - 1].k == null ? ph[z - 1].t0 : ph[z].t0, s1 = z + 1 < ph.length ? ph[z + 1].t0 : end;
  return { s0: s0 - 2, s1: s1 - 2, f: ph.slice(z + 1).filter(o => o.k != null).length, ns: ph.filter(o => o.k != null).length };
}
/** ניתוח קטע: e = פלט המודל, ft = features. מחזיר {marks, words, heard} או null. */
export function hear(units, e, T, ft, net, haf, given) {
  const r = G.check(e, T, units); if (!r) return null;
  const marks = given || wordMarks(r.words.map(w => w.ph), ft.db, Math.min(T, ft.frames));
  const words = r.words.map((w, i) => {
    const a = marks[i] * 50, b = marks[i + 1] * 50, s = stressSpan(w.ph, b);
    return { ...w, tr: s && net ? tropeMatch(net, tropeVec(ft.pitch, ft.db, a, b, s.s0, s.s1, s.f, s.ns, haf), units[i]) : null };
  });
  return { marks, words, heard: words.filter(w => w.lp > LIM.heard).length / words.length };
}
/** מה שנשמר לכל מילה בהקלטת מורה: הציונים שלו, כדי לא לדרוש מהתלמיד יותר ממה שהבדיקה שומעת אצל המורה. */
export const describe = h => h.words.map(w => ({ c: r1(w.c?.s), v: r1(w.v?.s), st: r1(w.st?.s), tr: r1(w.tr?.s) }));
const r1 = x => (x == null ? null : Math.round(Math.max(-30, Math.min(30, x)) * 10) / 10);

/** תשובה להגייה של מילה: {ok, why, sus}. ok=false: טעות. sus: חשד בלבד, והמילה נחשבת נכונה. t = describe של אותה מילה אצל המורה, או null. */
export function pronounce(w, t) {
  if (w.lp < LIM.heard) return { ok: null, why: 'unheard', sus: false };
  const bad = (x, y, lim) => x != null && x < lim && !(y != null && y < 0 && x > y - 2); // מה שלא נשמע ברור אצל המורה לא נחשב טעות
  for (const [L, ok] of [[LIM, false], [LIM.soft, true]]) for (const [k, why] of [['c', 'letter'], ['v', 'vowel'], ['st', 'stress']]) if (bad(w[k]?.s, t?.[k], L[k])) return { ok, why, sus: ok };
  return { ok: true, why: null, sus: false };
}
/** ציון הניגון: סטייה מהמורה בחצאי טונים, ועוד עד כמה זה נשמע כמו טעם אחר. גבוה = רחוק. */
export const tuneScore = (err, tr, t) => { const x = tr ? Math.min(3, tr.s - Math.min(0, t?.tr ?? 0)) : null; return err == null ? (x == null ? null : 2.7 - 0.7 * x) : x == null ? err * 1.36 + 1.5 : err * 1.36 - 0.7 * x; };
