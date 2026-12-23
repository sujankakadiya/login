/* ==========================================================================
   Spider-Man Cinematic Signup Welcome Timeline Orchestrator (~30–32 Seconds)
   Scene 1 (0–8s):   NYC Nighttime Building-to-Building Jumps & Swinging
   Scene 2 (8–12s):  Sitting on the Skyscraper Edge
   Scene 3 (12–16s): Stands up & Shoots Realistic Web Toward Skyscraper
   Scene 4 (16–24s): Personalized Welcome Message + Complete Male Voice-Over
   Scene 5 (24–30s): Realistic Spider Crosses Screen Left-to-Right + Emblem
   Scene 6 (30–32s): Smooth Red-and-Black Fade -> Auto-redirect to Login Page
   ========================================================================== */

const WelcomeExperience = (() => {
  const TOTAL_DURATION_MS = 32000;

  function createTimerTracker() {
    const timers = new Set();
    const wait = (ms) =>
      new Promise((resolve) => {
        const id = setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });
    const clearAll = () => {
      for (const id of timers) clearTimeout(id);
      timers.clear();
    };
    return { wait, clearAll };
  }

  function resolveUserName(user) {
    const raw = (user?.full_name || user?.username || "").trim();
    if (!raw) return "HERO";
    return raw.split(/\s+/)[0] || raw;
  }

  function activateScene(scenes, activeIndex) {
    scenes.forEach((el, idx) => {
      if (!el) return;
      const isCurrent = idx === activeIndex;
      el.classList.toggle("is-active", isCurrent);
      if (isCurrent) {
        el.classList.remove("is-motion");
        // Force reflow to restart Ken Burns camera movement cleanly
        void el.offsetWidth;
        el.classList.add("is-motion");
      }
    });
  }

  /**
   * Optional support for a drop-in pre-rendered cinematic video
   * at /assets/animations/spiderman-welcome.mp4 (returns true if available).
   */
  async function tryAttachPreRenderedVideo(videoEl) {
    if (!videoEl) return false;
    try {
      const head = await fetch("/assets/animations/spiderman-welcome.mp4", { method: "HEAD" });
      if (!head.ok) return false;
      videoEl.src = "/assets/animations/spiderman-welcome.mp4";
      videoEl.classList.add("is-active");
      await videoEl.play().catch(() => {});
      return true;
    } catch (_err) {
      return false;
    }
  }

  async function play(user, audioEngine = null, onBeforeRedirect = null) {
    const overlay = document.getElementById("spidey-overlay");
    const videoEl = document.getElementById("spidey-video");
    const fxCanvas = document.getElementById("spidey-fx-canvas");
    const scenes = [
      document.getElementById("spidey-scene-1"),
      document.getElementById("spidey-scene-2"),
      document.getElementById("spidey-scene-3"),
      document.getElementById("spidey-scene-4"),
      document.getElementById("spidey-scene-5"),
    ];
    const webCorners = document.querySelectorAll(".spidey-web-corner");
    const welcomeStage = document.getElementById("spidey-welcome-stage");
    const nameEl = document.getElementById("spidey-user-name");
    const lines = [
      document.getElementById("spidey-line-1"),
      document.getElementById("spidey-line-2"),
      document.getElementById("spidey-line-3"),
      document.getElementById("spidey-line-4"),
    ];
    const curtain = document.getElementById("spidey-curtain");
    const progressBar = document.getElementById("spidey-progress-bar");

    const tracker = createTimerTracker();
    const audio = audioEngine || new window.SpiderManAudioEngine();
    let progressTimer = null;

    if (!overlay || !fxCanvas || !window.SpiderManFXLayer) {
      if (typeof onBeforeRedirect === "function") {
        await onBeforeRedirect().catch(() => {});
      }
      window.location.href = "/login.html?registered=1";
      return;
    }

    const firstName = resolveUserName(user);
    const fullName = (user?.full_name || user?.username || firstName).trim();

    if (nameEl) {
      nameEl.textContent = firstName.toUpperCase();
    }

    // Reset state
    overlay.classList.remove("is-fading-out", "is-visible");
    welcomeStage?.classList.remove("is-visible");
    curtain?.classList.remove("is-visible");
    webCorners.forEach((el) => el.classList.remove("is-visible"));
    lines.forEach((el) => el?.classList.remove("is-shown"));
    if (progressBar) progressBar.style.width = "0%";

    const fx = new window.SpiderManFXLayer(fxCanvas);

    const cleanup = () => {
      if (progressTimer) {
        clearInterval(progressTimer);
        progressTimer = null;
      }
      tracker.clearAll();
      fx.stop();
      audio.dispose();
      if (videoEl) {
        try {
          videoEl.pause();
          videoEl.removeAttribute("src");
          videoEl.load();
        } catch (_err) {}
      }
    };

    window.addEventListener("beforeunload", cleanup, { once: true });

    try {
      const startTs = performance.now();
      progressTimer = setInterval(() => {
        if (!progressBar) return;
        const pct = Math.min(100, ((performance.now() - startTs) / TOTAL_DURATION_MS) * 100);
        progressBar.style.width = `${pct.toFixed(1)}%`;
      }, 180);

      // Show overlay and start NYC ambience + subtle cinematic score
      overlay.classList.add("is-active");
      await tracker.wait(30);
      overlay.classList.add("is-visible");

      const usingVideo = await tryAttachPreRenderedVideo(videoEl);
      fx.start();
      audio.startCityAmbienceAndScore();

      // --- SCENE 1 (0–8s): Building-to-Building Jumps & Web Swing ---
      if (!usingVideo) activateScene(scenes, 0);
      await tracker.wait(2200);
      audio.playSwingWhoosh(0.95);
      await tracker.wait(2600);
      audio.playWebShoot(0.8);
      fx.fireWebLine({ startX: 0.42, startY: 0.48, endX: 0.88, endY: 0.08, duration: 0.36, fadeDuration: 1.4 });
      audio.playSwingWhoosh(1.05);
      await tracker.wait(3200);

      // --- SCENE 2 (8–12s): Sitting on the Building ---
      if (!usingVideo) activateScene(scenes, 1);
      await tracker.wait(4000);

      // --- SCENE 3 (12–16s): Stands Up & Shoots Web ---
      if (!usingVideo) activateScene(scenes, 2);
      await tracker.wait(1100);
      audio.playWebShoot(1.0);
      fx.fireWebLine({ startX: 0.46, startY: 0.44, endX: 0.98, endY: 0.14, duration: 0.38, fadeDuration: 2.1 });
      await tracker.wait(2900);

      // --- SCENE 4 (16–24s): Personalized Welcome Message + Complete Voice-Over ---
      if (!usingVideo) activateScene(scenes, 3);
      welcomeStage?.classList.add("is-visible");
      webCorners.forEach((el) => el.classList.add("is-visible"));

      const voicePromise = audio.speakWelcome(fullName);

      lines[0]?.classList.add("is-shown");
      await tracker.wait(1150);
      audio.playWebShoot(0.35);
      lines[1]?.classList.add("is-shown");
      await tracker.wait(1350);
      lines[2]?.classList.add("is-shown");
      await tracker.wait(1500);
      audio.playWebShoot(0.3);
      lines[3]?.classList.add("is-shown");

      // Wait for at least 8s total in Scene 4 AND never cut off the final spoken sentence
      await Promise.all([voicePromise, tracker.wait(4000)]);

      // --- SCENE 5 (24–30s): Realistic Spider Crosses the Screen ---
      welcomeStage?.classList.remove("is-visible");
      webCorners.forEach((el) => el.classList.remove("is-visible"));
      if (!usingVideo) activateScene(scenes, 4);
      fx.startSpiderCross(5.6);
      audio.playSwingWhoosh(1.2);
      await tracker.wait(6000);

      // --- SCENE 6 (30–32s): Smooth Red-and-Black Transition -> Auto-Redirect to Login ---
      audio.playTransitionSwell();
      curtain?.classList.add("is-visible");
      await tracker.wait(900);

      if (typeof onBeforeRedirect === "function") {
        await onBeforeRedirect().catch(() => {});
      }

      overlay.classList.add("is-fading-out");
      await tracker.wait(1050);
      cleanup();
      window.location.href = "/login.html?registered=1";
    } catch (_err) {
      cleanup();
      if (typeof onBeforeRedirect === "function") {
        await onBeforeRedirect().catch(() => {});
      }
      window.location.href = "/login.html?registered=1";
    }
  }

  return { play };
})();

window.WelcomeExperience = WelcomeExperience;
