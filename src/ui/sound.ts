/**
 * Opt-in séance sounds, synthesised with the Web Audio API (no audio files, nothing to license):
 * a low drone, the scrape of the planchette, a bell for YES and a thud for NO.
 */
export class SpiritSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private drone: { stop(): void } | null = null;
  enabled = false;

  /** Must be called from a user gesture (browsers block audio otherwise). */
  async setEnabled(on: boolean): Promise<void> {
    this.enabled = on;
    if (on) {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.6;
        this.master.connect(this.ctx.destination);
      }
      await this.ctx.resume();
      this.startDrone();
    } else {
      this.drone?.stop();
      this.drone = null;
      await this.ctx?.suspend();
    }
  }

  private startDrone(): void {
    const ctx = this.ctx!;
    if (this.drone) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 3);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain).connect(filter.frequency);
    const oscs = [55, 82.4, 110.3].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 1 ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      o.detune.value = (i - 1) * 7;
      o.connect(filter);
      o.start();
      return o;
    });
    filter.connect(gain).connect(this.master!);
    lfo.start();
    this.drone = {
      stop: () => {
        const t = ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
        for (const o of [...oscs, lfo]) o.stop(t + 0.9);
      },
    };
  }

  /** The planchette sliding over the wood. */
  scrape(ms = 400): void {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const len = Math.floor((ctx.sampleRate * ms) / 1000);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 300));
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.8;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.09, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    src.connect(band).connect(gain).connect(this.master!);
    src.start();
  }

  private tone(freqs: number[], decay: number, type: OscillatorType, peak: number, glideTo?: number): void {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const [i, f] of freqs.entries()) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + decay);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak / (i + 1), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  }

  /** A small bell: the spirits said yes. */
  yes(): void {
    this.tone([659.3, 987.8, 1318.5, 1975.5], 1.8, 'sine', 0.12);
  }

  /** A dull knock: the spirits said no. */
  no(): void {
    this.tone([90], 0.5, 'sine', 0.35, 40);
  }
}
