// קריאה ברצף של עליה שלמה: איפה נקראה כל מילה, גם כשדילגו, חזרו אחורה או עצרו באמצע. בלי DOM ובלי רשת.
import { phones, PH } from './phones.js';
import { judge, settle } from './check.js';
import { assemble, gatherRaw, compareMelody, RATE } from './dsp.js';

const K = PH.length, IX = Object.fromEntries(PH.map((p, i) => [p, i])), NEG = -1e30, FR = 50;
// FILL: מחיר לכל מסגרת של דיבור שאינו בטקסט (חזרה, מילה למורה). SKIP: מחיר של מילה שלא נקראה, לכל צליל ועוד קבוע.
export const COST = { fill: 2, skip: 3, word: 6 };

/**
 * e: log-prob, T*K. מחזיר לכל מילה {t0, t1} במסגרות, או null אם דילגו עליה, ואת extra: קטעי דיבור [מ, עד) שאינם חלק מהטקסט.
 * מצבים: לפני כל מילה מצב המתנה (שקט, או דיבור אחר במחיר), ואחריו צליל, רווח, צליל...
 */
export function locate(e, T, units) {
  const P = units.map(u => phones(u).map(p => IX[p.p])), st = [], at = []; // at[w]: מצב ההמתנה שלפני המילה w
  P.forEach((ps, w) => { at.push(st.length); st.push(-1); ps.forEach((p, i) => { if (i) st.push(0); st.push(p); }); });
  at.push(st.length); st.push(-1);
  const S = st.length, fill = new Float32Array(T), wait = new Int32Array(S).fill(-1); at.forEach((s, w) => { wait[s] = w; });
  for (let t = 0; t < T; t++) { let b = NEG; for (let k = 1; k < K; k++) b = Math.max(b, e[t * K + k]); fill[t] = Math.max(e[t * K], b - COST.fill); }
  const skip = P.map(p => COST.word + COST.skip * p.length), back = new Uint8Array(T * S);
  let pv = new Float64Array(S).fill(NEG), cu = new Float64Array(S);
  for (let t = 0; t < T; t++) {
    const r = t * K, bp = t * S;
    for (let j = 0; j < S; j++) {
      let b, k = 0;
      if (t) {
        b = pv[j]; if (j && pv[j - 1] > b) { b = pv[j - 1]; k = 1; }
        // שני צלילים שונים ברצף לא חייבים רווח ביניהם
        if (st[j] > 0 && j > 1 && st[j - 2] !== st[j] && pv[j - 2] > b) { b = pv[j - 2]; k = 2; }
      } else b = j < 2 ? 0 : NEG;
      b += st[j] < 0 ? fill[t] : e[r + st[j]];
      const w = wait[j]; if (w > 0 && cu[at[w - 1]] - skip[w - 1] > b) { b = cu[at[w - 1]] - skip[w - 1]; k = 3; }
      cu[j] = b; back[bp + j] = k;
    }
    [pv, cu] = [cu, pv];
  }
  const words = units.map(() => null), busy = new Uint8Array(T); let j = S - 1; if (pv[S - 2] > pv[j]) j = S - 2;
  let w = units.length; while (at[w] > j) w--;
  for (let t = T - 1; t >= 0;) {
    const k = back[t * S + j];
    if (k === 3) { w--; j = at[w]; continue; }
    if (st[j] > 0) { const o = words[w] ||= { t0: t, t1: t + 1 }; o.t0 = t; }
    if (st[j] >= 0) busy[t] = 1;
    j -= k; t--; if (at[w] > j) w--;
  }
  // דיבור במצב המתנה: לפחות שלושה צלילים צפופים
  const extra = []; let run = null;
  for (let t = 0; t <= T; t++) {
    const on = t < T && !busy[t] && e[t * K] < -1.1;
    if (on) { if (run && t - run.t1 < 40) { run.t1 = t + 1; run.n++; } else { if (run?.n > 2) extra.push(run); run = { t0: t, t1: t + 1, n: 1 }; } }
    else if (run && (t === T || busy[t])) { if (run.n > 2) extra.push(run); run = null; }
  }
  return { words, extra: extra.map(x => [x.t0, x.t1]) };
}

/** מה נקרא בכלל: דילוג ארוך בהתחלה או בסוף פירושו שלא קראו את החלק הזה, ולא טעות. */
export function readRange(words, least = 5) {
  let a = words.findIndex(Boolean), b = words.findLastIndex(Boolean) + 1; if (a < 0) return null;
  // כמה מילים בודדות אחרי דילוג ארוך הן כמעט תמיד זיהוי מקרי של רעש בסוף ההקלטה (או בתחילתה)
  const gap = (from, d) => { let n = 0; while (words[from + n * d] === null) n++; return n; }, far = 2 * least;
  for (let i = b - 1, n = 0; i > a && n < least; i--) if (words[i]) n++; else { const g = gap(i, -1); if (g >= far) { b = i - g + 1; n = 0; } i -= g - 1; }
  for (let i = a, n = 0; i < b - 1 && n < least; i++) if (words[i]) n++; else { const g = gap(i, 1); if (g >= far) { a = i + g; n = 0; } i += g - 1; }
  return [a >= least ? a : 0, words.length - b >= least ? b : words.length];
}

/**
 * החלק של פסוק אחד מתוך ההקלטה, בלי הדיבור המיותר. from..to: אינדקסים של מילים, ולפחות אחת מהן נקראה.
 * מחזיר {parts: [[מ, עד)...] במסגרות, time: מסגרת בקטע המחובר -> מסגרת בהקלטה}.
 */
