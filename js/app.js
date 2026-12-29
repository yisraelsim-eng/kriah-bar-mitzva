import * as H from './hebrew.js';
import * as L from './learn.js';
import * as S from './store.js';
import * as A from './audio.js';
import * as SP from './speech.js';
import { RATE, FPS } from './dsp.js';
import * as M from './model.js';
import { game } from './game.js';
import { showSyl, CONS_NAME } from './check.js';

const set = S.settings, $ = q => document.querySelector(q);
const main = $('#main');
const PRON_OK = 0.72;
let D, P, recs = new Map(), secId, VOICE = null; // VOICE: הקלטות זמניות שבאות עם האתר

// ---------- כלים ----------
/** el('div.cls', {on..., attr}, ...children) */
function el(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false));
  return e;
}
const btn = (label, onclick, props = {}) => {
  const { cls, key, ...p } = props;
  // אחרי לחיצת עכבר מורידים מיקוד, כדי שמקש הרווח ימשיך להפעיל הקלטה ולא את הכפתור האחרון
  return el('button' + (cls ? '.' + cls.replace(/ /g, '.') : ''), { type: 'button', ...p, onclick: e => { if (e.detail) e.currentTarget.blur(); onclick(e); } }, label, key && el('kbd', {}, key));
};
const say = t => { $('#live').textContent = t; };
function ask(title, body, buttons) {
  const d = $('#dlg');
  return new Promise(res => {
    d.replaceChildren(el('h2', {}, title), ...[].concat(body).map(p => (typeof p === 'string' ? el('p', {}, p) : p)),
      el('div.row', {}, buttons.map(([l, v, cls]) => btn(l, () => { d.onclose = null; d.close(); res(v); }, { cls }))));
    d.onclose = () => res(null);
    d.showModal();
  });
}
let wid = 0; const wait = new Map();
let worker; const LIVE = { fed: 0, done: 0, speed: 0 }; // כמה שניות של קול נמסרו לבודק, כמה חושבו, וכמה זמן לוקחת שנייה
const prepped = new Set(); // הקלטות מורה שכבר נמסרו לבודק
function spawn(why = 'הבודק נעצר') {
  worker?.terminate(); prepped.clear(); for (const w of wait.values()) w.no(new Error(why)); wait.clear();
  const me = worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { if (data.live) return Object.assign(LIVE, data.live); const w = wait.get(data.id); wait.delete(data.id); if (w) data.error ? w.no(new Error(data.error)) : w.ok(data.r); };
  worker.onerror = e => { e.preventDefault?.(); if (me !== worker) return; const was = mlReady(); spawn(); if (was) mlSet({ state: 'err', e: 'הבודק נעצר, כנראה מחוסר זיכרון במכשיר' }); };
}
spawn();
const analyze = m => new Promise((ok, no) => { m.id = ++wid; m.havara = set.havara; wait.set(m.id, { ok, no }); worker.postMessage(m); });
/** טוען את הבודק. יש דפדפנים שבהם החישוב בכמה ליבות נתקע בהפעלה: אז מפעילים מחדש בליבה אחת. */
async function loadModel() {
  const go = async (threads, sec) => { let t; try { return await Promise.race([analyze({ type: 'load', threads, kind: KIND }), new Promise((_, no) => { t = setTimeout(() => no(new Error('ההפעלה נתקעה')), sec * 1000); })]); } catch (e) { spawn(); throw e; } finally { clearTimeout(t); } };
  if (!crossOriginIsolated || localStorage.getItem('kriah:one')) return go(1, 240);
  try { return await go(0, 90); } catch { const r = await go(1, 240); localStorage.setItem('kriah:one', '1'); return r; }
}

// הבודק המדויק כבד לטלפון, ולכן שם ברירת המחדל היא המהיר. החלפה בהגדרות טוענת את הדף מחדש
const KIND = set.model || (matchMedia('(pointer: coarse) and (hover: none)').matches ? 'fast' : 'full'), SIZE = KIND === 'fast' ? 'כ-20 מגה-בייט' : 'כ-200 מגה-בייט';
/** תיאור המורה, רק אם חושב עם אותו מודל. */
const okDesc = r => S.okDesc(r.desc) && (r.dk || 'full') === KIND;
const sec = () => D.sections.find(s => s.id === secId);
const state = () => (P.sections[secId] ||= L.newState(sec()));
const saveP = () => S.saveProgress(D.id, P);
const setS = o => { Object.assign(set, o); S.saveSettings(); };

// ---------- קול המורה ----------
const cache = new Map(), kindOf = v => D.sections.find(s => v >= s.v[0] && v <= s.v[1]).kind;
/** מאיפה הקול לקטע: 'own' = הוקלט במכשיר הזה, 'teacher' = הקלטת המורה שבאה עם האתר, 'site' = ההקלטות הזמניות. לא מערבבים שני קולות בקטע אחד. */
const fromTeacher = v => VOICE?.teacher?.verses[D.verses[v].ref];
const voiceFor = chunk => (chunk.every(([v]) => recs.has(D.verses[v].ref)) ? 'own' : set.voice !== 'site' && chunk.every(([v]) => fromTeacher(v)) ? 'teacher' : VOICE && chunk.every(([v]) => VOICE.verses[D.verses[v].ref]) ? 'site' : null);
async function teacher(v, src) {
  const ref = D.verses[v].ref, r = src === 'own' ? recs.get(ref) : src === 'teacher' ? fromTeacher(v) : VOICE?.verses[ref], key = src + ref;
  if (!r) return null;
  let d = cache.get(key);
  if (!d || d.at !== r.at) {
    const blob = r.blob || await fetch(`data/voice/${src === 'teacher' ? VOICE.teacher.dir : D.id}/${r.f}`).then(x => { if (!x.ok) throw new Error('ההקלטה לא נטענה, כדאי לבדוק את החיבור לאינטרנט'); return x.blob(); });
    d = { ...(await A.decode(blob)), at: r.at };
    cache.set(key, d);
    if (cache.size > 10) cache.delete(cache.keys().next().value);
  }
  return { ...d, marks: r.marks || evenMarks(D.verses[v], d.dur), asr: r.asr, desc: src !== 'own' ? (KIND === 'fast' ? r.fast : r.desc) || null : okDesc(r) ? r.desc : null };
}
const evenMarks = (v, dur) => {
  const w = v.units.map(H.durationWeight), sum = w.reduce((a, b) => a + b); let t = 0;
  return [0, ...w.map(x => (t += x) / sum * dur)];
};
/** מחבר את חלקי המורה לקטע אחד. marks ביחס לתחילת הקטע. */
async function teacherChunk(chunk) {
  const src = voiceFor(chunk); if (!src) return null;
  const parts = await Promise.all(chunk.map(([v]) => teacher(v, src)));
  const rate = parts[0].rate, hi = [], lo = [], marks = [], asr = [], desc = []; let t = 0;
  chunk.forEach(([, a, b], i) => {
    const p = parts[i], s = Math.max(0, p.marks[a] - 0.04), e = Math.min(p.dur, p.marks[b + 1] + (b + 2 === p.marks.length ? 0.15 : 0.02));
    let hiPart = p.pcm.subarray(s * p.rate | 0, e * p.rate | 0);
    if (p.rate !== rate) { const src = hiPart; hiPart = Float32Array.from({ length: src.length * rate / p.rate | 0 }, (_, k) => src[k * p.rate / rate | 0]); }
    hi.push(hiPart); lo.push(p.low.subarray(s * RATE | 0, e * RATE | 0));
    for (let k = a; k <= b; k++) { marks.push(t + p.marks[k] - s); asr.push(p.asr?.[k] ?? null); desc.push(p.desc?.[k] ?? null); }
    if (i === chunk.length - 1) marks.push(t + p.marks[b + 1] - s);
    t += e - s;
  });
  return { pcm: A.concat(hi), rate, low: A.concat(lo), marks, asr, desc, src, dur: t };
}

// ---------- מסך הלימוד ----------
let V = null; // {chunk, units, before, result, sel, student, busy}
let helpHeld = false, mode = set.mode; // mode משתנה גם זמנית, למשל כשעוברים לתרגל טעות
const REV = new Map(); // חזרה ברצף שנבדקה נשארת פתוחה כשעוברים בין מסכים
const allOf = s => D.verses.slice(s.v[0], s.v[1] + 1).map((v, i) => [s.v[0] + i, 0, v.units.length - 1]);
/** הקטע שהמורה הקליט בעליה: [פסוק ראשון, אחרון], אם הוא רק חלק ממנה. בכניסה קוראים רק אותו, ואפשר לעבור לכל העליה. */
function taughtPart(s) {
  let a = s.v[0]; while (a <= s.v[1] && !fromTeacher(a)) a++; if (a > s.v[1]) return null;
  let z = a; while (z < s.v[1] && fromTeacher(z + 1)) z++;
  return a === s.v[0] && z === s.v[1] ? null : [a, z];
}
const wide = new Set(), partNow = () => !wide.has(secId) && taughtPart(sec()), revKey = () => secId + (partNow() ? ':part' : '');
const setWide = on => { if (V?.rec || V?.busy) return; on ? wide.add(secId) : wide.delete(secId); resetView(); renderLearn(); };
const partName = ([a, z]) => { const n = v => D.verses[v].he.split(', ')[1]; return a === z ? 'פסוק ' + n(a) : `פסוקים ${n(a)}–${n(z)}`; };
function resetView() {
  if (V) V.listen = null;
  A.stopPlay();
  if (mode === 'review') {
    const part = partNow(), chunk = allOf(part ? { v: part } : sec());
    V = REV.get(revKey()) || { review: true, key: revKey(), part, chunk, units: L.unitsOf(D.verses, chunk), result: null, sel: null, student: null, msg: null, rec: null, busy: false };
    return;
  }
  const c = L.currentChunk(D.verses, sec(), state());
  V = { ...c, units: L.unitsOf(D.verses, c.chunk), level: state().level, result: null, sel: null, student: null, msg: null, rec: null, busy: false };
}
const inChunk = (v, k) => V.chunk.some(([cv, a, b]) => cv === v && k >= a && k <= b);
const uid = (v, k) => v + '-' + k;

function sidebar(pick) {
  // בטלפון העליות בשורה נגללת: העליה הנוכחית נשארת בתצוגה
  requestAnimationFrame(() => { const b = main.querySelector('.side [aria-current]'), s = b?.closest('.side'); if (s && s.scrollWidth > s.clientWidth) { const x = b.getBoundingClientRect(), y = s.getBoundingClientRect(); s.scrollLeft += (x.left + x.right - y.left - y.right) / 2; } });
  return el('aside.side', {}, el('ul', {}, D.sections.map(s => {
    const m = Math.round(L.sectionMastery(D.verses, s, P.words) * 100);
    return el('li', {}, btn([el('b', {}, s.name), el('span', {}, m + '%'), el('i', { style: `--p:${m}%`, 'aria-hidden': 'true' })], () => pick(s.id), { 'aria-current': s.id === secId ? 'true' : null, title: s.ref }));
  })));
}
const setMode = (m, keep = true) => { if (V?.rec || V?.busy) return; mode = m; if (keep) setS({ mode: m }); resetView(); renderLearn(); };
function goSection(id) {
  if (V?.rec || V?.busy) return;
  secId = id; P.last = id; saveP(); resetView(); renderLearn(); }

