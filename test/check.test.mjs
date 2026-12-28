import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../js/ctc.js';
import * as K from '../js/check.js';
import * as G from '../js/gop.js';
import * as AD from '../js/adapt.js';
import * as DSP from '../js/dsp.js';
import * as R from '../js/review.js';
import * as L from '../js/learn.js';
import { pool, round } from '../js/game.js';
import { phones, PH } from '../js/phones.js';
import { trope } from '../js/hebrew.js';
import { createModel } from '../js/model.js';
import { tropeLogits } from '../js/trope.js';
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
    assert.equal(r.marks.length, v.units.length + 1); assert.equal(r.desc.length, v.units.length); assert('tw' in r.desc[0] && 'c' in r.desc[0]);
    r.marks.forEach((m, i) => assert(m >= (i ? r.marks[i - 1] : 0) && m <= r.dur + 0.05, v.ref));
  }
  assert(vo.license && vo.source); for (const ref in vo.notes) assert(V(ref), ref);
});
test('טעמים: אצל הקורא של ההקלטות רוב המילים מזוהות לפי הטעם הכתוב', () => {
  const x = Object.values(vo.verses).flatMap(v => v.desc).filter(q => q.tw !== null); assert(x.length > 1500 && x.filter(q => q.tw > -8).length / x.length > 0.9);
  for (const f of ['trope-full.json', 'trope-fast.json']) {
    const net = K.tropeNet(J(f)), F = Float32Array.from({ length: 256 * 100 }, (_, i) => Math.sin(i * i)), z = tropeLogits(net, net.mu, { f: F, P: 256, a: 20, b: 60, haf: false });
    assert.equal(net.cls.length, 22); assert.equal(z.length, AD.size(net)); assert(z.every(Number.isFinite));
    for (const { at, u, fit } of net.parts) assert.equal(at + u + 22, at + fit.m[0].length);
  }
});
test('המודל שלם ומתחת למגבלת GitHub', () => {
  for (const dir of ['model/', 'model-fast/']) {
  const m = JSON.parse(fs.readFileSync(new URL(dir + 'index.json', root)));
  for (const p of m.parts) { assert.equal(fs.statSync(new URL(dir + p.name, root)).size, p.size); assert(p.size < 1e8); }
  }
});

