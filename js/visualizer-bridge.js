/* ============================================================
   NEXUS ECHOFORM
   Visualizer startup bridge
   ============================================================ */

"use strict";

(() => {
  function startVisualizer() {
    const visualizer = window.NexusVisualizer;
    const audio = window.NexusAudio;

    if (!visualizer) {
      console.error("[ECHOFORM] Visualizer module is missing.");
      return;
    }

    const canvas =
      document.getElementById("visualizerCanvas") ||
      document.getElementById("visualizer");

    if (!canvas) {
      console.warn("[ECHOFORM] Visualizer canvas not found.");
      return;
    }

    // The visualizer module expects this exact canvas ID.
    if (canvas.id !== "visualizer") {
      canvas.id = "visualizer";
    }

    // Initialize the existing visualizer.
    const initialized = visualizer.init();

    if (!initialized) {
      console.error("[ECHOFORM] Visualizer initialization failed.");
      return;
    }

    // Connect the analyser if the audio graph already exists.
    const analyser = audio?.getAnalyser?.();

    if (analyser) {
      visualizer.connectAnalyser(analyser);
    }

    console.info("[ECHOFORM] Visualizer bridge ready.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startVisualizer, {
      once: true
    });
  } else {
    startVisualizer();
  }
})();
