/* ==========================================================================
   Spider-Man Cinematic Web Audio & Voice-Over Engine
   - New York nighttime city ambience & rooftop wind
   - Realistic web-shooting ("THWIP!") & swinging whoosh SFX
   - Subtle heroic cinematic chord pad
   - Natural deep confident AI male voice-over (ducking background music)
   - Full cleanup on redirect
   ========================================================================== */

class SpiderManAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambienceGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.loopNodes = [];
    this.isDisposed = false;
  }

  /**
   * Call synchronously inside the user's signup button submit handler
   * so browsers unlock AudioContext and SpeechSynthesis cleanly.
   */
  unlock() {
    if (this.isDisposed) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.88;
        this.masterGain.connect(this.ctx.destination);

        this.ambienceGain = this.ctx.createGain();
        this.ambienceGain.gain.value = 0.16;
        this.ambienceGain.connect(this.masterGain);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.14;
        this.musicGain.connect(this.masterGain);

        this.noiseBuffer = this._createNoiseBuffer(3.2);
      }

      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }

      if ("speechSynthesis" in window) {
        window.speechSynthesis.getVoices();
      }
    } catch (_err) {
      // Silent fallback if browser blocks Web Audio
    }
  }

  _createNoiseBuffer(seconds = 3.2) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      data[i] = last * 2.4 + white * 0.1;
    }
    return buf;
  }

  startCityAmbienceAndScore() {
    if (!this.ctx || !this.noiseBuffer || this.isDisposed) return;
    try {
      const now = this.ctx.currentTime;

      // Distant NYC rumble
      const rumble = this.ctx.createBufferSource();
      rumble.buffer = this.noiseBuffer;
      rumble.loop = true;

      const rumbleLp = this.ctx.createBiquadFilter();
      rumbleLp.type = "lowpass";
      rumbleLp.frequency.value = 185;

      rumble.connect(rumbleLp);
      rumbleLp.connect(this.ambienceGain);
      rumble.start(now);
      this.loopNodes.push(rumble);

      // Rooftop wind sweeping between skyscrapers
      const wind = this.ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;
      wind.loop = true;

      const windBp = this.ctx.createBiquadFilter();
      windBp.type = "bandpass";
      windBp.frequency.value = 540;
      windBp.Q.value = 1.4;

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(windBp.frequency);
      lfo.start(now);

      const windVol = this.ctx.createGain();
      windVol.gain.value = 0.36;

      wind.connect(windBp);
      windBp.connect(windVol);
      windVol.connect(this.ambienceGain);
      wind.start(now);
      this.loopNodes.push(wind, lfo);

      // Subtle heroic minor-chord cinematic string pad (D2, A2, F3)
      const freqs = [73.42, 110.0, 146.83, 174.61];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx < 2 ? "sawtooth" : "triangle";
        osc.frequency.value = f;

        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(220, now);
        lp.frequency.linearRampToValueAtTime(420, now + 6.0);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(idx < 2 ? 0.12 : 0.08, now + 2.5);

        osc.connect(lp);
        lp.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        this.loopNodes.push(osc);
      });
    } catch (_err) {}
  }

  playWebShoot(volume = 1.0) {
    if (!this.ctx || !this.noiseBuffer || this.isDisposed) return;
    try {
      const now = this.ctx.currentTime;

      // Crisp mechanical snap ("THW-")
      const snap = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snap.type = "triangle";
      snap.frequency.setValueAtTime(520, now);
      snap.frequency.exponentialRampToValueAtTime(110, now + 0.085);

      snapGain.gain.setValueAtTime(0.001, now);
      snapGain.gain.linearRampToValueAtTime(0.32 * volume, now + 0.008);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

      snap.connect(snapGain);
      snapGain.connect(this.masterGain);
      snap.start(now);
      snap.stop(now + 0.12);

      // Silky pressurized web whip ("-WIP!")
      const whip = this.ctx.createBufferSource();
      whip.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(2800, now);
      bp.frequency.exponentialRampToValueAtTime(920, now + 0.28);
      bp.Q.value = 1.8;

      const wg = this.ctx.createGain();
      wg.gain.setValueAtTime(0.001, now);
      wg.gain.linearRampToValueAtTime(0.28 * volume, now + 0.018);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      whip.connect(bp);
      bp.connect(wg);
      wg.connect(this.masterGain);
      whip.start(now);
      whip.stop(now + 0.36);
    } catch (_err) {}
  }

  playSwingWhoosh(duration = 0.9) {
    if (!this.ctx || !this.noiseBuffer || this.isDisposed) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.exponentialRampToValueAtTime(1150, now + duration * 0.45);
      bp.frequency.exponentialRampToValueAtTime(240, now + duration);
      bp.Q.value = 1.5;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + duration * 0.42);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now);
      src.stop(now + duration + 0.05);
    } catch (_err) {}
  }

  playTransitionSwell() {
    if (!this.ctx || this.isDisposed) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(98, now);
      osc.frequency.exponentialRampToValueAtTime(49, now + 1.3);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.2);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.45);
    } catch (_err) {}
  }

  duckForVoice(duck = true) {
    if (!this.ctx || this.isDisposed) return;
    try {
      const now = this.ctx.currentTime;
      if (this.ambienceGain) {
        this.ambienceGain.gain.cancelScheduledValues(now);
        this.ambienceGain.gain.linearRampToValueAtTime(duck ? 0.055 : 0.16, now + 0.35);
      }
      if (this.musicGain) {
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.linearRampToValueAtTime(duck ? 0.05 : 0.14, now + 0.35);
      }
    } catch (_err) {}
  }

  /**
   * Speaks the complete personalized welcome message without cutting off the final sentence.
   */
  speakWelcome(displayName) {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window) || this.isDisposed) {
        resolve();
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const safeName = (displayName || "Hero").replace(/[^\w\s.-]/g, "").trim() || "Hero";
        const fullText = `Hello, ${safeName}! Welcome to your account. Your registration was successful. Your friendly neighborhood Spider-Man welcomes you!`;

        const utterance = new SpeechSynthesisUtterance(fullText);
        utterance.rate = 0.98;
        utterance.pitch = 0.88;
        utterance.volume = 1.0;

        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find((v) => /en-US/i.test(v.lang) && /male|guy|david|mark|andrew|google/i.test(v.name)) ||
          voices.find((v) => /en-US/i.test(v.lang)) ||
          voices.find((v) => /^en/i.test(v.lang));
        if (preferred) {
          utterance.voice = preferred;
        }

        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          this.duckForVoice(false);
          resolve();
        };

        this.duckForVoice(true);
        utterance.onend = finish;
        utterance.onerror = finish;

        // Generous safety cap so voice is never cut off early
        setTimeout(finish, 9800);
        window.speechSynthesis.speak(utterance);
      } catch (_err) {
        this.duckForVoice(false);
        resolve();
      }
    });
  }

  dispose() {
    this.isDisposed = true;
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch (_err) {}

    for (const node of this.loopNodes) {
      try {
        node.stop();
      } catch (_err) {}
    }
    this.loopNodes = [];

    if (this.ctx) {
      try {
        this.ctx.close();
      } catch (_err) {}
      this.ctx = null;
    }
  }
}

window.SpiderManAudioEngine = SpiderManAudioEngine;