// ---------- קריאה ברצף ----------
const V0 = [d.verses[0], d.verses[1]].map(v => v.units), words = V0.flat(), sayW = u => phones(u).map(p => p.p);
const at = say => { const [e, T] = fake(say); return R.locate(e, T, words); };
test('קריאה ברצף: כל המילים נמצאות, ולפי הסדר', () => {
  const l = at(words.flatMap(sayW)); assert(l.words.every(Boolean)); assert.equal(l.extra.length, 0);
  l.words.forEach((w, i) => i && assert(w.t0 >= l.words[i - 1].t1)); assert.deepEqual(R.readRange(l.words), [0, words.length]);
});
test('קריאה ברצף: דילוג, חזרה אחורה ועצירה באמצע', () => {
  assert.deepEqual(at(words.flatMap((u, i) => (i === 2 ? [] : sayW(u)))).words.map((w, i) => (w ? null : i)).filter(x => x !== null), [2]);
  const again = at([...words.slice(0, 5), ...words.slice(3)].flatMap(sayW)); assert(again.words.every(Boolean)); assert.equal(again.extra.length, 1);
  const n = 6, stop = at(words.slice(0, n).flatMap(sayW)); assert.deepEqual(R.readRange(stop.words), [0, n]);
});
test('קריאה ברצף: טעות במילה אחת לא נחשבת דילוג', () => {
  const l = at(words.flatMap((u, i) => { const p = sayW(u); if (i === 1) p[p.findIndex(x => 'bvgdhzxtyklmnspfcrS'.includes(x))] = 'g'; return p; })); assert(l.words.every(Boolean));
});
test('חיתוך פסוק בלי הדיבור המיותר, עם זמנים נכונים', () => {
  const loc = { words: [{ t0: 20, t1: 30 }, { t0: 100, t1: 120 }], extra: [[50, 80]] }, { parts, time } = R.pieces(loc, 0, 2, 200);
  assert.deepEqual(parts, [[8, 47], [82, 160]]); assert.equal(time(5), 13); assert.equal(time(39 + 10), 92);
  assert.equal(R.gather(new Float32Array(200 * 3), parts, 3).length, (39 + 78) * 3);
});
test('המרת קצב דגימה במנות שווה להמרה בבת אחת, ושומרת על הצליל', () => {
  for (const rate of [48000, 44100]) {
    const x = Float32Array.from({ length: rate }, (_, i) => Math.sin(2 * Math.PI * 440 * i / rate)), run = n => { const r = R.resampler(rate), o = []; for (let i = 0; i < x.length; i += n) o.push(...r.push(x.subarray(i, i + n))); o.push(...r.end()); return o; };
    const a = run(rate), b = run(1777); assert.equal(a.length, b.length); assert(Math.abs(a.length - 16000) < 3);
    for (let i = 100; i < 15900; i += 7) { assert(Math.abs(a[i] - b[i]) < 1e-5); assert(Math.abs(a[i] - Math.sin(2 * Math.PI * 440 * i / 16000)) < 0.01, rate + ' ' + i); }
  }
});
test('חזרה ברצף מעדכנת רק ציוני מילים, ולא את המקום בלימוד', () => {
  const s = d.sections[0], st = L.newState(s), before = structuredClone(st), w = {}, n = d.verses.slice(s.v[0], s.v[1] + 1).reduce((a, v) => a + v.units.length, 0);
  const marks = Array.from({ length: n }, (_, i) => (i === 0 ? false : i < 10 ? true : null)), o = L.applyReview(d.verses, s, st, w, marks);
  assert.equal(o.pct, 0.9); assert.equal(st.level, before.level); assert.deepEqual(st.pos, before.pos); assert.equal(w[d.verses[0].ref][0], 0); assert.equal(w[d.verses[0].ref][1], 0.5); assert.equal(st.reviews, 1);
});
test('משחק ההמתנה: תמיד יש תשובה אחת נכונה', () => {
  const by = pool(d.verses.flatMap(v => v.units)); let last;
  for (let i = 0; i < 500; i++) { const r = round(by, last); assert.notEqual(r.want, last); assert.equal(r.opts.length, 4); assert.equal(new Set(r.opts.map(o => o.n)).size, 4); assert.equal(r.opts.filter(o => trope(o).name === r.want).length, 1); last = r.want; }
});
test('הגייה ברמת "רק לציין": אף פעם לא טעות, ומה שהיה אדום מצוין בכתום', () => {
  const ph = x => [{ p: 'S', got: 's', kind: 'c', s: x, del: 9, e: 0, j: 0 }, { p: 'A', got: 'o', kind: 'v', s: 9, del: 9, e: 0, j: 0 }], w = { lp: 0, ph: ph(-25), st: { s: 9 } }, a = K.pronounce(w, null, 'normal'), b = K.pronounce(w, null, 'note');
  assert.equal(a.ok, false); assert.deepEqual([b.ok, b.sus, b.why], [true, true, a.why]); assert.equal(a.c.got, 's');
  assert.equal(K.pronounce({ lp: 0, ph: ph(9), st: { s: 9 } }, null, 'note').sus, false);
});
test('קריאה ברצף: זיהוי מקרי רחוק אחרי העצירה לא הופך את כל מה שביניהם לדילוג', () => {
  const w = s => [...s].map(c => (c === '1' ? { t0: 0, t1: 1 } : null)), n = '0'.repeat(12);
  assert.deepEqual(R.readRange(w('11111111' + n + '11')), [0, 8]); assert.deepEqual(R.readRange(w('1' + n + '11111111')), [13, 21]);
  assert.deepEqual(R.readRange(w('11111111' + n + '1111111')), [0, 27]); assert.deepEqual(R.readRange(w('111011011')), [0, 9]);
});

