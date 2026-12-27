// בונה הקלטות ברירת מחדל לפרשה מקובצי עליות מוכנים (פרויקט PocketTorah, CC BY-SA 3.0):
// מיישר את הטקסט לקול עם המודל המקומי, חותך לפסוקים, ושומר גבולות מילים ותיאור לכל מילה.
//   npm run voice -- reeh /path/to/audio --prefix Reeh- [--cache dir] [--no-audio]
// בתיקייה: Reeh-1.mp3 ... Reeh-7.mp3, Reeh-H.mp3. צריך ffmpeg. בערך חצי מזמן ההקלטה.
// --cache: תיקייה עם פלט מודל שמור (N.e.f32, N.h.f32), כדי לא להריץ שוב.
// --extra bank.json: עוד דוגמאות טעמים להפטרה, מאותו קורא: [{t,x,f}]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { features } from '../js/dsp.js';
import { forceAlign, wordMarks, SYMS } from '../js/ctc.js';
import { describe, checkUnit, readProbe, LIM } from '../js/check.js';
import { trope } from '../js/hebrew.js';
import { createModel } from '../js/model.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), [id, dir] = process.argv.slice(2);
const opt = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; };
if (!dir) { console.error('שימוש: npm run voice -- reeh /path/to/audio --prefix Reeh-'); process.exit(1); }
const prefix = opt('prefix') ?? '', cache = opt('cache'), D = JSON.parse(fs.readFileSync(path.join(ROOT, `data/${id}.json`)));
const probe = readProbe(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/probe.json')))), r = (x, d = 100) => Math.round(x * d) / d;
const pcm = f => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 2e9 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
let model;
async function emit(name, x) {
  const f = k => path.join(cache || '', `${name}.${k}.f32`), rd = k => { const b = fs.readFileSync(f(k)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  if (cache && fs.existsSync(f('h'))) { const e = rd('e'); return { e, h: rd('h'), T: e.length / SYMS.length }; }
  if (!model) {
    const ort = await import('../vendor/ort/ort.wasm.min.mjs'); ort.env.wasm.numThreads = 4;
    const i = JSON.parse(fs.readFileSync(path.join(ROOT, 'model/index.json')));
    model = await createModel(ort, new Uint8Array(Buffer.concat(i.parts.map(p => fs.readFileSync(path.join(ROOT, 'model', p.name))))));
  }
  const o = await model(x); if (cache) for (const k of ['e', 'h']) fs.writeFileSync(f(k), Buffer.from(o[k].buffer)); return o;
}

const out = {}, dst = path.join(ROOT, `data/voice/${id}`), warn = [];
fs.mkdirSync(dst, { recursive: true });
for (const s of D.sections) {
  if (s.id === 'M') continue; // המפטיר הוא סוף השביעי
  const name = prefix + s.id, src = path.join(dir, name + '.mp3'), x = pcm(src), { e, h, T } = await emit(name, x), ft = features(x);
  const vs = []; for (let v = s.v[0]; v <= s.v[1]; v++) vs.push(v);
  const units = vs.flatMap(v => D.verses[v].units), al = forceAlign(e, T, units), marks = wordMarks(al, ft.db, T), ds = describe(units, al, marks, ft);
  let k = 0;
  for (const v of vs) {
    const n = D.verses[v].units.length, a = marks[k], z = marks[k + n];
    // הפסקה קצרה משני הצדדים, בלי לגלוש לפסוק השכן
    const prevEnd = k ? Math.max(...al.slice(0, k).flat().filter(Boolean).map(o => o.t1)) / 50 : 0;
    const t0 = Math.max(0, prevEnd, a - 0.15), t1 = Math.min(x.length / 16000, k + n < units.length ? z : z + 0.25), file = `${v}.mp3`;
    if (!process.argv.includes('--no-audio')) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-ss', t0.toFixed(3), '-to', t1.toFixed(3), '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k', '-ar', '32000', '-map_metadata', '-1', path.join(dst, file)]);
    out[D.verses[v].ref] = {
      f: file, dur: r(t1 - t0, 1000), marks: marks.slice(k, k + n + 1).map(m => r(m - t0)),
      desc: ds.slice(k, k + n).map((d, i) => {
        const j = k + i, c = checkUnit(units[j], al[j], [marks[j], marks[j + 1]], e, h, ft, probe, null, []);
        if ((c.letters?.s ?? 0) < LIM.letter || (c.vowels?.s ?? 0) < LIM.vowel) warn.push(`${D.verses[v].he} ${units[j].p} @${marks[j].toFixed(1)} אות ${c.letters?.l} ${c.letters?.s.toFixed(1)} תנועה ${c.vowels?.want}->${c.vowels?.got} ${c.vowels?.s.toFixed(1)} נשמע ${c.heard}`);
        return { x: d.x?.map(q => r(q, 10)) || null, q: r(d.q), f: d.f, i: d.i === null ? null : r(d.i, 10), l: c.letters ? r(c.letters.s, 10) : null, v: c.vowels ? r(c.vowels.s, 10) : null };
      }),
    };
    k += n;
  }
  console.log(name, vs.length, 'פסוקים');
}
const old = path.join(ROOT, `data/${id}.voice.json`), keep = fs.existsSync(old) ? (({ verses, extra, ...m }) => m)(JSON.parse(fs.readFileSync(old))) : { name: '', nusach: '', source: '', license: '' };
fs.writeFileSync(old, JSON.stringify({ ...keep, verses: out, extra: opt('extra') ? JSON.parse(fs.readFileSync(opt('extra'))) : [] }));
console.log('לבדוק באוזן:\n' + warn.join('\n'));