const wordEl = (v, k, txt) => el('span.w' + (inChunk(v, k) ? '' : '.dim'), { 'data-u': uid(v, k) }, txt);
let wordMap; // פסוק -> [מילה בספר -> יחידה]
function scrollLines() {
  const [a, z] = sec().v, out = [];
  wordMap ||= D.verses.map(v => v.units.flatMap((u, k) => H.scrollWords(u).map(t => [k, t])));
  D.lines.forEach((l, li) => {
    if (!l.frags.some(f => f.some(([v]) => v >= a && v <= z))) return;
    const frags = l.frags.map(f => f.flatMap(([v, i, j]) => wordMap[v].slice(i, j + 1).map(([k, t]) => (v >= a && v <= z ? wordEl(v, k, t) : el('span.w.dim', {}, t)))));
    // הפרשה מתחילה באמצע שורה: משאירים את המילים בסוף השורה, כמו בספר
    const edge = li === 0 ? '.cut' : l.open || li === D.lines.length - 1 ? '.open' : '';
    out.push(el('div.ln' + edge, {}, frags.flatMap((f, i) => [i ? el('span.gap') : null, ...f.flatMap((w, j) => (j ? [' ', w] : [w]))])));
  });
  return el('div.stam.lines', {}, out);
}
function fitLines(box) {
  const lines = [...box.children], W = box.clientWidth;
  box.style.fontSize = '40px';
  lines.forEach(l => { l.style.cssText = 'width:max-content;letter-spacing:0'; l.querySelectorAll('.gap').forEach(g => { g.style.width = ''; }); });
  const w = lines.map(l => l.getBoundingClientRect().width), max = Math.max(...w), fs = Math.min(72, 40 * W / max * 0.995);
  lines.forEach((l, i) => {
    // הסופר מותח אותיות כדי ליישר שורה; כאן מרווחים מעט בין האותיות
    const slack = W - w[i] * fs / 40, n = l.textContent.length, gaps = l.querySelectorAll('.gap');
    // בשורה עם רווח של פרשה סתומה, הרווח הוא שסופג את ההפרש
    if (gaps.length) { l.style.cssText = ''; gaps.forEach(g => { g.style.width = 4.2 * fs + Math.max(0, slack) / gaps.length - 1 + 'px'; }); return; }
    l.style.cssText = /open|cut/.test(l.className) ? '' : `letter-spacing:${Math.min(fs * 0.09, slack * 0.7 / n).toFixed(2)}px`;
  });
  box.style.fontSize = fs + 'px';
}
const chunkStage = () => { const c = V.units.map(({ v, k }) => L.aidStages(D.verses[v], P.words)[k]); return Math.min(...c); };
function flow(pointed) {
  const out = [], auto = set.show === 'auto';
  for (let v = sec().v[0]; v <= sec().v[1]; v++) {
    const vs = D.verses[v];
    const st = auto && L.aidStages(vs, P.words);
    if (pointed && !(st && st[0] === 2)) out.push(el('span.vn' + (V.chunk.some(c => c[0] === v) ? '' : '.dim'), {}, vs.he.split(', ')[1]));
    vs.units.forEach((u, k) => {
      const e = wordEl(v, k, st ? aided(u, st[k]) : pointed ? marksFor(u) : H.scrollWords(u).join(' '));
      if (st && st[k] === 2) e.classList.add('bare');
      out.push(e, ' ');
    });
    if (vs.end === 'p') out.push(el('br')); else if (vs.end === 's' && !pointed) out.push(el('span.gap'));
  }
  return el('div.' + (pointed ? 'pointed' : 'stam'), { style: `--fs:${set.size}px;font-size:var(--fs)` }, out);
}
const aided = (u, stage) => (stage === 2 ? H.scrollWords(u).join(' ') : stage === 1 ? H.stripTaamim(u.p).replace('\u05c3', '') : u.p + (u.paseq ? ' ׀' : ''));
function marksFor(u) {
  let s = u.p + (u.paseq && set.taamim ? ' ׀' : '');
  if (!set.taamim) s = H.stripTaamim(s).replace('\u05c3', '');
  if (!set.nikud) s = H.stripNikud(s);
  return s;
}

const more = { view: false, dock: false }; // מה פתוח מהאפשרויות הנוספות
function renderLearn() {
  if (!V) resetView();
  const s = sec(), scroll = set.show === 'scroll', hasLines = s.kind === 'torah' && D.lines.length;
  const opt = (label, k) => btn(label, () => { setS({ [k]: !set[k] }); renderLearn(); }, { 'aria-pressed': String(!!set[k]) });
  const view = (label, v) => btn(label, () => { setS({ show: v }); renderLearn(); }, { 'aria-pressed': String(set.show === v) });
  const sized = !scroll || !set.lines || !hasLines;
  const text = scroll ? (set.lines && hasLines ? scrollLines() : flow(false)) : flow(true);
  text.addEventListener('click', e => { const u = e.target.closest('[data-u]'); if (u) clickWord(...u.dataset.u.split('-').map(Number)); });
  const scroller = el('div.scroller', {}, el('div.klaf', {}, text));
  main.replaceChildren(sidebar(goSection), el('section.learn', { 'aria-label': 'לימוד ' + s.name },
    el('div.bar', {}, el('h2', {}, s.name), el('span.muted', {}, s.ref),
      el('span.seg.mode', {}, btn('חזרה ברצף', () => setMode('review'), { 'aria-pressed': String(mode === 'review') }), btn('קטע קטע', () => setMode('chunk'), { 'aria-pressed': String(mode !== 'review') })), el('span.sp'),
      sized && el('span.seg', {}, btn('א−', () => resize(-4), { 'aria-label': 'כתב קטן יותר' }), btn('א+', () => resize(4), { 'aria-label': 'כתב גדול יותר' })),
      btn('תצוגה', () => { more.view = !more.view; renderLearn(); }, { 'aria-expanded': String(more.view) }),
      more.view && el('div.more', {}, el('span', {}, 'איך להציג את הטקסט:'),
        el('span.seg', {}, view('עזרה שיורדת בהדרגה', 'auto'), view('ניקוד וטעמים', 'pointed'), view('ספר תורה', 'scroll')),
        scroll ? [hasLines && opt('שורות כמו בספר', 'lines'), opt('עזר לקטע', 'help')] : set.show === 'pointed' && [opt('ניקוד', 'nikud'), opt('טעמים', 'taamim')]),
      voicePick(s)),
    scroller, el('div.dock', { id: 'dock' })));
  if (text.classList.contains('lines')) fitLines(text);
  renderDock(); paint();
  if (V.sel != null) showWord(V.sel); else if (V.review) scroller.scrollTop = 0; else main.querySelector('.w:not(.dim)')?.scrollIntoView({ block: 'center' });
}
/** בעליה שיש בה הקלטה של המורה באתר: כמה לקרוא, ובאיזה קול. */
function voicePick(s) {
  let has = false; for (let v = s.v[0]; v <= s.v[1]; v++) has ||= !!fromTeacher(v);
  if (!has) return null;
  const part = taughtPart(s), on = set.voice !== 'site', { name } = VOICE.teacher;
  const flip = () => { if (V.rec || V.busy) return; V.listen = null; A.stopPlay(); setS({ voice: on ? 'site' : 'teacher' }); renderLearn(); };
  return el('div.voices', {}, part && V.review && el('span.seg', {}, btn(partName(part), () => setWide(false), { 'aria-pressed': String(!!V.part) }), btn('כל העליה', () => setWide(true), { 'aria-pressed': String(!V.part) })),
    btn((on ? '✓ ' : '') + `ש${name} יקרא`, flip, { 'aria-pressed': String(on) }),
    part && !(V.review && V.part) && on && el('span.muted', {}, `${name} קורא את ${partName(part)}.`));
}
const resize = d => { setS({ size: Math.max(28, Math.min(88, set.size + d)) }); renderLearn(); };

