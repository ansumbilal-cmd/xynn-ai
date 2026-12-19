// Sound for the film, all in Web Audio: synthesized foley (footsteps, knocks, rain, crickets, birds, motor,
// hoe, stinger, thunder), a gamelan-flavoured score per mood or the user's own music, and recorded voice per
// scene. The same graph feeds the speakers and, while exporting, the video file.
import type { AssetLoader } from "./player";
import { rng } from "./materials";
import type { Scene, StoryProject } from "../types";

// Slendro-like scale around D (Hz)
const SLENDRO = [293.7, 337.8, 388.5, 446.7, 513.7, 587.3, 675.6];
const PELOG = [293.7, 311.1, 349.2, 415.3, 440, 587.3, 622.3];

export class StoryAudio {
  readonly ctx: AudioContext;
  readonly stream: MediaStreamAudioDestinationNode;
  private noise: AudioBuffer;
  private buffers = new Map<string, AudioBuffer>();
  private bus: GainNode | null = null;
  private startedAt = 0;
  private T0 = 0;
  missing: string[] = [];

  constructor() {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctor();
    this.stream = this.ctx.createMediaStreamDestination();
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    const r = rng("noise");
    for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
  }

  /** Decode the voice and music files the project uses (from this device's storage). */
  async prepare(p: StoryProject, getAsset: AssetLoader) {
    this.missing = [];
    const keys = [
      ...p.scenes.map((s) => s.voiceKey),
      p.music === "upload" ? p.musicKey : undefined,
    ].filter((k): k is string => !!k);
    for (const k of keys) {
      if (this.buffers.has(k)) continue;
      try {
        const blob = await getAsset(k);
        if (!blob) throw new Error("hilang");
        this.buffers.set(k, await this.ctx.decodeAudioData(await blob.arrayBuffer()));
      } catch {
        this.missing.push(k);
      }
    }
  }

  clock = () => (this.bus ? this.ctx.currentTime - this.startedAt : 0);

  /** Schedule everything from timeline time T0 and return the clock the video follows. */
  async start(p: StoryProject, T0: number, toStream = false): Promise<() => number> {
    this.stop();
    if (this.ctx.state !== "running") await this.ctx.resume();
    const bus = this.ctx.createGain();
    bus.connect(this.ctx.destination);
    if (toStream) bus.connect(this.stream);
    this.bus = bus;
    this.T0 = T0;
    this.startedAt = this.ctx.currentTime + 0.05;
    const at = (T: number) => this.startedAt + (T - T0);
    const music = this.ctx.createGain();
    music.gain.value = p.musicVolume;
    music.connect(bus);
    const sfx = this.ctx.createGain();
    sfx.gain.value = p.sfxVolume;
    sfx.connect(bus);
    const total = p.scenes.reduce((n, s) => n + s.duration, 0);
    this.score(p, music, at, total);
    let start = 0;
    for (const s of p.scenes) {
      const end = start + s.duration;
      if (end > T0) {
        this.foley(s, sfx, start, at);
        if (s.voiceKey) {
          const buf = this.buffers.get(s.voiceKey);
          if (buf) this.playBuffer(buf, bus, at(start), Math.max(0, T0 - start), s.duration, 1);
        }
      }
      start = end;
    }
    return this.clock;
  }

  stop() {
    if (this.bus) {
      const b = this.bus;
      b.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      setTimeout(() => b.disconnect(), 120);
    }
    this.bus = null;
  }

  close() {
    this.stop();
    void this.ctx.close();
  }

