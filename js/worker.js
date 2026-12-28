// כל החישוב הכבד, מחוץ לחלון. הודעות: load, teacher, check, guess, ולקריאה ברצף: begin, feed, prep, review.
import { features, raw, rawStream, assemble, gatherRaw, guessMarks, RATE } from './dsp.js';
import { setHavara } from './ctc.js';
import { hear, describe, judge, setModel, tropeNet } from './check.js';
import { newVoice, learnVoice } from './adapt.js';
import { judgeAll, resampler } from './review.js';
import { createModel, stored } from './model.js';

const ROOT = new URL('../', import.meta.url).href;
const DIR = { full: ['model/', 'model-fast/'], fast: ['model-fast/'] };
const NET = { full: 'data/trope-full.json', fast: 'data/trope-fast.json' };
let model = null, loading = null, net = null;
const load = ({ threads, kind }) => (loading ||= (async () => {
  const ort = await import(ROOT + 'vendor/ort/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = ROOT + 'vendor/ort/';
  const hc = navigator.hardwareConcurrency || 1;
  ort.env.wasm.numThreads = threads || (self.crossOriginIsolated ? Math.min(8, hc <= 4 ? hc : Math.ceil(hc / 2)) : 1);
  setModel(kind); net = tropeNet(await (await fetch(ROOT + NET[kind])).json());
  model = await createModel(ort, DIR[kind].map(d => () => stored(ROOT + d)));
  await model(new Float32Array(3 * RATE)); // הרצה ראשונה איטית, ומודדת את מהירות המכשיר
  return { threads: ort.env.wasm.numThreads, speed: model.speed };
})().catch(e => { loading = null; throw e; }));

/** ניתוח הקלטת מורה עם המודל: גבולות מילים מדויקים, והציון של כל מילה אצלו. */
async function teacher({ pcm, units, marks, haf }) {
  const ft = features(pcm); if (ft.voiced < 0.3) return null;
  const h = hear(units, await model(pcm), ft, net, haf, marks);
  if (!h || h.heard < 0.5) return null;
  return { marks: h.marks.map(t => Math.min(pcm.length / 16000, t)), desc: describe(h) };
}
// הקול מגיע במנות ומחושב תוך כדי הקריאה, כדי שבסוף יישארו רק השניות האחרונות.
// הקול נכנס מיד כשהוא מגיע, גם באמצע חישוב: כך במכשיר איטי מה שהצטבר מחושב במנות גדולות ויעילות.
let live = null, cur = null, pumping = false; const theirs = new Map(); // theirs: ניתוח הקלטות המורה, לפי מפתח
const status = () => cur && postMessage({ live: { done: cur.done(), speed: model.speed } });
const stream = () => { const st = model.stream(); st.raw = rawStream(); return st; };
const pump = () => { if (pumping || !live) return; pumping = true; const { st } = live; q = q.then(async () => { try { do st.raw.add(...st.audio(), false); while (await st.step() && (status(), true)); } finally { pumping = false; } }).catch(() => {}); };
const now = {
  begin({ rate }) { cur?.cancel(); live = { rs: resampler(rate), st: stream() }; cur = live.st; },
  feed({ pcm }) { if (!live) return; live.st.push(live.rs.push(pcm)); pump(); },
  drop() { cur?.cancel(); live = cur = null; },
};
/** מכין מראש, בזמן הקריאה, את הקלטת המורה לפסוק אחד. */
const prep = ({ key, low }) => { if (theirs.size > 400) theirs.clear(); theirs.set(key, raw(low)); };
/** מסיים את החישוב. x: הקול כולו, רק אם משהו הלך לאיבוד בדרך ומתחילים מחדש. מחזיר את פלט המודל, הקול, ו-raw שלו. */
async function finish(x) {
  const L = live; live = null; let st = L?.st;
  if (x || !st) { st?.cancel(); st = cur = stream(); st.push(x); } else st.push(L.rs.end());
  st.raw.add(...st.audio(), true); status(); return { ...await st.end(status), raw: st.raw.R };
}
/**
 * בדיקת קריאה של התלמיד. live: הקול כבר הגיע במנות; אחרת הוא ב-s. t/marks/desc של המורה יכולים לחסור; בלי מודל נבדקת רק המנגינה.
 * מחזיר גם את הקול שנבדק, להשמעה.
 */
async function check({ s, live: on, t, marks, units, desc, strict, strictP, useModel, haf, voice }) {
  let em = null;
  if (useModel && model) em = await finish(on ? null : s);
  const S = em ? assemble(gatherRaw(em.raw, [[0, em.raw.frames]])) : features(s);
  return { ...judge(S, em, { units, t: t && { ft: features(t), marks, desc }, net, haf, strict, strictP, voice: voice?.[haf ? 'haf' : 'tora'] }), pcm: em && on ? em.x : null };
}
/** קריאה ברצף. verses: [{units, haf, t: {key, marks, desc}|null}]. */
async function review({ verses, x, strict, strictP, voice }) {
  const em = await finish(x);
  return { ...judgeAll(em.raw, em, verses.map(v => ({ ...v, t: v.t && theirs.has(v.t.key) ? { ...v.t, raw: theirs.get(v.t.key) } : null })), { net, strict, strictP, voice }), pcm: em.x };
}
/** מצרף מילים שנבדקו למה שיודעים על הניגון של הקורא. words: [{z, ti, haf}] */
const learn = ({ words }) => Object.fromEntries(['tora', 'haf'].map(h => [h, learnVoice(newVoice(net), words.filter(w => !!w.haf === (h === 'haf')).map(w => ({ z: w.z, c: w.ti })))]));

const run = { load, teacher, check, review, prep, learn, guess: m => guessMarks(features(m.pcm), m.weights) };
let q = Promise.resolve();
onmessage = ({ data: m }) => { if (now[m.type]) return now[m.type](m); q = q.then(async () => {
  setHavara(m.havara);
  try { const r = await run[m.type](m); if (m.id) postMessage({ id: m.id, r }, r?.pcm ? [r.pcm.buffer] : []); } catch (e) { if (m.id) postMessage({ id: m.id, error: String(e?.message || e) }); }
}); };
