/* ============================================================
   NEXUS ECHOFORM
   Visualizer compatibility and startup bridge
   ============================================================ */

"use strict";

(() => {
  const visualizer = window.NexusVisualizer;
  const audio = window.NexusAudio;

  if (!visualizer) {
    console.error("[ECHOFORM] Visualizer module is missing.");
    return;
  }

  // Compatibility with the existing audio engine.
  if (typeof visualizer.setActive !== "function") {
    visualizer.setActive = function (active) {
      this.active = Boolean(active);
    };
  }

  // Start the visualizer after the page elements exist.
  const start = () => {
    const canvas =
      document.getElementById("visualizerCanvas") ||
      document.getElementById("visualizer");

    if (!canvas) {
      console.warn("[ECHOFORM] Visualizer canvas not found.");
      return;
    }

    visualizer.init(canvas);

    // Connect an analyser if the audio engine is already ready.
    const analyser = audio?.getAnalyser?.();

    if (analyser) {
      visualizer.connectAnalyser(analyser);
    }

    console.info("[ECHOFORM] Visualizer bridge ready.");
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, {
      once: true
    });
  } else {
    start();
  }
})();