function paint() {
  const R = V.result;
  V.units.forEach(({ v, k }, i) => {
    document.querySelectorAll(`.scroller [data-u="${uid(v, k)}"], .helper [data-u="${uid(v, k)}"]`).forEach(e => {
      e.classList.toggle('good', !!R && R.marks[i] === true); e.classList.toggle('bad', !!R && R.marks[i] === false);
      e.classList.toggle('unk', !!R && R.marks[i] === null); e.classList.toggle('sus', !!R && R.marks[i] === true && R.parts[i].sus && R.parts[i].fixed == null); e.classList.toggle('sel', V.sel === i);
    });
  });
}
const wordOf = i => main.querySelector(`.scroller [data-u="${uid(V.units[i].v, V.units[i].k)}"]`);
/** גולל אל המילה אם היא לא באמצע המסך. */
function showWord(i) {
  const e = wordOf(i), s = main.querySelector('.scroller'); if (!e) return;
  const a = e.getBoundingClientRect(), b = s.getBoundingClientRect();
  if (a.top < b.top + b.height * 0.1 || a.bottom > b.bottom - b.height * 0.25) e.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function highlight(marks, off = 0) {
  let last = -1;
  return t => {
    const i = marks ? marks.findLastIndex(m => m <= t + 0.02) : -1;
    if (i === last) return; last = i;
    main.querySelectorAll('.w.now').forEach(e => e.classList.remove('now'));
    const u = i < 0 ? null : V.units[i + off]; if (u && V.review) showWord(i + off);
    if (u) main.querySelectorAll(`[data-u="${uid(u.v, u.k)}"]`).forEach(e => e.classList.add('now'));
  };
}
const clearNow = () => main.querySelectorAll('.w.now').forEach(e => e.classList.remove('now'));

function clickWord(v, k) {
  if (V.rec || V.busy) return;
  if (V.review && V.part && !inChunk(v, k)) { setWide(true); const i = V.units.findIndex(x => x.v === v && x.k === k); if (i >= 0) { V.sel = i; renderDock(); paint(); showWord(i); } return; }
  if (!inChunk(v, k)) { const st = state(); st.pos = [v, k]; st.streak = 0; saveP(); resetView(); renderLearn(); return; }
  V.sel = V.units.findIndex(x => x.v === v && x.k === k);
  if (V.sel === -1) return;
  renderDock(); paint();
}

/** השמעת העליה מהמילה from והלאה, פסוק אחרי פסוק. */
async function playFrom(from = 0) {
  if (V.rec || V.busy) return;
  if (V.listen || A.isPlaying()) { V.listen = null; A.stopPlay(); renderDock(); return; }
  const me = V, tok = me.listen = {}, { v: v0, k: k0 } = me.units[from]; let off = from;
  const part = (v, a) => teacherChunk([[v, a, D.verses[v].units.length - 1]]).catch(() => null);
  renderDock();
  let nextT = part(v0, k0);
  for (let v = v0; v <= sec().v[1]; v++) {
    const t = await nextT; if (me !== V || me.listen !== tok) return;
    nextT = v < sec().v[1] ? part(v + 1, 0) : null;
    if (t && !await A.play(t.pcm, t.rate, { speed: set.speed, onTime: highlight(t.marks, off) })) break;
    off += D.verses[v].units.length - (v === v0 ? k0 : 0);
  }
  if (me !== V || (me.listen !== tok && me.listen)) return;
  me.listen = null; clearNow(); if (!me.rec) renderDock();
}
async function playTeacher(only) {
  if (V.rec || V.busy) return;
  if (V.review && only == null) return playFrom();
  if (A.isPlaying()) { V.listen = null; A.stopPlay(); return; }
  if (V.review) { const me = V, { v, k } = V.units[only], t = await teacherChunk([[v, k, k]]); if (t && me === V && !V.rec) { await A.play(t.pcm, t.rate, { speed: set.speed }); if (me === V && !V.rec) renderDock(); } return; }
  const me = V, t = await teacherChunk(V.chunk);
  if (!t || me !== V) return;
  const [s, e] = only == null ? [0, t.dur] : [t.marks[only], t.marks[only + 1]];
  const hl = highlight(t.marks);
  const p = A.play(t.pcm.subarray(s * t.rate | 0, e * t.rate | 0), t.rate, { speed: set.speed, onTime: x => hl(x + s) });
  renderDock(); const full = await p; clearNow(); if (full && only == null) me.heard = true;
  if (me !== V || V.rec) return;
  renderDock();
  if (full && set.auto && only == null) toggleRecord();
}
async function playStudent(only) {
  if (V.rec || V.busy || !V.student) return;
  if (A.isPlaying()) { A.stopPlay(); return; }
  const me = V, { pcm, rate, dur } = V.student, w = only == null ? null : V.result?.mel?.[only];
  if (only != null && w?.t0 == null) return;
  const [s, e] = w ? [Math.max(0, w.t0 - 0.05), Math.min(dur, w.t1 + 0.05)] : [0, dur];
  const p = A.play(pcm.subarray(s * rate | 0, e * rate | 0), rate, {});
  renderDock(); await p; if (me === V && !V.rec) renderDock();
}

async function welcome() {
  if (set.seen && (set.asr !== null || set.told)) return;
  const r =   await ask(set.seen ? 'צריך להוריד את הבודק' : 'ברוכים הבאים', [
    el('ol.steps', {}, el('li', {}, 'בוחרים עליה. אפשר קודם לשמוע אותה.'), el('li', {}, 'לוחצים "לקרוא", קוראים את כל העליה ברצף, ולוחצים "סיימתי".'), el('li', {}, 'רואים איפה היו טעויות, ושומעים איך צריך.')),
    set.asr === null && el('p.need', {}, el('b', {}, `כדי לבדוק את הקריאה צריך להוריד קובץ אחד, ${SIZE}. `), `זה קורה פעם אחת במכשיר הזה${KIND === 'full' ? ', ועדיף ברשת Wi-Fi' : ''}. ` + 'בינתיים אפשר להקשיב. הקול של הקורא נשאר במכשיר ולא נשלח לאף אחד.'),
  ].filter(Boolean), set.asr === null ? [['להוריד ולהתחיל', 'local', 'main big'], ['אחר כך', false, 'big']] : [['מתחילים', true, 'main big']]);
  setS({ seen: true, told: true });
  if (r === 'local') { setAsr('local'); if (V?.review) renderDock(); }
}

async function asrConsent() {
  if (set.asr !== null) return;
  const r = await ask('להוריד את הבודק?', [
    `כדי שהאתר יבדוק את המילים צריך להוריד קובץ, ${SIZE}. ` + 'זה קורה פעם אחת, ובינתיים אפשר ללמוד.',
    'הקול נשאר במחשב הזה ולא נשלח לאף אחד.',
    'בלי ההורדה האתר יבדוק רק את המנגינה. אפשר לשנות אחר כך במסך "למורה ולהורים".',
  ], [['להוריד', 'local', 'main big'], ['לא, רק מנגינה', false, 'big']]);
  if (r !== null) setAsr(r);
}

// ---------- המודל המקומי ----------
const MODEL = (KIND === 'fast' ? ['../model-fast/'] : ['../model/', '../model-fast/']).map(d => new URL(d, import.meta.url).href);
let ML = { state: 'off', p: 0 }; // off | down | load | ready | err
const mlShow = () => { const e = $('#ml'); e.replaceChildren(...mlText()); e.hidden = !e.childNodes.length; };
function mlText() {
  if (set.asr !== 'local') return [];
  if (ML.state === 'down') return [el('span', {}, `מוריד את הבדיקה המלאה: ${Math.floor(ML.p * 100)}%. אפשר ללמוד בינתיים.`), el('progress', { max: 1, value: ML.p })];
  if (ML.state === 'reload') return [el('span', {}, 'הבדיקה המלאה ירדה, ותופעל כשתעברו לקטע הבא.'), btn('להפעיל עכשיו', () => ML.go())];
  if (ML.state === 'load') return [el('span', {}, 'מפעיל את הבודק. בטלפון זה יכול לקחת חצי דקה…')];
  if (ML.state === 'work') return [el('span', {}, `מנתח את הקלטות המורה: ${ML.i} מתוך ${ML.n}. אפשר ללמוד בינתיים.`)];
  if (ML.state === 'err') return [el('span', {}, 'הבדיקה המלאה לא פועלת: ' + ML.e + '.'), btn('לנסות שוב', startModel)];
  return [];
}
const mlSet = o => { const s = ML.state; Object.assign(ML, o); mlShow(); if (s !== ML.state && V?.review && !V.rec && !V.busy) renderDock(); };
function setAsr(v) { setS({ asr: v }); if (v === 'local') startModel(); else mlShow(); }
async function startModel() {
  if (['down', 'reload', 'load', 'ready', 'work'].includes(ML.state)) return;
  try {
    if (!globalThis.caches) throw new Error('הדפדפן לא מאפשר שמירה. צריך לפתוח את האתר בכתובת שמתחילה ב-https');
    mlSet({ state: 'down', p: 0 });
    if (!await M.isStored(MODEL)) { navigator.storage?.persist?.(); await M.download(MODEL, p => { if (Math.floor(p * 100) !== Math.floor(ML.p * 100)) mlSet({ p }); }); }
    // כדי לחשב בכמה ליבות צריך טעינה אחת מחדש של הדף
    if (!crossOriginIsolated && navigator.serviceWorker && !sessionStorage.getItem('kriah:iso')) {
      await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; sessionStorage.setItem('kriah:iso', '1');
      const idle = () => !V?.rec && !V?.busy && !V?.listen && !V?.result && !TT?.rec && !TT?.busy && !TT?.marking && !A.isPlaying() && !$('#dlg').open;
      let go = false; ML.go = () => { go = true; };
      if (!idle()) mlSet({ state: 'reload' });
      while (!idle() && !go) await new Promise(r => setTimeout(r, 300));
      location.reload(); return;
    }
    mlSet({ state: 'load' }); localStorage.setItem('kriah:loading', '1');
    ML.info = await loadModel(); mlSet({ state: 'ready' }); localStorage.removeItem('kriah:loading');
    if (location.hash === '#settings') renderSettings();
    describeRecs();
  } catch (e) { localStorage.removeItem('kriah:loading'); mlSet({ state: 'err', e: e.name === 'QuotaExceededError' ? 'אין מספיק מקום פנוי בדפדפן' : e.message === 'Failed to fetch' ? 'ההורדה נקטעה' : e.message }); }
}
const mlReady = () => set.asr === 'local' && ['ready', 'work'].includes(ML.state);
/** הקלטות מורה שנעשו או יובאו בלי המודל: משלימים להן גבולות מילים ותיאור, אחת אחת ברקע. */
let describing = false;
async function describeRecs() {
  if (describing || !mlReady()) return; describing = true;
  const need = v => { const r = recs.get(v.ref); return r && !okDesc(r) && r.nodesc !== 2; }, todo = () => D.verses.findIndex(need);
  try {
    let i = 0; const n = D.verses.filter(need).length;
    for (let v; mlReady() && (v = todo()) >= 0;) {
      while (V?.rec || V?.busy || TT?.rec || TT?.busy) await new Promise(r => setTimeout(r, 500));
      mlSet({ state: 'work', i: ++i, n });
      await describeOne(v);
    }
  } finally { describing = false; if (ML.state === 'work') mlSet({ state: 'ready' }); }
}
async function describeOne(v) {
  const vs = D.verses[v], r = recs.get(vs.ref); let o = null;
  try { const { low } = await A.decode(r.blob); o = await analyze({ type: 'teacher', pcm: low, units: vs.units, marks: r.manual ? r.marks : null, haf: kindOf(v) === 'haftara' }); } catch { /* נשאר הניחוש */ }
  if (recs.get(vs.ref) !== r) return; // הוקלט מחדש בינתיים
  const nr = o ? { ...r, marks: o.marks, desc: o.desc, dk: KIND } : { ...r, desc: null, nodesc: 2 };
  recs.set(vs.ref, nr); await S.putRec(nr);
}
async function toggleRecord() {
  if (V.busy) return;
  if (V.rec) return V.review ? finishReview() : finishRecord();
  if (V.review) return startReview();
  if (V.result) retry();
  A.stopPlay();
  const me = V;
  me.busy = true;
  try {
    await asrConsent();
    const live = mlReady(), m = await A.record(meter, live ? tap() : null);
    if (me !== V) { m.stop(); return; }
    V.rec = { m, live, asr: set.asr === 'web' ? SP.listen(m.track) : null };
    V.msg = null; V.sel = null;
  } catch (e) { me.msg = { err: e.message }; }
  me.busy = false; renderDock(); paint();
}
const meter = p => { const b = $('#meter'); if (b) b.style.width = Math.min(100, p * 130) + '%'; };
/** שולח את הקול לבדיקה תוך כדי הקריאה. */
const tap = () => { LIVE.fed = LIVE.done = 0; let on = false; return (pcm, rate) => { if (!on) { on = true; worker.postMessage({ type: 'begin', rate }); } LIVE.fed += pcm.length / rate; worker.postMessage({ type: 'feed', pcm }, [pcm.buffer]); }; };
/** אם המחשב היה עמוס וחלק מהקול לא הגיע לבדיקה, בודקים מההקלטה עצמה. */
const lost = ({ took, tapped }) => Math.abs(took - tapped) > 0.5 + took * 0.01;
// ---------- המתנה לבדיקה ----------
const nw = n => (n === 1 ? 'מילה אחת' : n + ' מילים');
const LONG = 10; // שניות. כשצפויה המתנה ארוכה יותר מופיע משחק קטן
const span = s => (s < 50 ? `כ-${Math.max(5, Math.ceil(s / 10) * 10)} שניות` : s < 90 ? 'כדקה' : s < 150 ? 'כשתי דקות' : `כ-${Math.round(s / 60)} דקות`);
const playGame = () => game(D.verses.flatMap(v => v.units));
/** כמו analyze, אבל אפשר לבטל מיד, גם כשהבודק באמצע חישוב. */
const analyzeFor = (me, m) => Promise.race([analyze(m), new Promise((_, no) => { me.quit = no; if (me.stop) no(new Error('בוטל')); })]);
/** מתחיל מרגע "סיימתי". ההערכה מחושבת כאן ולא אצל הבודק, כי הוא עסוק ולא יכול לענות. */
function startWait(me) {
  me.p = 0; me.wait = null; me.left = ''; const t0 = Date.now(), words = me.units.length;
  let done = LIVE.done, at = t0;
  const tick = setInterval(() => {
    if (!me.busy) return clearInterval(tick);
    const t = Date.now(), all = LIVE.fed || 1, sp = LIVE.speed || ML.info?.speed || 1; if (LIVE.done !== done) { done = LIVE.done; at = t; }
    // בתוך מנה הבודק לא מדווח, אז מתקדמים לפי המהירות שנמדדה, עד מנה אחת קדימה
    const real = Math.min(all, done + Math.min(26, (t - at) / 1000 / sp)), rest = (all - real) * sp * 1.1 + 1 + words * 0.012, el = (t - t0) / 1000;
    me.p = Math.max(me.p, Math.min(0.97, el / (el + rest))); me.left = real < all ? `עוד ${span(rest)}` : 'עוד רגע';
    if (me !== V) return;
    if (!me.wait && !me.stop && rest > LONG) { me.wait = playGame(); renderDock(); }
    const e = $('#rvp'), l = $('#left'); if (e) e.value = me.p; if (l && l.textContent !== me.left) l.textContent = me.left;
  }, 200);
}
const cancelWait = me => { me.stop = true; me.quit?.(new Error('בוטל')); worker.postMessage({ type: 'drop' }); };
const waiting = text => [el('div.row', {}, el('p.msg', {}, text), V.p != null && el('progress', { id: 'rvp', max: 1, value: V.p }), V.p != null && el('span.muted', { id: 'left' }, V.left), V.wait && btn('לבטל', () => { V.wait = null; cancelWait(V); }, { cls: 'quiet' })), V.wait].filter(Boolean);
let lock = null; // שהמסך לא יכבה באמצע עליה
async function startReview() {
  if (V.result) return retry();
  if (!mlReady()) return;
  V.listen = null; A.stopPlay(); clearNow();
  const me = V; me.busy = true;
  try {
    const m = await A.record(meter, tap());
    if (me !== V) { m.stop(); return; }
    (async () => { for (const [v] of me.chunk) { if (!me.rec && !me.busy) return; await prepare(v).catch(() => {}); } })();
    me.rec = { m, at: Date.now() }; me.msg = null; me.sel = null; me.student = null;
    navigator.wakeLock?.request('screen').then(l => { if (me.rec || me.busy) lock = l; else l.release(); }, () => {});
    me.rec.tick = setInterval(() => { const c = $('#clock'); if (c) c.textContent = clock((Date.now() - me.rec.at) / 1000); }, 500);
  } catch (e) { me.msg = { err: e.message }; }
  me.busy = false; if (me === V) { renderDock(); paint(); if (me.rec) main.querySelector('.scroller').scrollTop = 0; }
}
const clock = s => `${s / 60 | 0}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const unlock = () => { lock?.release(); lock = null; };
function dropRec(me) { clearInterval(me.rec?.tick); document.body.classList.remove('reading'); }
/** מוסר לבודק את הקלטת המורה לפסוק, פעם אחת, כדי שינתח אותה כבר בזמן הקריאה. */
async function prepare(v) {
  const src = voiceFor([[v]]), t = src && await teacher(v, src).catch(() => null); if (!t) return null;
  const key = `${src} ${D.verses[v].ref} ${t.at ?? ''}`; if (!prepped.has(key)) { prepped.add(key); await analyze({ type: 'prep', key, low: t.low }); }
  return { key, marks: t.marks, desc: t.desc };
}
/** מה שנלמד על הניגון של הקורא מהקריאה הרצופה האחרונה, ומשמש גם בלימוד קטע קטע. */
const NIGUN = 'kriah:nigun', nigun = () => { try { return JSON.parse(localStorage.getItem(NIGUN)) || undefined; } catch { return undefined; } };
const learnFrom = (me, r) => analyze({ type: 'learn', words: r.words.map((w, i) => ({ z: w.ok ? w.z : null, ti: w.ti, haf: kindOf(me.units[i].v) === 'haftara' })) }).then(v => localStorage.setItem(NIGUN, JSON.stringify(v))).catch(() => {});
async function finishReview() {
  const me = V, { m } = me.rec; dropRec(me); me.rec = null; me.busy = true; me.stop = false; startWait(me); renderDock();
  try {
    const o = await m.stop(), verses = [], skip = [];
    for (const [v] of me.chunk) {
      const src = voiceFor([[v]]), vs = D.verses[v];
      verses.push({ units: vs.units, haf: kindOf(v) === 'haftara', t: await prepare(v) });
      vs.units.forEach((_, k) => skip.push(src === 'site' && !!VOICE.notes?.[vs.ref]?.skip?.includes(k)));
    }
    const x = lost(o) ? (await A.decode(o.blob)).low : null; if (x) { LIVE.fed = x.length / RATE; LIVE.done = 0; }
    const r = await analyzeFor(me, { type: 'review', verses, x, strict: set.strict, strictP: set.pron });
    me.student = { pcm: r.pcm, rate: RATE, dur: r.pcm.length / RATE };
    if (r.voiced < 0.3 && r.read < 3) me.msg = { err: 'כמעט לא נשמע קול. כדאי לבדוק שהמיקרופון הנכון נבחר במסך "למורה ולהורים", ולקרוא קרוב אליו.' };
    else if (r.read < 3) me.msg = { err: `לא זוהו כאן מילים מתוך ${sec().name}. כדאי לוודא שנבחרה העליה הנכונה.` };
    else { if (me === V) { grade(r, null, { skip }); REV.set(me.key, me); } learnFrom(me, r); }
  } catch (e) { me.msg = me.stop ? null : { err: 'הבדיקה נכשלה: ' + e.message + '. אפשר לנסות שוב.' }; }
  me.busy = false; me.wait = me.p = null; unlock();
  if (me === V) { renderDock(); paint(); refreshSide(); const b = errorsOf()[0]; if (b) showWord(b.i); }
}
async function finishRecord() {
  const me = V, { m, asr, live } = V.rec;
  V.rec = null; V.busy = true; V.stop = false; V.p = V.wait = null; if (live) startWait(me); renderDock();
  try {
    const [o, heard] = await Promise.all([m.stop(), asr?.stop()]), on = live && !lost(o);
    const st = on ? null : await A.decode(o.blob), t = await teacherChunk(me.chunk);
    if (t?.src === 'site') t.skip = me.units.map(({ v, k }) => !!VOICE.notes?.[D.verses[v].ref]?.skip?.includes(k));
    const cmp = await analyzeFor(me, { type: 'check', s: st?.low, live: on, t: t?.low, marks: t?.marks, units: me.units.map(x => x.u), desc: t?.desc, haf: kindOf(me.chunk[0][0]) === 'haftara', strict: set.strict, strictP: set.pron, useModel: mlReady(), voice: nigun() });
    me.student = st || { pcm: cmp.pcm, rate: RATE, dur: cmp.pcm.length / RATE };
    if (me !== V) return;
    if (cmp.voiced < 0.3) me.msg = { err: 'כמעט לא נשמע קול. כדאי לבדוק שהמיקרופון הנכון נבחר במסך "למורה ולהורים", ולקרוא קרוב אליו.' };
    else grade(cmp, heard, t);
  } catch (e) { me.msg = me.stop ? null : { err: 'הבדיקה נכשלה: ' + e.message + '. אפשר לנסות שוב.' }; }
  me.busy = false; me.wait = me.p = null;
  if (me === V) { renderDock(); paint(); refreshSide(); }
}

function grade(cmp, heard, t) {
  const units = V.units.map(x => x.u), local = cmp.pron;
  let web = null;
  if (!local && heard?.alts.length) {
    web = units.map(() => ({ score: 0, heard: '' }));
    for (const a of heard.alts) H.alignTranscript(units, a, set.havara).forEach((r, i) => { if (r.score > web[i].score || !web[i].heard) web[i] = r; });
  }
  const mel = cmp.words || null;
  const res = units.map((_, i) => {
    const m = mel?.[i], c = local?.[i];
    let p = c ? c.ok : web ? web[i].score >= PRON_OK : null, mm = m && !t?.skip?.[i] ? m.ok : null, why = c?.why ?? null;
    // אם המנוע לא זיהה את המילה גם אצל המורה, אי אפשר להאשים את התלמיד
    if (web && p === false && t?.asr[i] != null && t.asr[i] < PRON_OK) { p = null; why = 'teacher'; }
    let sus = p === true && !!c?.sus;
    if (web && p === false && set.pron === 'note') { p = true; sus = true; }
    if (m?.skipped) { if (p) mm = null; else { p = false; why = 'skipped'; } }
    return { p, m: mm, why, sus };
  });
  V.result = {
    parts: res, pron: local || web, local: !!local, deaf: cmp.deaf, mel: mel?.some(m => m.ok !== null || m.t0 !== null) ? mel : null, line: cmp.line,
    marks: res.map(r => (r.p === false || r.m === false ? false : r.p || r.m ? true : null)),
    tm: t?.marks, asrError: heard?.error, asrEmpty: !!heard && !heard.alts.length,
  };
  V.before = structuredClone({ st: state(), words: P.words }); V.stage = chunkStage();
  apply();
}
function apply() {
  Object.assign(state(), structuredClone(V.before.st)); P.words = structuredClone(V.before.words);
  const st = state();
  // הקטע המוצג הוא הקובע, גם אם אורך הקטע השתנה בניסיון הקודם
  V.outcome = V.review ? L.applyReview(D.verses, sec(), st, P.words, V.result.marks) : L.applyAttempt(D.verses, sec(), st, P.words, V.result.marks);
  if (V.outcome.pct !== null) st.at = Date.now();
  saveP();
}
function fixMark(i, ok) { V.result.marks[i] = ok; V.result.parts[i].fixed = ok; apply(); renderDock(); paint(); refreshSide(); }
function markAll(ok) { V.result.marks = V.result.marks.map(() => ok); apply(); renderDock(); paint(); refreshSide(); }
function refreshSide() { main.querySelector('.side')?.replaceWith(sidebar(goSection)); }

/** אותו קטע שוב (גם אם הרמה כבר עלתה), או לפי ההמלצה. */
function retry() {
  if (V.review) { REV.delete(V.key); resetView(); renderLearn(); return; }
  const st = state(), { chunk, level } = V, o = V.outcome;
  // כשהמערכת קיצרה את הקטע, "שוב" פירושו הקטע הקצר
  if (o?.move !== 'down') { st.pos = [chunk[0][0], chunk[0][1]]; st.level = level; saveP(); }
  resetView(); renderLearn();
}
function next() { resetView(); renderLearn(); }
function step(d) {
  const st = state(), cs = L.chunks(D.verses, sec().v, V.level), i = Math.max(0, Math.min(cs.length - 1, V.index + d));
  st.level = V.level; st.pos = [cs[i][0][0], cs[i][0][1]]; saveP(); resetView(); renderLearn();
}
function weakest() {
  const st = state(), cs = L.chunks(D.verses, sec().v, V.level);
  const score = c => { const us = L.unitsOf(D.verses, c); return us.reduce((s, { v, k }) => s + (P.words[D.verses[v].ref]?.[k] || 0), 0) / us.length; };
  const w = cs.map(score), i = w.indexOf(Math.min(...w));
  st.level = V.level; st.pos = [cs[i][0][0], cs[i][0][1]]; saveP(); resetView(); renderLearn();
}
function changeLevel(d) {
  const st = state();
  st.pos = [V.chunk[0][0], V.chunk[0][1]]; st.level = Math.max(0, Math.min(L.LEVELS.length - 1, V.level + d)); st.streak = 0; saveP(); resetView(); renderLearn();
}

// ---------- חזרה ברצף ----------
/** המקומות לתיקון לפי הסדר. דילוג על כמה מילים רצופות הוא מקום אחד. */
function errorsOf() {
  const R = V.result, out = []; if (!R) return out;
  for (let i = 0; i < R.marks.length; i++) {
    if (R.marks[i] !== false) continue;
    let j = i; while (R.parts[i].why === 'skipped' && R.parts[j + 1]?.why === 'skipped' && R.marks[j + 1] === false) j++;
    out.push({ i, j, v: V.units[i].v }); i = j;
  }
  return out;
}
function pickWord(i) { V.sel = i; renderDock(); paint(); showWord(i); playTeacher(i); }
function nextError() { const E = errorsOf(); if (E.length) pickWord((E.find(e => V.sel == null || e.i > V.sel) || E[0]).i); }
function practice(v) { const st = state(); st.pos = [v, 0]; saveP(); setMode('chunk', false); }
function reviewView(R) {
  const E = errorsOf(), ok = R.marks.filter(x => x === true).length, n = ok + R.marks.filter(x => x === false).length, out = [];
  if (!n) return [el('p.msg', {}, 'הקריאה הוקלטה, אבל לא היה אפשר לבדוק אותה. כדאי לקרוא קרוב למיקרופון ובמקום שקט.')];
  const count = (why, f = () => true) => R.parts.filter((p, i) => p.fixed == null && f(p, i) && (why ? p.why === why : p.sus)).length, unread = count('unread'), sus = count(null, (p, i) => R.marks[i] === true), unk = R.marks.filter((m, i) => m === null && R.parts[i].why !== 'unread').length;
  const head = E.length ? (E.length === 1 ? 'מקום אחד לתיקון.' : `${E.length} מקומות לתיקון.`) : 'לא נמצאו טעויות.';
  out.push(el('p.msg', {}, el('b', {}, head + ' '), `${ok} מתוך ${n} מילים נכונות.`));
  if (V.sel != null) { const v = V.units[V.sel].v, d = detail(V.sel, !!voiceFor([[v]])); if (R.marks[V.sel] === false) d.append(btn('לתרגל את הפסוק', () => practice(v), { cls: 'small' })); out.push(d); }
  const notes = [unread && `${nw(unread)} בהתחלה או בסוף לא נקראו, ולכן לא נבדקו.`, sus && `${nw(sus)} בקו כתום: אולי כדאי לשים לב להגייה. זה לא נחשב טעות.`, unk && `${nw(unk)} באפור לא נשמעו ברור.`].filter(Boolean);
  if (notes.length) out.push(el('p.muted', {}, notes.join(' ')));
  if (E.length) {
    const by = new Map(); for (const e of E) by.set(e.v, [...(by.get(e.v) || []), e]);
    out.push(el('div.errs' + (V.sel != null ? '.open' : ''), { role: 'list', 'aria-label': 'מקומות לתיקון' }, [...by].map(([v, es]) => el('div.row', { role: 'listitem' }, el('span.vn2', {}, D.verses[v].he.split(', ')[1]),
      es.map(({ i, j }) => btn(j > i ? `דילוג: ${V.units[i].u.p} … ${V.units[j].u.p}` : V.units[i].u.p, () => pickWord(i), { cls: 'fixw', 'aria-pressed': String(V.sel === i) })), btn('לתרגל את הפסוק', () => practice(v), { cls: 'quiet' })))));
  }
  say(head);
  return out;
}
/** כמה שניות צפוי לחכות אחרי קריאת כל הקטע, לפי אורך ההקלטה שלו ומהירות המכשיר. */
const slow = () => { const len = V.chunk.reduce((s, [v]) => s + (VOICE?.verses[D.verses[v].ref]?.marks.at(-1) || 0), 0); return len * ((LIVE.speed || ML.info?.speed || 0) * 1.17 - 1); };
function renderReview(dock) {
  const R = V.result, idle = !V.rec && !V.busy, playing = !!V.listen || A.isPlaying(), hasT = V.chunk.some(([v]) => voiceFor([[v]])), ready = mlReady(), s = sec(), whole = V.part ? partName(V.part) : s.kind === 'haftara' ? 'כל ההפטרה' : s.id === 'M' ? 'כל המפטיר' : 'כל העליה', kids = [], E = R ? errorsOf() : [];
  document.body.classList.toggle('reading', !!V.rec);
  const sel = V.sel != null && idle && !R;
  if (V.busy) kids.push(...waiting(V.p != null ? 'רגע, בודק את כל הקריאה…' : 'רגע…'));
  else if (V.rec) kids.push(el('div.row', {}, el('p.msg', {}, `קוראים את ${whole} ברצף. אם טועים, ממשיכים. בסיום לוחצים "סיימתי".`), el('span.meter', {}, el('i', { id: 'meter' })), el('span.clock', { id: 'clock' }, clock((Date.now() - V.rec.at) / 1000))));
  else if (V.msg?.err) kids.push(el('p.msg.err', { role: 'alert' }, V.msg.err));
  else if (R) kids.push(...reviewView(R));
  else if (set.asr !== 'local') kids.push(el('p.msg', {}, `כדי לבדוק קריאה ברצף צריך להוריד את הבודק, ${SIZE}, ` + 'פעם אחת. בלי זה אפשר להקשיב, או ללמוד קטע קטע.'));
  else if (ML.state === 'err') kids.push(el('p.msg', {}, 'הבודק לא פועל במכשיר הזה כרגע. אפשר להקשיב, או ללמוד קטע קטע עם בדיקת מנגינה.'));
  else if (!ready) kids.push(el('p.msg', {}, playing ? 'מקשיבים ועוקבים אחרי המילים.' : 'הבודק עוד לא מוכן, ההתקדמות מופיעה למעלה. בינתיים אפשר להקשיב, או לשחק.'), !playing && (V.game || btn('לשחק בינתיים', () => { V.game = playGame(); renderDock(); }, { cls: 'big' })));
  else kids.push(el('p.msg', {}, playing ? 'מקשיבים ועוקבים אחרי המילים.' : `קוראים את ${whole} ברצף, ובסוף רואים איפה היו טעויות.`), slow() > 30 && el('p.muted', {}, `המכשיר הזה איטי בבדיקה: אחרי הקריאה תהיה המתנה של ${span(slow())}. ב"קטע קטע" ההמתנה קצרה יותר.`));
  if (sel) kids.push(detail(V.sel, !!voiceFor([[V.units[V.sel].v]])));
  if (V.sel != null && idle) { const v = V.units[V.sel].v, n = voiceFor([[v]]) === 'site' && VOICE.notes?.[D.verses[v].ref]; if (n) kids.push(el('p.muted', {}, n.text)); }

  const now = V.rec || V.busy ? 'rec' : R ? (E.length ? 'next' : 'on') : set.asr !== 'local' ? 'get' : ready ? 'read' : 'listen', cls = (k, c = '') => (now === k ? 'main big' : 'big') + c;
  const listen = idle && hasT && btn(playing ? 'עצור' : V.sel != null ? 'לשמוע מכאן' : `לשמוע את ${whole}`, () => playFrom(playing || V.sel == null ? 0 : V.sel), { cls: cls('listen'), key: R ? null : 'Enter' });
  const at = D.sections.indexOf(s), nx = D.sections[at + 1];
  kids.push(el('div.row.acts', {},
    V.rec ? btn('סיימתי', toggleRecord, { cls: 'main big rec on', key: 'רווח' }) : V.busy ? null
      : R ? [E.length ? btn(V.sel == null ? 'לטעות הראשונה' : 'לטעות הבאה', nextError, { cls: cls('next'), key: 'Enter' }) : V.part ? btn('לכל העליה', () => setWide(true), { cls: cls('on') }) : nx && btn('ל' + nx.name, () => goSection(nx.id), { cls: cls('on') }), btn('לקרוא שוב', retry, { cls: 'big' })]
      : set.asr !== 'local' ? btn('להוריד את הבודק', () => { setAsr('local'); renderDock(); }, { cls: cls('get') })
      : btn('לקרוא', toggleRecord, { cls: cls('read', ' rec'), key: 'רווח', disabled: !ready }),
    listen, idle && V.student && !playing && btn('לשמוע אותי', () => playStudent(), { cls: 'big' }), el('span.sp'),
    idle && el('label', {}, el('span.sr', {}, 'מהירות ההשמעה'), el('select', { onchange: e => setS({ speed: +e.target.value }) }, SPEEDS.map(([v, l]) => el('option', { value: String(v), selected: set.speed === v }, l))))));
  dock.replaceChildren(...kids.filter(Boolean)); dock.parentElement.classList.toggle('has-result', !!R || !!V.rec);
}
const SPEEDS = [[0.7, 'השמעה איטית מאוד'], [0.85, 'השמעה איטית'], [1, 'השמעה רגילה']];

function renderDock() {
  const dock = $('#dock'); if (!dock) return;
  if (V.review) return renderReview(dock);
  const src = voiceFor(V.chunk), hasT = !!src, R = V.result, playing = A.isPlaying(), kids = [];
  if ((set.show === 'scroll' && set.help) || (set.show !== 'pointed' && helpHeld)) kids.push(el('div.helper', {}, V.units.flatMap(({ u, v, k }) => [el('span.w', { 'data-u': uid(v, k) }, u.p + (u.paseq ? ' ׀' : '')), ' '])));

  if (V.busy) kids.push(...waiting('רגע, בודק…'));
  else if (V.rec) kids.push(el('div.row', {}, el('p.msg', {}, 'עכשיו קוראים. בסיום לוחצים שוב.'), el('span.meter', {}, el('i', { id: 'meter' }))));
  else if (V.msg?.err) kids.push(el('p.msg.err', { role: 'alert' }, V.msg.err));
  else if (R) kids.push(...resultView(R));
  else if (!hasT) kids.push(el('p', {}, 'לקטע הזה עוד אין הקלטה של המורה, ולכן אי אפשר לשמוע אותו או לבדוק מנגינה. ', el('a', { href: '#teacher' }, 'להקלטה או לייבוא קובץ')));
  if (V.sel != null && !V.rec && !V.busy) kids.push(detail(V.sel, hasT));
  if (src === 'site' && !V.rec && !V.busy) for (const [v] of V.chunk) { const n = VOICE.notes?.[D.verses[v].ref]; if (n) kids.push(el('p.muted', {}, n.text)); }

  const o = V.outcome, onward = R && (o?.next || o?.move === 'down'), idle = !V.rec && !V.busy;
  // תמיד כפתור ראשי אחד: מה שצריך לעשות עכשיו
  const now = V.rec ? 'rec' : onward ? 'next' : R || V.heard || !hasT ? 'read' : 'listen';
  const cls = (k, c = '') => (now === k ? 'main big' : 'big') + c;
  if (idle && !R && !V.msg?.err && hasT) kids.unshift(el('p.msg', {}, playing ? 'מקשיבים ועוקבים אחרי המילים.' : V.heard ? 'עכשיו קוראים את הקטע בקול.' : 'קודם מקשיבים לקטע המודגש.'));
  const listen = btn(playing ? 'עצור' : R || V.heard ? 'לשמוע שוב' : 'לשמוע', () => playTeacher(), { cls: cls('listen'), key: R ? null : 'Enter', disabled: !hasT || !idle });
  const read = btn(V.rec ? 'סיימתי' : R ? 'לקרוא שוב' : 'לקרוא', toggleRecord, { cls: cls(V.rec ? 'rec' : 'read', ' rec' + (V.rec ? ' on' : '')), key: 'רווח', disabled: V.busy });
  kids.push(el('div.row.acts', {},
    onward && btn(o.next ? 'לקטע הבא' : 'לקטע קצר יותר', next, { cls: cls('next'), key: 'Enter' }),
    now === 'read' ? [read, listen] : V.rec ? read : [listen, read],
    V.student && idle && btn('לשמוע אותי', () => playStudent(), { cls: 'big' }),
    R && !onward && btn('להמשיך הלאה', () => step(1), { cls: 'big', key: 'Enter' }),
    el('span.sp'),
    idle && btn('עוד אפשרויות', () => { more.dock = !more.dock; renderDock(); }, { cls: 'quiet', 'aria-expanded': String(more.dock) })));
  if (idle && more.dock) kids.push(el('div.row.more', {},
    btn('הקטע הקודם', () => step(-1), { disabled: V.index === 0 }), btn('הקטע הבא', () => step(1), { disabled: V.index >= V.count - 1 }),
    btn('לקטע החלש ביותר', weakest),
    btn('קטעים קצרים יותר', () => changeLevel(-1), { disabled: V.level === 0 }),
    btn('קטעים ארוכים יותר', () => changeLevel(1), { disabled: V.level === L.LEVELS.length - 1 }),
    el('label', {}, el('span.sr', {}, 'מהירות ההשמעה'), el('select', { onchange: e => setS({ speed: +e.target.value }) }, SPEEDS.map(([v, l]) => el('option', { value: String(v), selected: set.speed === v }, l)))),
    R?.line && btn('קו המנגינה', () => { V.showLine = !V.showLine; renderDock(); }, { 'aria-pressed': String(!!V.showLine) }),
    el('span.muted', {}, `קטע ${V.index + 1} מתוך ${V.count} · אורך: ${L.LEVELS[V.level].name}`),
    set.show === 'auto' && chunkStage() > 0 && btn('להציץ בניקוד ובטעמים', () => { helpHeld = !helpHeld; renderDock(); paint(); }, { 'aria-pressed': String(helpHeld) })));
  dock.replaceChildren(...kids.filter(Boolean)); dock.parentElement.classList.toggle('has-result', !!R);
}
function resultView(R) {
  const n = R.marks.length, ok = R.marks.filter(x => x === true).length, bad = R.marks.filter(x => x === false).length, unk = n - ok - bad, o = V.outcome, out = [];
  if (ok + bad === 0) {
    out.push(el('p.msg', {}, 'הקריאה הוקלטה, אבל לא היה אפשר לבדוק אותה. ', reason(R)),
      el('div.row', {}, el('span', {}, 'אפשר להקשיב ולהחליט לבד:'), btn('נקרא נכון', () => markAll(true)), btn('עוד לא', () => markAll(false))));
    return out;
  }
  const move = o.pct === null ? 'פחות מחצי מהמילים נבדקו, ולכן ההתקדמות לא השתנתה.' : o.move === 'up' ? 'הקטעים מתארכים.' : o.move === 'down' ? 'נתרגל קטע קצר יותר, מהמקום שבו היה קשה.' : o.next ? 'אפשר להמשיך.' : 'כדאי לשמוע שוב את המורה ולקרוא עוד פעם.';
  out.push(el('div.row', {}, el('p.msg', {}, el('b', {}, `${ok} מתוך ${ok + bad} מילים נכונות. `), move)));
  const sus = R.parts.filter((p, i) => p.sus && p.fixed == null && R.marks[i] === true).length;
  const now = chunkStage(), aid = set.show !== 'auto' || now === V.stage ? null : now < V.stage ? (now ? 'הניקוד יחזור לקטע הזה' : 'הניקוד והטעמים יחזרו לקטע הזה') + ' עד שיהיה מוכר שוב.' : now === 2 ? 'הקטע כבר מוכר, ומעכשיו הוא יופיע כמו בספר תורה.' : 'הקטע כבר מוכר, ומעכשיו הוא יופיע בלי טעמים.';
  const notes = [aid, sus && 'בקו כתום: אולי כדאי לשים לב להגייה. זה לא נחשב טעות.', unk && `${nw(unk)} באפור לא נבדקו.`, (R.asrEmpty || R.asrError || !R.pron || !R.mel) && reason(R)].filter(Boolean);
  if (bad) out.push(el('div.row', {}, el('span', {}, 'מילים לתיקון (לחיצה משמיעה):'), R.marks.map((m, i) => m === false && btn(V.units[i].u.p, () => { V.sel = i; renderDock(); paint(); playTeacher(i); }, { cls: 'fixw' }))));
  if (notes.length) out.push(el('p.muted', {}, notes.join(' ')));
  if (V.showLine && R.line) out.push(pitchChart(R));
  say(`${ok} מתוך ${ok + bad} מילים נכונות. ${move}`);
  return out;
}
function reason(R) {
  const a = [];
  if (R.deaf) a.push('רוב המילים לא נשמעו ברור, ולכן ההגייה לא נבדקה. כדאי לקרוא קרוב למיקרופון ובמקום שקט.');
  else if (!R.pron) a.push(set.asr === 'local' ? 'הבדיקה המלאה עוד לא מוכנה, ולכן ההגייה לא נבדקה.' : !set.asr ? 'נבדקה רק המנגינה.' : !SP.supported ? 'הדפדפן הזה לא מזהה דיבור. במסך "למורה ולהורים" אפשר לעבור לבדיקה המלאה.' : R.asrError === 'network' ? 'שירות זיהוי הדיבור לא זמין כרגע, ולכן ההגייה לא נבדקה.' : R.asrError ? 'זיהוי הדיבור לא פעל, ולכן ההגייה לא נבדקה.' : 'זיהוי הדיבור לא הבין את הקריאה, ולכן ההגייה לא נבדקה.');
  if (!R.mel) a.push('אין הקלטה של המורה, ולכן המנגינה לא נבדקה.');
  return a.join(' ');
}
function detail(i, hasT) {
  const { u } = V.units[i], R = V.result, r = R?.parts[i], lines = [];
  if (r) {
    if (r.fixed != null) lines.push(r.fixed ? 'סומן ידנית כנכון.' : 'סומן ידנית כטעות.');
    else if (r.why === 'skipped') lines.push('נראה שהמילה הזאת נשמטה, או שנקראה מילה אחרת במקומה.');
    else {
      const c = R.local ? R.pron[i] : null, w = R.mel?.[i], named = w?.trope && w.trope.s < -5 && w.trope.best;
      if (r.sus) lines.push(r.m === false ? 'בהגייה, רק לתשומת לב:' : 'רק לתשומת לב, לא נחשב טעות.');
      else if (r.p === true) lines.push(c ? 'האותיות והתנועות נשמעו נכון.' : 'ההגייה זוהתה.');
      if (c && r.why === 'letter') lines.push(`אותיות: ${CONS_NAME[c.c.p]} ` + (c.c.got ? `נשמע כמו ${CONS_NAME[c.c.got]}.` : 'לא נשמעה.'));
      if (c && r.why === 'vowel') lines.push(c.v.got ? `ניקוד: נשמע ${showSyl(u, c.v.on, c.v.got)} במקום ${showSyl(u, c.v.on, c.v.p)}.` : `ניקוד: התנועה של ${showSyl(u, c.v.on, c.v.p)} לא נשמעה.`);
      if (c && r.why === 'stress') lines.push(`הטעמה: נשמע שהודגשה ההברה ${showSyl(u, c.st.gotOn, c.st.gotV)}, וצריך להדגיש את ${showSyl(u, c.st.wantOn, c.st.wantV)}.`);
      if (!c && (r.p === false || r.sus)) lines.push(R.pron[i].heard ? `הגייה: נשמע "${R.pron[i].heard}".` : 'הגייה: המילה לא זוהתה.');
      if (r.why === 'teacher') lines.push('הגייה: לא נבדקה, כי הבדיקה לא מזהה את המילה הזאת גם אצל המורה.');
      if (r.m === true) lines.push('המנגינה קרובה למורה.');
      // לא תמיד הניגון רחוק: לפעמים הוא קרוב לשל המורה אבל בצורה של טעם אחר
      if (r.m === false && w) { const far = w.err != null && w.err > 2.5; lines.push(named ? `טעם: נשמע יותר כמו ${named} מאשר ${H.trope(u).name}` + (far ? `, והמנגינה רחוקה מהמורה בכ-${w.err.toFixed(1)} חצאי טונים.` : '.') : w.err != null ? `מנגינה: רחוקה מהמורה בכ-${w.err.toFixed(1)} חצאי טונים בממוצע.` : 'מנגינה: לא נשמעת כמו הטעם הכתוב.'); }
      if (r.why === 'unread') lines.push('לכאן הקריאה לא הגיעה.');
      if (r.why === 'unheard') lines.push('הגייה: המילה לא נשמעה ברור ולא נבדקה.');
      if (r.p === null && r.m === null && !lines.length) lines.push('המילה לא נבדקה.');
    }
  }
  return el('div.detail', {}, el('span.wd', {}, u.p), el('span', {}, 'טעם: ', el('b', {}, H.trope(u).name)), u.k && el('span', {}, `כתוב "${u.k}" וקוראים כמו כאן`), lines.length ? el('span', {}, lines.join(' ')) : null,
    el('span.sp'), hasT && btn('לשמוע את המילה', () => playTeacher(i)), R?.mel?.[i]?.t0 != null && btn('המילה אצלי', () => playStudent(i)),
    R && R.marks[i] !== true && btn('נקרא נכון, לסמן בירוק', () => fixMark(i, true)), R && R.marks[i] === true && btn('לסמן כטעות', () => fixMark(i, false)));
}
/** שני קווי הגובה, מימין לשמאל כמו הטקסט. */
function pitchChart(R) {
  const NS = 'http://www.w3.org/2000/svg', sv = (t, a, ...k) => { const e = document.createElementNS(NS, t); for (const x in a) e.setAttribute(x, a[x]); e.append(...k); return e; };
  const { t, s } = R.line, n = t.length, W = Math.max(($('#dock').clientWidth || 1000) - 60, V.units.length * 62), HT = 120, x = f => W - 8 - f / n * (W - 16);
  const vals = [...t, ...s].filter(v => v !== null).sort((a, b) => a - b), lo = vals[vals.length * 0.02 | 0] - 1, hi = vals[vals.length * 0.98 | 0] + 1;
  const y = v => 6 + (HT - 12) * (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo));
  const path = a => { let d = '', pen = false; a.forEach((v, i) => { if (v === null) pen = false; else { d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; } }); return d; };
  const svg = sv('svg', { width: W, height: HT + 44, role: 'img', 'aria-label': 'קו הגובה של המורה ושל התלמיד לאורך הקטע' });
  R.tm.slice(0, -1).forEach((m, i) => {
    const a = x(m * FPS), b = x(R.tm[i + 1] * FPS);
    if (R.parts[i].m === false) svg.append(sv('rect', { x: b, y: 0, width: Math.max(0, a - b), height: HT, fill: '#c01f2e14' }));
    if (i) svg.append(sv('line', { x1: a, x2: a, y1: 0, y2: HT, stroke: '#d9dfe7' }));
    svg.append(sv('text', { x: (a + b) / 2, y: HT + 26, 'text-anchor': 'middle', 'font-size': 21, class: R.marks[i] === false ? 'bad' : '' }, V.units[i].u.p));
  });
  svg.append(sv('path', { d: path(t), fill: 'none', stroke: '#224f86', 'stroke-width': 3, 'stroke-linecap': 'round' }), sv('path', { d: path(s), fill: 'none', stroke: '#b05a00', 'stroke-width': 2.5, 'stroke-linecap': 'round' }));
  return el('div', {}, el('div.legend', {}, el('span', { style: '--c:#224f86' }, 'המורה'), el('span', { style: '--c:#b05a00' }, 'אני, מוזז לסולם של המורה')), el('div.pitch', {}, svg));
}

// ---------- הקלטות המורה ----------
let TT = null; // {v, rec, busy, msg, marking}
function goVerse(v) { A.stopPlay(); TT = { v }; renderTeacher(); }
function renderTeacher() {
  TT ||= { v: firstMissing(sec().v) ?? sec().v[0] };
  const [a, z] = sec().v, vs = D.verses[TT.v], r = recs.get(vs.ref), site = !r && VOICE?.verses[vs.ref], total = D.verses.filter(v => recs.has(v.ref)).length;
  const words = vs.units.flatMap((u, k) => [el('span.w', { 'data-u': uid(TT.v, k), onclick: () => (r || site) && !TT.rec && !TT.marking && playVerse(k) }, u.p + (u.paseq ? ' ׀' : '')), ' ']);
  const idle = !TT.rec && !TT.busy && !TT.marking;
  const input = (label, k, placeholder, list) => el('label', {}, label, el('input', { type: 'text', value: set[k], placeholder, list, oninput: e => setS({ [k]: e.target.value }) }));
  main.replaceChildren(sidebar(id => { secId = id; resetView(); TT = null; A.stopPlay(); renderTeacher(); }), el('section.page', {},
    el('h2', {}, 'הקלטות המורה'),
    el('p', {}, `קוראים כל פסוק למיקרופון, בקצב שמתאים ללימוד. הוקלטו ${total} מתוך ${D.verses.length} פסוקים.`),
    VOICE && el('p', {}, el('b', {}, 'בינתיים יש הקלטה זמנית לכל הפסוקים: '), VOICE.about, ' ', el('a', { href: 'credits.html' }, 'מקור ורישיון'), '. כל פסוק שמקליטים כאן מחליף אותה.'),
    el('div.form', {}, input('מי מקליט', 'reader', 'שם'), input('נוסח', 'nusach', 'לפי מי שמקליט', 'nus'),
      el('datalist', { id: 'nus' }, ['אשכנזי', 'אשכנזי ליטאי', 'ספרדי ירושלמי', 'מרוקאי', 'תוניסאי', 'עיראקי', 'תימני', 'פרסי', 'איטלקי'].map(x => el('option', { value: x }))),
      havaraField(),
      btn('לשמור הקלטות לקובץ', doExport, { disabled: !recs.size }), btn('לטעון הקלטות מקובץ', () => fileIn.click())),
    el('div.rec-cur', {},
      el('h3', { style: 'margin:0' }, `${sec().name} · ${vs.he}`),
      el('div.txt', {}, words),
      TT.msg && el('p.msg' + (TT.msg.err ? '.err' : ''), { role: 'status' }, TT.msg.err || TT.msg.ok),
      TT.marking && el('p.msg', {}, `לוחצים על רווח ברגע שמתחילה כל מילה. המילה הבאה: `, el('b', {}, vs.units[TT.marking.length]?.p || '')),
      el('div.row', {},
        TT.marking ? btn('ביטול', () => { TT.marking = null; A.stopPlay(); renderTeacher(); }) : [
          btn(TT.rec ? 'לעצור' : r ? 'להקליט מחדש' : 'להקליט', recordTeacher, { cls: 'big rec' + (TT.rec ? ' on' : ''), key: 'רווח', disabled: TT.busy }),
          TT.rec && el('span.meter', {}, el('i', { id: 'meter' })),
          (r || site) && idle && btn(A.isPlaying() ? 'עצור' : r ? 'לשמוע' : voiceFor([[TT.v]]) === 'teacher' ? 'לשמוע את ' + VOICE.teacher.name : 'לשמוע את ההקלטה הזמנית', () => playVerse(), { cls: 'big' }),
          r && idle && btn('לסמן מתי מתחילה כל מילה', markWords),
          r && idle && btn('למחוק', delVerse),
          idle && btn('לפסוק הבא', () => TT.v < z && goVerse(TT.v + 1), { cls: 'big' + (r ? ' main' : ''), key: 'Enter', disabled: TT.v >= z })]),
      r && idle && el('p.muted', { style: 'margin-top:10px' }, r.manual ? 'גבולות המילים סומנו ידנית.' : r.desc ? 'גבולות המילים נקבעו לפי זיהוי האותיות, ובדרך כלל הם מדויקים. אפשר לסמן ידנית אם משהו לא מתאים.' : 'גבולות המילים נקבעו בניחוש אוטומטי. אם בהשמעה ההדגשה לא זזה יחד עם הקול, כדאי לסמן אותם: הבדיקה של התלמיד נשענת עליהם.')),
    el('h3', {}, 'פסוקי ' + sec().name),
    el('div.vlist', {}, D.verses.slice(a, z + 1).map((v, i) => { const x = recs.get(v.ref); return btn(v.he, () => !TT.rec && !TT.busy && goVerse(a + i), { cls: x ? 'has' + (x.manual ? ' man' : '') : '', 'aria-current': a + i === TT.v ? 'true' : null, title: x ? (x.manual ? 'מוקלט, מילים מסומנות' : 'מוקלט') : 'עוד לא הוקלט' }); })),
    el('p.muted', {}, 'פסוק כחול כבר הוקלט. ✓ פירושו שגם המילים סומנו ידנית.')));
}
const firstMissing = ([a, z]) => { for (let v = a; v <= z; v++) if (!recs.has(D.verses[v].ref)) return v; return null; };
const havaraField = () => el('label', {}, 'הברה', el('select', { onchange: e => setS({ havara: e.target.value }) }, [['israeli', 'ישראלית'], ['ashkenazi', 'אשכנזית (ת רפה = ס)']].map(([v, l]) => el('option', { value: v, selected: set.havara === v }, l))));

async function recordTeacher() {
  if (TT.busy || TT.marking) return;
  const me = TT, vs = D.verses[me.v];
  if (!me.rec) {
    A.stopPlay(); me.busy = true;
    if (!recs.size) { navigator.storage?.persist?.(); await asrConsent(); }
    try { const m = await A.record(p => { const b = $('#meter'); if (b) b.style.width = Math.min(100, p * 130) + '%'; }); me.rec = { m, asr: set.asr === 'web' ? SP.listen(m.track) : null }; me.msg = null; }
    catch (e) { me.msg = { err: e.message }; }
    me.busy = false; if (TT === me) renderTeacher(); return;
  }
  const { m, asr } = me.rec; me.rec = null; me.busy = true; me.msg = { ok: 'שומר…' }; renderTeacher();
  try {
    const [{ blob, clipped }, heard] = await Promise.all([m.stop(), asr?.stop()]);
    const d = await A.decode(blob);
    const full = mlReady() ? await analyze({ type: 'teacher', pcm: d.low, units: vs.units, haf: kindOf(me.v) === 'haftara' }).catch(() => null) : null;
    const marks = full?.marks || await analyze({ type: 'guess', pcm: d.low, weights: vs.units.map(H.durationWeight) });
    if (!marks) throw new Error('כמעט לא נשמע קול. הפסוק לא נשמר');
    let sc = null;
    if (heard?.alts.length) { sc = vs.units.map(() => 0); for (const a of heard.alts) H.alignTranscript(vs.units, a, set.havara).forEach((r, i) => { sc[i] = Math.max(sc[i], +r.score.toFixed(2)); }); }
    const rec = { ref: vs.ref, blob, dur: d.dur, marks, manual: false, asr: sc, desc: full?.desc || null, dk: KIND, at: Date.now() };
    const odd = full?.desc.map((w, i) => (Math.min(w.c ?? 0, w.v ?? 0) < -6 ? vs.units[i].p : null)).filter(Boolean) || [];
    await S.putRec(rec); recs.set(vs.ref, rec);
    me.msg = clipped ? { err: 'נשמר, אבל הקול היה חזק מדי ונחתך. כדאי להתרחק מעט מהמיקרופון ולהקליט שוב.' } : odd.length ? { ok: `נשמר. כדאי להקשיב שוב: ${odd.join(', ')} לא זוהה היטב.` } : { ok: 'נשמר.' };
  } catch (e) { me.msg = { err: e.name === 'QuotaExceededError' ? 'אין מקום פנוי בדפדפן. ההקלטה לא נשמרה.' : e.message + '.' }; }
  me.busy = false; if (TT === me) renderTeacher();
}
async function playVerse(k) {
  if (A.isPlaying()) { A.stopPlay(); return; }
  const me = TT, t = await teacher(me.v, voiceFor([[me.v]])); if (!t) return;
  const [s, e] = k == null ? [0, t.dur] : [t.marks[k], t.marks[k + 1]];
  let last;
  const p = A.play(t.pcm.subarray(s * t.rate | 0, e * t.rate | 0), t.rate, { onTime: x => {
    const i = t.marks.findLastIndex(m => m <= x + s + 0.02); if (i === last) return; last = i;
    clearNow(); main.querySelector(`[data-u="${uid(me.v, i)}"]`)?.classList.add('now');
  } });
  if (k == null) renderTeacher(); await p; clearNow(); if (TT === me && k == null && !me.rec && !me.busy) renderTeacher();
}
async function markWords() {
  const me = TT, t = await teacher(me.v, 'own'), n = D.verses[me.v].units.length; if (!t) return;
  me.marking = []; me.msg = null; renderTeacher();
  await A.play(t.pcm, t.rate, { speed: 0.75 });
  if (TT !== me || !me.marking) return;
  const got = me.marking; me.marking = null;
  if (got.length === n) {
    const r = { ...recs.get(D.verses[me.v].ref), marks: [...got, Math.max(got.at(-1) + 0.1, t.marks.at(-1))], manual: true, desc: null, nodesc: false, at: Date.now() };
    await S.putRec(r); recs.set(r.ref, r); describeRecs(); me.msg = { ok: 'הסימון נשמר. אפשר לשמוע ולוודא שההדגשה זזה עם הקול.' };
  } else me.msg = { err: `סומנו ${got.length} מתוך ${n} מילים, ולכן נשאר הסימון הקודם. אפשר לנסות שוב.` };
  renderTeacher();
}
function tapWord() {
  const n = D.verses[TT.v].units.length, t = Math.max(0, A.playTime() - 0.1); // זמן תגובה, בהשמעה מואטת
  if (TT.marking.length < n && t > (TT.marking.at(-1) ?? -1) + 0.05) TT.marking.push(t);
  main.querySelector('.rec-cur .msg b')?.replaceChildren(D.verses[TT.v].units[TT.marking.length]?.p || 'זהו, הכול סומן');
  clearNow(); main.querySelector(`[data-u="${uid(TT.v, TT.marking.length - 1)}"]`)?.classList.add('now');
}
async function delVerse() {
  const ref = D.verses[TT.v].ref;
  if (!await ask('למחוק את ההקלטה?', `ההקלטה של פסוק ${D.verses[TT.v].he} תימחק מהמחשב הזה.`, [['למחוק', true, 'main'], ['ביטול', false]])) return;
  await S.delRec(ref); recs.delete(ref); TT.msg = null; renderTeacher();
}
async function doExport() {
  const b = await S.exportFile(D.id), a = el('a', { href: URL.createObjectURL(b), download: `הקלטות ${D.title}${set.reader ? ' - ' + set.reader.replace(/[\\/:*?"<>|]/g, '') : ''}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const fileIn = el('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
  const f = fileIn.files[0]; fileIn.value = ''; if (!f) return;
  const say2 = m => { if (location.hash === '#teacher') { TT ||= { v: sec().v[0] }; TT.msg = m; renderTeacher(); } };
  try {
    const j = await S.readImport(f), clash = j.items.filter(i => recs.has(i.ref)).length;
    // סימוני זמן שלא מתאימים לטקסט היו מפילים את הבדיקה
    const known = new Map(D.verses.map(v => [v.ref, v.units.length]));
    for (const i of j.items) { const n = known.get(i.ref); if (n && (i.marks?.length !== n + 1 || i.marks.some((x, k) => !(x >= (k ? i.marks[k - 1] : 0))))) i.marks = null; if (n && i.asr?.length !== n) i.asr = null; if (n && i.desc?.length !== n) i.desc = null; }
    let mode = 'all';
    if (clash) mode = await ask('יש כבר הקלטות לחלק מהפסוקים', `בקובץ ${j.items.length} פסוקים${j.reader ? ' של ' + j.reader : ''}. ל-${clash} מהם כבר יש הקלטה במחשב הזה.`, [['להחליף בהקלטות מהקובץ', 'all', 'main'], ['להוסיף רק מה שחסר', 'new'], ['ביטול', null]]);
    if (!mode) return;
    let n = 0;
    for (const i of j.items) if (mode === 'all' || !recs.has(i.ref)) { i.at = Date.now(); await S.putRec(i); recs.set(i.ref, i); n++; }
    if (mode === 'all') setS({ reader: j.reader, nusach: j.nusach, havara: j.havara });
    navigator.storage?.persist?.(); cache.clear();
    describeRecs();
    say2({ ok: `נטענו ${n} הקלטות${j.reader ? ' של ' + j.reader : ''}.` });
  } catch (e) { say2({ err: e.name === 'QuotaExceededError' ? 'אין מספיק מקום פנוי בדפדפן, ורק חלק מההקלטות נטענו.' : e.message }); }
} });

// ---------- התקדמות ----------
function renderProgress() {
  const open = (id, v) => { mode = 'chunk'; secId = id; if (v != null) state().pos = [v, 0]; P.last = id; saveP(); V = null; location.hash = '#learn'; };
  main.replaceChildren(el('section.page', {}, el('h2', {}, 'התקדמות'),
    el('p', { style: 'margin-bottom:16px' }, 'כל ריבוע הוא פסוק, וככל שהוא כהה יותר הוא מוכר יותר. לחיצה פותחת את הפסוק ללימוד.'),
    el('table', {}, el('thead', {}, el('tr', {}, ['', 'ידיעה', 'פסוקים', 'אורך קטע', 'תרגול אחרון'].map(h => el('th', {}, h)))),
      el('tbody', {}, D.sections.map(s => {
        const st = P.sections[s.id], m = L.sectionMastery(D.verses, s, P.words);
        return el('tr', {}, el('td', {}, el('b', {}, s.name), el('div.muted', {}, s.ref)), el('td', {}, Math.round(m * 100) + '%'),
          el('td', {}, el('div.cells', {}, D.verses.slice(s.v[0], s.v[1] + 1).map((v, i) => { const x = Math.round(L.verseMastery(v, P.words) * 100); return btn('', () => open(s.id, s.v[0] + i), { style: `--p:${x}%`, title: `${v.he}: ${x}%`, 'aria-label': `${v.he}: ${x}%` }); }))),
          el('td', {}, st?.attempts ? L.LEVELS[st.level].name : st?.reviews ? 'חזרה ברצף' : 'עוד לא התחיל'), el('td', {}, st?.at ? new Date(st.at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) : ''));
      }))),
    el('p.muted', { style: 'margin-top:14px' }, 'פסוקי המפטיר הם סוף השביעי, ולכן הם מתקדמים יחד. ההתקדמות נשמרת רק בדפדפן ובמחשב הזה.')));
}

// ---------- הגדרות ----------
async function renderSettings() {
  const pick = (k, opts) => el('span.seg', {}, opts.map(([v, l]) => btn(l, () => { setS({ [k]: v }); renderSettings(); }, { 'aria-pressed': String(set[k] === v) })));
  const mics = (await navigator.mediaDevices?.enumerateDevices().catch(() => []) || []).filter(d => d.kind === 'audioinput' && d.deviceId);
  if (location.hash !== '#settings') return;
  main.replaceChildren(el('section.page', {}, el('h2', {}, 'למורה ולהורים'),
    el('div.field', {}, el('b', {}, 'הקלטות המורה'), el('p', {}, recs.size ? `הוקלטו ${recs.size} מתוך ${D.verses.length} פסוקים.` : 'כרגע נשמעות הקלטות זמניות. כשהמורה מקליט פסוק, ההקלטה שלו מחליפה אותן.'), el('div', {}, btn('להקליט או לייבא הקלטות', () => { location.hash = '#teacher'; }, { cls: 'main' }))),
    el('div.field', {}, el('b', {}, 'הנוסח'), el('p', {}, set.reader || set.nusach ? `ההקלטות: ${[set.reader, set.nusach && 'נוסח ' + set.nusach].filter(Boolean).join(', ')}.` : 'הנוסח נקבע לפי מי שמקליט, ועוד לא נרשם.'), el('div.form', { style: 'margin:0' }, el('label', {}, 'נוסח', el('input', { type: 'text', value: set.nusach, oninput: e => setS({ nusach: e.target.value }) })), havaraField()), el('small', {}, 'הנוסח הוא רישום בלבד: המנגינה נבדקת מול ההקלטה, בכל נוסח. ההברה משפיעה על בדיקת ההגייה.')),
    el('div.field', {}, el('b', {}, 'בדיקת אותיות, ניקוד והטעמה'),
      el('div', {}, el('span.seg', {}, [['local', 'מלאה, במחשב'], SP.supported && ['web', 'זיהוי של הדפדפן'], [false, 'כבויה']].filter(Boolean).map(([v, l]) => btn(l, () => { setAsr(v); renderSettings(); }, { 'aria-pressed': String(set.asr === v) })))),
      el('small', {}, `המלאה יורדת פעם אחת (${SIZE}) ורצה` + ' כולה במחשב הזה. בזיהוי של הדפדפן נבדקות רק האותיות, והקול נשלח ליצרן הדפדפן. בדיקת המנגינה והטעמים נעשית תמיד במחשב.'),
      set.asr === 'local' && mlReady() && el('small', {}, (ML.info?.threads > 1 ? 'הבדיקה המלאה פועלת.' : 'הבדיקה המלאה פועלת, אבל בדפדפן הזה לאט. ב-Chrome או Edge מעודכנים היא מהירה יותר.') + ` בדיקה של דקת קריאה לוקחת ${span(60 * (LIVE.speed || ML.info?.speed || 1))}, ב-${ML.info?.threads > 1 ? ML.info.threads + ' ליבות' : 'ליבה אחת'}.`),
      set.asr === 'local' && el('div', {}, el('span.seg', {}, [['full', 'בודק מדויק'], ['fast', 'בודק מהיר']].map(([v, l]) => btn(l, () => { if (v !== KIND) { setS({ model: v }); location.reload(); } }, { 'aria-pressed': String(KIND === v) })))),
      set.asr === 'local' && el('small', {}, 'המהיר (20 מגה-בייט) מסיים כמעט מיד, ומתאים לטלפון. המדויק (200 מגה-בייט) איטי יותר, ותופס יותר טעויות באותיות, בניקוד ובהטעמה. את הטעמים שניהם שומעים אותו דבר.'),
      set.asr !== 'local' && el('div', {}, btn('למחוק את המודל מהמחשב', async () => { await M.remove(); ML.state = 'off'; sessionStorage.removeItem('kriah:iso'); renderSettings(); }, { cls: 'quiet' }))),
    el('div.field', {}, el('b', {}, 'כמה להקפיד על אותיות, ניקוד והטעמה'), el('div', {}, pick('pron', [['note', 'רק לציין'], ['easy', 'מקל'], ['normal', 'רגיל'], ['hard', 'מחמיר']])), el('small', {}, 'יש קולות שהבדיקה מבינה פחות טוב. אם הרבה מילים נכונות מסומנות, כדאי לעבור ל"מקל".')),
    el('div.field', {}, el('b', {}, 'כמה להקפיד על המנגינה'), el('div', {}, pick('strict', [['easy', 'מקל'], ['normal', 'רגיל'], ['hard', 'מחמיר']])), el('small', {}, 'אם מילים שנקראו טוב מסומנות באדום, כדאי לעבור ל"מקל".')),
    el('div.field', {}, el('b', {}, 'להתחיל להקליט לבד אחרי שהמורה מסיים'), el('div', {}, pick('auto', [[true, 'כן'], [false, 'לא']]))),
    el('div.field', {}, el('b', {}, 'מיקרופון'), el('select', { onchange: e => { setS({ mic: e.target.value }); A.closeMic(); } }, el('option', { value: '' }, 'ברירת המחדל של המחשב'), mics.map((d, i) => el('option', { value: d.deviceId, selected: set.mic === d.deviceId }, d.label || 'מיקרופון ' + (i + 1)))), el('small', {}, 'אוזניות עם מיקרופון משפרות את הבדיקה.')),
    el('div.field', {}, el('b', {}, 'כמה אפשר לסמוך על הבדיקה'), el('p', {}, el('a', { href: 'reliability.html' }, 'מסמך קצר על מה שהבדיקה יודעת ומה לא'))),
    el('div.field', {}, el('b', {}, 'התחלה מחדש'), el('div', {}, btn('לאפס את ההתקדמות', async () => { if (await ask('לאפס את כל ההתקדמות?', 'הציונים ואורכי הקטעים בכל העליות יימחקו. ההקלטות יישארו.', [['לאפס', true, 'main'], ['ביטול', false]])) { P = { sections: {}, words: {}, last: null }; REV.clear(); saveP(); V = null; renderSettings(); } }))),
    el('p.muted', {}, 'הטקסט: "מקרא על פי המסורה" מתוך ', el('a', { href: 'https://www.sefaria.org/Deuteronomy.11.26-16.17' }, 'ספריא'), ', ברישיון CC BY-SA. ', el('a', { href: 'credits.html' }, 'פונטים ומקורות'))));
}

// ---------- ניווט ומקלדת ----------
const VIEWS = { learn: () => { resetView(); renderLearn(); }, teacher: renderTeacher, progress: renderProgress, settings: renderSettings };
function route() {
  document.activeElement?.blur(); // כדי שמקש הרווח יפעיל הקלטה מיד אחרי מעבר בין מסכים
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'learn';
  if (V?.rec && V.review) { dropRec(V); unlock(); worker.postMessage({ type: 'drop' }); }
  if (V?.rec) { V.rec.asr?.stop(); V.rec.m.stop(); V.rec = null; V.busy = false; }
  if (TT?.rec) { TT.rec.asr?.stop(); TT.rec.m.stop(); TT = null; }
  if (TT) TT.marking = null;
  A.stopPlay();
  document.querySelectorAll('#nav a').forEach(a => (a.hash === '#' + (v === 'teacher' ? 'settings' : v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  VIEWS[v]();
}
addEventListener('hashchange', route);
addEventListener('beforeunload', e => { if (V?.rec && V.review) e.preventDefault(); });
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('#dlg').open || e.target.closest('input,select,button,a,textarea')) return;
  const h = location.hash.slice(1) || 'learn';
  if (h === 'learn') {
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) toggleRecord(); }
    else if (e.key === 'Enter' && !e.repeat && !V.rec && !V.busy) { if (V.review) V.result ? nextError() : playFrom(V.listen || V.sel == null ? 0 : V.sel); else if (!V.result) playTeacher(); else if (V.outcome?.next || V.outcome?.move === 'down') next(); else step(1); }
    else if (e.code === 'KeyG' && !helpHeld && !V.review) { helpHeld = true; renderDock(); paint(); }
  } else if (h === 'teacher') {
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) TT.marking ? tapWord() : recordTeacher(); }
    else if (e.key === 'Enter' && !e.repeat && !TT.rec && !TT.busy && !TT.marking && TT.v < sec().v[1]) goVerse(TT.v + 1);
  }
});
addEventListener('keyup', e => { if (e.code === 'KeyG' && helpHeld) { helpHeld = false; if ($('#dock')) { renderDock(); paint(); } } });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { const b = $('.stam.lines'); if (b) fitLines(b); }, 150); });

