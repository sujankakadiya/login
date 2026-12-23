/* ==========================================================================
   Spider-Man Canvas FX Layer
   - Atmospheric wind streaks, city dust particles & mist
   - Dynamic swinging & web-shooting physics strands (Scenes 1 & 3)
   - Close-up realistic dark spider crossing left-to-right with silk trail (Scene 5)
   - Graceful fallbacks for older browsers / reduced motion
   ========================================================================== */

class SpiderManFXLayer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 0;
    this.height = 0;
    this.reducedMotion = Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );

    this.running = false;
    this.rafId = null;
    this.lastTime = 0;
    this.elapsed = 0;

    // Atmospheric wind/dust particles
    this.particles = [];
    this.windStreaks = [];

    // Active web shot animation
    this.webShot = null;

    // Scene 5 close-up spider transition
    this.spiderActive = false;
    this.spiderProgress = 0;
    this.spiderDuration = 5.4;

    this._onResize = this.resize.bind(this);
    this.resize();
    window.addEventListener("resize", this._onResize);
    this._initParticles();
  }

  resize() {
    if (!this.ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width || window.innerWidth;
    this.height = rect.height || window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _initParticles() {
    const pCount = this.reducedMotion ? 16 : 46;
    this.particles = [];
    for (let i = 0; i < pCount; i++) {
      this.particles.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 1.0 + Math.random() * 2.2,
        vx: -25 - Math.random() * 65,
        vy: 8 + Math.random() * 22,
        alpha: 0.14 + Math.random() * 0.34,
        isWarm: Math.random() > 0.72,
      });
    }

    const wCount = this.reducedMotion ? 0 : 12;
    this.windStreaks = [];
    for (let i = 0; i < wCount; i++) {
      this.windStreaks.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        len: 80 + Math.random() * 160,
        speed: 260 + Math.random() * 340,
        alpha: 0.04 + Math.random() * 0.09,
      });
    }
  }

  start() {
    if (!this.ctx) return;
    this.resize();
    this.running = true;
    this.lastTime = performance.now();
    if (!this.rafId) {
      this.rafId = requestAnimationFrame((ts) => this._loop(ts));
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener("resize", this._onResize);
  }

  fireWebLine(options = {}) {
    this.webShot = {
      startX: (options.startX ?? 0.38) * this.width,
      startY: (options.startY ?? 0.44) * this.height,
      endX: (options.endX ?? 0.96) * this.width,
      endY: (options.endY ?? 0.16) * this.height,
      progress: 0,
      hold: 0,
      duration: options.duration ?? 0.42,
      fadeDuration: options.fadeDuration ?? 1.8,
      active: true,
    };
  }

  startSpiderCross(durationSec = 5.4) {
    this.spiderActive = true;
    this.spiderProgress = 0;
    this.spiderDuration = durationSec;
  }

  _easeOutCubic(t) {
    const x = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - x, 3);
  }

  _easeInOutSine(t) {
    const x = Math.max(0, Math.min(1, t));
    return -(Math.cos(Math.PI * x) - 1) / 2;
  }

  _update(dt) {
    this.elapsed += dt;

    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < -10) p.x = this.width + 10;
      if (p.y > this.height + 10) p.y = -10;
    }

    for (const w of this.windStreaks) {
      w.x -= w.speed * dt;
      if (w.x + w.len < -20) {
        w.x = this.width + 40;
        w.y = Math.random() * this.height;
      }
    }

    if (this.webShot && this.webShot.active) {
      if (this.webShot.progress < 1) {
        this.webShot.progress = Math.min(1, this.webShot.progress + dt / this.webShot.duration);
      } else {
        this.webShot.hold += dt;
        if (this.webShot.hold >= this.webShot.fadeDuration) {
          this.webShot.active = false;
        }
      }
    }

    if (this.spiderActive) {
      this.spiderProgress = Math.min(1, this.spiderProgress + dt / this.spiderDuration);
    }
  }

  _drawAtmosphere() {
    const ctx = this.ctx;
    ctx.save();

    // Soft wind streaks across skyscrapers
    ctx.lineCap = "round";
    for (const w of this.windStreaks) {
      ctx.strokeStyle = `rgba(210, 225, 255, ${w.alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(w.x + w.len, w.y - 6);
      ctx.stroke();
    }

    // Drifting atmospheric particles & distant bokeh motes
    for (const p of this.particles) {
      ctx.fillStyle = p.isWarm
        ? `rgba(255, 195, 175, ${p.alpha})`
        : `rgba(200, 225, 255, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawWebShot() {
    if (!this.webShot || !this.webShot.active) return;
    const ctx = this.ctx;
    const ws = this.webShot;
    const p = this._easeOutCubic(ws.progress);
    const fade = ws.hold > 0 ? Math.max(0, 1 - ws.hold / ws.fadeDuration) : 1;

    const tipX = ws.startX + (ws.endX - ws.startX) * p;
    const tipY = ws.startY + (ws.endY - ws.startY) * p;
    const sag = ws.progress >= 1 ? Math.sin(this.elapsed * 18) * 5 * fade : 0;

    ctx.save();
    ctx.globalAlpha = fade;

    // Main taut white silk strand
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = 3.2;
    ctx.shadowColor = "rgba(255, 255, 255, 0.65)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(ws.startX, ws.startY);
    ctx.quadraticCurveTo(
      (ws.startX + tipX) * 0.5,
      (ws.startY + tipY) * 0.5 + sag,
      tipX,
      tipY
    );
    ctx.stroke();

    // Secondary braided web filament
    ctx.strokeStyle = "rgba(220, 232, 255, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ws.startX, ws.startY);
    ctx.quadraticCurveTo(
      (ws.startX + tipX) * 0.5,
      (ws.startY + tipY) * 0.5 - sag * 1.4 + 4,
      tipX,
      tipY
    );
    ctx.stroke();

    // Small web splat burst when attaching to target skyscraper
    if (ws.progress >= 0.96) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.7 * fade})`;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX + Math.cos(a) * 22, tipY + Math.sin(a) * 22);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  /**
   * Close-up realistic dark spider crossing from left side to right side
   * with articulated 8-leg walking cycle, subtle shadow, and glistening web trail.
   */
  _drawSpiderTransition() {
    if (!this.spiderActive) return;
    const ctx = this.ctx;
    const p = this._easeInOutSine(this.spiderProgress);
    const w = this.width;
    const h = this.height;

    const sx = -140 + (w + 280) * p;
    const sy = h * 0.52 + Math.sin(p * Math.PI * 3.0) * (h * 0.045);

    ctx.save();

    // Glistening trailing silk web line across the screen behind the spider
    const webGrad = ctx.createLinearGradient(0, sy, sx, sy);
    webGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
    webGrad.addColorStop(0.55, "rgba(220, 232, 255, 0.35)");
    webGrad.addColorStop(1, "rgba(255, 255, 255, 0.78)");
    ctx.strokeStyle = webGrad;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(Math.max(0, sx - w * 0.58), sy - Math.sin(p * Math.PI) * 14);
    ctx.quadraticCurveTo(sx - 120, sy + 16, sx - 16, sy);
    ctx.stroke();

    const scale = w < 640 ? 1.15 : 1.75;
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);

    // Subtle soft cinematic drop shadow for depth
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(-2, 16, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // 8 realistic segmented black spider legs with walking gait
    const gait = this.elapsed * 26;
    ctx.strokeStyle = "#0b0b0f";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const side of [-1, 1]) {
      const legAngles = [-0.82, -0.32, 0.24, 0.78];
      const legLens = [34, 30, 31, 38];

      for (let i = 0; i < 4; i++) {
        const phase = gait + i * 1.55 + (side === 1 ? Math.PI * 0.5 : 0);
        const swing = Math.sin(phase) * 0.26;
        const lift = Math.max(0, Math.cos(phase)) * 6;
        const ang = legAngles[i] + swing * side;

        const hipX = (i - 1.5) * 4.5 + 4;
        const hipY = side * 6;
        const kneeX = hipX + Math.sin(ang) * (legLens[i] * 0.58);
        const kneeY = hipY + side * (Math.cos(ang * 0.6) * (legLens[i] * 0.52) - lift);
        const footX = kneeX + Math.sin(ang * 1.35) * (legLens[i] * 0.62);
        const footY = hipY + side * (legLens[i] * 0.85 - lift * 0.4);

        // Main leg shadow/thickness
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = "#0d0d12";
        ctx.beginPath();
        ctx.moveTo(hipX, hipY);
        ctx.lineTo(kneeX, kneeY);
        ctx.lineTo(footX, footY);
        ctx.stroke();

        // Subtle red/silver specular glint on leg joints
        ctx.lineWidth = 0.9;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
        ctx.beginPath();
        ctx.moveTo(hipX, hipY);
        ctx.lineTo(kneeX, kneeY);
        ctx.stroke();
      }
    }

    // Abdomen (realistic glossy black with subtle dark crimson hourglass sheen)
    const abGrad = ctx.createRadialGradient(-20, -6, 2, -16, 0, 22);
    abGrad.addColorStop(0, "#383844");
    abGrad.addColorStop(0.42, "#111118");
    abGrad.addColorStop(1, "#040406");
    ctx.fillStyle = abGrad;
    ctx.beginPath();
    ctx.ellipse(-18, 0, 19, 14.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle red dorsal mark inspired by spider emblem
    ctx.fillStyle = "#c8102e";
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(-18, -4.5);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-18, 4.5);
    ctx.closePath();
    ctx.fill();

    // Cephalothorax
    const cephGrad = ctx.createRadialGradient(7, -4, 1, 9, 0, 12);
    cephGrad.addColorStop(0, "#343440");
    cephGrad.addColorStop(1, "#07070a");
    ctx.fillStyle = cephGrad;
    ctx.beginPath();
    ctx.ellipse(9, 0, 11.5, 9.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tiny glossy eyes catching moonlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.arc(17, -2.5, 1.3, 0, Math.PI * 2);
    ctx.arc(17, 2.5, 1.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _loop(ts) {
    if (!this.running) return;
    const dt = Math.min(0.05, (ts - this.lastTime) / 1000);
    this.lastTime = ts;

    this._update(dt);
    this.ctx.clearRect(0, 0, this.width, this.height);
    this._drawAtmosphere();
    this._drawWebShot();
    this._drawSpiderTransition();

    this.rafId = requestAnimationFrame((nextTs) => this._loop(nextTs));
  }
}

window.SpiderManFXLayer = SpiderManFXLayer;
