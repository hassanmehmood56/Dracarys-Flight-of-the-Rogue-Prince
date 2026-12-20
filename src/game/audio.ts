import { MUTE_STORAGE_KEY } from './types';

function readStoredMute(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveStoredMute(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage unavailability
  }
}

export class DragonAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private playerFireGain: GainNode | null = null;
  private playerFireFilter: BiquadFilterNode | null = null;
  private vhagarFireGain: GainNode | null = null;
  private vhagarFireFilter: BiquadFilterNode | null = null;
  private fireStarted = false;

  private muted = false;

  constructor() {
    this.muted = typeof window !== 'undefined' ? readStoredMute() : false;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    saveStoredMute(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
    if (muted) {
      this.stopLoops();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.initFireLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Pink-ish noise for warm roaring fire
      last = (last + 0.08 * white) / 1.08;
      data[i] = Math.max(-1, Math.min(1, last * 2.4 + white * 0.25));
    }
    return buffer;
  }

  private initFireLoops(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.fireStarted) return;
    this.fireStarted = true;

    // Player Caraxes fire loop
    const pSource = this.ctx.createBufferSource();
    pSource.buffer = this.noiseBuffer;
    pSource.loop = true;

    const pFilter = this.ctx.createBiquadFilter();
    pFilter.type = 'bandpass';
    pFilter.frequency.value = 540;
    pFilter.Q.value = 0.75;

    const pGain = this.ctx.createGain();
    pGain.gain.value = 0;

    pSource.connect(pFilter);
    pFilter.connect(pGain);
    pGain.connect(this.masterGain);
    pSource.start();

    this.playerFireFilter = pFilter;
    this.playerFireGain = pGain;

    // Vhagar deeper inferno loop
    const vSource = this.ctx.createBufferSource();
    vSource.buffer = this.noiseBuffer;
    vSource.loop = true;

    const vFilter = this.ctx.createBiquadFilter();
    vFilter.type = 'lowpass';
    vFilter.frequency.value = 380;
    vFilter.Q.value = 1.4;

    const vGain = this.ctx.createGain();
    vGain.gain.value = 0;

    vSource.connect(vFilter);
    vFilter.connect(vGain);
    vGain.connect(this.masterGain);
    vSource.start();

    this.vhagarFireFilter = vFilter;
    this.vhagarFireGain = vGain;
  }

  public setPlayerFire(active: boolean, intensity = 1): void {
    if (!this.ctx || !this.playerFireGain || !this.playerFireFilter) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.playerFireGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const jitter = Math.sin(now * 28) * 110 + Math.cos(now * 17) * 65;
    this.playerFireFilter.frequency.setTargetAtTime(520 + intensity * 260 + jitter, now, 0.05);
    this.playerFireGain.gain.setTargetAtTime(0.28 * intensity, now, 0.04);
  }

  public setVhagarFire(active: boolean): void {
    if (!this.ctx || !this.vhagarFireGain || !this.vhagarFireFilter) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.vhagarFireGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const rumble = Math.sin(now * 19) * 80;
    this.vhagarFireFilter.frequency.setTargetAtTime(420 + rumble, now, 0.05);
    this.vhagarFireGain.gain.setTargetAtTime(0.42, now, 0.06);
  }

  public stopLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.playerFireGain?.gain.setTargetAtTime(0, now, 0.04);
    this.vhagarFireGain?.gain.setTargetAtTime(0, now, 0.04);
  }

  /** Caraxes's eerie, metallic, high-pitched Blood Wyrm screech */
  public playCaraxesScreech(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const whistle = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    whistle.type = 'sine';

    osc1.frequency.setValueAtTime(640, now);
    osc1.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
    osc1.frequency.exponentialRampToValueAtTime(860, now + 0.42);
    osc1.frequency.exponentialRampToValueAtTime(490, now + 0.72);

    osc2.frequency.setValueAtTime(664, now);
    osc2.frequency.exponentialRampToValueAtTime(1235, now + 0.16);
    osc2.frequency.exponentialRampToValueAtTime(430, now + 0.74);

    whistle.frequency.setValueAtTime(1520, now);
    whistle.frequency.exponentialRampToValueAtTime(2240, now + 0.15);
    whistle.frequency.exponentialRampToValueAtTime(1320, now + 0.65);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);

    osc1.connect(filter);
    osc2.connect(filter);
    whistle.connect(gain);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    whistle.start(now);
    osc1.stop(now + 0.78);
    osc2.stop(now + 0.78);
    whistle.stop(now + 0.78);
  }

  /** Vhagar's ancient, deep rumbling sub-bass roar */
  public playVhagarRoar(duration = 1.45): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const growl = this.ctx.createOscillator();
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(210, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.25);
    filter.frequency.exponentialRampToValueAtTime(140, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.5, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.26, now + duration * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(84, now);
    sub.frequency.exponentialRampToValueAtTime(112, now + 0.22);
    sub.frequency.exponentialRampToValueAtTime(42, now + duration);

    growl.type = 'triangle';
    growl.frequency.setValueAtTime(58, now);
    growl.frequency.exponentialRampToValueAtTime(34, now + duration);

    sub.connect(filter);
    growl.connect(filter);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    sub.start(now);
    growl.start(now);
    noise.start(now);
    sub.stop(now + duration + 0.05);
    growl.stop(now + duration + 0.05);
    noise.stop(now + duration + 0.05);
  }

  public playExplosion(weight = 1): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.45 + weight * 0.35;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750 + weight * 200, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.5, 0.28 * weight), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(115, now);
    boom.frequency.exponentialRampToValueAtTime(32, now + dur * 0.75);

    const boomGain = this.ctx.createGain();
    boomGain.gain.setValueAtTime(Math.min(0.45, 0.26 * weight), now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.78);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    boom.connect(boomGain);
    boomGain.connect(this.masterGain);

    noise.start(now);
    boom.start(now);
    noise.stop(now + dur + 0.05);
    boom.stop(now + dur + 0.05);
  }

  public playArrowVolley(): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250 + Math.random() * 250, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.16);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.19);
  }

  public playBallistaTwang(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.22);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playWingTempest(): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.6);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.68);
  }

  public playPlayerHit(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;

    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playPickup(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playSplash(): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.12);
    filter.frequency.exponentialRampToValueAtTime(220, now + 1.35);
    filter.Q.value = 0.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.55, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 1.45);
  }

  public playVictory(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Dramatic Valyrian brass-like fifth chord
    const freqs = [146.83, 220, 293.66, 369.99];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 2.1);

      gain.gain.setValueAtTime(0.001, now + idx * 0.06);
      gain.gain.linearRampToValueAtTime(0.11, now + idx * 0.06 + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.2);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.06);
      osc.stop(now + 2.25);
    });
  }

  public playDefeat(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [110, 103.83, 73.42];
    freqs.forEach((f) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.85, now + 1.4);
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.55);
    });
  }
}
