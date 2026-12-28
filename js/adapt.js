// התאמה לניגון של הקורא: כל קורא שר את אותו טעם קצת אחרת, אבל דומה לעצמו.
// ממוצע הטעם אצל הקורא מתפלג סביב הממוצע הכללי (Pb), והמילים מתפלגות סביב הממוצע שלו (Pw). מילה נשפטת מול שאר המילים שלו באותו טעם.
// net.fit: {m: ממוצעים כלליים [טעם][D], Pb, Pw: מטריצות דיוק [D*D], w: משקל התשובה הישירה של הרשת}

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
function table(net) {
  let t = cache.get(net); if (t) return t;
  const { Pb, Pw } = net.fit, D = net.fit.m[0].length, Sw = inverse(Pw, D).v, by = new Map();
  t = n => { let q = by.get(n); if (!q) { const V = inverse(Pb.map((x, i) => x + n * Pw[i]), D).v, S = inverse(V.map((x, i) => x + Sw[i]), D); by.set(n, q = { V, S: S.v, ld: -S.ld }); } return q; };
  cache.set(net, t); return t;
}
const mul = (A, x, n) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += A[i * n + j] * x[j]; o[i] = s; } return o; };
/** מה שיודעים על הקורא: n = כמה מילים מכל טעם, s = סכום הווקטורים שלהן. */
export const newVoice = net => ({ n: net.cls.map(() => 0), s: net.cls.map(() => new Array(net.fit.m[0].length).fill(0)) });
const MANY = 60; // כמות שמעבר לה אין מה ללמוד עוד
/** מוסיף מילים למה שיודעים. words: [{z, c}] */
export function learnVoice(voice, words) {
  for (const { z, c } of words) if (z && c >= 0) { if (voice.n[c] >= MANY) { const f = (MANY - 1) / voice.n[c]; voice.n[c] = MANY - 1; voice.s[c] = voice.s[c].map(x => x * f); } voice.n[c]++; voice.s[c] = voice.s[c].map((x, i) => x + z[i]); }
  return voice;
}
/**
 * words: [{z: וקטור הרשת או null, c: הטעם הכתוב או -1}], voice: מה שידוע מקריאות קודמות או null.
 * מחזיר לכל מילה {s, best} או null. s נמוך = נשמע כמו הטעם best ולא כמו הכתוב.
 */
export function judgeTropes(net, words, voice = null) {
  const { m, Pb, Pw, w } = net.fit, C = net.cls.length, D = m[0].length, T = table(net), all = learnVoice(voice ? structuredClone(voice) : newVoice(net), words);
  const pm = m.map(x => mul(Pb, x, D));
  // z מול הטעם d. own: המילה עצמה כבר נספרה, ומוציאים אותה
  const like = (z, d, own) => {
    const n = Math.max(0, Math.round(all.n[d]) - (own ? 1 : 0)), { V, S, ld } = T(n), k = all.n[d] - (own ? 1 : 0), f = k > 0 ? n / k : 0, u = mul(Pw, all.s[d].map((x, i) => (x - (own ? z[i] : 0)) * f), D);
    const a = mul(V, pm[d].map((x, i) => x + u[i]), D), e = a.map((x, i) => z[i] - x), g = mul(S, e, D); let q = 0; for (let i = 0; i < D; i++) q += e[i] * g[i];
    return 0.5 * (ld - q) + w * z[d];
  };
  return words.map(({ z, c }) => {
    if (!z || c < 0) return null;
    let b = -1, bs = -Infinity; const s = like(z, c, true);
    for (let d = 0; d < C; d++) if (d !== c) { const x = like(z, d, false); if (x > bs) { bs = x; b = d; } }
    return { s: s - bs, best: net.cls[b] };
  });
}
