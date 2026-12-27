// בוחר פסוקים ומתעתק אותם לסימולציה. ראו README בתיקייה.
import fs from 'node:fs';
import * as H from '../../js/hebrew.js';
const d = JSON.parse(fs.readFileSync(new URL('../../data/reeh.json', import.meta.url)));
const V = { '\u05b1': 'e', '\u05b2': 'a', '\u05b3': 'o', '\u05b4': 'i', '\u05b5': 'e', '\u05b6': 'e', '\u05b7': 'a', '\u05b8': 'a', '\u05b9': 'o', '\u05ba': 'o', '\u05bb': 'u', '\u05c7': 'o' };
const tr = p => [...p.matchAll(/([א-ת])([\u0591-\u05bd\u05bf-\u05c7]*)/g)].map((m, i) => {
  const l = m[1], k = m[2], v = [...k].map(c => V[c] || '').join('') || (/\u05b0/.test(k) && i === 0 ? 'e' : ''), dg = /\u05bc/.test(k);
  if (l === 'ו' && !v && dg) return 'u';
  if (l === 'ו' && v === 'o') return 'o';
  if (l === 'י' && !v) return 'i';
  return { א: '', ע: '', ה: '', ב: dg ? 'b' : 'v', ג: 'g', ד: 'd', ו: 'v', ז: 's', ח: 'j', ט: 't', י: 'y', כ: dg ? 'k' : 'j', ך: 'j', ל: 'l', מ: 'm', ם: 'm', נ: 'n', ן: 'n', ס: 's', פ: dg ? 'p' : 'f', ף: 'f', צ: 'ts', ץ: 'ts', ק: 'k', ר: 'r', ש: /\u05c2/.test(k) ? 's' : 'ch', ת: 't' }[l] + v;
}).join('');
fs.writeFileSync(process.argv[2] + '/in.json', JSON.stringify(d.verses.filter((v, i) => i % 3 === 0).map(v => ({ ref: v.ref, w: v.units.map(u => [tr(u.p), H.trope(u).name, H.durationWeight(u)]) }))));
