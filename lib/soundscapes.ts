// Original procedural audio: no recordings, remote requests or third-party assets.
export type Soundscape = "rain" | "ocean" | "stream" | "wind";
export class CalmAudio {
  private context: AudioContext;
  private gain: GainNode;
  private fade: GainNode;
  private sources: (AudioBufferSourceNode | OscillatorNode)[] = [];
  constructor(sound: Soundscape, volume: number) {
    const Audio =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Audio) throw new Error("audioUnavailable");
    this.context = new Audio();
    const ctx = this.context;
    this.gain = ctx.createGain();
    this.gain.gain.setValueAtTime(0, ctx.currentTime);
    this.fade = ctx.createGain();
    this.gain.connect(this.fade).connect(ctx.destination);
    const noise = ctx.createBuffer(2, ctx.sampleRate * 8, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = noise.getChannelData(channel);
      let previous = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        previous = (previous + white * 0.02) / 1.02;
        data[i] = sound === "rain" ? white * 0.35 : previous * 3.5;
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = sound === "stream" ? "bandpass" : "lowpass";
    filter.frequency.value = {
      rain: 2600,
      ocean: 650,
      stream: 1100,
      wind: 380,
    }[sound];
    filter.Q.value = sound === "stream" ? 0.65 : 0.3;
    const swell = ctx.createGain();
    swell.gain.value = 0.65;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = { rain: 0.17, ocean: 0.11, stream: 1.3, wind: 0.07 }[
      sound
    ];
    const depth = ctx.createGain();
    depth.gain.value = sound === "rain" ? 0.06 : 0.3;
    lfo.connect(depth).connect(swell.gain);
    source.connect(filter).connect(swell).connect(this.gain);
    this.sources = [source, lfo];
    source.start();
    lfo.start();
    this.setVolume(volume);
  }
  async resume() {
    await this.context.resume();
  }
  async pause() {
    await this.context.suspend();
  }
  stopAfter(seconds: number) {
    const end = this.context.currentTime + Math.max(0, seconds);
    this.fade.gain.setValueAtTime(1, Math.max(this.context.currentTime, end - 0.75));
    this.fade.gain.linearRampToValueAtTime(0, end);
    // Audio-clock cutoff still works if the browser throttles background timers.
    for (const source of this.sources) source.stop(end);
  }
  setVolume(value: number) {
    this.gain.gain.setTargetAtTime(
      Math.min(1, Math.max(0, value)) * 0.5,
      this.context.currentTime,
      0.15,
    );
  }
  async close() {
    if (this.context.state === "closed") return;
    for (const source of this.sources) source.stop();
    this.sources = [];
    await this.context.close();
  }
}
