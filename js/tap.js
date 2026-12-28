// מעביר את הקול מהמיקרופון במנות, לבדיקה תוך כדי קריאה (AudioWorklet)
registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(sampleRate >> 1); this.n = 0; this.on = true; this.port.onmessage = () => { this.on = false; this.port.postMessage(this.buf.slice(0, this.n)); this.port.postMessage(null); }; }
  process([[x]]) {
    if (x && this.on) for (let i = 0; i < x.length; i++) { this.buf[this.n++] = x[i]; if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; } }
    return this.on;
  }
});
