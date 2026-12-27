// כל החישוב הכבד, מחוץ לחלון. הודעות: load, bank, teacher, check, guess.
import { features, guessMarks, compareMelody, FPS } from './dsp.js';
import { forceAlign, wordMarks, setHavara } from './ctc.js';
import { describe, checkUnit, pronounce, readProbe, tropeVec, tropeScore, tuneScore, LIM } from './check.js';
import { trope } from './hebrew.js';
import { createModel, stored } from './model.js';

const ROOT = new URL('../', import.meta.url).href;
let model = null, loading = null, probe = null;
const banks = {};
// כמה שניות אחרונות של כל קורא, כהקשר לבדיקה הבאה (ראו model.js)
const voice = { teacher: null, student: null }, CTX = 12 * 16000;
function remember(who, x, ft) {
  // רק החלק שיש בו קול, בלי השתיקה שבקצוות
  const a = Math.max(0, ft.active.indexOf(1) - 5) * 320, b = Math.min(x.length, (ft.active.lastIndexOf(1) + 6) * 320), old = voice[who] || new Float32Array(0), y = x.subarray(a, b);
  if (y.length < 16000) return;
  const all = new Float32Array(old.length + y.length); all.set(old); all.set(y, old.length); voice[who] = all.slice(-CTX);
}
const enough = (who, s = 5) => voice[who]?.length >= s * 16000;
const quality = al => { let s = 0, n = 0; for (const u of al) for (const o of u) { s += Math.max(-6, o ? o.lp : -6); n++; } return s / n; };
/** יישור עם הקשר; אם הוא גרוע (למשל החליפו קורא), מנסים גם בלי ההקשר ובוחרים את הטוב. */
async function listen(x, units, who) {
  const run = async c => { const o = await model(x, c); o.al = forceAlign(o.e, o.T, units); o.q = o.al ? quality(o.al) : -9; return o; };
  const o = await run(enough(who) ? voice[who] : null);
  if (enough(who) && o.q < -1.5) { const p = await run(null); if (p.q > o.q) return p; }
  return o;
}
const load = () => (loading ||= (async () => {
  const ort = await import(ROOT + 'vendor/ort/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = ROOT + 'vendor/ort/';
  const hc = navigator.hardwareConcurrency || 1;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, hc <= 4 ? hc : Math.ceil(hc / 2)) : 1;
  probe = readProbe(await (await fetch(ROOT + 'data/probe.json')).json());
  model = await createModel(ort, await stored(ROOT + 'model/'));
  return { threads: ort.env.wasm.numThreads };
})().catch(e => { loading = null; throw e; }));

const round = (x, d = 100) => Math.round(x * d) / d;
/** ניתוח הקלטת מורה עם המודל: גבולות מילים מדויקים ותיאור לכל מילה. */
async function teacher({ pcm, units, marks }) {
  const ft = features(pcm), sure = enough('teacher', 8), { e, h, T, al } = await listen(pcm, units, 'teacher');
  remember('teacher', pcm, ft);
  if (!al || ft.voiced < 0.3) return null;
  const lp = al.flat().filter(Boolean); if (lp.length < 3) return null;
  marks ||= wordMarks(al, ft.db, T).map(t => Math.min(pcm.length / 16000, t));
  const ds = describe(units, al, marks, ft);
  return { marks, sure, desc: ds.map((d, i) => { const c = checkUnit(units[i], al[i], [marks[i], marks[i + 1]], e, h, ft, probe, null, []); return { ...d, x: d.x?.map(v => round(v, 10)) || null, q: round(d.q), i: d.i === null ? null : round(d.i, 10), l: c.letters ? round(c.letters.s, 10) : null, v: c.vowels ? round(c.vowels.s, 10) : null }; }) };
}
/** בדיקת קריאה של התלמיד. t/marks/desc של המורה יכולים לחסור; בלי מודל נבדקת רק המנגינה. */
async function check({ s, t, marks, units, desc, bank, strict, useModel }) {
  const S = features(s), out = { voiced: S.voiced, peak: S.peak, words: null, pron: null };
  if (S.voiced < 0.3) return out;
  const B = banks[bank] || [];
  if (t) Object.assign(out, compareMelody(features(t), S, marks, strict));
  let al = null, sm = null, e, h, sure = true;
  if (useModel && model) {
    let T; sure = enough('student', 8) || S.voiced > 15; ({ e, h, T, al } = await listen(s, units, 'student'));
    if (al) {
      sm = wordMarks(al, S.db, T);
      out.pron = units.map((u, i) => { const c = checkUnit(u, al[i], [sm[i], sm[i + 1]], e, h, S, probe, desc?.[i], B); return { ...c, ...pronounce(c, desc?.[i], u, sure), sus: !!c.stress && c.stress.s > LIM.stress }; });
    }
  }
  if (useModel) { remember('student', s, S); out.voice = voice.student; out.warmup = !sure; }
  const own = al && describe(units, al, sm, S);
  const res = units.map((u, i) => {
    const w = out.words?.[i] || { ok: null, err: null, t0: null, t1: null, skipped: false }, r = { ...w };
    // המודל יודע טוב יותר מההשוואה למורה איפה כל מילה מתחילה
    if (al && al[i].filter(Boolean).length > al[i].length / 2) { r.t0 = sm[i]; r.t1 = sm[i + 1]; }
    const d = desc?.[i], x = own ? own[i].x : r.t0 === null ? null : tropeVec(S.pitch, r.t0 * FPS, r.t1 * FPS, (r.t0 + (d?.q || 0) * (r.t1 - r.t0)) * FPS);
    r.trope = tropeScore(x, trope(u).name, B);
    r.score = tuneScore(w.err, r.trope);
    if (w.ok !== null && !w.skipped) r.ok = r.score <= LIM.tune[strict] && !w.flat;
    return r;
  });
  if (out.words || B.length) out.words = res;
  return out;
}

const run = {
  voice: m => { voice.student = m.pcm; return true; },
  load, teacher, check,
  bank: m => { banks[m.key] = m.bank; return true; },
  guess: m => guessMarks(features(m.pcm), m.weights),
};
let q = Promise.resolve();
onmessage = ({ data: m }) => { q = q.then(async () => {
  setHavara(m.havara);
  try { postMessage({ id: m.id, r: await run[m.type](m) }); } catch (e) { postMessage({ id: m.id, error: String(e?.message || e) }); }
}); };
