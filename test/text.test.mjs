import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as H from '../js/hebrew.js';
import * as L from '../js/learn.js';
const d = JSON.parse(fs.readFileSync(new URL('../data/reeh.json', import.meta.url)));
const V = ref => d.verses.find(v => v.ref === ref);

test('נתונים: 126 פסוקי פרשה ו-12 הפטרה, שורות הספר מכסות כל מילה פעם אחת', () => {
  assert.equal(d.verses.filter(v => v.ref.startsWith('Deut')).length, 126);
  assert.equal(d.verses.length, 138);
  const seen = new Set();
  for (const l of d.lines) for (const f of l.frags) for (const [v, a, b] of f) for (let w = a; w <= b; w++) { const k = v + ':' + w; assert(!seen.has(k)); seen.add(k); }
  assert.equal(seen.size, d.verses.slice(0, 126).reduce((s, v) => s + v.units.flatMap(H.scrollWords).length, 0));
  for (const v of d.verses) { assert(v.units.at(-1).p.endsWith('\u05c3'), v.ref); for (const u of v.units) assert(H.trope(u).name !== 'בלי טעם', v.ref + ' ' + u.p); }
});
test('חלוקה: הקטעים מכסים את הפסוק', () => {
  for (const v of d.verses) for (const m of [4, 8]) {
    const s = H.splitVerse(v.units, m); let e = -1;
    for (const [a, b] of s) { assert.equal(a, e + 1); assert(b - a < m); e = b; }
    assert.equal(e, v.units.length - 1);
  }
});
test('הגייה: כתיב מלא של מנוע זיהוי מתקבל, מילה אחרת נדחית', () => {
  const u = V('Deuteronomy 11:27').units;
  const r = H.alignTranscript(u, 'את הברכה אשר תשמעו אל מצוות אדוני אלוהיכם אשר אנוכי מצווה אתכם היום');
  assert(r.every(x => x.score > 0.7), JSON.stringify(r));
  const r2 = H.alignTranscript(u, 'את הקללה אשר תשמעו אל מצוות השם אלוקיכם אשר מצווה אתכם מחר');
  assert(r2.at(-1).score < 0.5); assert(r2[u.findIndex(y => H.consonants(y.p) === 'אנכי')].score < 0.5);
});
test('הגייה: כל פסוק מול עצמו בלי ניקוד עובר, והסף מבדיל ממילים שכנות', () => {
  let low = 0, n = 0, conf = 0;
  for (const v of d.verses) {
    const t = v.units.map(u => u.p.replace(/\u05be/g, ' ').replace(/[^א-ת ]/g, '')).join(' ');
    for (const x of H.alignTranscript(v.units, t)) { n++; if (x.score < 0.65) low++; }
    v.units.forEach((u, i) => { const w = v.units[(i + 1) % v.units.length]; if (H.consonants(w.p) !== H.consonants(u.p) && H.soundSim(H.expectedSounds(u.p), H.consonants(w.p)) >= 0.65) conf++; });
  }
  console.log({ n, low, conf }); assert.equal(low, 0); assert(conf / n < 0.03);
});
test('לימוד: הצלחות מאריכות, כישלון מקצר, ואפשר לסיים עליה', () => {
  const sec = d.sections[0], st = L.newState(sec), words = {};
  const go = f => { const us = L.unitsOf(d.verses, L.currentChunk(d.verses, sec, st).chunk); return L.applyAttempt(d.verses, sec, st, words, us.map(f)); };
  assert.equal(go(() => true).move, 'stay'); assert.equal(go(() => true).move, 'up'); assert.equal(st.level, 2);
  assert.equal(go(() => false).move, 'down'); assert.equal(st.level, 1);
  const p = [...st.pos]; assert.equal(go(() => null).pct, null); assert.deepEqual(st.pos, p);
  for (let i = 0; i < 60; i++) go(() => true);
  assert.equal(st.level, L.LEVELS.length - 1); assert(L.sectionMastery(d.verses, sec, words) > 0.9);
});

test('עזרה: ניקוד וטעמים בהתחלה, יורדים בהדרגה וחוזרים', () => {
  const v = d.verses[1], one = x => L.aidStages(v, { [v.ref]: v.units.map(() => x) });
  assert.equal(L.aidStages(v, {}).length, v.units.length);
  assert(L.aidStages(v, {}).every(x => x === 0)); assert(one(0.5).every(x => x === 0));
  assert(one(0.75).every(x => x === 1)); assert(one(0.875).every(x => x === 2)); assert(one(0.438).every(x => x === 0));
});

test('כל פרשה ברשימה: הטקסט, שורות הספר וההקלטות שלמים', () => {
  const at = f => new URL('../data/' + f, import.meta.url), J = f => JSON.parse(fs.readFileSync(at(f))), man = J('index.json');
  assert(!man.list.find(x => x.id === man.default).hidden);
  for (const { id } of man.list) {
    const D = J(id + '.json'), vo = J(id + '.voice.json'), seen = new Set();
    for (const l of D.lines) for (const f of l.frags) for (const [v, a, b] of f) for (let w = a; w <= b; w++) { const k = v + ':' + w; assert(!seen.has(k)); seen.add(k); }
    const torah = new Set(D.sections.filter(s => s.kind === 'torah').flatMap(s => Array.from({ length: s.v[1] - s.v[0] + 1 }, (_, i) => s.v[0] + i)));
    assert.equal(seen.size, [...torah].reduce((s, v) => s + D.verses[v].units.flatMap(H.scrollWords).length, 0), id);
    assert(vo.name && vo.source && vo.license, id); for (const ref in vo.notes || {}) assert(D.verses.some(v => v.ref === ref), ref);
    if (vo.teacher) assert(vo.teacher.name && vo.teacher.dir);
    for (const [ref, r] of Object.entries(vo.teacher?.verses || {})) {
      const n = D.verses.find(v => v.ref === ref).units.length; assert(fs.existsSync(at(`voice/${vo.teacher.dir}/${r.f}`)), ref);
      for (const k of ['desc', 'fast']) assert.equal(r[k].length, n); assert.equal(r.marks.length, n + 1); r.marks.forEach((m, i) => assert(m >= (i ? r.marks[i - 1] : 0) && m <= r.dur + 0.05, ref));
    }
    for (const v of D.verses) {
      assert(v.units.at(-1).p.endsWith('\u05c3'), v.ref); for (const u of v.units) assert(H.trope(u).name !== 'בלי טעם', v.ref + ' ' + u.p);
      const r = vo.verses[v.ref]; assert(r, v.ref); assert(fs.existsSync(at(`voice/${id}/${r.f}`)), v.ref);
      for (const k of ['desc', 'fast']) assert.equal(r[k].length, v.units.length, v.ref);
      assert.equal(r.marks.length, v.units.length + 1); r.marks.forEach((m, i) => assert(m >= (i ? r.marks[i - 1] : 0) && m <= r.dur + 0.05, v.ref));
    }
  }
});
