// מה צריך להישמע: כל מילה כרצף צלילים. עיצורים (עם הבחנה בין דגש לרפה ובין שׁ לשׂ), תנועות, והברה מוטעמת באות גדולה.
import { readingOf } from './ctc.js';

/** סימני המודל. 0 = ריק. @ = שווא נע. אותיות גדולות = תנועה בהברה המוטעמת. */
export const PH = ['', ...'bvgdhzxtyklmnspfcrS', ...'aeiou', ...'AEIOU', '@'];
const L = { ג: 'g', ד: 'd', ז: 'z', ח: 'x', ט: 't', ל: 'l', מ: 'm', נ: 'n', ס: 's', צ: 'c', ק: 'k', ר: 'r', ת: 't' };

/**
 * [{p: סימן, j: אות, k: הברה או null}] לפי הסדר שבו נשמעים. j הוא מקום האות ב-letters של readingOf.
 * ה' כאות נחה, א' וע' בלי תנועה, וי' של חיריק מלא לא נשמעות ולכן אינן ברשימה.
 */
export function phones(u) {
  const r = readingOf(u), out = [], done = new Set(), { marks } = r;
  const vowel = k => { if (done.has(k)) return; done.add(k); const v = r.syl[k].v; out.push({ p: k === r.stress ? v.toUpperCase() : v, j: r.syl[k].at, on: r.syl[k].on, k, alt: r.syl[k].alt }); };
  r.letters.forEach((l, j) => {
    const own = r.syl.findIndex(s => s.on === j), at = r.syl.findIndex(s => s.at === j), m = marks[j], prev = out.at(-1), end = j === r.letters.length - 1 || marks[j].end;
    let c = r.ph[j]; if (c === '0' || (c === 'h' && at < 0)) c = null;
    if (!c && L[l]) c = L[l];
    // י ו-ו בסוף הברה: "אליו", "אדני", "גוי"
    if (!c && l === 'ו' && at < 0 && !m.m.replace(/[\u0591-\u05af\u05bd]/g, '') && !(prev?.k != null && r.syl[prev.k].v === 'o' && !/[\u05b9\u05ba]/.test(m.m) && prev.j === j)) c = prev?.k != null && r.syl[prev.k].v === 'a' ? 'v' : null;
    if (!c && l === 'י' && at < 0 && prev?.k != null && 'aou'.includes(r.syl[prev.k].v) && (end || marks[j + 1]?.l !== 'ו')) c = 'y';
    if (l === 'ש' && r.letters[j - 1] === 'ש' && r.letters[j + 1] === 'כ' && !/[\u05b0-\u05bb]/.test(m.m)) c = null; // יששכר
    if (l === 'ח' && end && own < 0 && m.m.includes('\u05b7')) out.push({ p: 'a', j, k: null, f: 1 }); // פתח גנובה
    if (c) out.push({ p: c, j, k: null });
    if (l !== 'ח' && end && own < 0 && at < 0 && m.m.includes('\u05b7')) out.push({ p: 'a', j, k: null, f: 1 });
    if (own >= 0) vowel(own);
    if (at >= 0) vowel(at);
    // שווא נע בראש מילה, אחרי שווא אחר ובאות דגושה באמצע מילה
    if (/\u05b0/.test(m.m) && !end) {
      const first = j === 0 || marks[j - 1].end, two = j > 0 && /\u05b0/.test(marks[j - 1].m), dbl = /\u05bc/.test(m.m) && prev?.k != null;
      if (first || two || dbl) out.push({ p: '@', j, k: null });
    }
  });
  return out;
}
