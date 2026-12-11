// Procedural sound: everything is synthesised with the Web Audio API,
// so there are no audio files to download or license.

type Bus = 'sfx' | 'ambience' | 'music';

class SoundEngine {
  ctx: AudioContext | null = null;
  private buses = {} as Record<Bus, GainNode>;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private loops: { stop: () => void }[] = [];
  musicOn = true;

  /** Must be called from a user gesture (the play button). */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(ctx.destination);
    for (const [bus, vol] of [['sfx', 0.9], ['ambience', 0.35], ['music', 0.22]] as [Bus, number][]) {
      const g = ctx.createGain();
      g.gain.value = vol;
      g.connect(this.master);
      this.buses[bus] = g;
    }
    // two seconds of white noise, reused by every noisy sound
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.startAmbience();
    this.startWeather();
    this.startMusic();
  }

  pause(paused: boolean) {
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  toggleMusic() {
    this.musicOn = !this.musicOn;
    if (this.ctx) this.buses.music.gain.setTargetAtTime(this.musicOn ? 0.22 : 0, this.ctx.currentTime, 0.2);
    return this.musicOn;
  }

  /** 0 at night, 1 by day: birds by day, crickets by night. */
  setDaylight(daylight: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.birdGain?.gain.setTargetAtTime(0.5 * daylight, t, 1);
    this.cricketGain?.gain.setTargetAtTime(0.35 * (1 - daylight), t, 1);
  }

  // ---------- building blocks ----------

  private env(g: GainNode, t: number, attack: number, peak: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private noiseHit(bus: Bus, { at = 0, dur = 0.2, type = 'bandpass' as BiquadFilterType, freq = 1000, q = 1, peak = 0.5, attack = 0.005 }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, attack, peak, dur);
    src.connect(f).connect(g).connect(this.buses[bus]);
    src.start(t, Math.random());
    src.stop(t + attack + dur + 0.05);
    return { f, t };
  }

  private tone(bus: Bus, { at = 0, freq = 440, to = 0, dur = 0.2, type = 'sine' as OscillatorType, peak = 0.3, attack = 0.005 }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    this.env(g, t, attack, peak, dur);
    o.connect(g).connect(this.buses[bus]);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  // ---------- sound effects ----------

  play(name: SoundName) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    switch (name) {
      case 'pickup':
        return this.noiseHit('sfx', { freq: 2500, q: 2, dur: 0.06, peak: 0.25 });
      case 'clink': // steel on steel
        [2637, 3951, 5274].forEach((f, i) => this.tone('sfx', { freq: f * (1 + Math.random() * 0.02), dur: 0.35 - i * 0.08, peak: 0.12 / (i + 1) }));
        return;
      case 'plop':
        return this.tone('sfx', { freq: 500, to: 160, dur: 0.12, peak: 0.35 });
      case 'ignite':
        this.tone('sfx', { freq: 2000, dur: 0.02, type: 'square', peak: 0.1 });
        this.noiseHit('sfx', { at: 0.03, type: 'lowpass', freq: 900, dur: 0.5, peak: 0.4, attack: 0.05 });
        return;
      case 'click':
        return this.tone('sfx', { freq: 1400, dur: 0.03, type: 'square', peak: 0.08 });
      case 'pour': {
        const { f, t } = this.noiseHit('sfx', { freq: 700, q: 6, dur: 0.9, peak: 0.3, attack: 0.08 });
        f.frequency.linearRampToValueAtTime(1600, t + 0.9);
        return;
      }
      case 'clap':
        this.noiseHit('sfx', { freq: 1800, q: 0.8, dur: 0.07, peak: 0.8 });
        this.tone('sfx', { freq: 180, to: 90, dur: 0.06, peak: 0.25 });
        return;
      case 'miss':
        return this.noiseHit('sfx', { type: 'lowpass', freq: 400, dur: 0.12, peak: 0.4 });
      case 'slap':
        this.tone('sfx', { freq: 140, to: 60, dur: 0.12, peak: 0.6 });
        this.noiseHit('sfx', { at: 0.05, type: 'highpass', freq: 3000, dur: 0.8, peak: 0.12, attack: 0.05 });
        return;
      case 'scrape':
        return this.noiseHit('sfx', { freq: 3500, q: 4, dur: 0.25, peak: 0.2, attack: 0.04 });
      case 'sizzle':
        this.noiseHit('sfx', { type: 'highpass', freq: 4000, dur: 2.2, peak: 0.45, attack: 0.02 });
        this.noiseHit('sfx', { at: 0.05, freq: 1200, q: 3, dur: 0.6, peak: 0.2 });
        return;
      case 'ladle':
        this.tone('sfx', { freq: 900, dur: 0.15, peak: 0.1 });
        this.noiseHit('sfx', { at: 0.05, type: 'lowpass', freq: 600, dur: 0.25, peak: 0.25 });
        return;
      case 'coins':
        [0, 0.07, 0.15, 0.22].forEach((at) =>
          this.tone('sfx', { at, freq: 3200 + Math.random() * 1600, dur: 0.18, peak: 0.12, type: 'triangle' }));
        return;
      case 'success':
        [523, 659, 784].forEach((f, i) => this.tone('sfx', { at: i * 0.09, freq: f, dur: 0.25, peak: 0.18, type: 'triangle' }));
        return;
      case 'bubble':
        for (let i = 0; i < 6; i++) this.tone('sfx', { at: i * 0.12 + Math.random() * 0.05, freq: 200 + Math.random() * 250, to: 500, dur: 0.06, peak: 0.12 });
        return;
      case 'spill':
        this.noiseHit('sfx', { type: 'highpass', freq: 2500, dur: 1.6, peak: 0.6 });
        this.tone('sfx', { freq: 300, to: 120, dur: 0.4, type: 'sawtooth', peak: 0.08 });
        return;
      case 'horn': // two-tone truck air horn
        [[311, 392], [330, 415]].forEach(([a, b], i) => {
          this.tone('ambience', { at: i * 0.5, freq: a, dur: 0.4, type: 'sawtooth', peak: 0.25, attack: 0.03 });
          this.tone('ambience', { at: i * 0.5, freq: b, dur: 0.4, type: 'sawtooth', peak: 0.2, attack: 0.03 });
        });
        return;
      case 'grumble':
        return this.tone('sfx', { freq: 160, to: 90, dur: 0.6, type: 'sawtooth', peak: 0.12, attack: 0.05 });
      case 'ring': // phone ringtone
        for (let i = 0; i < 2; i++) {
          this.tone('sfx', { at: i * 0.45, freq: 1318, dur: 0.15, type: 'square', peak: 0.06 });
          this.tone('sfx', { at: i * 0.45 + 0.17, freq: 1568, dur: 0.15, type: 'square', peak: 0.06 });
        }
        return;
      case 'brake': // air brake hiss as a truck stops
        this.tone('ambience', { freq: 90, to: 40, dur: 0.6, type: 'sawtooth', peak: 0.12, attack: 0.05 });
        this.noiseHit('ambience', { at: 0.5, type: 'highpass', freq: 3500, dur: 1.1, peak: 0.5, attack: 0.02 });
        return;
      case 'engine': { // diesel engine revving away
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(45, t);
        o.frequency.linearRampToValueAtTime(75, t + 1.5);
        o.frequency.linearRampToValueAtTime(55, t + 3);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 300;
        const g = ctx.createGain();
        this.env(g, t, 0.3, 0.3, 2.8);
        o.connect(lp).connect(g).connect(this.buses.ambience);
        o.start(t);
        o.stop(t + 3.2);
        return;
      }
      case 'splash': // scrubbing a dish in the tub
        this.noiseHit('sfx', { freq: 1400, q: 1.5, dur: 0.35, peak: 0.35, attack: 0.02 });
        this.tone('sfx', { at: 0.2, freq: 2637, dur: 0.2, peak: 0.06 });
        return;
      case 'churn': // wooden madhani swishing through dahi
        this.noiseHit('sfx', { type: 'lowpass', freq: 700, q: 2, dur: 0.28, peak: 0.4, attack: 0.04 });
        this.noiseHit('sfx', { at: 0.16, type: 'lowpass', freq: 500, q: 2, dur: 0.2, peak: 0.25, attack: 0.03 });
        return;
      case 'roll': // belan rolling over dough on the wooden board
        this.noiseHit('sfx', { type: 'bandpass', freq: 350, q: 1.2, dur: 0.3, peak: 0.35, attack: 0.05 });
        this.tone('sfx', { freq: 110, to: 90, dur: 0.25, peak: 0.08, type: 'triangle' });
        return;
      case 'notify': // phone: order placed, delivery arrived
        this.tone('sfx', { freq: 1318, dur: 0.12, peak: 0.18, type: 'triangle' });
        this.tone('sfx', { at: 0.12, freq: 1760, dur: 0.2, peak: 0.18, type: 'triangle' });
        return;
      case 'scooter': { // Raju's motorbike putt-putt
        for (let i = 0; i < 10; i++) this.tone('sfx', { at: i * 0.09, freq: 70 + Math.random() * 10, dur: 0.07, peak: 0.12, type: 'sawtooth' });
        return;
      }
      case 'thunder': { // a crack overhead, then a long rolling rumble
        this.noiseHit('ambience', { type: 'highpass', freq: 1800, dur: 0.25, peak: 0.35, attack: 0.003 });
        for (let i = 0; i < 4; i++) {
          this.noiseHit('ambience', { at: 0.08 + i * 0.35 + Math.random() * 0.2, type: 'lowpass', freq: 160 + Math.random() * 120, dur: 1.4 + Math.random(), peak: 0.9 - i * 0.15, attack: 0.08 });
        }
        break;
      }
      case 'crash': // tin sheets tearing off and clattering down
        for (let i = 0; i < 9; i++) {
          this.noiseHit('sfx', { at: i * 0.07 + Math.random() * 0.05, type: 'bandpass', freq: 2200 + Math.random() * 2500, q: 6, dur: 0.35, peak: 0.45, attack: 0.002 });
          this.tone('sfx', { at: i * 0.07, freq: 300 + Math.random() * 500, to: 120, dur: 0.4, type: 'square', peak: 0.06 });
        }
        this.noiseHit('sfx', { at: 0.6, type: 'lowpass', freq: 400, dur: 0.6, peak: 0.6, attack: 0.01 });
        break;
      case 'hammer': // hammer on a nail through tin: a bright clang with a ring
        this.noiseHit('sfx', { type: 'bandpass', freq: 3200, q: 4, dur: 0.06, peak: 0.6, attack: 0.001 });
        this.tone('sfx', { freq: 1850, dur: 0.35, type: 'triangle', peak: 0.12 });
        this.tone('sfx', { freq: 2710, dur: 0.25, type: 'sine', peak: 0.06 });
        break;
      case 'crack': // egg shell on the bowl rim
        this.noiseHit('sfx', { type: 'highpass', freq: 3000, dur: 0.03, peak: 0.5, attack: 0.001 });
        this.noiseHit('sfx', { at: 0.05, type: 'bandpass', freq: 900, dur: 0.12, peak: 0.25 });
        break;
      case 'whisk': // a fork whipping eggs round a steel bowl
        for (let i = 0; i < 4; i++) this.noiseHit('sfx', { at: i * 0.07, type: 'bandpass', freq: 2500, q: 2, dur: 0.06, peak: 0.25, attack: 0.01 });
        break;
      case 'cough': // the generator turns over and dies
        for (let i = 0; i < 3; i++) this.tone('sfx', { at: i * 0.18, freq: 70, to: 40, dur: 0.15, type: 'sawtooth', peak: 0.25 - i * 0.06, attack: 0.01 });
        this.noiseHit('sfx', { at: 0.5, type: 'lowpass', freq: 500, dur: 0.3, peak: 0.25 });
        break;
      case 'pullcord': // recoil starter whirr, then the engine catches
        this.noiseHit('sfx', { type: 'bandpass', freq: 600, q: 1, dur: 0.35, peak: 0.4, attack: 0.02 });
        this.tone('sfx', { at: 0.3, freq: 40, to: 62, dur: 0.6, type: 'sawtooth', peak: 0.3, attack: 0.05 });
        break;
      case 'clunk': // the mains switching off (or back on): a thunk and the fans spinning down
        this.tone('sfx', { freq: 120, to: 60, dur: 0.18, type: 'square', peak: 0.2 });
        this.tone('sfx', { at: 0.05, freq: 300, to: 80, dur: 1.4, type: 'sine', peak: 0.05, attack: 0.02 });
        break;
      case 'whoosh': {
        const { f, t } = this.noiseHit('ambience', { type: 'lowpass', freq: 300, dur: 2.2, peak: 0.5, attack: 1.0 });
        f.frequency.linearRampToValueAtTime(1200, t + 1.0);
        f.frequency.linearRampToValueAtTime(250, t + 2.2);
        return;
      }
    }
  }

  // ---------- weather and the generator ----------

  private rainGain?: GainNode;
  private tinGain?: GainNode;
  private windGain?: GainNode;
  private genGain?: GainNode;

  /** Rain hiss, drumming on the tin roof, and wind, each looped and faded to the weather. */
  private startWeather() {
    const ctx = this.ctx!;
    const loop = (type: BiquadFilterType, freq: number, q: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.7 + Math.random() * 0.3;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.buses.ambience);
      src.start();
      return { g, f };
    };
    this.rainGain = loop('highpass', 1200, 0.5).g;
    const tin = loop('bandpass', 2600, 1.4);
    this.tinGain = tin.g;
    const wind = loop('lowpass', 420, 1.2);
    this.windGain = wind.g;
    // the wind gusts: its filter wanders up and down
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const depth = ctx.createGain();
    depth.gain.value = 260;
    lfo.connect(depth).connect(wind.f.frequency);
    lfo.start();
    // the generator: a low diesel chug (sawtooth through a lowpass, beating against a second one)
    this.genGain = ctx.createGain();
    this.genGain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    for (const f of [52, 53.7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(lp);
      o.start();
    }
    const chug = ctx.createOscillator();
    chug.frequency.value = 9;
    const chugDepth = ctx.createGain();
    chugDepth.gain.value = 0.35;
    const genAmp = ctx.createGain();
    genAmp.gain.value = 0.65;
    chug.connect(chugDepth).connect(genAmp.gain);
    chug.start();
    lp.connect(genAmp).connect(this.genGain).connect(this.buses.ambience);
    // rain hitting tin: random louder taps on top of the hiss
    const timer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || !this.tinGain) return;
      const level = this.tinGain.gain.value;
      if (level < 0.02) return;
      for (let i = 0; i < Math.round(level * 10); i++) {
        this.noiseHit('ambience', { at: Math.random() * 0.25, type: 'bandpass', freq: 3000 + Math.random() * 2000, q: 8, dur: 0.03, peak: 0.08 * level, attack: 0.001 });
      }
    }, 250);
    this.loops.push({ stop: () => clearInterval(timer) });
  }

  /** rain and wind 0..1; underTin: the listener is under the tin roof (the drumming is loud there). */
  setWeather(rain: number, wind: number, underTin: boolean) {
    if (!this.ctx || !this.rainGain) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(0.5 * rain, t, 0.8);
    this.tinGain!.gain.setTargetAtTime((underTin ? 0.55 : 0.18) * rain, t, 0.8);
    this.windGain!.gain.setTargetAtTime(0.7 * wind * wind, t, 1.2);
  }

  setGenerator(on: boolean) {
    if (!this.ctx || !this.genGain) return;
    this.genGain.gain.setTargetAtTime(on ? 0.22 : 0, this.ctx.currentTime, on ? 0.4 : 0.8);
  }

  // ---------- ambience ----------

  private birdGain?: GainNode;
  private cricketGain?: GainNode;

  private startAmbience() {
    const ctx = this.ctx!;
    // distant highway rumble: looped noise through a low filter
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noise;
    rumble.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.value = 0.35;
    rumble.connect(lp).connect(g).connect(this.buses.ambience);
    rumble.start();

    this.birdGain = ctx.createGain();
    this.birdGain.gain.value = 0.5;
    this.birdGain.connect(this.buses.ambience);
    this.cricketGain = ctx.createGain();
    this.cricketGain.gain.value = 0;
    this.cricketGain.connect(this.buses.ambience);

    const timer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      if (Math.random() < 0.35) this.chirp(t);
      this.cricket(t);
    }, 900);
    this.loops.push({ stop: () => clearInterval(timer) });
  }

  private chirp(t0: number) {
    const ctx = this.ctx!;
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2500 + Math.random() * 2000;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.11;
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * 1.4, t + 0.06);
      const g = ctx.createGain();
      this.env(g, t, 0.01, 0.08, 0.06);
      o.connect(g).connect(this.birdGain!);
      o.start(t);
      o.stop(t + 0.1);
    }
  }

  private cricket(t0: number) {
    const ctx = this.ctx!;
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * 0.28;
      const o = ctx.createOscillator();
      o.frequency.value = 4400;
      const am = ctx.createOscillator();
      am.frequency.value = 45;
      const amGain = ctx.createGain();
      amGain.gain.value = 0.5;
      const g = ctx.createGain();
      this.env(g, t, 0.01, 0.12, 0.12);
      am.connect(amGain).connect(g.gain);
      o.connect(g).connect(this.cricketGain!);
      o.start(t);
      am.start(t);
      o.stop(t + 0.16);
      am.stop(t + 0.16);
    }
  }

  // ---------- music: dhol, tumbi and a harmonium drone on the loudspeaker ----------

  private startMusic() {
    const ctx = this.ctx!;
    // the loudspeaker: band-limited and a little crunchy
    const speaker = ctx.createBiquadFilter();
    speaker.type = 'bandpass';
    speaker.frequency.value = 1100;
    speaker.Q.value = 0.5;
    speaker.connect(this.buses.music);

    // harmonium drone (Sa and Pa, slightly detuned)
    const drone = ctx.createGain();
    drone.gain.value = 0.07;
    drone.connect(speaker);
    [146.8, 147.6, 220.0].forEach((f) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(drone);
      o.start();
    });

    const BPM = 104;
    const step = 60 / BPM / 2; // eighth notes
    // bhangra-style dhol: dagga (low, D) and tilli (high, t)
    const dhol = 'D..tD.t.D.tDt.t.';
    // tumbi riff in D pentatonic (semitones from D4)
    const riff = [0, null, 7, 9, 7, null, 4, 2, 0, null, 12, 9, 7, 4, 2, null];
    let n = 0;
    let next = ctx.currentTime + 0.2;
    const timer = window.setInterval(() => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 0.3) {
        const i = n % 16;
        const ch = dhol[i];
        if (ch === 'D') this.dholHit(next, speaker, true);
        if (ch === 't') this.dholHit(next, speaker, false);
        const note = riff[i];
        if (note !== null && Math.floor(n / 16) % 4 !== 3) this.tumbi(next, speaker, 293.66 * 2 ** (note / 12));
        n++;
        next += step;
      }
    }, 100);
    this.loops.push({ stop: () => clearInterval(timer) });
  }

  private dholHit(t: number, out: AudioNode, low: boolean) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(low ? 110 : 330, t);
    o.frequency.exponentialRampToValueAtTime(low ? 55 : 220, t + 0.15);
    const g = ctx.createGain();
    this.env(g, t, 0.003, low ? 0.6 : 0.25, low ? 0.25 : 0.08);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.35);
    if (!low) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      const ng = ctx.createGain();
      this.env(ng, t, 0.002, 0.2, 0.05);
      src.connect(hp).connect(ng).connect(out);
      src.start(t, Math.random());
      src.stop(t + 0.1);
    }
  }

  private tumbi(t: number, out: AudioNode, freq: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq * 1.02, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5000, t);
    f.frequency.exponentialRampToValueAtTime(800, t + 0.2);
    const g = ctx.createGain();
    this.env(g, t, 0.002, 0.18, 0.22);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.3);
  }
}

export type SoundName =
  | 'pickup'
  | 'clink'
  | 'plop'
  | 'ignite'
  | 'click'
  | 'pour'
  | 'clap'
  | 'miss'
  | 'slap'
  | 'scrape'
  | 'sizzle'
  | 'ladle'
  | 'coins'
  | 'success'
  | 'bubble'
  | 'spill'
  | 'horn'
  | 'grumble'
  | 'ring'
  | 'whoosh'
  | 'brake'
  | 'engine'
  | 'splash'
  | 'churn'
  | 'roll'
  | 'notify'
  | 'scooter'
  | 'thunder'
  | 'crash'
  | 'hammer'
  | 'crack'
  | 'whisk'
  | 'cough'
  | 'pullcord'
  | 'clunk';

export const sound = new SoundEngine();
