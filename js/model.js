// מודל הדיבור המקומי: מוריד פעם אחת, שומר בדפדפן, ומריץ במחשב. הקול לא יוצא לשום מקום.
// פלט לכל 20 אלפיות שנייה: הסתברות לכל אות (e) וייצוג פנימי (h) שממנו נקראות התנועות וההטעמה.
const STORE = 'kriah-model', RATE = 16000, HOP = 320, CHUNK = 28 * RATE, PAD = RATE;

export const modelInfo = async base => (await fetch(base + 'index.json')).json();
export async function isStored(base) {
  try { const c = await caches.open(STORE), i = await modelInfo(base); return (await Promise.all(i.parts.map(p => c.match(base + p.name)))).every(Boolean); } catch { return false; }
}
/** מוריד את חלקי המודל שעוד לא נשמרו. אפשר להפסיק ולהמשיך מאותו חלק. */
export async function download(base, onProgress, signal) {
  const c = await caches.open(STORE), { parts, size } = await modelInfo(base); let done = 0;
  for (const p of parts) {
    if (!await c.match(base + p.name)) {
      const r = await fetch(base + p.name, { signal, cache: 'no-store' }); if (!r.ok) throw new Error('חלק מהמודל לא ירד (' + r.status + ')');
      const buf = []; let n = 0;
      for (const rd = r.body.getReader(); ;) { const { value, done: end } = await rd.read(); if (end) break; buf.push(value); n += value.length; onProgress((done + n) / size); }
      if (n !== p.size) throw new Error('ההורדה נקטעה');
      await c.put(base + p.name, new Response(new Blob(buf)));
    }
    done += p.size; onProgress(done / size);
  }
}
export const remove = () => caches.delete(STORE);
export async function stored(base) {
  const c = await caches.open(STORE), { parts, size } = await modelInfo(base), out = new Uint8Array(size); let o = 0;
  for (const p of parts) { out.set(new Uint8Array(await (await c.match(base + p.name)).arrayBuffer()), o); o += p.size; }
  return out;
}

export async function createModel(ort, bytes) {
  const s = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }), K = 29, H = 1024;
  const run = async x => {
    const E = [], HH = []; let T = 0;
    for (let a = 0; a < x.length; a += CHUNK) {
      const b0 = Math.max(0, a - PAD), b1 = Math.min(x.length, a + CHUNK + PAD); if (b1 - b0 < 1600 || (a && b1 - a < HOP)) continue;
      const g = Float32Array.from(x.subarray(b0, b1)); let m = 0, v = 0;
      for (const q of g) m += q; m /= g.length; for (const q of g) v += (q - m) ** 2; v = Math.sqrt(v / g.length) + 1e-6;
      for (let i = 0; i < g.length; i++) g[i] = (g[i] - m) / v;
      const r = await s.run({ x: new ort.Tensor('float32', g, [1, g.length]) }), L = r[s.outputNames[0]].data, h = r[s.outputNames[1]].data, n = L.length / K;
      const i0 = (a - b0) / HOP, i1 = b1 === x.length ? n : i0 + CHUNK / HOP, e = L.slice(i0 * K, i1 * K);
      for (let t = 0; t < e.length; t += K) { let mx = -Infinity, z = 0; for (let k = 0; k < K; k++) mx = Math.max(mx, e[t + k]); for (let k = 0; k < K; k++) z += Math.exp(e[t + k] - mx); z = mx + Math.log(z); for (let k = 0; k < K; k++) e[t + k] -= z; }
      E.push(e); HH.push(h.slice(i0 * H, i1 * H)); T += i1 - i0;
    }
    const cat = (p, w) => { const o = new Float32Array(T * w); let q = 0; for (const a of p) { o.set(a, q); q += a.length; } return o; };
    return { e: cat(E, K), h: cat(HH, H), T };
  };
  /**
   * x: מונו 16kHz. קטעים ארוכים מחולקים, עם שנייה חופפת בכל צד.
   * ctx: כמה שניות של אותו קורא מהקלטה אחרת. על קטע של כמה מילים לבד המודל טועה הרבה יותר, ועם ההקשר הזה כמעט כמו בהקלטה ארוכה.
   */
  return async (x, ctx) => {
    if (!ctx?.length || x.length > 15 * RATE) return run(x);
    const n = Math.floor(ctx.length / HOP), g = rms(x) / (rms(ctx) || 1), y = new Float32Array(n * HOP + x.length);
    for (let i = 0; i < n * HOP; i++) y[i] = ctx[i] * g;
    y.set(x, n * HOP);
    const o = await run(y);
    return { e: o.e.slice(n * K), h: o.h.slice(n * H), T: o.T - n };
  };
}
const rms = x => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
