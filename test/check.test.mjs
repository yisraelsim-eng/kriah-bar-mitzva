import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../js/ctc.js';
import * as K from '../js/check.js';
import * as G from '../js/gop.js';
import { phones, PH } from '../js/phones.js';
import { trope } from '../js/hebrew.js';
const J = f => JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url)));
const d = J('reeh.json'), vo = J('reeh.voice.json'), V = ref => d.verses.find(v => v.ref === ref), root = new URL('../', import.meta.url);

test('הברות והטעמה', () => {
  const r = (ref, i) => { const x = C.reading(V(ref).units[i]); return x.syl.map(s => s.v).join('') + ':' + x.stress; };
  assert.equal(r('Deuteronomy 11:26', 0), 'e:0');      // ראה
  assert.equal(r('Deuteronomy 11:26', 1), 'aoi:2');    // אנכי, מלרע
  assert.equal(C.reading({ p: 'דֶּ֚רֶךְ' }).stress, 0); // מלעיל
  assert.deepEqual(C.reading({ p: 'יְהֹוָ֣ה' }).letters, ['א', 'ד', 'נ', 'י']);
  for (const v of d.verses) for (const u of v.units) { const x = C.reading(u); assert(x.syl.length && x.stress >= 0, u.p); }
});
test('הברה אשכנזית: ת רפה נשמעת ס', () => {
  const u = { p: 'בְּרֵאשִׁ֖ית' }; assert.equal(C.reading(u).letters.at(-1), 'ת');
  C.setHavara('ashkenazi'); assert.equal(C.reading(u).letters.at(-1), 'ס'); C.setHavara('israeli');
});
test('צלילים: דגש, שווא נע, פתח גנובה והברה מוטעמת', () => {
  const f = p => phones({ p }).map(o => o.p).join('');
  assert.equal(f('בְּרָכָ֖ה'), 'b@raxA'); assert.equal(f('ר֥וּחַ'), 'rUax'); assert.equal(f('הַיּ֑וֹם'), 'hayOm'); assert.equal(f('יְהֹוָ֖ה'), 'adonAy');
  assert.equal(f('שֶׁ֣מֶן'), 'SEmen'); assert.equal(f('יִשְׂרָאֵ֑ל'), 'yisraEl'); assert.equal(f('אֵלָ֖יו'), 'elAv');
  for (const v of d.verses) for (const u of v.units) { const x = phones(u); assert(x.length > 0 && x.every(o => PH.includes(o.p)), u.p); assert.equal(x.filter(o => o.p >= 'A' && o.p <= 'Z' && o.k != null).length, 1, u.p); }
});
// פלט מלאכותי של המודל: כל צליל נשמע בבירור
const N = PH.length, fake = say => { const T = say.length * 4 + 4, e = new Float32Array(T * N).fill(Math.log(0.02 / N)); for (let t = 0; t < T; t++) { const i = (t - 2) >> 2, on = t >= 2 && (t - 2) % 4 < 2 && i < say.length; e[t * N + (on ? PH.indexOf(say[i]) : 0)] = Math.log(0.98); } return [e, T]; };
test('בדיקה: קריאה נכונה עוברת, וכל סוג של טעות נתפס במילה הנכונה', () => {
  const units = [{ p: 'בְּרָכָ֖ה' }, { p: 'לִפְנֵיכֶ֖ם' }, { p: 'הַיּ֑וֹם' }], run = say => G.check(...fake(say), units).words.map(w => K.pronounce(w, null).why);
  assert.deepEqual(run('b@raxAlifnexEmhayOm'), [null, null, null]);
  assert.deepEqual(run('v@raxAlifnexEmhayOm'), ['letter', null, null]); // ב רפה במקום דגושה
  assert.deepEqual(run('b@raxAlifnaxEmhayOm'), [null, 'vowel', null]);
  assert.deepEqual(run('baraxAlifnexEmhayOm'), ['vowel', null, null]);  // תנועה במקום שווא
  assert.deepEqual(run('b@raxAlifnexEmhAyom'), [null, null, 'stress']);
  assert.deepEqual(run('b@raxAlifnemhayOm')[1], 'letter');              // הברה שנשמטה
});
test('הקלטות זמניות: כל פסוק קיים, והסימונים תקינים', () => {
  for (const v of d.verses) {
    const r = vo.verses[v.ref]; assert(r, v.ref); assert(fs.existsSync(new URL('data/voice/reeh/' + r.f, root)));
    assert.equal(r.marks.length, v.units.length + 1); assert.equal(r.desc.length, v.units.length); assert('tr' in r.desc[0] && 'c' in r.desc[0]);
    r.marks.forEach((m, i) => assert(m >= (i ? r.marks[i - 1] : 0) && m <= r.dur + 0.05, v.ref));
  }
  assert(vo.license && vo.source); for (const ref in vo.notes) assert(V(ref), ref);
});
test('טעמים: אצל הקורא של ההקלטות רוב המילים מזוהות לפי הטעם הכתוב', () => {
  const x = Object.values(vo.verses).flatMap(v => v.desc).filter(q => q.tr !== null); assert(x.length > 1500 && x.filter(q => q.tr > -1).length / x.length > 0.9);
  const net = K.tropeNet(J('trope.json')); assert(net.cls.length > 15 && net.nets[0].w1.length === net.mu.length * net.nets[0].b1.length);
});
test('המודל שלם ומתחת למגבלת GitHub', () => {
  const m = JSON.parse(fs.readFileSync(new URL('model/index.json', root)));
  for (const p of m.parts) { assert.equal(fs.statSync(new URL('model/' + p.name, root)).size, p.size); assert(p.size < 1e8); }
});
