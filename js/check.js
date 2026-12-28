// ההחלטות: מה נחשב טעות בהגייה, בהטעמה ובניגון. בלי DOM ובלי רשת.
import { readingOf, wordMarks } from './ctc.js';
import * as G from './gop.js';
import { trope, consonants } from './hebrew.js';
import { tropeVec, tropeLogits, tropeIndex } from './trope.js';
import { judgeTropes } from './adapt.js';
import { compareMelody } from './dsp.js';

// נקודות חשד לכל מילה, על האות, על התנועה ועל ההטעמה: ככל שהציון של gop.js נמוך יותר יש יותר נקודות, והן מצטברות.
// PTS[k][i] = נקודות לכל יחידה בין KNOT[i] ל-KNOT[i+1]. המשקלות והספים (red לפי רמת ההקפדה, soft = קו כתום)
// נבחרו במדידה על קוראים שהמודל לא שמע באימון (ראו reliability.html).
const KNOT = [-12, -6, -3, -1, 1, 3, 6];
const PTS = {
  c: [0.331, 0.568, 0, 0.315, 0.184, 0.233],
  v: [0.683, 0.696, 0.174, 0, 0, 0.101],
  st: [0.158, 0.014, 0.198, 0.073, 0, 0.655],
};
export const LIM = { red: { easy: 3.9, normal: 3, hard: 2.4 }, soft: 2, heard: -3, tune: { easy: 6, normal: 5.5, hard: 4.1 } };
/** נקודות החשד של ציון x מסוג k. בלי ציון: אפס. */
export const points = (k, x) => (x == null ? 0 : PTS[k].reduce((s, w, i) => s + w * (KNOT[i + 1] - Math.min(KNOT[i + 1], Math.max(KNOT[i], x))), 0));

const un = ({ s, d }) => { const b = atob(d), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return Float32Array.from(new Int16Array(u.buffer), v => v * s); };
/** data/trope.json -> מערכים */
export const tropeNet = j => ({ ...j, nets: j.nets.map(n => ({ w1: un(n.w1), b1: un(n.b1), w2: un(n.w2), b2: un(n.b2) })), head: j.head && { ...j.head, a: un(j.head.a), ab: un(j.head.ab), b: un(j.head.b), bb: un(j.head.bb) } });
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
/** ניתוח קטע: {e, T, f} = פלט המודל (f: תיאור הניגון, אם יש), ft = features. מחזיר {marks, words, heard} או null. */
export function hear(units, { e, T, f }, ft, net, haf, given) {
  const r = G.check(e, T, units); if (!r) return null;
  const marks = given || wordMarks(r.words.map(w => w.ph), ft.db, Math.min(T, ft.frames));
  const words = r.words.map((w, i) => {
    const a = marks[i] * 50, b = marks[i + 1] * 50, s = stressSpan(w.ph, b);
    const v = s && net && tropeVec(ft.pitch, ft.db, a, b, s.s0, s.s1, s.f, s.ns, haf);
    return { ...w, z: v ? tropeLogits(net, v, f && { f, a, b: Math.max(a + 2.5, b), haf }) : null, ti: net ? tropeIndex(net, units[i]) : -1 };
  });
  if (net) judgeTropes(net, words.map(w => ({ z: w.z, c: w.ti }))).forEach((t, i) => { words[i].tr = t; });
  return { marks, words, heard: words.filter(w => w.lp > LIM.heard).length / words.length };
}
/** מה שנשמר לכל מילה בהקלטת מורה: הציונים שלו, כדי לא לדרוש מהתלמיד יותר ממה שהבדיקה שומעת אצל המורה. */
export const describe = h => h.words.map(w => ({ c: r1(w.c?.s), v: r1(w.v?.s), st: r1(w.st?.s), tn: r1(w.tr?.s) }));
const r1 = x => (x == null ? null : Math.round(Math.max(-30, Math.min(30, x)) * 10) / 10);

