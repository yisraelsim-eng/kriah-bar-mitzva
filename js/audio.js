// מיקרופון, פענוח והשמעה.
import { settings } from './store.js';
import { RATE } from './dsp.js';

let ctx, stream, idle, tapReady;
const ac = () => (ctx ||= new AudioContext());

export async function openMic() {
  clearTimeout(idle);
  if (stream?.getAudioTracks()[0]?.readyState === 'live') return stream;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('הדפדפן לא נותן גישה למיקרופון. צריך לפתוח את האתר בכתובת שמתחילה ב-https.');
  // בלי עיבוד קול של הדפדפן: הוא מיועד לשיחות ומעוות ניגון
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(settings.mic && { deviceId: { ideal: settings.mic } }) };
  try { stream = await navigator.mediaDevices.getUserMedia({ audio }); }
  catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'המיקרופון חסום. לוחצים על הסמל שליד כתובת האתר, מאשרים מיקרופון ומנסים שוב.'
      : e.name === 'NotFoundError' ? 'לא נמצא מיקרופון. מחברים מיקרופון או אוזניות עם מיקרופון ומנסים שוב.' : 'המיקרופון לא נפתח: ' + e.message);
  }
  return stream;
}
export const closeMic = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };

/** onPcm(מנה של חצי שנייה, קצב הדגימה). בסיום stop מחזיר גם tapped: כמה שניות נמסרו, ו-took: כמה עברו. */
export async function record(onLevel, onPcm) {
  const s = await openMic();
  const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m));
  const mr = new MediaRecorder(s, { mimeType: mime, audioBitsPerSecond: 96000 }), parts = [];
  mr.ondataavailable = e => e.data.size && parts.push(e.data);
  await ac().resume();
  const src = ac().createMediaStreamSource(s), an = ac().createAnalyser(), buf = new Float32Array(1024);
  an.fftSize = 1024; src.connect(an);
  let raf, clipped = 0;
  const tick = () => {
    an.getFloatTimeDomainData(buf);
    let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v));
    if (p > 0.99) clipped++;
    onLevel?.(p); raf = requestAnimationFrame(tick);
  };
  let node = null, got = 0, ended, t0 = 0;
  if (onPcm) {
    await (tapReady ||= ac().audioWorklet.addModule(new URL('./tap.js', import.meta.url)).catch(e => { tapReady = null; throw e; }));
    node = new AudioWorkletNode(ac(), 'tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    const fin = new Promise(r => { ended = r; });
    node.port.onmessage = ({ data }) => { if (!data) return ended(); got += data.length; onPcm(data, ac().sampleRate); };
    node.fin = fin; src.connect(node); t0 = performance.now();
  }
  tick(); mr.start(250);
  return {
    track: s.getAudioTracks()[0],
    async stop() {
      await new Promise(r => setTimeout(r, 200)); // שההברה האחרונה לא תיחתך
      const took = (performance.now() - t0) / 1000;
      if (node) { node.port.postMessage(0); await Promise.race([node.fin, new Promise(r => setTimeout(r, 1500))]); node.disconnect(); }
      const done = new Promise(r => { mr.onstop = r; });
      mr.stop(); await done;
      cancelAnimationFrame(raf); src.disconnect(); onLevel?.(0);
      idle = setTimeout(closeMic, 60000);
      return { blob: new Blob(parts, { type: mr.mimeType }), clipped: clipped > 3, took, tapped: got / ac().sampleRate };
    },
  };
}

/** {pcm, rate} באיכות מלאה להשמעה, low ב-16kHz לניתוח. */
export async function decode(blob) {
  const b = await ac().decodeAudioData(await blob.arrayBuffer());
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(b.duration * RATE)), RATE), s = off.createBufferSource();
  s.buffer = b; s.connect(off.destination); s.start();
  return { pcm: b.getChannelData(0), rate: b.sampleRate, dur: b.duration, low: (await off.startRendering()).getChannelData(0) };
}

export function concat(parts) {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function wav(pcm, rate) {
  const b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), str = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Blob([b], { type: 'audio/wav' });
}

let cur;
export const stopPlay = () => cur?.end(false);
export const isPlaying = () => !!cur;
/** משמיע; מחזיר הבטחה: true אם הגיע לסוף, false אם נעצר. onTime מקבל שניות. */
export function play(pcm, rate, { speed = 1, onTime } = {}) {
  stopPlay();
  return new Promise(res => {
    const url = URL.createObjectURL(wav(pcm, rate)), a = new Audio(url);
    a.preservesPitch = true; a.playbackRate = speed;
    let raf;
    const me = { audio: a, end(full) { if (cur !== me) return; cur = null; cancelAnimationFrame(raf); a.pause(); URL.revokeObjectURL(url); res(full); } };
    cur = me;
    const tick = () => { onTime?.(a.currentTime); raf = requestAnimationFrame(tick); };
    a.onended = () => me.end(true); a.onerror = () => me.end(false);
    a.play().then(tick, () => me.end(false));
  });
}
export const playTime = () => cur?.audio.currentTime ?? 0;
