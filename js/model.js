// מודל הדיבור המקומי: מוריד פעם אחת, שומר בדפדפן, ומריץ במחשב. הקול לא יוצא לשום מקום.
// פלט לכל 20 אלפיות שנייה: הסתברות לכל צליל (ראו phones.js).
import { PH } from './phones.js';
const STORE = 'kriah-model', RATE = 16000, HOP = 320, CHUNK = 24 * RATE, PAD = 2 * RATE, SHORT = 8 * RATE; // SHORT: מנה קצרה, כשמחשבים תוך כדי קריאה

const one = async base => { const { parts, size } = await (await fetch(base + 'index.json')).json(); return { size, parts: parts.map(p => ({ url: base + p.name, size: p.size })) }; };
/** bases: תיקיות של מודלים שעובדים יחד. */
export const modelInfo = async bases => { const l = await Promise.all(bases.map(one)); return { size: l.reduce((n, i) => n + i.size, 0), parts: l.flatMap(i => i.parts) }; };
export async function isStored(bases) {
  try { const c = await caches.open(STORE), i = await modelInfo(bases); return (await Promise.all(i.parts.map(p => c.match(p.url)))).every(Boolean); } catch { return false; }
}
/** מוריד את חלקי המודל שעוד לא נשמרו. אפשר להפסיק ולהמשיך מאותו חלק. */
export async function download(bases, onProgress, signal) {
  const c = await caches.open(STORE), { parts, size } = await modelInfo(bases); let done = 0;
  // גרסה ישנה של המודל נמחקת, שלא תתפוס מקום
  for (const r of await c.keys()) if (bases.some(b => r.url.startsWith(b)) && !parts.some(p => r.url === p.url)) await c.delete(r);
  for (const p of parts) {
    if (!await c.match(p.url)) {
      const r = await fetch(p.url, { signal, cache: 'no-store' }); if (!r.ok) throw new Error('חלק מהמודל לא ירד (' + r.status + ')');
      const buf = []; let n = 0;
      for (const rd = r.body.getReader(); ;) { const { value, done: end } = await rd.read(); if (end) break; buf.push(value); n += value.length; onProgress((done + n) / size); }
      if (n !== p.size) throw new Error('ההורדה נקטעה');
      await c.put(p.url, new Response(new Blob(buf)));
    }
    done += p.size; onProgress(done / size);
  }
}
export const remove = () => caches.delete(STORE);
export async function stored(base) {
  const c = await caches.open(STORE), { parts, size } = await one(base), out = new Uint8Array(size); let o = 0;
  for (const p of parts) { out.set(new Uint8Array(await (await c.match(p.url)).arrayBuffer()), o); o += p.size; }
  return out;
}

const MIX = 0.7; // משקל המודל הראשון כששניים עובדים יחד. נבחר במדידה
/**
 * files: פונקציות שמחזירות קובצי מודל, אחד או שניים. תיאורי הניגון (f) של כולם מחוברים.
 * מחזיר פונקציה: x (מונו 16kHz) -> {e: log-prob לכל צליל ב-PH לכל מסגרת, T, f: תיאור הניגון לכל מסגרת}. הקלטה ארוכה מחולקת, עם שתי שניות חופפות בכל צד.
 * stream(): אותו חישוב בזמן שהקול עוד מגיע, במנות קצרות, ואם המחשב לא מדביק את הקצב במנות ארוכות ויעילות יותר.
 * push(x) מוסיף קול ולא מחשב, step() מחשב מנה, end() מסיים ומחזיר {x, e, T}. run.speed: כמה שניות חישוב לשנייה של קול במכשיר הזה.
 */