  private playBuffer(
    buf: AudioBuffer,
    out: AudioNode,
    when: number,
    offset: number,
    maxDur: number,
    gain: number,
    loop = false,
  ) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(out);
    const now = this.ctx.currentTime;
    const startAt = Math.max(when, now);
    const off = offset + (startAt - when);
    if (!loop && off >= buf.duration) return;
    src.start(startAt, loop ? off % buf.duration : off);
    src.stop(startAt + Math.max(0.01, maxDur - off));
  }

  /** A short burst of filtered noise (footstep, knock, hoe, rain loop...). */
  private burst(
    out: AudioNode,
    when: number,
    dur: number,
    type: BiquadFilterType,
    freq: number,
    gain: number,
    attack = 0.005,
  ) {
    if (when < this.ctx.currentTime) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = dur > 1.9;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f).connect(g).connect(out);
    src.start(when, Math.random() * 1.5);
    src.stop(when + dur + 0.05);
  }

  private tone(
    out: AudioNode,
    when: number,
    freq: number,
    dur: number,
    gain: number,
    type: OscillatorType = "sine",
    sweepTo?: number,
  ) {
    if (when < this.ctx.currentTime) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(sweepTo, when + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(out);
    o.start(when);
    o.stop(when + dur + 0.05);
  }

  private foley(s: Scene, out: AudioNode, start: number, at: (T: number) => number) {
    const r = rng(s.id);
    const d = s.duration;
    const walkers = s.actors.filter((a) => a.action === "walk" || a.action === "run");
    const has = (id: string) => s.sfx.includes(id as never);
    if (has("langkah") || walkers.length) {
      const run = walkers.some((a) => a.action === "run");
      const step = run ? 0.3 : 0.48;
      for (let t = d * 0.06; t < d * (run ? 0.7 : 0.88); t += step)
        this.burst(out, at(start + t), 0.09, "lowpass", run ? 900 : 650, 0.35);
    }
    if (has("ketuk") || s.actors.some((a) => a.action === "knock"))
      for (const t of [0.6, 0.85, 1.1, 2.2, 2.45]) {
        this.burst(out, at(start + t), 0.12, "lowpass", 400, 0.7);
        this.tone(out, at(start + t), 160, 0.12, 0.35);
      }
    if (has("hujan") || s.environment.weather === "rain")
      this.burst(out, at(start), d + 0.2, "bandpass", 2200, 0.32, 0.6);
    if (has("angin")) this.burst(out, at(start), d, "lowpass", 380, 0.25, 1.2);
    if (has("jangkrik") || (s.environment.time === "night" && s.environment.weather === "clear"))
      for (let t = 0.2; t < d; t += 0.55 + r() * 0.3)
        for (let k = 0; k < 3; k++)
          this.tone(out, at(start + t + k * 0.045), 4400, 0.03, 0.05, "sine");
    if (has("burung"))
      for (let i = 0; i < Math.ceil(d / 2); i++) {
        const t = r() * d;
        for (let k = 0; k < 3; k++)
          this.tone(
            out,
            at(start + t + k * 0.12),
            2400 + r() * 600,
            0.09,
            0.06,
            "sine",
            3600 + r() * 800,
          );
      }
    if (has("motor")) {
      const when = at(start + 0.2);
      if (when > this.ctx.currentTime) {
        const o = this.ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(55, when);
        o.frequency.linearRampToValueAtTime(85, when + d * 0.5);
        o.frequency.linearRampToValueAtTime(60, when + d * 0.9);
        const f = this.ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 700;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, when);
        g.gain.linearRampToValueAtTime(0.12, when + 0.6);
        g.gain.linearRampToValueAtTime(0, when + d * 0.9);
        o.connect(f).connect(g).connect(out);
        o.start(when);
        o.stop(when + d);
      }
    }
    if (has("cangkul") || s.actors.some((a) => a.action === "dig"))
      for (let t = 0.5; t < d; t += 1 / 1.4) {
        this.burst(out, at(start + t), 0.18, "lowpass", 320, 0.6);
        this.tone(out, at(start + t), 90, 0.15, 0.3);
      }
    if (has("kejut")) {
      for (const f of [220, 277, 330, 415])
        this.tone(out, at(start + 0.05), f, 1.4, 0.07, "triangle");
      this.burst(out, at(start + 0.05), 0.6, "highpass", 3000, 0.2, 0.02);
    }
    if (has("petir")) {
      this.burst(out, at(start + 1.0), 0.25, "highpass", 1500, 0.5, 0.002);
      this.burst(out, at(start + 1.25), 3.2, "lowpass", 160, 0.9, 0.05);
    }
  }

  /** Gamelan-flavoured score: bonang-like plucks over a gong cycle, per mood. Or the user's own track. */
  private score(p: StoryProject, out: AudioNode, at: (T: number) => number, total: number) {
    if (p.music === "none") return;
    if (p.music === "upload") {
      const buf = p.musicKey ? this.buffers.get(p.musicKey) : undefined;
      if (buf) this.playBuffer(buf, out, at(0), this.T0, total, 0.9, true);
      return;
    }
    const mood = p.music;
    const bpm = { tenang: 84, tegang: 66, sedih: 58, ceria: 128 }[mood];
    const scale = mood === "tegang" || mood === "sedih" ? PELOG : SLENDRO;
    const beat = 60 / bpm;
    const r = rng(`${p.id}${mood}`);
    const pattern = Array.from({ length: 16 }, () => Math.floor(r() * 5));
    const low = mood === "sedih" ? 0.5 : 1;
    for (let i = 0, T = 0; T < total; i++, T += beat / (mood === "ceria" ? 2 : 1)) {
      const when = at(T);
      if (when < this.ctx.currentTime) continue;
      const step = i % 16;
      const play =
        mood === "tegang" ? step % 4 === 0 || step === 7 : mood === "sedih" ? step % 2 === 0 : true;
      if (play) {
        const f = (scale[pattern[step]! + (step % 8 === 7 ? 2 : 0)] ?? 293.7) * low;
        this.tone(out, when, f, mood === "sedih" ? 2.2 : 1.1, 0.07, "sine");
        this.tone(out, when, f * 2.76, 0.35, 0.02, "sine");
      }
      if (step === 0) {
        this.tone(out, when, 73.4 * (mood === "tegang" ? 0.94 : 1), 4.5, 0.2, "sine");
        this.tone(out, when, 146.8, 3, 0.05, "sine");
      }
      if (mood === "tegang" && step % 4 === 2) this.tone(out, when, 55, 0.25, 0.18, "sine", 40);
      if (mood === "ceria" && step % 2 === 1) this.burst(out, when, 0.05, "highpass", 5000, 0.08);
    }
  }
}
