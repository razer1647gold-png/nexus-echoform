
/* ============================================================
   NEXUS ECHOFORM
   Immersive Audio Visualizer Engine
   Canvas • Spectrum • Waveform • Orbital Energy
   ============================================================ */

"use strict";

window.NexusVisualizer = (() => {
  const CONFIG = {
    fps: 45,
    smoothing: 0.82,
    sensitivity: 1.45,
    particleCount: 64,
    minBarHeight: 2,
    maxParticles: 100
  };

  const state = {
    canvas: null,
    ctx: null,
    analyser: null,
    data: null,
    waveform: null,
    animationId: null,
    running: false,
    reducedMotion: false,
    width: 0,
    height: 0,
    dpr: 1,
    lastFrame: 0,
    energy: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    particles: [],
    time: 0,
    mode: "orbital",
    resizeObserver: null
  };

  const clamp = (value, min, max) =>
    Math.max(min, Math.min(max, value));

  const random = (min, max) =>
    Math.random() * (max - min) + min;

  function init(canvasOrId = "visualizerCanvas") {
    let canvas = canvasOrId;

    if (typeof canvasOrId === "string") {
      canvas =
        document.getElementById(canvasOrId) ||
        document.getElementById("visualizerCanvas") ||
        document.getElementById("visualizer");
    }

    if (!(canvas instanceof HTMLCanvasElement)) {
      console.warn("[ECHOFORM] Visualizer canvas not found.");
      return false;
    }

    if (state.animationId) {
      cancelAnimationFrame(state.animationId);
    }

    state.canvas = canvas;
    state.ctx = canvas.getContext("2d", {
      alpha: true,
      desynchronized: true
    });

    if (!state.ctx) return false;

    state.reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")
        ?.matches || false;

    createParticles();
    resize();

    if (state.resizeObserver) {
      state.resizeObserver.disconnect();
    }

    if ("ResizeObserver" in window) {
      state.resizeObserver = new ResizeObserver(resize);
      state.resizeObserver.observe(canvas);
    } else {
      window.addEventListener("resize", resize, {
        passive: true
      });
    }

    state.running = true;
    state.lastFrame = 0;

    state.animationId = requestAnimationFrame(render);

    console.log("[ECHOFORM] Visualizer initialized.");

    return true;
  }

  function connectAnalyser(analyser) {
    if (!analyser) {
      console.warn("[ECHOFORM] No audio analyser supplied.");
      return false;
    }

    state.analyser = analyser;

    state.analyser.fftSize = 2048;
    state.analyser.smoothingTimeConstant = CONFIG.smoothing;

    const size = state.analyser.frequencyBinCount;

    state.data = new Uint8Array(size);
    state.waveform = new Uint8Array(size);

    return true;
  }

  function createParticles() {
    state.particles = [];

    for (let i = 0; i < CONFIG.particleCount; i++) {
      state.particles.push({
        angle: random(0, Math.PI * 2),
        radius: random(0.3, 1),
        speed: random(0.0002, 0.001),
        size: random(0.5, 2.2),
        alpha: random(0.15, 0.75),
        phase: random(0, Math.PI * 2)
      });
    }
  }

  function resize() {
    if (!state.canvas) return;

    const rect = state.canvas.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    state.width = rect.width;
    state.height = rect.height;

    state.canvas.width = Math.round(rect.width * state.dpr);
    state.canvas.height = Math.round(rect.height * state.dpr);

    state.ctx.setTransform(
      state.dpr,
      0,
      0,
      state.dpr,
      0,
      0
    );
  }

  function readAudio() {
    if (!state.analyser || !state.data) {
      state.energy *= 0.94;
      state.bass *= 0.94;
      state.mid *= 0.94;
      state.treble *= 0.94;
      return;
    }

    state.analyser.getByteFrequencyData(state.data);
    state.analyser.getByteTimeDomainData(state.waveform);

    const length = state.data.length;

    let bass = 0;
    let mid = 0;
    let treble = 0;

    for (let i = 0; i < length; i++) {
      const value = state.data[i] / 255;

      if (i < length * 0.08) bass += value;
      else if (i < length * 0.45) mid += value;
      else treble += value;
    }

    bass /= Math.max(1, Math.floor(length * 0.08));
    mid /= Math.max(1, Math.floor(length * 0.37));
    treble /= Math.max(1, Math.floor(length * 0.55));

    state.bass += (bass - state.bass) * 0.22;
    state.mid += (mid - state.mid) * 0.18;
    state.treble += (treble - state.treble) * 0.2;

    const average =
      (state.bass * 0.5 +
        state.mid * 0.32 +
        state.treble * 0.18) *
      CONFIG.sensitivity;

    state.energy +=
      (clamp(average, 0, 1) - state.energy) * 0.2;
  }

  function render(timestamp) {
    if (!state.running || !state.ctx) return;

    state.animationId = requestAnimationFrame(render);

    const frameInterval = 1000 / CONFIG.fps;

    if (
      timestamp - state.lastFrame < frameInterval &&
      state.lastFrame !== 0
    ) {
      return;
    }

    state.lastFrame = timestamp;
    state.time += 0.016;

    readAudio();

    const ctx = state.ctx;
    const width = state.width;
    const height = state.height;

    ctx.clearRect(0, 0, width, height);

    if (state.mode === "spectrum") {
      drawSpectrum(ctx, width, height);
    } else if (state.mode === "waveform") {
      drawWaveform(ctx, width, height);
    } else {
      drawOrbital(ctx, width, height);
    }
  }

  function drawOrbital(ctx, width, height) {
    const cx = width / 2;
    const cy = height / 2;

    const base = Math.min(width, height) * 0.2;
    const pulse = state.energy * 0.13;

    drawAtmosphere(ctx, cx, cy, base);

    drawOrbit(
      ctx,
      cx,
      cy,
      base * (1.65 + pulse),
      state.time * 0.15,
      "rgba(174, 121, 255, 0.48)"
    );

    drawOrbit(
      ctx,
      cx,
      cy,
      base * 1.95,
      -state.time * 0.1,
      "rgba(232, 194, 140, 0.3)"
    );

    drawOrb(ctx, cx, cy, base, pulse);

    drawParticles(ctx, cx, cy, base);

    drawEnergyRing(ctx, cx, cy, base);

    drawOrbitalLabels(ctx, cx, cy, base);
  }

  function drawAtmosphere(ctx, x, y, radius) {
    const glow = ctx.createRadialGradient(
      x,
      y,
      radius * 0.15,
      x,
      y,
      radius * 2.6
    );

    glow.addColorStop(0, "rgba(139, 82, 255, 0.2)");
    glow.addColorStop(0.4, "rgba(113, 65, 200, 0.08)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");

    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, radius * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawOrb(ctx, x, y, radius, pulse) {
    const r = radius * (1 + pulse);

    const gradient = ctx.createRadialGradient(
      x - r * 0.35,
      y - r * 0.4,
      r * 0.04,
      x,
      y,
      r
    );

    gradient.addColorStop(0, "#F4D9FF");
    gradient.addColorStop(0.22, "#B68AFF");
    gradient.addColorStop(0.58, "#7040BC");
    gradient.addColorStop(0.84, "#30204F");
    gradient.addColorStop(1, "#120D20");

    ctx.save();

    ctx.shadowColor = "rgba(166, 111, 255, 0.55)";
    ctx.shadowBlur = 30 + state.energy * 35;

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    ctx.strokeStyle = "rgba(255, 225, 192, 0.32)";
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.arc(x, y, r * 0.94, 0, Math.PI * 2);
    ctx.stroke();

    const reflection = ctx.createRadialGradient(
      x - r * 0.35,
      y - r * 0.45,
      0,
      x - r * 0.35,
      y - r * 0.45,
      r * 0.7
    );

    reflection.addColorStop(0, "rgba(255,255,255,0.3)");
    reflection.addColorStop(1, "rgba(255,255,255,0)");

    ctx.fillStyle = reflection;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawOrbit(ctx, x, y, radius, rotation, color) {
    ctx.save();

    ctx.translate(x, y);
    ctx.rotate(rotation);

    ctx.strokeStyle = color;
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      radius * 1.35,
      radius * 0.48,
      -0.35,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    ctx.restore();
  }

  function drawEnergyRing(ctx, x, y, radius) {
    const count = 64;
    const inner = radius * 1.12;
    const outer = radius * 1.34;

    ctx.save();
    ctx.lineCap = "round";

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count;

      const audioValue = state.data
        ? state.data[
            Math.floor(
              (i / count) * state.data.length * 0.7
            )
          ] / 255
        : 0;

      const length =
        (outer - inner) *
        (0.12 + audioValue * 0.9);

      const x1 = x + Math.cos(angle) * inner;
      const y1 = y + Math.sin(angle) * inner;

      const x2 = x + Math.cos(angle) * (inner + length);
      const y2 = y + Math.sin(angle) * (inner + length);

      ctx.strokeStyle =
        i % 4 === 0
          ? "rgba(236, 199, 151, 0.9)"
          : "rgba(175, 129, 255, 0.75)";

      ctx.lineWidth = i % 4 === 0 ? 2 : 1.2;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawParticles(ctx, x, y, radius) {
    for (const particle of state.particles) {
      particle.angle +=
        particle.speed * (1 + state.energy * 3);

      const distance =
        radius *
        (1.55 + particle.radius * 1.2);

      const px =
        x + Math.cos(particle.angle) * distance;

      const py =
        y + Math.sin(particle.angle) * distance * 0.55;

      const alpha =
        particle.alpha *
        (0.55 + Math.sin(state.time + particle.phase) * 0.35);

      ctx.fillStyle =
        `rgba(218, 184, 255, ${Math.max(0, alpha)})`;

      ctx.beginPath();
      ctx.arc(px, py, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawOrbitalLabels(ctx, x, y, radius) {
    ctx.save();

    ctx.textAlign = "center";
    ctx.font = "9px system-ui";
    ctx.letterSpacing = "2px";
    ctx.fillStyle = "rgba(231, 213, 255, 0.65)";

    ctx.fillText(
      "SONIC ENERGY",
      x,
      y + radius * 1.75
    );

    ctx.font = "10px system-ui";
    ctx.fillStyle = "rgba(240, 213, 177, 0.8)";

    ctx.fillText(
      `${Math.round(state.energy * 100)}%`,
      x,
      y + radius * 2.0
    );

    ctx.restore();
  }

  function drawSpectrum(ctx, width, height) {
    if (!state.data) return;

    const count = Math.min(64, state.data.length);
    const gap = 3;
    const barWidth = (width - gap * (count - 1)) / count;

    const baseline = height * 0.85;
    const maxHeight = height * 0.72;

    for (let i = 0; i < count; i++) {
      const index = Math.floor(
        (i / count) * state.data.length * 0.75
      );

      const value = state.data[index] / 255;

      const barHeight = Math.max(
        CONFIG.minBarHeight,
        value * maxHeight
      );

      const gradient = ctx.createLinearGradient(
        0,
        baseline - barHeight,
        0,
        baseline
      );

      gradient.addColorStop(0, "#E8C99C");
      gradient.addColorStop(0.35, "#C49AFF");
      gradient.addColorStop(1, "#7040BC");

      ctx.fillStyle = gradient;

      ctx.beginPath();

      ctx.roundRect(
        i * (barWidth + gap),
        baseline - barHeight,
        barWidth,
        barHeight,
        barWidth / 2
      );

      ctx.fill();
    }
  }

  function drawWaveform(ctx, width, height) {
    if (!state.waveform) return;

    const center = height / 2;
    const step = width / state.waveform.length;

    ctx.beginPath();

    for (let i = 0; i < state.waveform.length; i++) {
      const value = state.waveform[i] / 128 - 1;

      const x = i * step;
      const y = center + value * height * 0.36;

      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.strokeStyle = "#B68AFF";
    ctx.lineWidth = 2;

    ctx.shadowColor = "rgba(173, 118, 255, 0.65)";
    ctx.shadowBlur = 14;

    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function setMode(mode) {
    const allowed = ["orbital", "spectrum", "waveform"];

    if (!allowed.includes(mode)) return false;

    state.mode = mode;
    return true;
  }

  function setReducedMotion(enabled) {
    state.reducedMotion = Boolean(enabled);

    if (state.reducedMotion) {
      state.particles.forEach(particle => {
        particle.speed = 0;
      });
    } else {
      state.particles.forEach(particle => {
        particle.speed = random(0.0002, 0.001);
      });
    }
  }

  function setSensitivity(value) {
    CONFIG.sensitivity = clamp(Number(value) || 1, 0.1, 3);
  }

  function setSmoothing(value) {
    CONFIG.smoothing = clamp(Number(value) || 0.82, 0, 0.99);

    if (state.analyser) {
      state.analyser.smoothingTimeConstant =
        CONFIG.smoothing;
    }
  }

  function getState() {
    return {
      running: state.running,
      mode: state.mode,
      energy: state.energy,
      bass: state.bass,
      mid: state.mid,
      treble: state.treble,
      reducedMotion: state.reducedMotion
    };
  }

  function stop() {
    state.running = false;

    if (state.animationId) {
      cancelAnimationFrame(state.animationId);
      state.animationId = null;
    }
  }

  function destroy() {
    stop();

    if (state.resizeObserver) {
      state.resizeObserver.disconnect();
      state.resizeObserver = null;
    }

    window.removeEventListener("resize", resize);

    state.analyser = null;
    state.data = null;
    state.waveform = null;
    state.particles = [];

    if (state.ctx) {
      state.ctx.clearRect(
        0,
        0,
        state.width,
        state.height
      );
    }

    state.canvas = null;
    state.ctx = null;
  }

  return {
    init,
    connectAnalyser,
    setMode,
    setReducedMotion,
    setSensitivity,
    setSmoothing,
    getState,
    stop,
    destroy
  };
})();
