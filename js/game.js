// משחק קטן לזמן ההמתנה: תופסים את המילה עם הטעם שביקשו. הכול מקומי, בלי הורדות.
import { trope } from './hebrew.js';

const BEST = 'kriah:game';
// נראים אותו דבר ונבדלים רק במקום על המילה, ולכן לא מופיעים יחד
const TWIN = [['קדמא', 'פשטא'], ['מהפך', 'יתיב']];
const clash = (a, b) => a === b || TWIN.some(t => t.includes(a) && t.includes(b));
const pick = (a, r) => a[Math.floor(r() * a.length)];
/** סיבוב אחד: הטעם המבוקש וארבע מילים, שרק אחת מהן בטעם הזה. by: טעם -> מילים. */
export function round(by, last, rnd = Math.random) {
  const names = Object.keys(by), want = pick(names.filter(n => n !== last), rnd), opts = [want];
  for (let i = 0; opts.length < 4 && i < 200; i++) { const n = pick(names, rnd); if (!opts.some(o => clash(o, n))) opts.push(n); }
  for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  return { want, opts: opts.map(n => ({ n, p: pick(by[n], rnd) })) };
}
/** רק מילים קצרות עם טעם אחד, וטעמים שמופיעים בכמה מילים. מונח לגרמיה נראה כמו מונח, ולכן בחוץ. */
export function pool(units) {
  const by = {};
  for (const u of units) if (!/[\s\u05be]/.test(u.p) && u.p.length < 16 && new Set(u.p.match(/[\u0591-\u05ae]/g)).size < 2 && trope(u).name !== 'מונח לגרמיה') (by[trope(u).name] ||= new Set()).add(u.p);
  return Object.fromEntries(Object.entries(by).filter(([, s]) => s.size > 2).map(([n, s]) => [n, [...s]]));
}

/** מחזיר אלמנט עם המשחק. בטיחות: אין טיימרים שנשארים אחרי שהאלמנט הוסר מהדף. */
export function game(units) {
  const by = pool(units), box = document.createElement('div'); box.className = 'game';
  let score = 0, cur = null, timer; const best = () => +localStorage.getItem(BEST) || 0;
  const head = document.createElement('p'), sky = document.createElement('div'); sky.className = 'sky'; head.setAttribute('aria-live', 'polite'); box.append(head, sky);
  const title = t => { head.replaceChildren(...t); const s = document.createElement('span'); s.className = 'pts'; s.textContent = `נקודות: ${score} · שיא: ${best()}`; head.append(s); };
  const bold = t => { const b = document.createElement('b'); b.textContent = t; return b; };
  function next() {
    clearTimeout(timer); cur = round(by, cur?.want);
    title(['תפסו מילה בטעם ', bold(cur.want)]);
    // ככל שיש יותר נקודות הבועות מהירות יותר
    const dur = Math.max(5, 11 - score * 0.35);
    sky.replaceChildren(...cur.opts.map(({ n, p }, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = p; b.className = 'bub';
      b.style.cssText = `inset-inline-start:${2 + i * 25}%;animation-duration:${(dur * (1 + (i * 7 % 4) * 0.08)).toFixed(1)}s`;
      b.onclick = () => hit(b, n); return b;
    }));
    // הבועות ברחו: סיבוב חדש בלי קנס
    timer = setTimeout(() => box.isConnected && next(), dur * 1250);
  }
  function hit(b, n) {
    if (b.disabled) return;
    if (n === cur.want) {
      score++; if (score > best()) localStorage.setItem(BEST, score);
      sky.querySelectorAll('button').forEach(x => { x.disabled = true; }); b.classList.add('got'); clearTimeout(timer); timer = setTimeout(() => box.isConnected && next(), 500);
      title(['יפה! ', bold(cur.want)]);
    } else { b.disabled = true; b.classList.add('miss'); title(['זה ', bold(n), '. מחפשים ', bold(cur.want)]); }
  }
  next(); return box;
}
