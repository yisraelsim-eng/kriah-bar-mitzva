// בונה קובץ נתונים לפרשה ולהפטרה לפי תאריך הבר מצווה.
//   npm install
//   npm run parsha -- 2027-08-28 [--id reeh] [--regular] [--hidden] [--diaspora] [--haftara "Isaiah 54:11-55:5"]
// --regular: המפטיר וההפטרה של הפרשה עצמה, גם כשהשבת היא שבת מיוחדת (למשל מקץ בחנוכה).
// --hidden: לא נעשית ברירת המחדל, ונפתחת רק בכתובת ?p=שם.
// הטקסט: "מקרא על פי המסורה" דרך ספריא (CC BY-SA). העליות וההפטרה: @hebcal/leyning.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HDate } from '@hebcal/core';
import { getLeyningForParsha, getLeyningOnDate } from '@hebcal/leyning';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = 'Miqra according to the Masorah';
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const date = args.find(a => /^\d{4}-\d\d-\d\d$/.test(a));
if (!date) { console.error('שימוש: npm run parsha -- 2027-08-28'); process.exit(1); }

const HE_BOOK = {
  Genesis: 'בראשית', Exodus: 'שמות', Leviticus: 'ויקרא', Numbers: 'במדבר', Deuteronomy: 'דברים',
  Joshua: 'יהושע', Judges: 'שופטים', 'I Samuel': 'שמואל א', 'II Samuel': 'שמואל ב', 'I Kings': 'מלכים א', 'II Kings': 'מלכים ב',
  Isaiah: 'ישעיהו', Jeremiah: 'ירמיהו', Ezekiel: 'יחזקאל', Hosea: 'הושע', Joel: 'יואל', Amos: 'עמוס', Obadiah: 'עובדיה',
  Jonah: 'יונה', Micah: 'מיכה', Nahum: 'נחום', Habakkuk: 'חבקוק', Zephaniah: 'צפניה', Zechariah: 'זכריה', Malachi: 'מלאכי',
};
const ALIYOT = { 1: 'ראשון', 2: 'שני', 3: 'שלישי', 4: 'רביעי', 5: 'חמישי', 6: 'שישי', 7: 'שביעי', M: 'מפטיר' };

