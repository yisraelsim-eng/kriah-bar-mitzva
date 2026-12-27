// זיהוי דיבור של הדפדפן (Web Speech API). ב-Chrome הקול נשלח לשרתי Google.
const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const supported = !!SR;

export function listen(track) {
  if (!SR) return null;
  let on = true, error = null, rec, ended, restarts = 0;
  const sessions = [], done = new Promise(r => { ended = r; });
  const begin = () => {
    rec = new SR(); rec.lang = 'he-IL'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 4;
    const mine = []; sessions.push(mine);
    rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) mine[i] = Array.from(e.results[i], a => a.transcript); };
    rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') { error = e.error; on = false; } };
    rec.onend = () => { if (on && restarts++ < 20) begin(); else ended(); }; // המנוע מפסיק לבד בהפסקות
    // גרסאות חדשות מקבלות את אותו ערוץ מיקרופון; ישנות פותחות את ברירת המחדל
    try { rec.start(track); } catch { try { rec.start(); } catch { error = 'start'; ended(); } }
  };
  begin();
  return {
    async stop() {
      on = false; try { rec.stop(); } catch { /* כבר נעצר */ }
      await Promise.race([done, new Promise(r => setTimeout(r, 4000))]);
      const parts = sessions.flatMap(s => s.filter(Boolean));
      const alts = [0, 1, 2, 3].map(k => parts.map(p => p[k] ?? p[0]).join(' ').trim());
      return { alts: [...new Set(alts)].filter(Boolean), error };
    },
  };
}
