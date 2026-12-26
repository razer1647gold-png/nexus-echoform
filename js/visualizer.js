/**
 * ============================================================
 * NEXUS — ECHOFORM
 * SONIC LIFEFORM / VISUAL ENGINE
 * Version: 1.0.0
 *
 * Canvas-based sound visualization.
 * Compatible with the Web Audio AnalyserNode.
 * ============================================================
 */

(() => {
  "use strict";

  const CONFIG = {
    particleCount: 76,
    spectrumBars: 96,
    waveformPoints: 220,
    maxDpr: 2,
    idleIntensity: 0.12,
    activeIntensity: 1,
    smoothing: 0.12
  };

  const state = {
    canvas: null,
    ctx: null,

    width: 0,
    height: 0,
    dpr: 1,

    analyser: null,
    frequencyData: null,
    timeData: null,

    playing: false,
    initialized: false,
    running: false,

    frameId: 0,
    lastFrame: 0,
    elapsed: 0,

    energy: 0,
    bass: 0,
    mid: 0,
    treble: 0,

    targetEnergy: 0,
    targetBass: 0,
    targetMid: 0,
    targetTreble: 0,

    particles: [],
    reducedMotion: false,
    visibilityHandler: null,
    resizeHandler: null
  };

  const PI2 = Math.PI * 2;

  /* ----------------------------------------------------------
     UTILITIES
  ---------------------------------------------------------- */

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(start, end, amount) {
    return start + (end - start) * amount;
  }

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  function averageRange(data, start, end) {
    if (!data || !data.length) return 0;

    const first = clamp(
      Math.floor(start * data.length),
      0,
      data.length - 1
    );

    const last = clamp(
      Math.floor(end * data.length),
      first + 1,
      data.length
    );

    let sum = 0;

    for (let i = first; i < last; i++) {
      sum += data[i];
    }

    return sum / (last - first) / 255;
  }

  function smooth(current, target, amount) {
    return lerp(current, target, amount);
  }

  /* ----------------------------------------------------------
     PARTICLE SYSTEM
  ---------------------------------------------------------- */

  function createParticles() {
    state.particles = [];

    for (let i = 0; i < CONFIG.particleCount; i++) {
      state.particles.push({
        angle: random(0, PI2),
        radius: random(0.31, 0.49),
        size: random(0.6, 2.0),
        speed: random(0.025, 0.11),
        phase: random(0, PI2),
        opacity: random(0.18, 0.78),
        gold: Math.random() > 0.82
      });
    }
  }

  /* ----------------------------------------------------------
     CANVAS INITIALIZATION
  ---------------------------------------------------------- */

  function resizeCanvas() {
    if (!state.canvas || !state.ctx) return;

    const rect = state.canvas.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    state.width = rect.width;
    state.height = rect.height;

    state.dpr = Math.min(
      window.devicePixelRatio || 1,
      CONFIG.maxDpr
    );

    state.canvas.width = Math.round(
      state.width * state.dpr
    );

    state.canvas.height = Math.round(
      state.height * state.dpr
    );

    state.ctx.setTransform(
      state.dpr,
      0,
      0,
      state.dpr,
      0,
      0
    );
  }

  function initialize() {
    if (state.initialized) return true;

    const canvas =
        document.getElementById("visualizerCanvas") ||
        document.getElementById("visualizer");

    if (!canvas) {
      console.warn("[NEXUS Visualizer] Canvas not found.");
      return false;
    }

    const ctx = canvas.getContext("2d", {
      alpha: true,
      desynchronized: true
    });

    if (!ctx) {
      console.error("[NEXUS Visualizer] Canvas context unavailable.");
      return false;
    }

    state.canvas = canvas;
    state.ctx = ctx;

    if (window.matchMedia) {
      state.reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
    }

    createParticles();
    resizeCanvas();

    state.resizeHandler = () => resizeCanvas();

    window.addEventListener(
      "resize",
      state.resizeHandler,
      { passive: true }
    );

    state.visibilityHandler = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };

    document.addEventListener(
      "visibilitychange",
      state.visibilityHandler
    );

    state.initialized = true;

    start();

    return true;
  }

  /* ----------------------------------------------------------
     AUDIO ANALYSIS
  ---------------------------------------------------------- */

  function analyzeAudio() {
    if (!state.analyser || !state.frequencyData || !state.playing) {
      state.targetEnergy = CONFIG.idleIntensity;

      state.targetBass = 0.06;
      state.targetMid = 0.05;
      state.targetTreble = 0.08;

      return;
    }

    state.analyser.getByteFrequencyData(
      state.frequencyData
    );

    if (state.timeData) {
      state.analyser.getByteTimeDomainData(
        state.timeData
      );
    }

    const bass = averageRange(
      state.frequencyData,
      0.00,
      0.12
    );

    const mid = averageRange(
      state.frequencyData,
      0.12,
      0.48
    );

    const treble = averageRange(
      state.frequencyData,
      0.48,
      0.95
    );

    const total = averageRange(
      state.frequencyData,
      0.00,
      0.95
    );

    state.targetBass = bass;
    state.targetMid = mid;
    state.targetTreble = treble;
    state.targetEnergy = total;
  }

  function updateAudioState(delta) {
    analyzeAudio();

    const amount = state.reducedMotion
      ? 0.035
      : clamp(delta * 0.008, 0.025, 0.32);

    state.energy = smooth(
      state.energy,
      state.targetEnergy,
      amount
    );

    state.bass = smooth(
      state.bass,
      state.targetBass,
      amount
    );

    state.mid = smooth(
      state.mid,
      state.targetMid,
      amount
    );

    state.treble = smooth(
      state.treble,
      state.targetTreble,
      amount
    );
  }

  /* ----------------------------------------------------------
     BACKGROUND ATMOSPHERE
  ---------------------------------------------------------- */

  function drawAtmosphere(ctx, x, y, radius) {
    const pulse = 1 + state.energy * 0.13;

    const gradient = ctx.createRadialGradient(
      x,
      y,
      radius * 0.12,
      x,
      y,
      radius * 1.48 * pulse
    );

    gradient.addColorStop(
      0,
      "rgba(166, 104, 255, 0.13)"
    );

    gradient.addColorStop(
      0.45,
      "rgba(126, 72, 205, 0.075)"
    );

    gradient.addColorStop(
      0.76,
      "rgba(91, 47, 150, 0.035)"
    );

    gradient.addColorStop(
      1,
      "rgba(91, 47, 150, 0)"
    );

    ctx.save();

    ctx.fillStyle = gradient;
    ctx.fillRect(
      0,
      0,
      state.width,
      state.height
    );

    ctx.restore();
  }

  /* ----------------------------------------------------------
     ORBITAL ENERGY RINGS
  ---------------------------------------------------------- */

  function drawOrbit(
    ctx,
    x,
    y,
    radius,
    rotation,
    scaleY,
    color,
    lineWidth
  ) {
    ctx.save();

    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(1, scaleY);

    ctx.beginPath();

    ctx.arc(
      0,
      0,
      radius,
      0,
      PI2
    );

    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;

    ctx.shadowBlur = 13;
    ctx.shadowColor = color;

    ctx.stroke();

    ctx.restore();
  }

  function drawOrbitSystem(ctx, x, y, radius, time) {
    const pulse = state.energy * 7;

    drawOrbit(
      ctx,
      x,
      y,
      radius * 1.26 + pulse,
      time * 0.12,
      0.48,
      "rgba(188, 142, 255, 0.24)",
      1
    );

    drawOrbit(
      ctx,
      x,
      y,
      radius * 1.48 + pulse,
      -time * 0.085,
      0.34,
      "rgba(220, 190, 132, 0.30)",
      1
    );

    drawOrbit(
      ctx,
      x,
      y,
      radius * 1.68 + pulse,
      time * 0.055,
      0.58,
      "rgba(167, 114, 255, 0.16)",
      0.8
    );
  }

  /* ----------------------------------------------------------
     CIRCULAR FREQUENCY SPECTRUM
  ---------------------------------------------------------- */

  function drawSpectrum(ctx, x, y, radius, time) {
    const bars = CONFIG.spectrumBars;

    ctx.save();

    ctx.lineCap = "round";

    for (let i = 0; i < bars; i++) {
      const angle = (i / bars) * PI2 - Math.PI / 2;

      let value = 0;

      if (state.frequencyData && state.playing) {
        const index = Math.floor(
          (i / bars) * state.frequencyData.length * 0.9
        );

        value = state.frequencyData[
          clamp(index, 0, state.frequencyData.length - 1)
        ] / 255;
      } else {
        const wave =
          Math.sin(time * 1.25 + i * 0.19) * 0.5 + 0.5;

        const wave2 =
          Math.sin(time * 0.62 - i * 0.11) * 0.5 + 0.5;

        value = (wave * 0.55 + wave2 * 0.45) * 0.16;
      }

      const smoothValue = Math.pow(
        clamp(value, 0, 1),
        0.8
      );

      const length = 3 + smoothValue * (
        9 + state.bass * 25
      );

      const innerRadius = radius * 1.14;
      const outerRadius = innerRadius + length;

      const x1 = x + Math.cos(angle) * innerRadius;
      const y1 = y + Math.sin(angle) * innerRadius;

      const x2 = x + Math.cos(angle) * outerRadius;
      const y2 = y + Math.sin(angle) * outerRadius;

      const isGold = i % 12 === 0;

      ctx.beginPath();

      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);

      ctx.strokeStyle = isGold
        ? `rgba(225, 190, 127, ${0.3 + smoothValue * 0.55})`
        : `rgba(187, 142, 255, ${0.22 + smoothValue * 0.65})`;

      ctx.lineWidth = i % 4 === 0 ? 1.7 : 1.15;

      ctx.shadowColor = isGold
        ? "rgba(225, 190, 127, 0.5)"
        : "rgba(187, 142, 255, 0.65)";

      ctx.shadowBlur = smoothValue * 9 + 2;

      ctx.stroke();
    }

    ctx.restore();
  }

  /* ----------------------------------------------------------
     INNER WAVEFORM
  ---------------------------------------------------------- */

  function drawWaveform(ctx, x, y, radius, time) {
    const points = CONFIG.waveformPoints;

    ctx.save();

    ctx.beginPath();

    for (let i = 0; i <= points; i++) {
      const angle = (i / points) * PI2;

      let sample = 0;

      if (
        state.timeData &&
        state.playing &&
        state.timeData.length
      ) {
        const index = Math.floor(
          (i / points) * state.timeData.length
        );

        sample =
          (state.timeData[index] - 128) / 128;
      } else {
        sample =
          Math.sin(angle * 5 + time * 1.3) * 0.11 +
          Math.sin(angle * 8 - time * 0.8) * 0.045;
      }

      const distance =
        radius * 0.91 +
        sample * radius * (
          0.10 + state.bass * 0.26
        );

      const px = x + Math.cos(angle) * distance;
      const py = y + Math.sin(angle) * distance;

      if (i === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }

    ctx.closePath();

    ctx.strokeStyle =
      `rgba(221, 193, 255, ${0.13 + state.energy * 0.28})`;

    ctx.lineWidth = 1.15;

    ctx.shadowColor = "rgba(164, 106, 255, 0.7)";
    ctx.shadowBlur = 10;

    ctx.stroke();

    ctx.restore();
  }

  /* ----------------------------------------------------------
     FLOATING PARTICLES
  ---------------------------------------------------------- */

  function drawParticles(ctx, x, y, radius, time) {
    const reduced = state.reducedMotion ? 0.12 : 1;

    ctx.save();

    for (const particle of state.particles) {
      const angle =
        particle.angle +
        time * particle.speed * reduced;

      const breathing =
        Math.sin(
          time * 1.6 + particle.phase
        ) * 0.015;

      const distance =
        radius * (
          particle.radius +
          breathing +
          state.energy * 0.025
        );

      const px = x + Math.cos(angle) * distance;
      const py = y + Math.sin(angle) * distance;

      const twinkle =
        0.5 +
        Math.sin(
          time * 2.2 + particle.phase
        ) * 0.5;

      const opacity =
        particle.opacity *
        (0.36 + twinkle * 0.64);

      const size =
        particle.size +
        state.treble * 1.7;

      ctx.beginPath();

      ctx.arc(
        px,
        py,
        size,
        0,
        PI2
      );

      ctx.fillStyle = particle.gold
        ? `rgba(235, 205, 151, ${opacity})`
        : `rgba(201, 164, 255, ${opacity})`;

      ctx.shadowBlur = particle.gold ? 8 : 12;
      ctx.shadowColor = particle.gold
        ? "rgba(235, 205, 151, 0.8)"
        : "rgba(177, 123, 255, 0.8)";

      ctx.fill();
    }

    ctx.restore();
  }

  /* ----------------------------------------------------------
     SMALL STAR LIGHTS
  ---------------------------------------------------------- */

  function drawStars(ctx, x, y, radius, time) {
    ctx.save();

    const positions = [
      [-1.28, -0.48],
      [1.3, -0.67],
      [-1.12, 0.73],
      [1.1, 0.91],
      [0.06, -1.57],
      [-0.72, 1.45]
    ];

    for (let i = 0; i < positions.length; i++) {
      const point = positions[i];

      const px = x + point[0] * radius;
      const py = y + point[1] * radius;

      const pulse =
        0.5 +
        Math.sin(time * 1.7 + i * 1.4) * 0.5;

      const size = 1.1 + pulse * 1.3;

      ctx.beginPath();

      ctx.arc(
        px,
        py,
        size,
        0,
        PI2
      );

      ctx.fillStyle =
        `rgba(255, 230, 190, ${0.25 + pulse * 0.65})`;

      ctx.shadowBlur = 13;
      ctx.shadowColor = "rgba(255, 220, 177, 0.8)";

      ctx.fill();
    }

    ctx.restore();
  }

  /* ----------------------------------------------------------
     MAIN RENDER LOOP
  ---------------------------------------------------------- */

  function render(timestamp) {
    if (!state.running || !state.ctx) return;

    if (!state.lastFrame) {
      state.lastFrame = timestamp;
    }

    const delta = Math.min(
      timestamp - state.lastFrame,
      50
    );

    state.lastFrame = timestamp;

    state.elapsed += delta * 0.001;

    if (
      state.reducedMotion &&
      state.elapsed > 0
    ) {
      state.elapsed = Math.min(state.elapsed, 0.5);
    }

    updateAudioState(delta);

    const ctx = state.ctx;

    const width = state.width;
    const height = state.height;

    ctx.clearRect(0, 0, width, height);

    const centerX = width / 2;
    const centerY = height / 2;

    const radius = Math.min(
      width,
      height
    ) * 0.235;

    const time = state.elapsed;

    drawAtmosphere(
      ctx,
      centerX,
      centerY,
      radius
    );

    drawOrbitSystem(
      ctx,
      centerX,
      centerY,
      radius,
      time
    );

    drawParticles(
      ctx,
      centerX,
      centerY,
      radius,
      time
    );

    drawWaveform(
      ctx,
      centerX,
      centerY,
      radius,
      time
    );

    drawSpectrum(
      ctx,
      centerX,
      centerY,
      radius,
      time
    );

    drawStars(
      ctx,
      centerX,
      centerY,
      radius,
      time
    );

    state.frameId = window.requestAnimationFrame(render);
  }

  /* ----------------------------------------------------------
     PUBLIC API
  ---------------------------------------------------------- */

  function start() {
    if (!state.initialized || state.running) return;

    if (document.hidden) return;

    state.running = true;
    state.lastFrame = 0;

    state.frameId = window.requestAnimationFrame(render);
  }

  function stop() {
    state.running = false;

    if (state.frameId) {
      window.cancelAnimationFrame(state.frameId);
      state.frameId = 0;
    }
  }

  function connectAnalyser(analyser) {
    if (!analyser || typeof analyser.getByteFrequencyData !== "function") {
      console.warn(
        "[NEXUS Visualizer] Invalid audio analyser."
      );

      return false;
    }

    state.analyser = analyser;

    state.frequencyData = new Uint8Array(
      analyser.frequencyBinCount
    );

    state.timeData = new Uint8Array(
      analyser.fftSize
    );

    return true;
  }

  function setActive(active) {
    state.playing = Boolean(active);

    if (!state.playing) {
      state.targetEnergy = CONFIG.idleIntensity;
    }
  }

  function setReducedMotion(enabled) {
    state.reducedMotion = Boolean(enabled);
  }

  function destroy() {
    stop();

    if (state.resizeHandler) {
      window.removeEventListener(
        "resize",
        state.resizeHandler
      );
    }

    if (state.visibilityHandler) {
      document.removeEventListener(
        "visibilitychange",
        state.visibilityHandler
      );
    }

    state.analyser = null;
    state.frequencyData = null;
    state.timeData = null;

    state.canvas = null;
    state.ctx = null;

    state.particles = [];
    state.initialized = false;
  }

  window.NexusVisualizer = {
    init: initialize,
    start,
    stop,
    connectAnalyser,
    setActive,
    setReducedMotion,
    destroy
  };

  /* Initialize when the page is ready. */

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initialize,
      { once: true }
    );
  } else {
    initialize();
  }

})();