const gem = n => {
  let s = '';
  for (const [v, l] of [[100, 'ק'], [90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'], [40, 'מ'], [30, 'ל'], [20, 'כ']]) while (n >= v) { s += l; n -= v; }
  if (n === 15) return s + 'טו';
  if (n === 16) return s + 'טז';
  if (n >= 10) { s += 'י'; n -= 10; }
  return s + (n ? 'אבגדהוזחט'[n - 1] : '');
};
const heRef = (b, e, book) => {
  const [c1, v1] = b.split(':').map(Number), [c2, v2] = e.split(':').map(Number);
  return `${HE_BOOK[book] || book} ${gem(c1)}, ${gem(v1)} – ${c1 === c2 ? '' : gem(c2) + ', '}${gem(v2)}`;
};

// raw: תשובות שמורות מספריא, כשאין גישה לרשת: [{ref, version:{text}}]
const raw = opt('raw') && JSON.parse(fs.readFileSync(opt('raw'), 'utf8'));
async function fetchText(book, b, e) {
  const ref = `${book} ${b}-${e}`;
  let text;
  if (raw) {
    const hit = raw.find(r => r.ref === ref);
    if (!hit) throw new Error('אין בקובץ השמור: ' + ref);
    text = hit.version.text;
  } else {
    const url = `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(ref)}?version=${encodeURIComponent('hebrew|' + VERSION)}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`ספריא החזירה ${r.status} עבור ${ref}`);
    const j = await r.json();
    const v = j.versions?.find(x => x.versionTitle === VERSION);
    if (!v) throw new Error('ספריא לא החזירה את הנוסח ' + VERSION);
    text = v.text;
  }
  if (!Array.isArray(text[0])) text = [text];
  const [c0, v0] = b.split(':').map(Number);
  return text.flatMap((ch, ci) => ch.map((html, vi) => ({ c: c0 + ci, v: (ci ? 1 : v0) + vi, html })));
}

export const consonants = s => s.replace(/[^א-ת]/g, '');

// פסוק של ספריא -> יחידות. יחידה = מילה או צירוף מוקף, כלומר טעם אחד.
export function parseVerse(html) {
  const end = /\{פ\}/.test(html) ? 'p' : /\{ס\}/.test(html) ? 's' : undefined;
  let s = html
    .replace(/<span class="mam-spi-(?:pe|samekh)">.*?<\/span>/g, '')
    .replace(/<sup.*?<\/sup>|<i class="footnote">.*?<\/i>/g, '')
    .replace(/<span class="mam-kq"><span class="mam-kq-k">\((.*?)\)<\/span>\s*<span class="mam-kq-q">\[(.*?)\]<\/span><\/span>/g,
      (_, k, q) => ` ${q.replace(/ /g, '_')}\u0001${k.replace(/ /g, '_')}`)
    .replace(/<span class="mam-kq"><span class="mam-kq-q">\[(.*?)\]<\/span>\s*<span class="mam-kq-k">\((.*?)\)<\/span><\/span>/g,
      (_, q, k) => ` ${q.replace(/ /g, '_')}\u0001${k.replace(/ /g, '_')}`)
    .replace(/<[^>]+>/g, '').replace(/&nbsp;|&thinsp;|\u2009|\u00a0/g, ' ').replace(/\u034f/g, '');
  const units = [];
  let pending = '';
  for (const tok of s.split(/\s+/).filter(Boolean)) {
    if (tok === '׀') { units.at(-1).paseq = 1; continue; }
    if (!consonants(tok)) { if (units.length) units.at(-1).p += tok; continue; }
    const [p, k] = tok.split('\u0001');
    const u = { p: p.replace(/_/g, ' ') };
    if (k) u.k = k.replace(/_/g, ' ');
    // (כתוב ולא נקרא) / [נקרא ולא כתוב]
    if (/[()[\]]/.test(u.p)) {
      u.k = u.p.replace(/\[.*?\]\u05be?/g, '').replace(/[()]/g, '');
      u.p = u.p.replace(/\(.*?\)\u05be?/g, '').replace(/[[\]]/g, '');
    }
    if (!consonants(u.p)) { pending = u.k; continue; } // מילה שלמה שאינה נקראת מצטרפת לכתיב של הבאה אחריה
    if (pending) { u.k = pending + ' ' + (u.k || u.p); pending = ''; }
    // סוף הפסוק נשאר במה שקוראים, גם כשהמילה האחרונה היא קרי וכתיב
    if (u.k?.endsWith('׃')) { u.k = u.k.slice(0, -1); if (!u.p.endsWith('׃')) u.p += '׃'; }
    if (/[^\u0591-\u05c7א-ת ]/.test(u.p)) throw new Error('תו לא צפוי: ' + tok);
    units.push(u);
  }
  return { units, end };
}

const [Y, M, D] = date.split('-').map(Number);
const hd = new HDate(new Date(Y, M - 1, D));
const res = getLeyningOnDate(hd, !args.includes('--diaspora'));
let ley = Array.isArray(res) ? res.find(x => x.fullkriyah) : res;
if (args.includes('--regular') && ley?.parsha) ley = getLeyningForParsha(ley.parsha);
if (!ley?.fullkriyah) throw new Error('אין קריאת שבת בתאריך הזה');

const id = opt('id') || (ley.parsha || [ley.name.en]).join('-').toLowerCase().replace(/[^a-z0-9-]/g, '');
const plain = s => s.replace(/[\u0591-\u05c7]/g, m => (m === '\u05be' ? '-' : ''));
const verses = [], index = new Map();
async function addRange(book, b, e) {
  for (const { c, v, html } of await fetchText(book, b, e)) {
    const ref = `${book} ${c}:${v}`;
    if (index.has(ref)) continue;
    index.set(ref, verses.length);
    verses.push({ ref, he: `${gem(c)}, ${gem(v)}`, ...parseVerse(html) });
  }
}
const pick = (book, b, e) => {
  const a = index.get(`${book} ${b}`), z = index.get(`${book} ${e}`);
  if (a == null || z == null) throw new Error(`חסרים פסוקים: ${book} ${b}-${e}`);
  return [a, z];
};

const sections = [];
const al = Object.entries(ley.fullkriyah).filter(([k]) => ALIYOT[k]);
const main = al.filter(([k]) => k !== 'M');
// רצפים לפי ספר, כדי לבקש מספריא מעט ככל האפשר
await addRange(main[0][1].k, main[0][1].b, main.at(-1)[1].e);
for (const [k, a] of al) {
  if (!index.has(`${a.k} ${a.b}`)) await addRange(a.k, a.b, a.e);
  sections.push({ id: k, kind: 'torah', name: ALIYOT[k], ref: heRef(a.b, a.e, a.k), v: pick(a.k, a.b, a.e) });
}
let hafts = [].concat(ley.haft || []);
if (opt('haftara')) hafts = opt('haftara').split(';').map(x => { const m = x.trim().match(/^(.*) (\d+:\d+)-(\d+:\d+)$/); return { k: m[1], b: m[2], e: m[3] }; });
for (const [i, h] of hafts.entries()) {
  await addRange(h.k, h.b, h.e);
  sections.push({ id: 'H' + (i || ''), kind: 'haftara', name: hafts.length > 1 ? `הפטרה ${i + 1}` : 'הפטרה', ref: heRef(h.b, h.e, h.k), v: pick(h.k, h.b, h.e) });
}

// שורות ספר התורה: [עמודה, שורה, פתוחה, [[פסוק, מילה ראשונה, מילה אחרונה], ...] לכל קטע בשורה]
const table = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/vendor/torah-lines.json'), 'utf8'));
const lines = [];
const wordsIn = v => v.units.flatMap(u => (u.k || u.p).split(/[ \u05be]/).filter(consonants)).length;
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
for (const [vi, v] of verses.entries()) {
  const m = v.ref.match(/^(.*) (\d+):(\d+)$/), frags = table[m[1]];
  if (!frags) continue;
  for (let w = 0; w < wordsIn(v); w++) {
    const pos = [+m[2], +m[3], w];
    let lo = 0, hi = frags.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (cmp(frags[mid], pos) <= 0) lo = mid; else hi = mid - 1; }
    const f = frags[lo];
    let line = lines.at(-1);
    if (!line || line.c !== f[3] || line.l !== f[4]) lines.push(line = { c: f[3], l: f[4], open: f[5], frags: [], last: -1 });
    if (line.last !== lo) { line.frags.push([]); line.last = lo; }
    const fr = line.frags.at(-1), run = fr.at(-1);
    if (run && run[0] === vi) run[2] = w; else fr.push([vi, w, w]);
  }
}
lines.forEach(l => delete l.last);

const out = {
  id, title: 'פרשת ' + plain(ley.name.he), date, hebrewDate: hd.renderGematriya(true),
  source: { version: VERSION, license: 'CC BY-SA', via: 'ספריא', url: 'https://www.sefaria.org' },
  sections, verses, lines,
};
fs.writeFileSync(path.join(ROOT, 'data', id + '.json'), JSON.stringify(out));
const mf = path.join(ROOT, 'data/index.json');
const man = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : { default: id, list: [] };
const hidden = args.includes('--hidden');
if (!hidden) man.default = id;
man.list = man.list.filter(x => x.id !== id).concat({ id, title: out.title, date, ...(hidden && { hidden: true }) });
fs.writeFileSync(mf, JSON.stringify(man, null, 2) + '\n');
console.log(`${out.title} · ${out.hebrewDate} · ${verses.length} פסוקים`);
for (const s of sections) console.log(`  ${s.name}: ${s.ref} (${s.v[1] - s.v[0] + 1})`);