/** strict='note': ההגייה אף פעם לא טעות, ורק מה שהיה מסומן באדום ב"רגיל" מצוין בכתום. */
/** תשובה להגייה של מילה: {ok, why, sus}. ok=false: טעות. sus: חשד בלבד, והמילה נחשבת נכונה. t = describe של אותה מילה אצל המורה, או null. */
export function pronounce(w, t, strict = 'normal') {
  // מילה שלא נשמעה. אם לפחות חצי מהצלילים שלה נשמעו זו כנראה טעות במילה קצרה, וממשיכים לבדוק
  if (w.lp < LIM.heard && !(w.ph && w.ph.filter(o => o.e > LIM.heard).length * 2 >= w.ph.length)) return { ok: null, why: 'unheard', sus: false };
  // מה שלא נשמע ברור אצל המורה לא נחשב טעות
  const p = ['c', 'v', 'st'].map(k => { const x = w[k]?.s, y = t?.[k]; return y != null && y < 0 && x > y - 2 ? 0 : points(k, x); });
  const sum = p[0] + p[1] + p[2], note = strict === 'note', red = !note && sum > LIM.red[strict], sus = !red && sum > (note ? LIM.red.normal : LIM.soft);
  return { ok: !red, why: red || sus ? ['letter', 'vowel', 'stress'][p.indexOf(Math.max(...p))] : null, sus };
}
/** ציון הניגון: סטייה מהמורה בחצאי טונים, ועוד עד כמה זה נשמע כמו טעם אחר. גבוה = רחוק. */
export const tuneScore = (err, tr, t) => { const x = tr ? Math.min(3, tr.s - Math.min(0, t?.tn ?? 0)) : null; return err == null ? (x == null ? null : 2.7 - 0.7 * x) : x == null ? err * 1.36 + 1.5 : err * 1.36 - 0.7 * x; };

/**
 * בדיקת קטע אחד. S: features של התלמיד; em: {e, T} מהמודל או null; t: של המורה, או null: {ft, marks, desc}, או {mel, desc} כשהמנגינה כבר הושוותה.
 * voice: מה שכבר ידוע על הניגון של הקורא (ראו adapt.js). later: בלי פסק דין על המנגינה, כי settle יבוא אחרי שכל העליה נבדקה.
 * words: לכל מילה המנגינה והזמנים; pron: ההגייה (null בלי מודל, או כשרוב המילים לא נשמעו, ואז deaf).
 */
export function judge(S, em, { units, t, net, haf, strict = 'normal', strictP = 'normal', voice = null, later = false }) {
  const out = { voiced: S.voiced, peak: S.peak, words: null, pron: null };
  if (S.voiced < 0.3) return out;
  if (t) Object.assign(out, t.mel ? { words: t.mel } : compareMelody(t.ft, S, t.marks, strict));
  let h = em && hear(units, em, S, net, haf);
  // כשרוב המילים לא נשמעו עדיף לומר "לא שמעתי" מאשר לצבוע הכול באדום
  if (h && h.heard < 0.5) { out.deaf = true; h = null; }
  if (h) out.pron = h.words.map((w, i) => ({ c: w.c, v: w.v, st: w.st, ...pronounce(w, t?.desc?.[i], strictP) }));
  if (!out.words && !h) return out;
  out.words = units.map((u, i) => {
    const w = out.words?.[i] || { ok: null, err: null, t0: null, t1: null, skipped: false }, r = { ...w };
    if (h) {
      // המודל יודע טוב יותר מההשוואה למורה איפה כל מילה מתחילה
      r.t0 = h.marks[i]; r.t1 = h.marks[i + 1]; r.z = h.words[i].z; r.ti = h.words[i].ti; r.skipped = h.words[i].lp < LIM.heard && w.skipped;
    }
    return r;
  });
  if (!later) settle(out.words, { net, desc: t?.desc, strict, voice });
  return out;
}
/** פסק הדין על המנגינה. words (מ-judge) מתעדכנות במקום. מילים של תורה ושל הפטרה נשפטות בנפרד, כי הניגון שונה. */
export function settle(words, { net, desc, strict = 'normal', voice = null }) {
  const T = net ? judgeTropes(net, words.map(w => ({ z: w.z || null, c: w.ti ?? -1 })), voice) : [];
  words.forEach((r, i) => {
    r.trope = T[i] || null; r.score = tuneScore(r.err, r.trope, desc?.[i]);
    if (r.score !== null && !r.skipped) r.ok = r.score <= LIM.tune[strict] && !(r.flat && r.score > LIM.tune[strict] / 2);
  });
}