(async () => {
  try {
    const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
    const man = await get('data/index.json'), want = new URLSearchParams(location.search).get('p'), it = man.list.find(x => x.id === want) || man.list.find(x => x.id === man.default);
    D = await get(`data/${it.id}.json`);
    P = S.loadProgress(D.id);
    VOICE = await get(`data/${D.id}.voice.json`).catch(() => null); secId = D.sections.some(s => s.id === P.last) ? P.last : D.sections[0].id;
    const days = Math.round((new Date(D.date + 'T00:00') - new Date().setHours(0, 0, 0, 0)) / 864e5);
    document.title = `${D.title} · קריאה בתורה`; $('#title').textContent = D.title;
    $('#when').textContent = it.hidden ? 'פרשה לניסיון' : `בר מצווה בשבת ${D.hebrewDate}` + (days > 1 ? ` · עוד ${days} ימים` : days === 1 ? ' · מחר' : '');
    try { recs = new Map((await S.allRecs()).map(r => [r.ref, r])); } catch { await ask('ההקלטות לא זמינות', 'הדפדפן חוסם שמירה במחשב, אולי בגלל גלישה פרטית. אפשר לקרוא, אבל לא לשמור הקלטות.', [['הבנתי', true, 'main']]); }
    await document.fonts.load('40px Stam', 'א'); await document.fonts.load('40px Chumash', 'א');
    route();
    // אם הדף נסגר באמצע טעינת הבודק (קורה בטלפון עם מעט זיכרון), לא מנסים שוב לבד
    if (set.asr === 'local') { if (localStorage.getItem('kriah:loading')) { localStorage.removeItem('kriah:loading'); mlSet({ state: 'err', e: 'ייתכן שאין במכשיר מספיק זיכרון. המנגינה נבדקת כרגיל' }); } else startModel(); }
    if ((location.hash || '#learn') === '#learn') welcome();
  } catch (e) {
    main.replaceChildren(el('p.loading', {}, location.protocol === 'file:' ? 'את האתר צריך לפתוח דרך כתובת אינטרנט, ולא בלחיצה על הקובץ. ההסבר ב-README.' : 'הטעינה נכשלה. כדאי לרענן את הדף. (' + e.message + ')'));
  }
})();
