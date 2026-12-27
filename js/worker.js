import { features, guessMarks, compareMelody } from './dsp.js';
onmessage = ({ data: m }) => {
  try {
    const r = m.type === 'guess'
      ? guessMarks(features(m.pcm), m.weights)
      : (() => { const S = features(m.s), out = { voiced: S.voiced, peak: S.peak }; return m.t ? { ...out, ...compareMelody(features(m.t), S, m.marks, m.strict) } : out; })();
    postMessage({ id: m.id, r });
  } catch (e) { postMessage({ id: m.id, error: String(e) }); }
};
