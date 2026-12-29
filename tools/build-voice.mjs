// בונה הקלטות ברירת מחדל לפרשה מקובצי עליות מוכנים (פרויקט PocketTorah, CC BY-SA 3.0):
// מיישר את הטקסט לקול עם המודל המקומי, חותך לפסוקים, ושומר גבולות מילים וציון לכל מילה.
//   npm run voice -- reeh /path/to/audio --prefix Reeh- [--no-audio]
// בתיקייה: Reeh-1.mp3 ... Reeh-7.mp3, Reeh-H.mp3. צריך ffmpeg. איטי: הריצה ב-Node היא בליבה אחת.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { features } from '../js/dsp.js';
import { hear, describe, pronounce, setModel, tropeNet } from '../js/check.js';
import { createModel } from '../js/model.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), [id, dir] = process.argv.slice(2);
const opt = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; };
if (!dir) { console.error('שימוש: npm run voice -- reeh /path/to/audio --prefix Reeh-'); process.exit(1); }
const J = f => JSON.parse(fs.readFileSync(path.join(ROOT, f))), prefix = opt('prefix') ?? '', D = J(`data/${id}.json`), net = tropeNet(J('data/trope-full.json')), netFast = tropeNet(J('data/trope-fast.json')), r = (x, d = 100) => Math.round(x * d) / d;
const pcm = f => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 2e9 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const ort = await import('../vendor/ort/ort.wasm.min.mjs'); ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href; ort.env.wasm.wasmBinary = fs.readFileSync(path.join(ROOT, 'vendor/ort/ort-wasm-simd-threaded.wasm'));
const load = dirs => createModel(ort, dirs.map(d => () => new Uint8Array(Buffer.concat(J(d + '/index.json').parts.map(p => fs.readFileSync(path.join(ROOT, d, p.name)))))));
const model = await load(['model', 'model-fast']), fast = await load(['model-fast']); // לכל בודק תיאור משלו של הקורא

const out = {}, dst = path.join(ROOT, `data/voice/${id}`), warn = [];
fs.mkdirSync(dst, { recursive: true });
for (const s of D.sections) {
  if (s.id === 'M') continue; // המפטיר הוא סוף השביעי
  const src = path.join(dir, `${prefix}${s.id}.mp3`), x = pcm(src), em = await model(x), ft = features(x), vs = [];
  for (let v = s.v[0]; v <= s.v[1]; v++) vs.push(v);
  const units = vs.flatMap(v => D.verses[v].units), h = hear(units, em, ft, net, s.kind === 'haftara'), { marks, words } = h, ds = describe(h); let k = 0;
  setModel('fast'); const dsf = describe(hear(units, await fast(x), ft, netFast, s.kind === 'haftara', marks)); setModel('full');
  for (const v of vs) {
    const n = D.verses[v].units.length, a = marks[k], z = marks[k + n];
    // הפסקה קצרה משני הצדדים, בלי לגלוש לפסוק השכן
    const t0 = Math.max(0, k ? words[k - 1].ph.at(-1).t1 / 50 : 0, a - 0.15), t1 = Math.min(x.length / 16000, k + n < units.length ? z : z + 0.25), file = `${v}.mp3`;
    if (!process.argv.includes('--no-audio')) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-ss', t0.toFixed(3), '-to', t1.toFixed(3), '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k', '-ar', '32000', '-map_metadata', '-1', path.join(dst, file)]);
    out[D.verses[v].ref] = { f: file, dur: r(t1 - t0, 1000), marks: marks.slice(k, k + n + 1).map(m => r(m - t0)), desc: ds.slice(k, k + n), fast: dsf.slice(k, k + n) };
    for (let j = k; j < k + n; j++) {
      const p = pronounce(words[j], null), { c, v: w, st } = words[j]; if (p.ok !== false && p.why !== 'unheard') continue;
      warn.push(`${D.verses[v].he} ${units[j].p} @${marks[j].toFixed(1)} ${p.why} ` + [c, w, st].filter(Boolean).map(q => `${q.p ?? ''}->${q.got} ${q.s.toFixed(1)}`).join(' | '));
    }
    k += n;
  }
  console.log(prefix + s.id, vs.length, 'פסוקים');
}
const old = path.join(ROOT, `data/${id}.voice.json`), keep = fs.existsSync(old) ? (({ verses, extra, ...m }) => m)(JSON.parse(fs.readFileSync(old))) : { name: '', nusach: '', source: '', license: '' };
fs.writeFileSync(old, JSON.stringify({ ...keep, verses: out }));
console.log('לבדוק באוזן:\n' + warn.join('\n'));
