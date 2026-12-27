import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../js/ctc.js';
import * as K from '../js/check.js';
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
test('יישור: מוצא את האותיות ומזהה אות חסרה', () => {
  const units = V('Deuteronomy 11:26').units.slice(1, 4), K29 = C.SYMS.length, say = 'אנכי נתן לפניכם', T = say.length * 8 + 8;
  const make = s => { const e = new Float32Array(T * K29).fill(-9); for (let t = 0; t < T; t++) e[t * K29] = -0.01; [...s].forEach((c, i) => { const t = i * 8 + 4; e[t * K29] = -9; e[t * K29 + C.SYMS.indexOf(c)] = -0.01; }); return e; };
  const a = C.forceAlign(make(say), T, units); assert(a.flat().every(o => o && o.lp > -1)); assert.equal(C.greedy(make(say), 0, T), say);
  const b = C.forceAlign(make('אנכי נגן לפניכם'), T, units); const bad = b[1].map(o => (o ? o.lp : -9)); assert(Math.min(...bad) < -3); assert(b[0].every(o => o.lp > -1));
});
test('הקלטות זמניות: כל פסוק קיים, והסימונים תקינים', () => {
  for (const v of d.verses) {
    const r = vo.verses[v.ref]; assert(r, v.ref); assert(fs.existsSync(new URL('data/voice/reeh/' + r.f, root)));
    assert.equal(r.marks.length, v.units.length + 1); assert.equal(r.desc.length, v.units.length);
    r.marks.forEach((m, i) => assert(m >= (i ? r.marks[i - 1] : 0) && m <= r.dur + 0.05, v.ref));
  }
  assert(vo.license && vo.source); for (const ref in vo.notes) assert(V(ref), ref);
});
test('טעמים: פסוק שלא במאגר הדוגמאות מזוהה ברוב המילים', () => {
  let ok = 0, n = 0; const all = d.verses.slice(0, 126).map(v => v.units.map((u, i) => ({ t: trope(u).name, ...vo.verses[v.ref].desc[i] })).filter(e => e.x));
  for (let q = 0; q < 126; q += 10) { const bank = all.filter((_, i) => i !== q).flat(); for (const e of all[q]) { const s = K.tropeScore(e.x, e.t, bank); if (s) { n++; ok += s.s < 0.8; } } }
  assert(n > 100 && ok / n > 0.9, `${ok}/${n}`);
});
test('המודל שלם ומתחת למגבלת GitHub', () => {
  const m = JSON.parse(fs.readFileSync(new URL('model/index.json', root)));
  for (const p of m.parts) { assert.equal(fs.statSync(new URL('model/' + p.name, root)).size, p.size); assert(p.size < 1e8); }
  assert.equal(K.readProbe(J('probe.json')).vw.length, 5 * 1024);
});
