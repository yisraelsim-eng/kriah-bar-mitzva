// שמירה בדפדפן: הקלטות ב-IndexedDB, התקדמות והגדרות ב-localStorage.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('kriah', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('rec', { keyPath: 'ref' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
let dbp;
const tx = async (mode, fn) => {
  const db = await (dbp ||= open());
  return new Promise((ok, no) => {
    const t = db.transaction('rec', mode), q = fn(t.objectStore('rec'));
    t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error);
  });
};
// רשומה: {ref, blob, dur, marks:[שניות], manual, asr:[0..1]|null, desc: תיאור המילים מהמודל המקומי|null, at}
export const getRec = ref => tx('readonly', s => s.get(ref));
export const allRecs = () => tx('readonly', s => s.getAll());
export const putRec = r => tx('readwrite', s => s.put(r));
export const delRec = ref => tx('readwrite', s => s.delete(ref));

const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const DEFAULTS = { reader: '', nusach: '', havara: 'israeli', asr: null, strict: 'normal', mic: '', show: 'auto', seen: false, lines: true, help: false, nikud: true, taamim: true, size: 46, speed: 1, auto: false };
export const settings = { ...DEFAULTS, ...get('kriah:settings', {}) };
if (settings.asr === true) settings.asr = 'web'; // גרסה קודמת
// asr: null = עוד לא נבחר, 'local' = מודל במחשב, 'web' = זיהוי הדיבור של הדפדפן, false = כבוי
export const saveSettings = () => localStorage.setItem('kriah:settings', JSON.stringify(settings));
export const loadProgress = id => ({ sections: {}, words: {}, last: null, ...get('kriah:progress:' + id, {}) });
export const saveProgress = (id, p) => localStorage.setItem('kriah:progress:' + id, JSON.stringify(p));

/** כמה שניות מקול התלמיד, שעוזרות לבדיקה להתרגל אליו. נשארות במחשב. */
export function saveVoice(x) {
  const u = new Uint8Array(Int16Array.from(x, v => Math.max(-1, Math.min(1, v)) * 32767).buffer); let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  try { localStorage.setItem('kriah:voice', btoa(s)); } catch { /* אין מקום: נסתדר בלי */ }
}
export function loadVoice() {
  try { const s = atob(localStorage.getItem('kriah:voice') || ''), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.length ? Float32Array.from(new Int16Array(u.buffer), v => v / 32767) : null; } catch { return null; }
}

// ---------- קובץ הקלטות ----------
const FORMAT = 'kriah-recordings';
const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });
export async function exportFile(parsha) {
  const { reader, nusach, havara } = settings;
  const head = JSON.stringify({ format: FORMAT, version: 1, parsha, reader, nusach, havara, created: new Date().toISOString() });
  const parts = [head.slice(0, -1), ',"items":['];
  for (const [i, { blob, ...r }] of (await allRecs()).entries()) parts.push(i ? ',\n' : '\n', JSON.stringify({ ...r, mime: blob.type, data: await b64(blob) }));
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}
const okDesc = d => Array.isArray(d) && d.every(w => w && typeof w === 'object' && (w.x === null || (Array.isArray(w.x) && w.x.length === 29 && w.x.every(Number.isFinite))));
export async function readImport(file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch { throw new Error('הקובץ אינו קובץ הקלטות תקין, או שלא ירד עד הסוף.'); }
  if (j.format !== FORMAT || !Array.isArray(j.items)) throw new Error('זה לא קובץ הקלטות שיוצא מהאתר הזה.');
  const items = j.items.filter(r => typeof r.ref === 'string' && typeof r.data === 'string').map(({ data, mime, ...r }) => {
    const bin = atob(data), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return {
      ref: r.ref, blob: new Blob([u], { type: /^audio\//.test(mime) ? mime : 'audio/webm' }), dur: +r.dur || 0, at: +r.at || 0, manual: !!r.manual,
      marks: Array.isArray(r.marks) ? r.marks.map(Number) : null, asr: Array.isArray(r.asr) ? r.asr.map(Number) : null, desc: okDesc(r.desc) ? r.desc : null,
    };
  });
  return { reader: String(j.reader || ''), nusach: String(j.nusach || ''), havara: j.havara === 'ashkenazi' ? 'ashkenazi' : 'israeli', items };
}
