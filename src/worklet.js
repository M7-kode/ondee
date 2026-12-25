// Regroupe le micro par paquets de 2048 échantillons et les envoie à la page.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process([input]) {
    const x = input[0]; if (!x) return true;
    for (let i = 0; i < x.length; i++) { this.buf[this.n++] = x[i]; if (this.n === 2048) { this.port.postMessage(this.buf.slice()); this.n = 0; } }
    return true;
  }
}
registerProcessor('tap', Tap);
