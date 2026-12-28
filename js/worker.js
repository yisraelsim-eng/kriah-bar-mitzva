// כל החישוב הכבד, מחוץ לחלון. הודעות: load, teacher, check, guess.
import { features, guessMarks, compareMelody } from './dsp.js';
import { setHavara } from './ctc.js';
import { hear, describe, pronounce, tuneScore, tropeNet, LIM } from './check.js';
import { createModel, stored } from './model.js';

const ROOT = new URL('../', import.meta.url).href;
let model = null, loading = null, net = null;
const load = () => (loading ||= (async () => {
  const ort = await import(ROOT + 'vendor/ort/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = ROOT + 'vendor/ort/';
  const hc = navigator.hardwareConcurrency || 1;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, hc <= 4 ? hc : Math.ceil(hc / 2)) : 1;
  net = tropeNet(await (await fetch(ROOT + 'data/trope.json')).json());
  model = await createModel(ort, await stored(ROOT + 'model/'));
  return { threads: ort.env.wasm.numThreads };
})().catch(e => { loading = null; throw e; }));

/** ניתוח הקלטת מורה עם המודל: גבולות מילים מדויקים, והציון של כל מילה אצלו. */
async function teacher({ pcm, units, marks, haf }) {
  const ft = features(pcm); if (ft.voiced < 0.3) return null;
  const { e, T } = await model(pcm), h = hear(units, e, T, ft, net, haf, marks);
  if (!h || h.heard < 0.5) return null;
  return { marks: h.marks.map(t => Math.min(pcm.length / 16000, t)), desc: describe(h) };
}
/** בדיקת קריאה של התלמיד. t/marks/desc של המורה יכולים לחסור; בלי מודל נבדקת רק המנגינה. */
async function check({ s, t, marks, units, desc, strict, strictP, useModel, haf }) {
  const S = features(s), out = { voiced: S.voiced, peak: S.peak, words: null, pron: null };
  if (S.voiced < 0.3) return out;
  if (t) Object.assign(out, compareMelody(features(t), S, marks, strict));
  let h = null;
  if (useModel && model) {
    const { e, T } = await model(s); h = hear(units, e, T, S, net, haf);
    // כשרוב המילים לא נשמעו עדיף לומר "לא שמעתי" מאשר לצבוע הכול באדום
    if (h && h.heard < 0.5) { out.deaf = true; h = null; }
    if (h) out.pron = h.words.map((w, i) => ({ c: w.c, v: w.v, st: w.st, ...pronounce(w, desc?.[i], strictP) }));
  }
  if (!out.words && !h) return out;
  out.words = units.map((u, i) => {
    const w = out.words?.[i] || { ok: null, err: null, t0: null, t1: null, skipped: false }, r = { ...w };
    if (h) {
      // המודל יודע טוב יותר מההשוואה למורה איפה כל מילה מתחילה
      r.t0 = h.marks[i]; r.t1 = h.marks[i + 1]; r.trope = h.words[i].tr; r.skipped = h.words[i].lp < LIM.heard && w.skipped;
    }
    r.score = tuneScore(w.err, r.trope, desc?.[i]);
    if (r.score !== null && !r.skipped) r.ok = r.score <= LIM.tune[strict] && !(w.flat && r.score > LIM.tune[strict] / 2);
    return r;
  });
  return out;
}

const run = { load, teacher, check, guess: m => guessMarks(features(m.pcm), m.weights) };
let q = Promise.resolve();
onmessage = ({ data: m }) => { q = q.then(async () => {
  setHavara(m.havara);
  try { postMessage({ id: m.id, r: await run[m.type](m) }); } catch (e) { postMessage({ id: m.id, error: String(e?.message || e) }); }
}); };