export function pieces(loc, from, to, T) {
  const { words, extra } = loc, ws = words.slice(from, to).filter(Boolean), a = ws[0].t0, b = ws.at(-1).t1;
  const prev = words.slice(0, from).findLast(Boolean)?.t1 ?? 0, next = words.slice(to).find(Boolean)?.t0 ?? T;
  let s = Math.max(0, prev, a - 12); const end = Math.min(T, next - 2 > b ? next - 2 : next, b + 40), parts = [];
  for (const [x, y] of extra) {
    if (y + 2 <= s || x - 2 >= end) continue;
    const lo = Math.max(s, x - 3), hi = Math.min(end, y + 2);
    if (lo > s) parts.push([s, lo]); s = Math.max(s, hi);
  }
  if (end > s) parts.push([s, end]);
  return { parts, time: f => { for (const [x, y] of parts) { if (f <= y - x) return x + f; f -= y - x; } return parts.at(-1)?.[1] ?? s; } };
}
export function gather(x, parts, k) {
  const out = new Float32Array(parts.reduce((s, [a, b]) => s + Math.max(0, Math.min(x.length, b * k) - a * k), 0)); let o = 0;
  for (const [a, b] of parts) { const q = x.subarray(a * k, Math.min(x.length, b * k)); out.set(q, o); o += q.length; }
  return out;
}

/** המרה רציפה ל-16kHz של קול שמגיע במנות. push מחזיר את מה שכבר אפשר לחשב. */
export function resampler(rate, out = 16000) {
  const r = rate / out, half = Math.ceil(16 * Math.max(1, r)), fc = Math.min(1, 1 / r) * 0.94; let buf = new Float32Array(half), pos = half; // pos: המיקום הבא ב-buf
  if (r === 1) return { push: x => x, end: () => new Float32Array(0) };
  const go = () => {
    const o = [];
    while (Math.floor(pos) + half < buf.length) {
      const c = Math.floor(pos); let s = 0, n = 0;
      for (let i = c - half + 1; i <= c + half; i++) { const d = i - pos, z = Math.PI * d * fc, w = (Math.abs(d) < 1e-9 ? 1 : Math.sin(z) / z) * (0.5 + 0.5 * Math.cos(Math.PI * d / (half + 1))); s += (buf[i] || 0) * w; n += w; }
      o.push(s / n); pos += r;
    }
    const cut = Math.max(0, Math.floor(pos) - half); buf = buf.slice(cut); pos -= cut;
    return Float32Array.from(o);
  };
  const push = x => { const b = new Float32Array(buf.length + x.length); b.set(buf); b.set(x, buf.length); buf = b; return go(); };
  return { push, end: () => push(new Float32Array(half)) };
}

const HOP = RATE / FR;
/**
 * בדיקת קריאה ברצף. S: raw של כל ההקלטה; em: {e, T}; verses: [{units, haf, t: {raw, marks, desc}|null}]. opt.voice: {tora, haf} מה שידוע על הניגון של הקורא.
 * מחזיר pron ו-words לכל מילה לפי הסדר, כמו judge אבל עם זמנים ביחס להקלטה כולה, וגם read: כמה מילים נקראו.
 */
export function judgeAll(all, { e, T, f }, verses, opt, onVerse) {
  const units = verses.flatMap(v => v.units), loc = locate(e, T, units), range = readRange(loc.words);
  const none = why => ({ pron: { ok: why === 'skipped' ? false : null, why, sus: false }, word: { ok: null, err: null, t0: null, t1: null, skipped: false } });
  const res = units.map((_, i) => none(!range || i < range[0] || i >= range[1] ? 'unread' : loc.words[i] ? 'unheard' : 'skipped'));
  let base = 0, voiced = 0;
  verses.forEach((v, q) => {
    const n = v.units.length, a = Math.max(base, range?.[0] ?? 0), b = Math.min(base + n, range?.[1] ?? 0), first = base; base += n;
    const ix = []; for (let i = a; i < b; i++) if (loc.words[i]) ix.push(i);
    if (ix.length) {
      const { parts, time } = pieces(loc, a, b, T), S = assemble(gatherRaw(all, parts)); let t = null;
      if (v.t) {
        const m = v.t.marks, t0 = m[a - first], t1 = m[b - first];
        t = { ft: assemble(gatherRaw(v.t.raw, [[Math.round(t0 * FR), Math.round(t1 * FR)]])), marks: m.slice(a - first, b - first + 1).map(z => z - t0) };
        t.mel = compareMelody(t.ft, S, t.marks, opt.strict).words;
      }
      const r = judge(S, { e: gather(e, parts, K), T: S.frames, f: f && gather(f, parts, f.length / T) }, { ...opt, later: true, haf: v.haf, units: ix.map(i => units[i]), t: t && { mel: ix.map(i => t.mel[i - a]), desc: v.t.desc && ix.map(i => v.t.desc[i - first]) } });
      voiced += r.voiced;
      ix.forEach((i, k) => {
        const w = r.words?.[k]; if (r.pron) res[i].pron = r.pron[k];
        if (w) res[i].word = { ...w, t0: w.t0 == null ? null : time(w.t0 * FR) / FR, t1: w.t1 == null ? null : time(w.t1 * FR) / FR };
      });
    }
    onVerse?.(q + 1, verses.length);
  });
  base = 0; const side = { true: [], false: [] };
  for (const v of verses) for (let k = 0; k < v.units.length; k++, base++) if (loc.words[base]) side[!!v.haf].push([res[base].word, v.t?.desc?.[k]]);
  for (const h of [true, false]) settle(side[h].map(x => x[0]), { net: opt.net, desc: side[h].map(x => x[1]), strict: opt.strict, voice: opt.voice?.[h ? 'haf' : 'tora'] });
  return { voiced, read: loc.words.filter(Boolean).length, pron: res.map(r => r.pron), words: res.map(r => r.word) };
}