export async function createModel(ort, files) {
  const K = PH.length, S = []; for (const get of files) S.push(await ort.InferenceSession.create(await get(), { executionProviders: ['wasm'] }));
  const norm = e => { for (let t = 0; t < e.length; t += K) { let mx = -Infinity, z = 0; for (let k = 0; k < K; k++) mx = Math.max(mx, e[t + k]); for (let k = 0; k < K; k++) z += Math.exp(e[t + k] - mx); z = mx + Math.log(z); for (let k = 0; k < K; k++) e[t + k] -= z; } return e; };
  // תיאורי הניגון של המודלים, זה לצד זה בכל מסגרת
  const side = (F, i0, i1) => { const P = F.reduce((q, m) => q + m.P, 0), o = new Float32Array((i1 - i0) * P); let k = 0; for (const { d, P: p } of F) { for (let t = i0; t < i1; t++) o.set(d.subarray(t * p, (t + 1) * p), (t - i0) * P + k); k += p; } return o; };
  /** החלק שמתחיל בדגימה a. last: x נגמר, ואין מה לחכות להמשך. */
  async function part(x, a, len, last, size = CHUNK) {
    const b0 = Math.max(0, a - PAD), b1 = Math.min(len, a + size + PAD); if (b1 - b0 < 1600 || (a && b1 - a < HOP)) return null;
    const g = Float32Array.from(x.subarray(b0, b1)); let m = 0, v = 0;
    for (const q of g) m += q; m /= g.length; for (const q of g) v += (q - m) ** 2; v = Math.sqrt(v / g.length) + 1e-6;
    for (let i = 0; i < g.length; i++) g[i] = (g[i] - m) / v;
    const t0 = performance.now(), R = []; for (const s of S) { const r = await s.run({ x: new ort.Tensor('float32', g, [1, g.length]) }); R.push(s.outputNames.map(k => r[k].data)); }
    const L = R[0][0], n = L.length / K, F = R.filter(r => r[1]).map(r => ({ d: r[1], P: r[1].length / n }));
    if (g.length >= 2 * RATE) { const v = (performance.now() - t0) / 1000 / (g.length / RATE); run.speed = run.speed ? 0.6 * run.speed + 0.4 * v : v; }
    const i0 = (a - b0) / HOP, i1 = last && a + size >= len ? n : i0 + size / HOP, e = norm(L.slice(i0 * K, i1 * K));
    if (S.length > 1) { const o = norm(R[1][0].slice(i0 * K, i1 * K)); for (let i = 0; i < e.length; i++) e[i] = MIX * e[i] + (1 - MIX) * o[i]; norm(e); }
    return { e, f: F.length ? side(F, i0, i1) : null };
  }
  const cat = E => { const e = new Float32Array(E.reduce((n, a) => n + a.length, 0)); let q = 0; for (const a of E) { e.set(a, q); q += a.length; } return e; };
  const join = E => { const e = cat(E.map(a => a.e)); return { e, T: e.length / K, f: E[0]?.f ? cat(E.map(a => a.f)) : null }; };
  const run = async x => { const E = []; for (let a = 0; a < x.length; a += CHUNK) { const e = await part(x, a, x.length, true); if (e) E.push(e); } return join(E); };
  run.stream = () => {
    let x = new Float32Array(RATE * 60), n = 0, a = 0, dead = false; const E = [];
    const alive = () => { if (dead) throw new Error('הבדיקה בוטלה'); };
    return {
      push(y) {
        if (n + y.length > x.length) { const z = new Float32Array(Math.max(n + y.length, x.length * 2)); z.set(x.subarray(0, n)); x = z; }
        x.set(y, n); n += y.length;
      },
      /** מחשב מנה אחת, אם כבר הצטבר לה מספיק קול. מחזיר אם חושב משהו. */
      async step() {
        const size = n > a + CHUNK + PAD ? CHUNK : SHORT;
        if (dead || n <= a + size + PAD) return false;
        E.push(await part(x, a, n, false, size)); a += size; return true;
      },
      /** הקול שהצטבר: [מערך, כמה ממנו תקף] */
      audio: () => [x, n],
      /** כמה שניות של קול כבר חושבו */
      done: () => Math.min(a, n) / RATE,
      cancel() { dead = true; },
      async end(onPart) {
        for (; a < n; a += CHUNK) { alive(); const e = await part(x, a, n, true); if (e) E.push(e); onPart?.(); }
        alive(); return { x: x.slice(0, n), ...join(E) };
      },
    };
  };
  return run;
}
