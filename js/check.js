// ההחלטות: מה נחשב טעות בהגייה, בהטעמה ובניגון. בלי DOM ובלי רשת.
import { readingOf, wordMarks } from './ctc.js';
import * as G from './gop.js';
import { trope, consonants } from './hebrew.js';
import { tropeVec, tropeLogits, tropeIndex } from './trope.js';
import { judgeTropes } from './adapt.js';
import { compareMelody } from './dsp.js';

// נקודות חשד לכל מילה: ככל שציון הצליל ב-gop.js נמוך יותר יש יותר נקודות, והן מצטברות. המשקל תלוי בסוג הבלבול, כי
// "ס במקום ש" הוא עדות חזקה, ו"ר לא נשמעה" הוא כמעט תמיד רעש. PTS[סוג][i] = נקודות לכל יחידה בין KNOT[i] ל-KNOT[i+1].
// המשקלות והספים (red לפי רמת ההקפדה, soft = קו כתום) נבחרו במדידה על קוראים שהמודל לא שמע באימון (ראו reliability.html).
const KNOT = [-14, -9, -6, -4, -2, 0, 2, 5];
const PTS = {
  vdel: [0.15, 0.479, 0.15, 0.047, 0, 0, 0.034],
  shva: [0.3, 0.3, 0.3, 0, 0, 0, 0],
  vnear: [0.001, 0.498, 0.695, 0.628, 0.16, 0.075, 0.111],
  vfar: [0.002, 0.324, 0.463, 0.498, 0.462, 0.394, 0.162],
  weak: [0.075, 0.075, 0.253, 0.216, 0, 0.014, 0.169],
  cdel: [0.3, 0.347, 0.379, 0.25, 0.069, 0.069, 0.262],
  sin: [0.036, 0.157, 0.326, 0.446, 0.524, 0.438, 0.517],
  dag: [0.001, 0.217, 0.417, 0.451, 0.459, 0.234, 0.258],
  hy: [0.075, 0.075, 0.075, 0, 0, 0, 0.002],
  son: [0.048, 0.613, 0.522, 0, 0, 0, 0.15],
  near: [0.011, 0.027, 0.316, 0.087, 0.297, 0.176, 0.069],
  far: [0.291, 0.714, 0.491, 0.233, 0.378, 0.261, 0.117],
  st: [0.075, 0.115, 0.087, 0, 0.171, 0, 0.703],
};
export const LIM = { red: { easy: 3.69, normal: 3.23, hard: 2.75 }, soft: 2.26, heard: -3, tune: { easy: 11, normal: 9, hard: 7.7 } };
const pairs = s => new Set(s.split(' ').flatMap(p => [p, p[1] + p[0]]));
const DAG = pairs('bv kx pf'), SON = pairs('nm ln rl lm rn rm'), VNEAR = pairs('ou ae ei ao'),
  NEAR = pairs('bm dn td kg zs fv pb tp tk pk cs cz tc dz dv vm vn vl gd bd rv dl gn Sc xr xk');
/** סוג הבלבול של צליל אחד מ-gop.js: מה כתוב מול מה שנשמע. */
export function confusion(o) {
  const del = o.del != null && o.del < o.s, p = o.p.toLowerCase(), q = o.kind === 'v' ? p + o.got : o.p + o.got;
  if (o.kind === 'v') return del ? 'vdel' : o.p === '@' ? 'shva' : VNEAR.has(q) ? 'vnear' : 'vfar';
  if (del) return 'rhyvnl'.includes(o.p) ? 'weak' : 'cdel';
  return q === 'sS' || q === 'Ss' ? 'sin' : DAG.has(q) ? 'dag' : /[hy]/.test(q) ? 'hy' : SON.has(q) ? 'son' : NEAR.has(q) ? 'near' : 'far';
}
/** נקודות החשד של ציון x מסוג k. בלי ציון: אפס. */
export const points = (k, x) => (x == null || !PTS[k] ? 0 : PTS[k].reduce((s, w, i) => s + w * (KNOT[i + 1] - Math.min(KNOT[i + 1], Math.max(KNOT[i], x))), 0));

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
  // לכל סוג בלבול: הצליל הכי חשוד. מה שלא נשמע ברור גם אצל המורה לא נחשב
  const worst = {}, put = (cls, kind, x, o) => { const y = t?.[kind]; if (y != null && y < 0 && x > y - 2) return; if (!worst[cls] || x < worst[cls].x) worst[cls] = { x, kind, o, cls }; };
  for (const o of w.ph || []) put(confusion(o), o.kind, Math.min(o.s, o.del ?? 99), o);
  if (w.st) put('st', 'st', w.st.s);
  const p = Object.values(worst).map(q => ({ ...q, n: points(q.cls, q.x) })), top = p.reduce((a, q) => (!a || q.n > a.n ? q : a), null);
  const sum = p.reduce((a, q) => a + q.n, 0), note = strict === 'note', red = !note && sum > LIM.red[strict], sus = !red && sum > (note ? LIM.red.normal : LIM.soft);
  const r = { ok: !red, why: red || sus ? { c: 'letter', v: 'vowel', st: 'stress' }[top.kind] : null, sus };
  // להסבר מוצג הצליל שהכריע, גם אם צליל אחר קיבל ציון נמוך יותר
  if (top?.o && (red || sus)) { const { o, x } = top; r[top.kind] = { s: x, j: o.j, on: o.on ?? o.j, p: o.p, got: (o.del ?? 99) < o.s ? '' : o.got }; }
  return r;
}
/** ציון הניגון: סטייה מהמורה בחצאי טונים, ועוד עד כמה זה נשמע כמו טעם אחר. גבוה = רחוק. המשקלות נבחרו כך שאותו סף יתאים גם כשאין מורה. */
export const tuneScore = (err, tr, t) => {
  const x = tr ? Math.max(-40, Math.min(3, tr.s - Math.min(0, t?.tn ?? 0))) : null;
  return err == null ? (x == null ? null : 2.4 - 0.4 * x) : x == null ? err * 3.1 : err * 1.36 - 0.4 * x;
};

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
