// התאמה לניגון של הקורא: כל קורא שר את אותו טעם קצת אחרת, אבל דומה לעצמו.
// ממוצע הטעם אצל הקורא מתפלג סביב הממוצע הכללי (Pb), והמילים מתפלגות סביב הממוצע שלו (Pw). מילה נשפטת מול שאר המילים שלו באותו טעם.
// net.parts: לכל חלק של התיאור {at: איפה הוא מתחיל, u: איפה מתחילה בו התשובה הישירה של הרשת, w: המשקל שלו, fit}.
// scale: מביא את הציונים של כל הרשתות לאותו סולם
// fit: {m: ממוצעים כלליים [טעם][D], Pb, Pw: מטריצות דיוק [D*D], w: משקל התשובה הישירה}

/** הופכי של מטריצה סימטרית חיובית, ו-log של הדטרמיננטה שלה. */
export function inverse(A, n) {
  const a = Float64Array.from(A), v = new Float64Array(n * n); let ld = 0; for (let i = 0; i < n; i++) v[i * n + i] = 1;
  for (let i = 0; i < n; i++) {
    const p = a[i * n + i]; ld += Math.log(p); for (let j = 0; j < n; j++) { a[i * n + j] /= p; v[i * n + j] /= p; }
    for (let r = 0; r < n; r++) if (r !== i) { const f = a[r * n + i]; if (f) for (let j = 0; j < n; j++) { a[r * n + j] -= f * a[i * n + j]; v[r * n + j] -= f * v[i * n + j]; } }
  }
  return { v, ld };
}
const cache = new WeakMap();
/** לפי כמות הדוגמאות n: V = השונות שנותרה בממוצע, S = הדיוק של מילה חדשה, ld = log של הדטרמיננטה שלו. */
function table(fit) {
  let t = cache.get(fit); if (t) return t;
  const { Pb, Pw } = fit, D = fit.m[0].length, Sw = inverse(Pw, D).v, by = new Map(), pm = fit.m.map(x => mul(Pb, x, D));
  const at = n => { let q = by.get(n); if (!q) { const V = inverse(Pb.map((x, i) => x + n * Pw[i]), D).v, S = inverse(V.map((x, i) => x + Sw[i]), D); by.set(n, q = { V, S: S.v, ld: -S.ld }); } return q; };
  cache.set(fit, t = { at, pm }); return t;
}
const mul = (A, x, n) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += A[i * n + j] * x[j]; o[i] = s; } return o; };
/** אורך התיאור של מילה. */
export const size = net => net.parts.reduce((n, p) => Math.max(n, p.at + p.fit.m[0].length), 0);
/** מה שיודעים על הקורא: n = כמה מילים מכל טעם, s = סכום הווקטורים שלהן. */
export const newVoice = net => ({ n: net.cls.map(() => 0), s: net.cls.map(() => new Array(size(net)).fill(0)) });
const MANY = 60; // כמות שמעבר לה אין מה ללמוד עוד
/** מוסיף מילים למה שיודעים. words: [{z, c}] */
export function learnVoice(voice, words) {
  for (const { z, c } of words) if (z && c >= 0) { if (voice.n[c] >= MANY) { const f = (MANY - 1) / voice.n[c]; voice.n[c] = MANY - 1; voice.s[c] = voice.s[c].map(x => x * f); } voice.n[c]++; voice.s[c] = voice.s[c].map((x, i) => x + z[i]); }
  return voice;
}
/**
 * words: [{z: תיאור המילה או null, c: הטעם הכתוב או -1}], voice: מה שידוע מקריאות קודמות או null.
 * מחזיר לכל מילה {s, best} או null. s נמוך = נשמע כמו הטעם best ולא כמו הכתוב.
 */
export function judgeTropes(net, words, voice = null) {
  const C = net.cls.length, N = size(net), all = learnVoice(voice?.s[0].length === N ? structuredClone(voice) : newVoice(net), words);
  // מה שמצפים לשמוע מהקורא בטעם d. x: מילה שכבר נספרה ומוציאים אותה, או null
  const expect = ({ at, fit }, d, x) => {
    const D = fit.m[0].length, t = table(fit), k = all.n[d] - (x ? 1 : 0), n = Math.max(0, Math.round(k)), { V, S, ld } = t.at(n), f = k > 0 ? n / k : 0;
    const s = mul(fit.Pw, all.s[d].slice(at, at + D).map((v, i) => (v - (x ? x[at + i] : 0)) * f), D); return { a: mul(V, t.pm[d].map((v, i) => v + s[i]), D), S, ld };
  };
  const others = net.parts.map(() => []);
  const like = (z, d, own) => net.parts.reduce((sum, part, i) => {
    const { at, u, w, fit } = part, { a, S, ld } = own ? expect(part, d, z) : (others[i][d] ||= expect(part, d, null)), e = a.map((v, i) => z[at + i] - v), g = mul(S, e, a.length);
    let q = 0; for (let i = 0; i < a.length; i++) q += e[i] * g[i];
    return sum + w * (0.5 * (ld - q) + fit.w * z[at + u + d]);
  }, 0);
  return words.map(({ z, c }) => {
    if (!z || c < 0 || z.length !== N) return null;
    let b = -1, bs = -Infinity; const s = like(z, c, true);
    for (let d = 0; d < C; d++) if (d !== c) { const x = like(z, d, false); if (x > bs) { bs = x; b = d; } }
    return { s: (s - bs) * (net.scale || 1), best: net.cls[b] };
  });
}