// ---------- התאמה לניגון של הקורא ----------
test('הופכי של מטריצה', () => {
  const { v, ld } = AD.inverse([2, 1, 1, 3], 2); [0.6, -0.2, -0.2, 0.4].forEach((x, i) => assert(Math.abs(v[i] - x) < 1e-9)); assert(Math.abs(ld - Math.log(5)) < 1e-9);
});
test('טעמים: קורא ששר טעם אחרת מהרגיל אבל בעקביות אינו טועה, ומי שהחליף טעם כן', () => {
  // שלושה טעמים; אצל הקורא הזה הראשון נשמע רחוק מהממוצע הכללי
  const I = q => [q, 0, 0, 0, q, 0, 0, 0, q], net = { cls: ['א', 'ב', 'ג'], parts: [{ at: 0, u: 0, w: 1, fit: { m: [[0, 0, 0], [6, 0, 0], [0, 6, 0]], Pb: I(0.2), Pw: I(4), w: 0 } }] };
  const own = [[3, 0, 3], [3.2, 0, 3], [2.9, 0.1, 3], [3, 0, 2.8]].map(z => ({ z, c: 0 })), b = [[6, 0, 0], [6.1, 0, 0]].map(z => ({ z, c: 1 }));
  assert(AD.judgeTropes(net, [...own, ...b]).every(r => r.s > 0));
  const bad = AD.judgeTropes(net, [...own, ...b, { z: [6, 0.1, 0], c: 0 }]).at(-1); assert(bad.s < -3); assert.equal(bad.best, 'ב');
  // מה שנלמד מקריאה קודמת עוזר גם למילה בודדת
  const voice = AD.learnVoice(AD.newVoice(net), own), x = [{ z: [3, 0, 3], c: 0 }]; assert(AD.judgeTropes(net, x, voice)[0].s > AD.judgeTropes(net, x)[0].s);
  assert.deepEqual(AD.judgeTropes(net, [{ z: null, c: 0 }, { z: [0, 0, 0], c: -1 }]), [null, null]);
});
test('מאפיינים במנות זהים לחישוב בבת אחת', () => {
  const x = Float32Array.from({ length: 48123 }, (_, i) => 0.3 * Math.sin(i * (0.05 + i * 1e-7)) * (i % 16000 < 12000 ? 1 : 0.01)), a = DSP.features(x), st = DSP.rawStream();
  for (let n = 1700; n < x.length; n += 1700) st.add(x, n, false); st.add(x, x.length, true);
  const b = DSP.assemble(DSP.gatherRaw(st.R, [[0, st.R.frames]])); assert.equal(a.frames, b.frames);
  for (const k of ['pitch', 'mf', 'db']) a[k].forEach((v, i) => assert(Math.abs(v - b[k][i]) < 1e-3, k + i));
});
test('מודל: חיבור המנות נותן כל מסגרת פעם אחת בדיוק, בבת אחת ובזרימה', async () => {
  const ort = { Tensor: class { constructor(t, d) { this.data = d; } }, InferenceSession: { create: async () => ({ outputNames: ['l'], run: async ({ x }) => ({ l: { data: new Float32Array(Math.floor((x.data.length - 80) / 320) * N) } }) }) } };
  const m = await createModel(ort, [() => 0]);
  for (let s = 3; s < 80; s += 0.83) {
    const x = new Float32Array(s * 16000 | 0), want = Math.floor((x.length - 80) / 320), st = m.stream(); assert(Math.abs((await m(x)).T - want) <= 1, 'run ' + s);
    for (let i = 0; i < x.length; i += 40000) { st.push(x.subarray(i, i + 40000)); if (i % 80000) await st.step(); } assert(Math.abs((await st.end()).T - want) <= 1, 'stream ' + s);
  }
});
