// לוגיקת הלימוד: אורך הקטע משתנה לפי ההצלחה. בלי DOM, כדי שאפשר יהיה לבדוק.
import { splitVerse } from './hebrew.js';

export const LEVELS = [
  { name: 'כמה מילים', max: 4 }, { name: 'חצי פסוק', max: 8 }, { name: 'פסוק', verses: 1 },
  { name: 'שני פסוקים', verses: 2 }, { name: 'שלושה פסוקים', verses: 3 }, { name: 'חמישה פסוקים', verses: 5 },
];
export const PASS = 0.85, FAIL = 0.6, MASTER = 0.8;

/** כל הקטעים של חלק (עליה/הפטרה) ברמה נתונה. קטע = רשימת [פסוק, מיחידה, עד יחידה]. */
export function chunks(verses, [a, z], level) {
  const L = LEVELS[level], out = [];
  if (L.max) for (let v = a; v <= z; v++) for (const [s, e] of splitVerse(verses[v].units, L.max)) out.push([[v, s, e]]);
  else for (let v = a; v <= z; v += L.verses) {
    const c = [];
    for (let w = v; w <= Math.min(z, v + L.verses - 1); w++) c.push([w, 0, verses[w].units.length - 1]);
    out.push(c);
  }
  return out;
}
export const newState = sec => ({ level: 1, pos: [sec.v[0], 0], streak: 0, slump: 0, attempts: 0 });

const before = (p, q) => p[0] < q[0] || (p[0] === q[0] && p[1] <= q[1]);
export function currentChunk(verses, sec, st) {
  const cs = chunks(verses, sec.v, st.level);
  let i = 0;
  while (i + 1 < cs.length && before([cs[i + 1][0][0], cs[i + 1][0][1]], st.pos)) i++;
  return { chunk: cs[i], index: i, count: cs.length };
}
export const unitsOf = (verses, chunk) => chunk.flatMap(([v, a, b]) => verses[v].units.slice(a, b + 1).map((u, k) => ({ u, v, k: a + k })));

/** ציון שליטה לפסוק או לחלק: ממוצע על כל המילים, מילה שלא נקראה נחשבת 0. */
export function verseMastery(verse, words) {
  const w = words[verse.ref] || [];
  return verse.units.reduce((s, _, i) => s + (w[i] || 0), 0) / verse.units.length;
}
export function sectionMastery(verses, sec, words) {
  let s = 0, n = 0;
  for (let v = sec.v[0]; v <= sec.v[1]; v++) { const k = verses[v].units.length; s += verseMastery(verses[v], words) * k; n += k; }
  return s / n;
}

/**
 * מעדכן אחרי ניסיון. marks: לכל מילה בקטע true/false/null (null = לא נבדק).
 * מחזיר {pct, move: 'up'|'down'|'stay'|null, next: האם להמשיך לקטע הבא}
 */
export function applyAttempt(verses, sec, st, words, marks) {
  const { chunk } = currentChunk(verses, sec, st), us = unitsOf(verses, chunk);
  const graded = marks.filter(x => x !== null);
  // פחות ממחצית המילים נבדקו: אין על מה לבסס החלטה
  if (graded.length < marks.length / 2 || !graded.length) return { pct: null, move: null, next: false };
  const pct = graded.filter(Boolean).length / graded.length;
  credit(verses, us, words, marks);
  st.attempts++;
  if (pct >= PASS) {
    st.slump = 0;
    let move = 'stay';
    if (++st.streak >= 2 && st.level < LEVELS.length - 1) move = 'up';
    advance(verses, sec, st, words);
    if (move === 'up') { st.level++; st.streak = 0; }
    return { pct, move, next: true };
  }
  st.streak = 0;
  if (pct < FAIL || ++st.slump >= 3) {
    st.slump = 0;
    const bad = marks.indexOf(false);
    st.pos = [us[bad].v, us[bad].k];
    if (st.level > 0) { st.level--; return { pct, move: 'down', next: false }; }
  }
  return { pct, move: 'stay', next: false };
}

/** כל מילה שנבדקה מתקרבת לציון החדש שלה. */
function credit(verses, us, words, marks) {
  us.forEach(({ v, k }, i) => {
    if (marks[i] === null) return;
    const w = (words[verses[v].ref] ||= []);
    w[k] = Math.round(((w[k] || 0) * 0.5 + (marks[i] ? 0.5 : 0)) * 1000) / 1000;
    for (let q = 0; q < k; q++) w[q] ??= 0;
  });
}
/** חזרה על כל החלק ברצף: רק ציוני המילים משתנים, לא אורך הקטע ולא המקום בלימוד. */
export function applyReview(verses, sec, st, words, marks) {
  const us = unitsOf(verses, chunks(verses, sec.v, LEVELS.length - 1).flat()), graded = marks.filter(x => x !== null);
  if (!graded.length) return { pct: null, move: null, next: false };
  credit(verses, us, words, marks); st.reviews = (st.reviews || 0) + 1;
  return { pct: graded.filter(Boolean).length / graded.length, move: null, next: false };
}

/** לקטע הבא; בסוף החלק חוזרים לפסוק החלש ביותר. */
export function advance(verses, sec, st, words) {
  const [v, , b] = currentChunk(verses, sec, st).chunk.at(-1);
  if (b < verses[v].units.length - 1) st.pos = [v, b + 1];
  else if (v < sec.v[1]) st.pos = [v + 1, 0];
  else {
    let best = sec.v[0], m = 2;
    for (let i = sec.v[0]; i <= sec.v[1]; i++) { const x = verseMastery(verses[i], words); if (x < m) { m = x; best = i; } }
    st.pos = [best, 0];
  }
}

/**
 * כמה עזרה מוצגת בכל חצי פסוק: 0 = ניקוד וטעמים, 1 = ניקוד בלבד, 2 = כמו בספר תורה.
 * שתי קריאות טובות מורידות את הטעמים ושלוש גם את הניקוד; קריאה חלשה מחזירה. מחזיר ערך לכל יחידה.
 */
export const AID = [0.7, 0.85];
export function aidStages(verse, words) {
  const w = words[verse.ref] || [], out = [];
  for (const [a, b] of splitVerse(verse.units, 8)) {
    let m = 0; for (let i = a; i <= b; i++) m += (w[i] || 0) / (b - a + 1);
    for (let i = a; i <= b; i++) out[i] = AID.filter(t => m >= t - 1e-9).length;
  }
  return out;
}
