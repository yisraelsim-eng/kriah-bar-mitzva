// כל החישוב הכבד, מחוץ לחלון. הודעות: load, teacher, check, guess, ולקריאה ברצף: begin, feed, review.
import { features, guessMarks, RATE } from './dsp.js';
import { setHavara } from './ctc.js';
import { hear, describe, judge, tropeNet } from './check.js';
import { judgeAll, resampler } from './review.js';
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
  await model(new Float32Array(3 * RATE)); // הרצה ראשונה איטית, ומודדת את מהירות המכשיר
  return { threads: ort.env.wasm.numThreads };
})().catch(e => { loading = null; throw e; }));

/** ניתוח הקלטת מורה עם המודל: גבולות מילים מדויקים, והציון של כל מילה אצלו. */
async function teacher({ pcm, units, marks, haf }) {
  const ft = features(pcm); if (ft.voiced < 0.3) return null;
  const { e, T } = await model(pcm), h = hear(units, e, T, ft, net, haf, marks);
  if (!h || h.heard < 0.5) return null;
  return { marks: h.marks.map(t => Math.min(pcm.length / 16000, t)), desc: describe(h) };
}
/** כמה זמן צפוי עד התוצאה, בשניות: מה שעוד לא חושב, לפי המהירות שנמדדה במכשיר הזה. */
const eta = (left, words) => (left + 2) * (model.speed || 1) + words * 0.012;

// הקול מגיע במנות ומחושב תוך כדי הקריאה, כדי שבסוף יישארו רק השניות האחרונות
let live = null;
const begin = ({ rate }) => { live = { rs: resampler(rate), st: model.stream() }; };
const feed = ({ pcm }) => live?.st.push(live.rs.push(pcm));
const drop = () => { live = null; };
/** מסיים את החישוב. x: הקול כולו, רק אם משהו הלך לאיבוד בדרך ומתחילים מחדש. */
async function finish(x, words, progress) {
  const L = live; live = null; let st = L?.st;
  if (x || !st) { st = model.stream(); progress({ p: 0, eta: eta(x.length / RATE, words) }); for (let a = 0; a < x.length; a += RATE) await st.push(x.subarray(a, a + RATE)); }
  else { await st.push(L.rs.end()); progress({ p: 0, eta: eta(st.left(), words) }); }
  return st.end(p => progress({ p: 0.9 * p }));
}
/**
 * בדיקת קריאה של התלמיד. live: הקול כבר הגיע במנות; אחרת הוא ב-s. t/marks/desc של המורה יכולים לחסור; בלי מודל נבדקת רק המנגינה.
 * מחזיר גם את הקול שנבדק, להשמעה.
 */
async function check({ s, live: on, t, marks, units, desc, strict, strictP, useModel, haf }, progress) {
  let em = null;
  if (useModel && model) { em = await finish(on ? null : s, units.length, progress); s = em.x; }
  const S = features(s);
  return { ...judge(S, em, { units, t: t && { ft: features(t), marks, desc }, net, haf, strict, strictP }), pcm: em && on ? em.x : null };
}
/** קריאה ברצף. verses: [{units, haf, t}]. */
async function review({ verses, x, strict, strictP }, progress) {
  const n = verses.reduce((a, v) => a + v.units.length, 0), em = await finish(x, n, progress);
  return { ...judgeAll(em.x, em, verses, { net, strict, strictP }, (i, m) => progress({ p: 0.9 + 0.1 * i / m })), pcm: em.x };
}

const run = { load, teacher, check, begin, feed, drop, review, guess: m => guessMarks(features(m.pcm), m.weights) };
let q = Promise.resolve();
onmessage = ({ data: m }) => { q = q.then(async () => {
  setHavara(m.havara);
  try { const r = await run[m.type](m, o => postMessage({ id: m.id, prog: o })); if (m.id) postMessage({ id: m.id, r }, r?.pcm ? [r.pcm.buffer] : []); } catch (e) { if (m.id) postMessage({ id: m.id, error: String(e?.message || e) }); }
}); };
